<p align="center">
  <img src="brands/energiaxxi/logo.png" alt="EnergiaXXI" width="360">
</p>

# EnergiaXXI — Custom integration for Home Assistant

[![hacs_badge](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://github.com/hacs/integration)

This repository contains a simple custom integration for Home Assistant that retrieves energy consumption information from the
[EnergiaXXI](https://www.energiaxxi.com/) electricity supplier.

### Installation via HACS

1. In HACS, open the three-dot menu → **Custom repositories**.
2. Add `https://github.com/ToniCifre/energiaxxi` with category **Integration**.
3. Search for **Energiaxxi**, install it, and restart Home Assistant.
4. Go to **Settings → Devices & Services → Add Integration → Energiaxxi** and enter your credentials.

> The integration logo shown in the Home Assistant UI comes from the
> [home-assistant/brands](https://github.com/home-assistant/brands) repository. The ready-to-submit
> assets live in [`brands/energiaxxi/`](brands/energiaxxi) — copy them to
> `custom_integrations/energiaxxi/` in a brands PR so the icon/logo appear in HA and HACS.

### Quick summary

- Domain: `energiaxxi`
- Purpose: query hourly consumption and contract-related data linked to an EnergiaXXI account and expose them as
  long-term statistics (energy and PVPC cost) plus live PVPC price sensors in Home Assistant.
- Integration: uses a `config_flow` (integration configuration UI) and the `curl-cffi` library to communicate with the
  web API.

### Manual installation

1. Copy the `custom_components/energiaxxi` folder into your Home Assistant `custom_components` directory (usually
   `/config/custom_components/energiaxxi`).
2. Restart Home Assistant.
3. Go to Settings -> Devices & Services -> Add Integration -> Search for "Energiaxxi" and complete the configuration
   flow (username/password).

### What it exposes

- **Hourly energy statistics** per contract (`energiaxxi:energiaxxi_<contract>_energy`, kWh). These are
  external statistics rather than live sensors, because EnergiaXXI reports the data about a week behind.
- **Hourly cost statistics** for **PVPC** contracts (`energiaxxi:energiaxxi_<contract>_cost`), computed from
  the official PVPC hourly prices published by [REE (Red Eléctrica de España)](https://www.ree.es/es/apidatos). This is an approximation of the PVPC energy term — it does not
  include the fixed power term or taxes.
- **PVPC price sensors** (live entities, under an *Energiaxxi PVPC* device), refreshed at the top of every
  hour:
  - `sensor.energiaxxi_pvpc_price` — current-hour price. Its `prices` attribute holds a ±24h window
    (ISO-datetime keyed), plus `current` and today's `min`/`max`/`average`.
  - `sensor.energiaxxi_pvpc_price_next_hour` — next hour's price.
  - `sensor.energiaxxi_pvpc_cheapest_hour` / `sensor.energiaxxi_pvpc_most_expensive_hour` — timestamp of
    today's cheapest / most expensive hour (price in the attributes).

### Adding it to the Energy dashboard

Go to **Settings → Dashboards → Energy → Electricity grid → Add consumption** and pick the
*Energiaxxi … Energy* statistic. For PVPC contracts, set **Cost tracking → Use a statistic that tracks total
costs** and choose the matching *Energiaxxi … Cost* statistic.

<p align="center">
  <img src="images/electricity_grid.png" alt="Energy dashboard grid configuration" width="380">
</p>

Once configured, the hourly consumption shows up in the Energy dashboard:

<p align="center">
  <img src="images/electricity_usage.png" alt="Hourly electricity usage" width="720">
</p>

### PVPC price card

The integration ships its own dashboard card and loads it automatically — no extra resource or HACS
frontend plugin needed. Add it from the card picker (*Energiaxxi PVPC*) or in YAML:

```yaml
type: custom:energiaxxi-pvpc-card
entity: sensor.energiaxxi_pvpc_price  # optional, this is the default
title: Precio PVPC                    # optional
hours_before: 6                       # past hours in the "upcoming" page (default 6)
hours_after: 18                       # future hours in the "upcoming" page, when published (default 18)
decimals: 3                           # default 3
```

It shows the current price with a cheap / normal / expensive badge and the next hour's price and change,
an hourly bar chart (coloured by price level, current hour marked with a dot, the average as a dashed line,
hover or tap a bar for details) and the best / worst hours, softly highlighted and labelled on their bars. Use the arrows (or swipe the chart) to
browse previous days — as many as the *Price history window* option keeps. The default page is the
rolling upcoming-hours view; once REE publishes tomorrow's prices (~20:30) one more page to its right
shows all of tomorrow. It follows the Home Assistant theme (light and dark).

The card reads past days through the `energiaxxi/prices` websocket command, so they are not stored as a
recorded state attribute.

### Options

After adding the integration, open its **Configure** dialog (Settings → Devices & Services → Energiaxxi →
Configure) to tune:

| Option | Default | Description |
|--------|---------|-------------|
| Consumption history window (days) | 25 | Days of consumption requested each update. Endesa only serves the current billing period, so large values may not return older data. |
| Price history window (days) | 7 | Days of PVPC prices fetched each update; also how many past days the dashboard card can show. |
| Consumption update interval (hours) | 12 | How often to poll Endesa (max 48). |
| Price update interval (hours) | 12 | How often to poll REE for prices (max 48). While tomorrow's prices are not published yet (REE releases them ~20:30), it retries every 30 minutes instead. |

Consumption and prices are fetched by two independent coordinators, so they poll on their own schedules —
prices keep updating even if the Endesa fetch fails.

### Main component files

- `custom_components/energiaxxi/api.py` — HTTP client that authenticates and fetches detailed consumption data.
- `custom_components/energiaxxi/prices.py` — client for the [REE REData API](https://www.ree.es/es/apidatos) (`apidatos.ree.es`, public, no token), PVPC indicator, peninsular system.
- `custom_components/energiaxxi/coordinator.py` — separate price and consumption `DataUpdateCoordinator`s that fetch data and import statistics.
- `custom_components/energiaxxi/statistics.py` — imports the energy and cost external statistics.
- `custom_components/energiaxxi/sensor.py` — the PVPC price sensors (current, next hour, cheapest/most expensive).
- `custom_components/energiaxxi/frontend/energiaxxi-pvpc-card.js` — the `custom:energiaxxi-pvpc-card` dashboard card, served and auto-loaded by the integration.
- `custom_components/energiaxxi/config_flow.py` — configuration and options flow for the Home Assistant UI.
- `custom_components/energiaxxi/common.py`, `const.py` — shared utilities and constants.
- `custom_components/energiaxxi/manifest.json` — integration metadata and dependencies.

### Services

- **`energiaxxi.clear_statistics`** — deletes all imported statistics (per-contract energy and cost, plus the
  national PVPC price) so they can be rebuilt from scratch. Run it from *Developer Tools → Actions* (search
  for "Energiaxxi: Clear statistics"); the next update repopulates the statistics.

### Important behavior

- The client uses basic authentication built from the user ID and a token (`tgt`) returned by the API.
- Consumption is fetched in **15-day batches** (large windows can fail in a single request). Consecutive
  batches share their boundary day and results are deduped by timestamp, so coverage is contiguous.
- Consumption data is reported roughly a week behind, so the most recent days are not available yet.
- If the API returns a response containing the word "incapsula" in an error body, the component raises `IncapsulaDetectedError` (web protection detected).
- If credentials are invalid, the component raises `InvalidCredentialsError`.
