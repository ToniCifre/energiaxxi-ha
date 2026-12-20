from pathlib import Path

from homeassistant.components import websocket_api
from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.recorder import get_instance
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType
import voluptuous as vol

from .const import DOMAIN
from .coordinator import (
    EnergiaxxiConfigEntry,
    EnergiaxxiConsumptionCoordinator,
    EnergiaxxiPriceCoordinator,
    EnergiaxxiRuntimeData,
)
from .statistics import cost_statistic_id, energy_statistic_id

# No longer imported; kept so the clear service can purge legacy data.
# Todo: remove
_LEGACY_PRICE_STATISTIC_ID = f"{DOMAIN}:pvpc_price"

PLATFORMS = [Platform.BINARY_SENSOR, Platform.SENSOR]
SERVICE_CLEAR_STATISTICS = "clear_statistics"

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

# Lovelace card shipped with the integration (custom:energiaxxi-pvpc-card).
CARD_FILE = Path(__file__).parent / "frontend" / "energiaxxi-pvpc-card.js"
CARD_URL = f"/{DOMAIN}/energiaxxi-pvpc-card.js"


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Serve the dashboard card and load it on every frontend, no resource needed."""
    await hass.http.async_register_static_paths(
        [StaticPathConfig(CARD_URL, str(CARD_FILE), cache_headers=True)]
    )
    # The file's mtime busts the browser cache whenever the card is updated.
    mtime = await hass.async_add_executor_job(lambda: int(CARD_FILE.stat().st_mtime))
    add_extra_js_url(hass, f"{CARD_URL}?v={mtime}")
    websocket_api.async_register_command(hass, ws_prices)
    return True


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/prices"})
@callback
def ws_prices(hass: HomeAssistant, connection, msg: dict) -> None:
    """All fetched hourly PVPC prices (past days included) for the dashboard card,
    which would be too large to keep as a recorded state attribute."""
    prices: dict[str, float] = {}
    for entry in hass.config_entries.async_loaded_entries(DOMAIN):
        for dt, price in sorted(entry.runtime_data.price.prices_by_dt.items()):
            prices[dt.isoformat()] = price
    connection.send_result(msg["id"], {"prices": prices})


async def async_setup_entry(hass: HomeAssistant, entry: EnergiaxxiConfigEntry) -> bool:
    consumption = EnergiaxxiConsumptionCoordinator(hass, entry)
    price = EnergiaxxiPriceCoordinator(hass, entry)

    await consumption.async_config_entry_first_refresh()
    # Prices are independent; a failure here must not block setup.
    await price.async_config_entry_first_refresh()

    entry.runtime_data = EnergiaxxiRuntimeData(consumption=consumption, price=price)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_async_reload_entry))
    _async_register_services(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: EnergiaxxiConfigEntry) -> bool:
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


async def _async_reload_entry(hass: HomeAssistant, entry: EnergiaxxiConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


def _async_register_services(hass: HomeAssistant) -> None:
    if hass.services.has_service(DOMAIN, SERVICE_CLEAR_STATISTICS):
        return

    async def _handle_clear(call: ServiceCall) -> None:
        ids = {_LEGACY_PRICE_STATISTIC_ID}
        for entry in hass.config_entries.async_entries(DOMAIN):
            data = getattr(entry, "runtime_data", None)
            if data is None:
                continue
            for contract_number in data.consumption.contracts:
                ids.add(energy_statistic_id(contract_number))
                ids.add(cost_statistic_id(contract_number))
        get_instance(hass).async_clear_statistics(list(ids))

    hass.services.async_register(DOMAIN, SERVICE_CLEAR_STATISTICS, _handle_clear)
