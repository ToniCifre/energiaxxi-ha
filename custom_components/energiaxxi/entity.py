from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import EnergiaxxiPriceCoordinator


class PvpcEntity(CoordinatorEntity[EnergiaxxiPriceCoordinator]):
    """Base for PVPC entities: their value depends on the wall clock, so refresh
    at the top of every hour (the hourly prices are already cached)."""

    def __init__(self, coordinator: EnergiaxxiPriceCoordinator) -> None:
        super().__init__(coordinator)
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, "pvpc")},
            name="Energiaxxi PVPC",
            manufacturer="Red Eléctrica (REE)",
            entry_type=DeviceEntryType.SERVICE,
        )

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(
            async_track_time_change(self.hass, self._hourly_update, minute=0, second=0)
        )

    @callback
    def _hourly_update(self, now) -> None:
        self.async_write_ha_state()
