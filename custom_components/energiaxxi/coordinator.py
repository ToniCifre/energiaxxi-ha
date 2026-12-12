import asyncio
import logging
from dataclasses import dataclass
from datetime import datetime, timedelta

from homeassistant.core import HomeAssistant
from homeassistant.config_entries import ConfigEntry
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import (
    EnergiaxxiAPI,
    EnergiaxxiApiError,
    IncapsulaDetectedError,
    InvalidCredentialsError,
)
from .common import contract_location
from .const import (
    CONF_CONSUMPTION_INTERVAL_HOURS,
    CONF_HISTORY_DAYS,
    CONF_PRICE_DAYS,
    CONF_PRICE_INTERVAL_HOURS,
    DEFAULT_CONSUMPTION_INTERVAL_HOURS,
    DEFAULT_HISTORY_DAYS,
    DEFAULT_PRICE_DAYS,
    DEFAULT_PRICE_INTERVAL_HOURS,
    interval_option,
)
from .prices import PvpcPriceAPI, PvpcPriceError
from .statistics import (
    async_get_stat_range,
    async_import_cost_statistics,
    async_import_energy_statistics,
    energy_statistic_id,
)

_LOGGER = logging.getLogger(__name__)

# While tomorrow's prices are missing (REE publishes them ~20:30), poll this often
# instead of the configured interval, so they are ready before midnight.
TOMORROW_RETRY_INTERVAL = timedelta(minutes=30)

type EnergiaxxiConfigEntry = ConfigEntry[EnergiaxxiRuntimeData]


@dataclass
class EnergiaxxiRuntimeData:
    consumption: "EnergiaxxiConsumptionCoordinator"
    price: "EnergiaxxiPriceCoordinator"


class EnergiaxxiPriceCoordinator(DataUpdateCoordinator):
    """Imports national PVPC hourly prices, independent of the Endesa account."""

    def __init__(self, hass: HomeAssistant, entry: EnergiaxxiConfigEntry):
        interval = interval_option(
            entry.options, CONF_PRICE_INTERVAL_HOURS, DEFAULT_PRICE_INTERVAL_HOURS
        )
        super().__init__(
            hass,
            _LOGGER,
            name="Energiaxxi PVPC prices",
            config_entry=entry,
            update_interval=timedelta(hours=interval),
        )
        self.configured_interval = timedelta(hours=interval)
        self.prices = PvpcPriceAPI()
        self.currency = hass.config.currency
        self.price_days = entry.options.get(CONF_PRICE_DAYS, DEFAULT_PRICE_DAYS)
        # tz-aware hour datetime -> price (includes future hours already published)
        self.prices_by_dt: dict[datetime, float] = {}

    def hour_now(self) -> datetime:
        return datetime.now(self.prices.tz).replace(minute=0, second=0, microsecond=0)

    def current_price(self) -> float | None:
        """Price for the current hour, or None if unknown."""
        return self.prices_by_dt.get(self.hour_now())

    def next_hour_price(self) -> float | None:
        """Price for the next hour, or None if unknown."""
        return self.prices_by_dt.get(self.hour_now() + timedelta(hours=1))

    def todays_prices(self) -> dict:
        """{tz-aware hour datetime -> price} for today (includes future hours)."""
        today = datetime.now(self.prices.tz).date()
        return {dt: p for dt, p in self.prices_by_dt.items() if dt.date() == today}

    def window_prices(self, hours: int = 12) -> dict:
        """{tz-aware hour datetime -> price} for [-hours, +hours] around the current hour."""
        now = self.hour_now()
        out = {}
        for offset in range(-hours, hours + 1):
            dt = now + timedelta(hours=offset)
            price = self.prices_by_dt.get(dt)
            if price is not None:
                out[dt] = price
        return dict(sorted(out.items()))

    def _fetch_prices(self, price_days: int) -> list[tuple]:
        """Fetch the last `price_days` days of hourly PVPC prices. Blocking."""
        points = []
        today = datetime.now(self.prices.tz).date()
        # -1 = tomorrow (REE publishes day-ahead) so the midnight transition has data
        for i in range(-1, price_days):
            day = today - timedelta(days=i)
            try:
                prices = self.prices.get_day_prices(day)
            except PvpcPriceError as err:
                # Tomorrow's prices only exist after REE publishes them (~20:30);
                # until then the API answers 502, which is expected.
                log = _LOGGER.debug if day > today else _LOGGER.warning
                log("Skipping prices for %s: %s", day, err)
                continue
            for hour, price in prices.items():
                dt = datetime(day.year, day.month, day.day, hour, tzinfo=self.prices.tz)
                points.append((dt, price))
        return points

    def _refresh_interval(self) -> timedelta:
        """Configured interval, or a short retry while tomorrow's prices are missing.
        Already-fetched days are cached, so a retry costs a single request."""
        tomorrow = datetime.now(self.prices.tz).date() + timedelta(days=1)
        if any(dt.date() == tomorrow for dt in self.prices_by_dt):
            return self.configured_interval
        return min(self.configured_interval, TOMORROW_RETRY_INTERVAL)

    async def _async_update_data(self):
        # Prices feed the PVPC sensors; they are not imported as a statistic.
        points = await self.hass.async_add_executor_job(self._fetch_prices, self.price_days)
        self.prices_by_dt = dict(points)
        self.update_interval = self._refresh_interval()
        return points


