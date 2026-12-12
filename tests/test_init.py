import asyncio
from datetime import datetime
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import custom_components.energiaxxi as integration

TZ = ZoneInfo("Europe/Madrid")


class _FakeHttp:
    def __init__(self):
        self.paths = []

    async def async_register_static_paths(self, configs):
        self.paths.extend(configs)


class _FakeHass:
    def __init__(self):
        self.http = _FakeHttp()

    async def async_add_executor_job(self, func, *args):
        return func(*args)


def test_setup_serves_and_loads_card(monkeypatch):
    urls = []
    commands = []
    monkeypatch.setattr(integration, "add_extra_js_url", lambda hass, url: urls.append(url))
    monkeypatch.setattr(
        integration.websocket_api, "async_register_command", lambda hass, cmd: commands.append(cmd)
    )
    hass = _FakeHass()

    assert asyncio.run(integration.async_setup(hass, {}))

    [static] = hass.http.paths
    assert static.url_path == integration.CARD_URL
    assert static.path == str(integration.CARD_FILE)
    assert integration.CARD_FILE.is_file()
    [url] = urls
    assert url.startswith(f"{integration.CARD_URL}?v=")
    assert commands == [integration.ws_prices]


class _FakeConnection:
    def __init__(self):
        self.results = []

    def send_result(self, msg_id, result):
        self.results.append((msg_id, result))


def test_ws_prices_returns_all_fetched_prices():
    prices_by_dt = {
        datetime(2026, 12, 10, 1, tzinfo=TZ): 0.12,
        datetime(2026, 12, 10, 0, tzinfo=TZ): 0.10,
    }
    entry = SimpleNamespace(runtime_data=SimpleNamespace(price=SimpleNamespace(prices_by_dt=prices_by_dt)))
    hass = SimpleNamespace(
        config_entries=SimpleNamespace(async_loaded_entries=lambda domain: [entry])
    )
    connection = _FakeConnection()

    integration.ws_prices(hass, connection, {"id": 7, "type": "energiaxxi/prices"})

    [(msg_id, result)] = connection.results
    assert msg_id == 7
    assert list(result["prices"]) == [
        "2026-12-10T00:00:00+01:00",
        "2026-12-10T01:00:00+01:00",
    ]
    assert result["prices"]["2026-12-10T01:00:00+01:00"] == 0.12
