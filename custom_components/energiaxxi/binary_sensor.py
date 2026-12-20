from homeassistant.components.binary_sensor import BinarySensorEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import CONF_CHEAP_HOURS, DEFAULT_CHEAP_HOURS
from .coordinator import EnergiaxxiConfigEntry, EnergiaxxiPriceCoordinator
from .entity import PvpcEntity


async def async_setup_entry(
    hass: HomeAssistant,
    entry: EnergiaxxiConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    hours = entry.options.get(CONF_CHEAP_HOURS, DEFAULT_CHEAP_HOURS)
    async_add_entities([EnergiaxxiCheapHourBinarySensor(entry.runtime_data.price, hours)])


class EnergiaxxiCheapHourBinarySensor(PvpcEntity, BinarySensorEntity):
    """On while the current hour is one of today's N cheapest PVPC hours."""

    _attr_name = "Energiaxxi PVPC cheap hour"
    _attr_unique_id = "pvpc_cheap_hour"
    _attr_icon = "mdi:cash-clock"

    def __init__(self, coordinator: EnergiaxxiPriceCoordinator, hours: int) -> None:
        super().__init__(coordinator)
        self._hours = hours

    def _ranking(self) -> list:
        """Today's hour datetimes, cheapest first (ties keep the earlier hour)."""
        prices = self.coordinator.todays_prices()
        return sorted(prices, key=lambda dt: (prices[dt], dt))

    @property
    def is_on(self) -> bool | None:
        ranking = self._ranking()
        if not ranking:
            return None
        return self.coordinator.hour_now() in ranking[: self._hours]

    @property
    def extra_state_attributes(self):
        ranking = self._ranking()
        if not ranking:
            return {}
        now = self.coordinator.hour_now()
        return {
            "cheap_hours": self._hours,
            "hours": [dt.isoformat() for dt in sorted(ranking[: self._hours])],
            "rank": ranking.index(now) + 1 if now in ranking else None,
        }
