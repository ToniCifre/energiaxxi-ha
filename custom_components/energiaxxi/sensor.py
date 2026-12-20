import logging

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import EnergiaxxiConfigEntry, EnergiaxxiPriceCoordinator
from .entity import PvpcEntity

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: EnergiaxxiConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    price = entry.runtime_data.price
    async_add_entities(
        [
            EnergiaxxiPriceSensor(price),
            EnergiaxxiNextHourPriceSensor(price),
            EnergiaxxiExtremeHourSensor(price, cheapest=True),
            EnergiaxxiExtremeHourSensor(price, cheapest=False),
        ]
    )


class _PvpcSensor(PvpcEntity, SensorEntity):
    """Base for PVPC sensors."""


class EnergiaxxiPriceSensor(_PvpcSensor):
    """Current-hour PVPC price. Today's hourly prices (incl. future hours that
    REE already publishes) are exposed as attributes, since Home Assistant
    long-term statistics can only display up to the present."""

    _attr_name = "Energiaxxi PVPC price"
    # The card reads the hourly prices live; recording them every hour only bloats the DB.
    _unrecorded_attributes = frozenset({"prices"})
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_suggested_display_precision = 4
    _attr_unique_id = "pvpc_price"

    def __init__(self, coordinator: EnergiaxxiPriceCoordinator) -> None:
        super().__init__(coordinator)
        self._attr_native_unit_of_measurement = f"{coordinator.currency}/kWh"

    @property
    def native_value(self):
        return self.coordinator.current_price()

    @property
    def extra_state_attributes(self):
        # window of -24h..+24h around the current hour (spans several days), so
        # keys are ISO datetimes rather than "HH:00" which would collide.
        window = self.coordinator.window_prices(24)
        if not window:
            return {}
        attrs = {
            "current": self.coordinator.hour_now().isoformat(),
            "prices": {dt.isoformat(): price for dt, price in window.items()},
        }
        # min/max/average are computed over today's prices only, not the window
        today = list(self.coordinator.todays_prices().values())
        if today:
            attrs["min"] = min(today)
            attrs["max"] = max(today)
            attrs["average"] = round(sum(today) / len(today), 4)
        return attrs


class EnergiaxxiNextHourPriceSensor(_PvpcSensor):
    """PVPC price for the next hour."""

    _attr_name = "Energiaxxi PVPC price next hour"
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_suggested_display_precision = 4
    _attr_unique_id = "pvpc_price_next_hour"

    def __init__(self, coordinator: EnergiaxxiPriceCoordinator) -> None:
        super().__init__(coordinator)
        self._attr_native_unit_of_measurement = f"{coordinator.currency}/kWh"

    @property
    def native_value(self):
        return self.coordinator.next_hour_price()


class EnergiaxxiExtremeHourSensor(_PvpcSensor):
    """Start time of today's cheapest / most expensive PVPC hour."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, coordinator: EnergiaxxiPriceCoordinator, cheapest: bool) -> None:
        super().__init__(coordinator)
        self._cheapest = cheapest
        if cheapest:
            self._attr_name = "Energiaxxi PVPC cheapest hour"
            self._attr_unique_id = "pvpc_cheapest_hour"
        else:
            self._attr_name = "Energiaxxi PVPC most expensive hour"
            self._attr_unique_id = "pvpc_most_expensive_hour"

    def _extreme(self):
        prices = self.coordinator.todays_prices()
        if not prices:
            return None
        pick = min if self._cheapest else max
        return pick(prices.items(), key=lambda item: item[1])

    @property
    def native_value(self):
        extreme = self._extreme()
        return extreme[0] if extreme else None

    @property
    def extra_state_attributes(self):
        extreme = self._extreme()
        return {"price": extreme[1]} if extreme else {}