class EnergiaxxiConsumptionCoordinator(DataUpdateCoordinator):
    """Imports per-contract hourly energy and (for PVPC contracts) cost."""

    def __init__(self, hass: HomeAssistant, entry: EnergiaxxiConfigEntry):
        interval = interval_option(
            entry.options, CONF_CONSUMPTION_INTERVAL_HOURS, DEFAULT_CONSUMPTION_INTERVAL_HOURS
        )
        super().__init__(
            hass,
            _LOGGER,
            name="Energiaxxi consumption",
            config_entry=entry,
            update_interval=timedelta(hours=interval),
        )
        self.api = EnergiaxxiAPI(entry.data["username"], entry.data["password"])
        self.prices = PvpcPriceAPI(self.api.tz)
        self.currency = hass.config.currency
        self.history_days = entry.options.get(CONF_HISTORY_DAYS, DEFAULT_HISTORY_DAYS)
        # contractNumber -> contract dict (metadata for the device/sensors)
        self.contracts: dict[str, dict] = {}

    def _compute_cost(self, hourly: list[dict]) -> list[dict]:
        """Multiply each hourly kWh by that hour's PVPC price. Blocking."""
        cost_rows = []
        for row in hourly:
            dt = row["datetime"]
            try:
                price = self.prices.get_day_prices(dt.date()).get(dt.hour)
            except PvpcPriceError as err:
                _LOGGER.warning("Skipping cost for %s: %s", dt.date(), err)
                continue
            if price is None:
                continue
            cost_rows.append({"datetime": dt, "cost": row["kwh"] * price})
        return cost_rows

    def _fetch(self, fetch_days: int) -> dict:
        """Blocking API access, runs in the executor."""
        contracts = {c["contractNumber"]: c for c in self.api.contracts()}
        consumption = self.api.fetch_consumption(fetch_days)

        costs = {}
        for cid, hourly in consumption.items():
            # REE API serves PVPC prices; only meaningful for PVPC contracts.
            if contracts.get(cid, {}).get("specificTariff") == "PVPC":
                costs[cid] = self._compute_cost(hourly)

        return {"contracts": contracts, "consumption": consumption, "costs": costs}

    async def _needed_days(self, contract_numbers) -> int:
        """How many days to fetch: incremental normally, full window when a
        contract has no data yet or the window was widened into the past."""
        today = datetime.now(self.api.tz).date()
        requested_start = today - timedelta(days=self.history_days)
        min_last = None
        for cid in contract_numbers:
            first, last = await async_get_stat_range(self.hass, energy_statistic_id(cid))
            if first is None:
                return self.history_days  # nothing stored -> full
            if requested_start < first.astimezone(self.api.tz).date():
                return self.history_days  # widened into the past -> backfill
            last_date = last.astimezone(self.api.tz).date()
            min_last = last_date if min_last is None else min(min_last, last_date)
        if min_last is None:
            return self.history_days
        # incremental: refetch from the last stored day forward
        return max(1, min((today - min_last).days + 1, self.history_days))

    async def _async_update_data(self):
        try:
            contracts = await self.hass.async_add_executor_job(self.api.contracts)
            fetch_days = await self._needed_days([c["contractNumber"] for c in contracts])
            _LOGGER.debug("Fetching %d day(s) of consumption", fetch_days)
            async with asyncio.timeout(90):
                result = await self.hass.async_add_executor_job(self._fetch, fetch_days)
        except InvalidCredentialsError as err:
            raise ConfigEntryAuthFailed from err
        except (IncapsulaDetectedError, EnergiaxxiApiError) as err:
            raise UpdateFailed(str(err)) from err

        self.contracts = result["contracts"]
        consumption = result["consumption"]
        costs = result["costs"]

        for cid, hourly in consumption.items():
            location = contract_location(self.contracts.get(cid, {"contractNumber": cid}))
            await async_import_energy_statistics(
                self.hass, cid, hourly, name=f"Energiaxxi {location} Energy"
            )
            if costs.get(cid):
                await async_import_cost_statistics(
                    self.hass, cid, costs[cid], self.currency,
                    name=f"Energiaxxi {location} Cost",
                )

        return consumption
