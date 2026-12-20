/**
 * Energiaxxi PVPC card — hourly PVPC prices from sensor.energiaxxi_pvpc_price.
 * Served and auto-loaded by the energiaxxi integration; no dependencies.
 *
 * type: custom:energiaxxi-pvpc-card
 * entity: sensor.energiaxxi_pvpc_price   # optional
 * title: Precio PVPC                     # optional
 * decimals: 3
 * best_window: 3                         # cheapest run of N consecutive hours (0 = off)
 * tariff_periods: true                   # shade the 2.0TD peak / mid-peak periods
 *
 * Pages: one per day (00–23h). Past days come from the energiaxxi/prices websocket
 * command; today is the default page and tomorrow is added once it is published.
 */

const CARD_TYPE = "energiaxxi-pvpc-card";
const HOUR_MS = 3600 * 1000;
const SWIPE_PX = 50;

const DEFAULTS = {
  entity: "sensor.energiaxxi_pvpc_price",
  decimals: 3,
  best_window: 3,
  tariff_periods: true,
};

const STRINGS = {
  es: {
    title: "Precio PVPC",
    next: "Próxima hora",
    cheap: "Barato",
    normal: "Normal",
    expensive: "Caro",
    min: "Más barata",
    max: "Más cara",
    minTag: "Mín",
    maxTag: "Máx",
    avgToday: "Media hoy",
    avgDay: "Media",
    average: "media",
    today: "Hoy",
    yesterday: "Ayer",
    tomorrow: "Mañana",
    prev: "Día anterior",
    nextPage: "Día siguiente",
    noData: "Aún no hay precios disponibles",
    notFound: "Entidad no encontrada",
    chart: "Precio por hora",
    periods: { p1: "Punta", p2: "Llano", p3: "Valle" },
    labels: {
      entity: "Entidad",
      title: "Título",
      decimals: "Decimales",
      best_window: "Mejor franja (horas, 0 = no)",
      tariff_periods: "Franjas de peaje 2.0TD",
    },
  },
  en: {
    title: "PVPC price",
    next: "Next hour",
    cheap: "Cheap",
    normal: "Normal",
    expensive: "Expensive",
    min: "Cheapest",
    max: "Priciest",
    minTag: "Min",
    maxTag: "Max",
    avgToday: "Today's avg",
    avgDay: "Average",
    average: "avg",
    today: "Today",
    yesterday: "Yesterday",
    tomorrow: "Tomorrow",
    prev: "Previous day",
    nextPage: "Next day",
    noData: "No prices available yet",
    notFound: "Entity not found",
    chart: "Hourly price",
    periods: { p1: "Peak", p2: "Mid-peak", p3: "Off-peak" },
    labels: {
      entity: "Entity",
      title: "Title",
      decimals: "Decimals",
      best_window: "Best window (hours, 0 = off)",
      tariff_periods: "2.0TD tariff periods",
    },
  },
};

const LEVELS = ["cheap", "normal", "expensive"];

// 2.0TD access tariff periods (CNMC Circular 3/2020), peninsula and Balearics:
// weekends and fixed-date national holidays are off-peak (P3) all day.
const HOLIDAYS = ["01-01", "01-06", "05-01", "08-15", "10-12", "11-01", "12-06", "12-08", "12-25"];
const tariffPeriod = (date, hour) => {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6 || HOLIDAYS.includes(date.slice(5)) || hour < 8) return "p3";
  return (hour >= 10 && hour < 14) || (hour >= 18 && hour < 22) ? "p1" : "p2";
};

// mdi:chevron-left / mdi:chevron-right
const CHEVRON_LEFT = "M15.41,16.58L10.83,12L15.41,7.41L14,6L8,12L14,18L15.41,16.58Z";
const CHEVRON_RIGHT = "M8.59,16.58L13.17,12L8.59,7.41L10,6L16,12L10,18L8.59,16.58Z";

const STYLE = `
  :host {
    --pvpc-cheap: var(--success-color, #43a047);
    --pvpc-normal: var(--warning-color, #ffa600);
    --pvpc-expensive: var(--error-color, #db4437);
    --pvpc-muted: var(--secondary-text-color, #727272);
    --pvpc-bg: var(--ha-card-background, var(--card-background-color, #fff));
  }
  ha-card { padding: 16px; overflow: hidden; }
  .lvl-cheap { --lvl: var(--pvpc-cheap); }
  .lvl-normal { --lvl: var(--pvpc-normal); }
  .lvl-expensive { --lvl: var(--pvpc-expensive); }

  .header {
    display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
    cursor: pointer; border-radius: 12px; outline: none;
  }
  .header:focus-visible { box-shadow: 0 0 0 2px var(--primary-color); }
  .title {
    display: flex; align-items: center; gap: 6px;
    font-size: 14px; font-weight: 500; color: var(--pvpc-muted);
  }
  .title ha-icon { --mdc-icon-size: 18px; color: var(--lvl, var(--pvpc-muted)); }
  .price {
    margin-top: 4px; font-size: 34px; font-weight: 600; line-height: 1.1;
    letter-spacing: -0.5px; color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }
  .price .unit { font-size: 14px; font-weight: 400; color: var(--pvpc-muted); letter-spacing: 0; margin-left: 2px; }
  /* badge on the title row, next-hour value at the bottom on the price's baseline */
  .side {
    flex: none; align-self: stretch;
    display: flex; flex-direction: column; align-items: flex-end; justify-content: space-between; gap: 8px;
  }
  .next {
    padding-bottom: 4px; font-size: 15px; white-space: nowrap;
    color: var(--pvpc-muted); font-variant-numeric: tabular-nums;
  }
  .next strong { color: var(--primary-text-color); font-weight: 600; }
  .delta { font-weight: 600; margin-left: 4px; white-space: nowrap; }
  .delta.up { color: var(--pvpc-expensive); }
  .delta.down { color: var(--pvpc-cheap); }
  .badge {
    flex: none; padding: 4px 12px; border-radius: 999px;
    font-size: 12px; font-weight: 600; letter-spacing: 0.2px;
    color: var(--lvl);
    background: color-mix(in srgb, var(--lvl) 16%, transparent);
  }

  .nav { display: flex; align-items: center; gap: 4px; margin-top: 14px; }
  .nav .label {
    flex: 1; min-width: 0; font-size: 14px; font-weight: 600; color: var(--primary-text-color);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .nav .label small { font-weight: 400; color: var(--pvpc-muted); margin-left: 6px; }
  .nav button {
    display: inline-flex; align-items: center; justify-content: center; gap: 4px;
    height: 32px; min-width: 32px; padding: 0 6px; border: none; border-radius: 999px;
    background: transparent; color: var(--primary-text-color); cursor: pointer;
    font: inherit; font-size: 12px; font-weight: 600;
    transition: background 0.15s, opacity 0.15s;
  }
  .nav button svg { width: 22px; height: 22px; fill: currentColor; }
  .nav button:hover:not(:disabled) { background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
  .nav button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
  .nav button:disabled { opacity: 0.25; cursor: default; }
  .nav button.today {
    padding: 0 12px; color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 12%, transparent);
  }
  .dots { display: flex; justify-content: center; gap: 5px; margin-top: 10px; }
  .dots span {
    width: 5px; height: 5px; border-radius: 50%;
    background: var(--pvpc-muted); opacity: 0.3; transition: width 0.2s, opacity 0.2s;
  }
  .dots span.on { width: 14px; border-radius: 3px; opacity: 0.9; background: var(--primary-text-color); }

  .chart { position: relative; margin-top: 8px; }
  .plot { position: relative; height: 140px; margin-top: 18px; touch-action: pan-y; user-select: none; }
  .bars { position: absolute; inset: 0; display: flex; align-items: flex-end; gap: 2px; }
  .anim .bar { animation: grow 0.45s cubic-bezier(.2,.8,.2,1) both; }
  @keyframes grow { from { transform: scaleY(0); } to { transform: scaleY(1); } }
  .col { position: relative; flex: 1; min-width: 0; height: 100%; display: flex; align-items: flex-end; }
  .bar {
    width: 100%; min-height: 3px; border-radius: 4px 4px 1px 1px;
    background: var(--lvl); transform-origin: bottom;
    transition: opacity 0.2s, filter 0.2s;
  }
  .bar.past { opacity: 0.28; }
  .bar.mark {
    opacity: 1;
    filter: saturate(1.15) brightness(1.08);
    box-shadow: 0 0 12px 1px color-mix(in srgb, var(--lvl) 55%, transparent);
  }
  .bar.hover { filter: brightness(1.15) saturate(1.1); opacity: 1; }
  .tag {
    position: absolute; left: 50%; transform: translateX(-50%); margin-bottom: 3px; z-index: 1;
    font-size: 10px; font-weight: 600; line-height: 12px; white-space: nowrap;
    color: var(--lvl); pointer-events: none;
  }
  .tag.start { left: 0; transform: none; }
  .tag.end { left: auto; right: 0; transform: none; }
  .band {
    position: absolute; top: 0; bottom: 0; pointer-events: none;
    background: color-mix(in srgb, var(--primary-text-color) var(--band, 0%), transparent);
  }
  .band.p1 { --band: 9%; }
  .band.p2 { --band: 4.5%; }
  .band span {
    position: absolute; top: -15px; left: 4px; right: 0; overflow: hidden; white-space: nowrap;
    font-size: 10px; line-height: 12px; color: var(--pvpc-muted);
  }
  .win {
    position: absolute; bottom: -7px; height: 3px; border-radius: 2px; pointer-events: none;
    background: var(--primary-color);
  }
  .avg {
    position: absolute; left: 0; right: 0; height: 0; pointer-events: none;
    border-top: 1px dashed var(--pvpc-muted); opacity: 0.7;
  }
  .avg span {
    position: absolute; right: 0; bottom: 2px; padding: 0 4px; border-radius: 4px;
    font-size: 10px; color: var(--pvpc-muted); background: var(--pvpc-bg);
  }
  .axis { display: flex; gap: 2px; margin-top: 10px; height: 14px; }
  .axis span {
    flex: 1; min-width: 0; overflow: visible; white-space: nowrap; text-align: center;
    font-size: 10px; color: var(--pvpc-muted); font-variant-numeric: tabular-nums;
  }

  .tip {
    position: absolute; top: -18px; transform: translateX(-50%);
    padding: 6px 10px; border-radius: 8px; pointer-events: none; white-space: nowrap;
    font-size: 12px; line-height: 1.35; text-align: center;
    color: var(--primary-text-color); background: var(--pvpc-bg);
    box-shadow: 0 4px 14px rgba(0,0,0,.18), 0 0 0 1px var(--divider-color, rgba(127,127,127,.2));
    opacity: 0; transition: opacity 0.12s; z-index: 2;
  }
  .tip.show { opacity: 1; }
  .tip .when { color: var(--pvpc-muted); font-size: 11px; }
  .tip .val { font-weight: 600; font-variant-numeric: tabular-nums; }
  .tip .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--lvl); margin-right: 5px; }

  .chips { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 16px; }
  .chip {
    display: flex; flex-direction: column; justify-content: flex-start;
    padding: 8px 10px; border-radius: 12px; min-width: 0; border: none; text-align: left;
    font: inherit; color: inherit;
    background: var(--secondary-background-color, rgba(127,127,127,.08));
  }
  button.chip { cursor: pointer; transition: background 0.15s; }
  button.chip:hover { background: color-mix(in srgb, var(--lvl) 12%, var(--secondary-background-color, transparent)); }
  button.chip:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
  .chip .k { font-size: 11px; color: var(--pvpc-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .chip .v {
    margin-top: 2px; font-size: 15px; font-weight: 600; color: var(--primary-text-color);
    font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .chip .v::before {
    content: ""; display: inline-block; width: 8px; height: 8px; border-radius: 50%;
    margin-right: 6px; vertical-align: 1px; background: var(--lvl, var(--pvpc-muted));
  }
  .chip .t {
    font-size: 11px; color: var(--pvpc-muted); font-variant-numeric: tabular-nums;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }

  .empty { padding: 24px 8px; text-align: center; color: var(--pvpc-muted); font-size: 14px; }
  .empty ha-icon { display: block; margin: 0 auto 8px; --mdc-icon-size: 32px; opacity: 0.6; }

  @media (prefers-reduced-motion: reduce) {
    .anim .bar { animation: none; }
  }
`;

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** "YYYY-MM-DD" shifted by `days`, computed in UTC so the browser tz is irrelevant. */
const shiftDate = (date, days) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + days * 24 * HOUR_MS).toISOString().slice(0, 10);

const pad2 = (h) => String(h % 24).padStart(2, "0");

class EnergiaxxiPvpcCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._page = null; // null = today, so the card follows the date change at midnight
    this._wsPrices = null;
    this._rows = [];
    this._tipTimer = null;
  }

  static getStubConfig() {
    return { entity: DEFAULTS.entity };
  }

  static getConfigForm() {
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: { domain: "sensor", integration: "energiaxxi" } } },
        { name: "title", selector: { text: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "decimals", selector: { number: { min: 1, max: 5, mode: "box" } } },
            { name: "best_window", selector: { number: { min: 0, max: 12, mode: "box" } } },
          ],
        },
        { name: "tariff_periods", selector: { boolean: {} } },
      ],
      computeLabel: (schema) => STRINGS[EnergiaxxiPvpcCard._lang].labels[schema.name],
    };
  }

  static _lang = "en";

  setConfig(config) {
    this._config = { ...DEFAULTS, ...config };
    this._dirty = true; // re-render with the new config
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) {
    this._hass = hass;
    const lang = String(hass.locale?.language || hass.language || "en").startsWith("es") ? "es" : "en";
    EnergiaxxiPvpcCard._lang = lang;
    const stateObj = hass.states[this._config.entity];
    if (!this._dirty && stateObj === this._stateObj && lang === this._lang) return;
    const updated = stateObj?.last_updated !== this._stateObj?.last_updated;
    this._dirty = false;
    this._stateObj = stateObj;
    this._lang = lang;
    this._render();
    // The sensor is rewritten hourly and after each price fetch: refresh past days too.
    if (stateObj && updated) this._fetchPrices();
  }

  getCardSize() {
    return 6;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }

  get _t() {
    return STRINGS[this._lang];
  }

  async _fetchPrices() {
    try {
      const res = await this._hass.callWS({ type: "energiaxxi/prices" });
      this._wsPrices = res?.prices || null;
    } catch (err) {
      // Older integration without the command: the ±24h attribute still works.
      this._wsPrices = null;
    }
    this._render();
  }

  _fmt(value) {
    const d = Number(this._config.decimals);
    return new Intl.NumberFormat(this._lang, { minimumFractionDigits: d, maximumFractionDigits: d }).format(value);
  }

  _unit() {
    return String(this._stateObj.attributes.unit_of_measurement || "€/kWh").replace("EUR", "€");
  }

  /** Every known hour, sorted: [{iso, t, p, date, hour, past, now}]. */
  _allRows(curT) {
    // Keys are the integration's local (Europe/Madrid) ISO datetimes; their date and
    // hour are read straight from the string so the browser's time zone does not matter.
    const merged = { ...(this._wsPrices || {}), ...(this._stateObj.attributes.prices || {}) };
    return Object.entries(merged)
      .map(([iso, p]) => ({ iso, t: Date.parse(iso), p: Number(p) }))
      .filter((r) => Number.isFinite(r.t) && Number.isFinite(r.p))
      .sort((a, b) => a.t - b.t)
      .map((r) => ({
        ...r,
        date: r.iso.slice(0, 10),
        hour: Number(r.iso.slice(11, 13)),
        past: r.t < curT,
        now: r.t === curT,
      }));
  }

  _dayLabel(date, today) {
    if (date === today) return this._t.today;
    if (date === shiftDate(today, 1)) return this._t.tomorrow;
    if (date === shiftDate(today, -1)) return this._t.yesterday;
    return new Intl.DateTimeFormat(this._lang, { weekday: "short", timeZone: "UTC" }).format(
      new Date(`${date}T12:00:00Z`)
    );
  }

  _longDate(date) {
    return new Intl.DateTimeFormat(this._lang, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
      new Date(`${date}T12:00:00Z`)
    );
  }

  _range(r) {
    return `${pad2(r.hour)}:00–${pad2(r.hour + 1)}:00`;
  }

  _go(page, animate = true) {
    if (page === this._day) return;
    this._page = page === this._today ? null : page;
    this._animate = animate;
    this._render();
  }

  _render() {
    if (!this._config) return;
    const t = this._t;
    const title = escapeHtml(this._config.title || t.title);

    if (!this._stateObj) {
      this._shell(`<div class="empty"><ha-icon icon="mdi:alert-circle-outline"></ha-icon>${t.notFound}: ${escapeHtml(this._config.entity)}</div>`);
      return;
    }

    const attrs = this._stateObj.attributes;
    const curT = Date.parse(attrs.current) || Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
    const all = this._allRows(curT);
    const today = attrs.current ? String(attrs.current).slice(0, 10) : all.find((r) => r.now)?.date;
    const todayRows = all.filter((r) => r.date === today);

    if (!todayRows.length) {
      this._shell(`
        <div class="header" role="button" tabindex="0">
          <div class="title"><ha-icon icon="mdi:flash"></ha-icon>${title}</div>
        </div>
        <div class="empty"><ha-icon icon="mdi:timer-sand"></ha-icon>${t.noData}</div>`);
      this._bindHeader();
      return;
    }

    // Pages: every day up to today, then tomorrow once REE has published it.
    const tomorrow = shiftDate(today, 1);
    const pages = [...new Set(all.map((r) => r.date))].filter((d) => d <= tomorrow);
    if (!pages.includes(this._page)) this._page = null;
    const day = this._page ?? today;
    this._pages = pages;
    this._day = day;
    this._today = today;
    const pageIdx = pages.indexOf(day);
    const isToday = day === today;
    const rows = isToday ? todayRows : all.filter((r) => r.date === day);
    this._rows = rows;

    // Colour levels split the day's prices in thirds; the header badge always
    // uses today's prices so it doesn't change while browsing days.
    const levelFn = (list) => {
      const ps = list.map((r) => r.p);
      const lo = Math.min(...ps);
      const hi = Math.max(...ps);
      return (p) => LEVELS[Math.min(2, Math.floor(((p - lo) / (hi - lo || 1)) * 3))];
    };
    const level = levelFn(rows);
    for (const r of rows) r.level = level(r.p);

    const state = Number(this._stateObj.state);
    const current = Number.isFinite(state) ? state : all.find((r) => r.now)?.p;
    const curLevel = current !== undefined ? levelFn(todayRows)(current) : "normal";
    const nextRow = all.find((r) => r.t === curT + HOUR_MS);
    const unit = this._unit();

    let nextHtml = "";
    if (nextRow) {
      let delta = "";
      if (current) {
        const pct = Math.round(((nextRow.p - current) / current) * 100);
        if (pct !== 0) delta = `<span class="delta ${pct > 0 ? "up" : "down"}">${pct > 0 ? "▲" : "▼"} ${Math.abs(pct)}%</span>`;
      }
      const label = `${t.next}: ${this._fmt(nextRow.p)} ${unit}`;
      nextHtml = `<div class="next" title="${label}" aria-label="${label}"><strong>${this._fmt(nextRow.p)}</strong>${delta}</div>`;
    }

    const low = rows.reduce((a, b) => (b.p < a.p ? b : a));
    const high = rows.reduce((a, b) => (b.p > a.p ? b : a));
    const avg = isToday && Number.isFinite(Number(attrs.average))
      ? Number(attrs.average)
      : rows.reduce((a, r) => a + r.p, 0) / rows.length;

    const hi = high.p;
    const scale = hi * 1.15 || 1; // headroom for the min/max tags
    const n = rows.length;

    const bars = rows
      .map((r, i) => {
        const marked = r === low ? t.minTag : r === high ? t.maxTag : "";
        const cls = ["bar", `lvl-${r.level}`, isToday && r.past && "past", marked && "mark"]
          .filter(Boolean).join(" ");
        const height = ((r.p / scale) * 100).toFixed(2);
        const edge = i < 2 ? " start" : i > n - 3 ? " end" : "";
        const tag = marked
          ? `<span class="tag lvl-${r.level}${edge}" style="bottom:${height}%">${marked}</span>`
          : "";
        return `<div class="col"><div class="${cls}" style="height:${height}%"></div>${tag}</div>`;
      })
      .join("");

    const axis = rows
      .map((r) => `<span>${r.hour % 3 === 0 ? pad2(r.hour) : ""}</span>`)
      .join("");
    const pos = (i) => ((i / n) * 100).toFixed(3);
    let bands = "";
    if (this._config.tariff_periods) {
      for (let i = 0; i < n; ) {
        const period = tariffPeriod(day, rows[i].hour);
        let j = i;
        while (j < n && tariffPeriod(day, rows[j].hour) === period) j++;
        const label = j - i >= 4 ? `<span>${t.periods[period]}</span>` : "";
        bands += `<div class="band ${period}" style="left:${pos(i)}%;width:${pos(j - i)}%">${label}</div>`;
        i = j;
      }
    }

    // Cheapest run of N consecutive hours of the day.
    const size = Math.floor(Number(this._config.best_window));
    let best;
    if (size > 0 && size < n) {
      const runs = [];
      for (let i = 0; i + size <= n; i++) {
        const slice = rows.slice(i, i + size);
        runs.push({ i, avg: slice.reduce((a, r) => a + r.p, 0) / size });
      }
      best = runs.reduce((a, b) => (b.avg < a.avg ? b : a));
    }
    const winBar = best
      ? `<div class="win" style="left:${pos(best.i)}%;width:${pos(size)}%"></div>`
      : "";

    const avgLine = Number.isFinite(avg) && avg > 0
      ? `<div class="avg" style="bottom:${((avg / scale) * 100).toFixed(2)}%"><span>${t.average} ${this._fmt(avg)}</span></div>`
      : "";

    const chip = (label, row) => `<button class="chip lvl-${row.level}" data-index="${rows.indexOf(row)}">
           <div class="k">${label}</div>
           <div class="v">${this._fmt(row.p)}</div>
           <div class="t">${pad2(row.hour)}:00 H</div>
         </button>`;
    const avgChip = Number.isFinite(avg)
      ? `<div class="chip"><div class="k">${isToday ? t.avgToday : t.avgDay}</div><div class="v">${this._fmt(avg)}</div><div class="t">${unit}</div></div>`
      : "";

    // "Hoy 12 dic" / "Ayer 11 dic" / "Mañana 13 dic"; older days just "Lun, 7 dic"
    const named = day >= shiftDate(today, -1);
    const longDate = this._longDate(day);
    const pageLabel = named
      ? `${escapeHtml(this._dayLabel(day, today))}<small>${escapeHtml(longDate)}</small>`
      : escapeHtml(longDate.charAt(0).toUpperCase() + longDate.slice(1));
    const dots = pages.length > 1
      ? `<div class="dots" aria-hidden="true">${pages.map((_, i) => `<span class="${i === pageIdx ? "on" : ""}"></span>`).join("")}</div>`
      : "";
    const svg = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"></path></svg>`;

    const summary = `${t.chart}: ${rows.length}h, ${this._fmt(low.p)}–${this._fmt(hi)} ${unit}`;

    this._shell(`
      <div class="header lvl-${curLevel}" role="button" tabindex="0">
        <div>
          <div class="title"><ha-icon icon="mdi:flash"></ha-icon>${title}</div>
          <div class="price">${current !== undefined ? this._fmt(current) : "—"}<span class="unit">${unit}</span></div>
        </div>
        <div class="side">
          <div class="badge">${t[curLevel]}</div>
          ${nextHtml}
        </div>
      </div>
      <div class="nav">
        <div class="label" aria-live="polite">${pageLabel}</div>
        ${day < today ? `<button class="today" data-go="${today}">${t.today}</button>` : ""}
        <button data-go="${pages[pageIdx - 1] ?? ""}" aria-label="${t.prev}" ${pageIdx > 0 ? "" : "disabled"}>${svg(CHEVRON_LEFT)}</button>
        <button data-go="${pages[pageIdx + 1] ?? ""}" aria-label="${t.nextPage}" ${pageIdx < pages.length - 1 ? "" : "disabled"}>${svg(CHEVRON_RIGHT)}</button>
      </div>
      <div class="chart${this._animate ? " anim" : ""}">
        <div class="plot" role="img" aria-label="${escapeHtml(summary)}">
          ${bands}
          <div class="bars">${bars}</div>
          ${winBar}
          ${avgLine}
          <div class="tip" aria-live="polite"></div>
        </div>
        <div class="axis" aria-hidden="true">${axis}</div>
      </div>
      <div class="chips">
        ${chip(t.min, low)}
        ${chip(t.max, high)}
        ${avgChip}
      </div>
      ${dots}`);
    this._animate = false;

    this._bindHeader();
    this._bindNav();
    this._bindPlot();
  }

  _shell(body) {
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><ha-card>${body}</ha-card>`;
  }

  _bindHeader() {
    const header = this.shadowRoot.querySelector(".header");
    if (!header) return;
    const open = () =>
      this.dispatchEvent(
        new CustomEvent("hass-more-info", { detail: { entityId: this._config.entity }, bubbles: true, composed: true })
      );
    header.addEventListener("click", open);
    header.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
  }

  _bindNav() {
    this.shadowRoot.querySelectorAll(".nav button").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (btn.dataset.go) this._go(btn.dataset.go);
        // keep keyboard focus on the arrow that was pressed
        const label = btn.getAttribute("aria-label");
        if (label) this.shadowRoot.querySelector(`.nav button[aria-label="${label}"]:not(:disabled)`)?.focus();
      })
    );
    this.shadowRoot.querySelectorAll("button.chip").forEach((chip) =>
      chip.addEventListener("click", () => this._showTipAt(Number(chip.dataset.index), false))
    );
  }

  _bindPlot() {
    const plot = this.shadowRoot.querySelector(".plot");
    if (!plot) return;
    plot.addEventListener("pointermove", (e) => {
      if (this._swipeX === undefined) this._showTip(e);
    });
    plot.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse") this._swipeX = e.clientX;
      this._showTip(e);
    });
    plot.addEventListener("pointerup", (e) => {
      const start = this._swipeX;
      this._swipeX = undefined;
      if (start === undefined) return;
      const dx = e.clientX - start;
      if (Math.abs(dx) < SWIPE_PX) return;
      const idx = this._pages.indexOf(this._day) + (dx < 0 ? 1 : -1);
      if (idx >= 0 && idx < this._pages.length) this._go(this._pages[idx]);
    });
    plot.addEventListener("pointercancel", () => (this._swipeX = undefined));
    plot.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") this._hideTip();
    });
  }

  _showTip(e) {
    const rect = this.shadowRoot.querySelector(".plot").getBoundingClientRect();
    const n = this._rows.length;
    const i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - rect.left) / rect.width) * n)));
    this._showTipAt(i, e.pointerType === "mouse");
  }

  _showTipAt(i, sticky) {
    const plot = this.shadowRoot.querySelector(".plot");
    const tip = this.shadowRoot.querySelector(".tip");
    const r = this._rows[i];
    if (!plot || !tip || !r) return;
    const width = plot.getBoundingClientRect().width;
    const n = this._rows.length;

    this.shadowRoot.querySelectorAll(".bar").forEach((b, j) => b.classList.toggle("hover", j === i));
    tip.className = `tip show lvl-${r.level}`;
    const period = this._config.tariff_periods ? ` · ${this._t.periods[tariffPeriod(r.date, r.hour)]}` : "";
    tip.innerHTML = `<div class="when">${escapeHtml(this._dayLabel(r.date, this._today))} · ${this._range(r)}${period}</div>
      <div class="val"><span class="dot"></span>${this._fmt(r.p)} ${this._unit()}</div>`;
    // keep the tooltip inside the card
    const half = tip.offsetWidth / 2;
    const x = ((i + 0.5) / n) * width;
    tip.style.left = `${Math.max(half, Math.min(width - half, x))}px`;

    clearTimeout(this._tipTimer);
    if (!sticky) this._tipTimer = setTimeout(() => this._hideTip(), 2500);
  }

  _hideTip() {
    this.shadowRoot.querySelector(".tip")?.classList.remove("show");
    this.shadowRoot.querySelectorAll(".bar.hover").forEach((b) => b.classList.remove("hover"));
  }
}

if (!customElements.get(CARD_TYPE)) {
  customElements.define(CARD_TYPE, EnergiaxxiPvpcCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: CARD_TYPE,
    name: "Energiaxxi PVPC",
    description: "Hourly PVPC electricity prices with day navigation and the best/worst hours highlighted.",
    preview: true,
    documentationURL: "https://github.com/ToniCifre/energiaxxi",
  });
}
