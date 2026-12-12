/**
 * Energiaxxi PVPC card — hourly PVPC prices from sensor.energiaxxi_pvpc_price.
 * Served and auto-loaded by the energiaxxi integration; no dependencies.
 *
 * type: custom:energiaxxi-pvpc-card
 * entity: sensor.energiaxxi_pvpc_price   # optional
 * title: Precio PVPC                     # optional
 * hours_before: 6                        # past hours in the "upcoming" page
 * hours_after: 18                        # future hours in the "upcoming" page (if published)
 * decimals: 3
 *
 * Pages: one per past day (00–23h, from the energiaxxi/prices websocket command),
 * then today, the rolling "upcoming" window around the current hour (default page),
 * and tomorrow once it is published.
 */

const CARD_TYPE = "energiaxxi-pvpc-card";
const HOUR_MS = 3600 * 1000;
const NOW_PAGE = "now";
const SWIPE_PX = 50;

const DEFAULTS = {
  entity: "sensor.energiaxxi_pvpc_price",
  hours_before: 6,
  hours_after: 18,
  decimals: 3,
};

const STRINGS = {
  es: {
    title: "Precio PVPC",
    next: "Próxima hora",
    cheap: "Barato",
    normal: "Normal",
    expensive: "Caro",
    best: "Mejor hora",
    worst: "Peor hora",
    bestTag: "Mejor",
    worstTag: "Peor",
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
    upcoming: "Próximas horas",
    backToNow: "Ahora",
    prev: "Día anterior",
    nextPage: "Día siguiente",
    noData: "Aún no hay precios disponibles",
    notFound: "Entidad no encontrada",
    chart: "Precio por hora",
    labels: {
      entity: "Entidad",
      title: "Título",
      hours_before: "Horas pasadas",
      hours_after: "Horas futuras",
      decimals: "Decimales",
    },
  },
  en: {
    title: "PVPC price",
    next: "Next hour",
    cheap: "Cheap",
    normal: "Normal",
    expensive: "Expensive",
    best: "Best hour",
    worst: "Worst hour",
    bestTag: "Best",
    worstTag: "Worst",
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
    upcoming: "Upcoming hours",
    backToNow: "Now",
    prev: "Previous day",
    nextPage: "Next day",
    noData: "No prices available yet",
    notFound: "Entity not found",
    chart: "Hourly price",
    labels: {
      entity: "Entity",
      title: "Title",
      hours_before: "Past hours",
      hours_after: "Future hours",
      decimals: "Decimals",
    },
  },
};

const LEVELS = ["cheap", "normal", "expensive"];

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
  .nav button.now {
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
  .nowdot {
    position: absolute; left: 50%; bottom: -6px; transform: translateX(-50%);
    width: 4px; height: 4px; border-radius: 50%; background: var(--primary-text-color);
  }
  .bar.hover { filter: brightness(1.15) saturate(1.1); opacity: 1; }
  .tag {
    position: absolute; left: 50%; transform: translateX(-50%); margin-bottom: 3px; z-index: 1;
    font-size: 10px; font-weight: 600; line-height: 12px; white-space: nowrap;
    color: var(--lvl); pointer-events: none;
  }
  .tag.start { left: 0; transform: none; }
  .tag.end { left: auto; right: 0; transform: none; }
  .avg {
    position: absolute; left: 0; right: 0; height: 0; pointer-events: none;
    border-top: 1px dashed var(--pvpc-muted); opacity: 0.7;
  }
  .avg span {
    position: absolute; right: 0; bottom: 2px; padding: 0 4px; border-radius: 4px;
    font-size: 10px; color: var(--pvpc-muted); background: var(--pvpc-bg);
  }
  .midnight {
    position: absolute; top: -18px; bottom: 0; width: 0; pointer-events: none;
    border-left: 1px solid var(--divider-color, rgba(127,127,127,.3));
  }
  .midnight span {
    position: absolute; top: 0; left: 5px; white-space: nowrap;
    font-size: 11px; font-weight: 600; color: var(--primary-text-color);
  }
  .midnight.end span { left: auto; right: 5px; }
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
    this._page = NOW_PAGE;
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
            { name: "hours_before", selector: { number: { min: 0, max: 24, mode: "box" } } },
            { name: "hours_after", selector: { number: { min: 1, max: 24, mode: "box" } } },
          ],
        },
        { name: "decimals", selector: { number: { min: 1, max: 5, mode: "box" } } },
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

  _windowRows(all, curT) {
    const from = curT - Number(this._config.hours_before) * HOUR_MS;
    const to = curT + Number(this._config.hours_after) * HOUR_MS;
    return all.filter((r) => r.t >= from && r.t <= to);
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
    if (page === this._page) return;
    this._page = page;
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
    const windowRows = this._windowRows(all, curT);

    if (!windowRows.length) {
      this._shell(`
        <div class="header" role="button" tabindex="0">
          <div class="title"><ha-icon icon="mdi:flash"></ha-icon>${title}</div>
        </div>
        <div class="empty"><ha-icon icon="mdi:timer-sand"></ha-icon>${t.noData}</div>`);
      this._bindHeader();
      return;
    }

    // Pages: every day up to today (full 00–23h), then the rolling window, then
    // tomorrow once REE has published it and the window doesn't already show all of it.
    const pages = [...new Set(all.map((r) => r.date))].filter((d) => d <= today);
    pages.push(NOW_PAGE);
    const tomorrow = shiftDate(today, 1);
    const windowEnd = windowRows[windowRows.length - 1].t;
    if (all.some((r) => r.date === tomorrow && r.t > windowEnd)) pages.push(tomorrow);
    if (!pages.includes(this._page)) this._page = NOW_PAGE;
    this._pages = pages;
    const pageIdx = pages.indexOf(this._page);
    const isNow = this._page === NOW_PAGE;
    const rows = isNow ? windowRows : all.filter((r) => r.date === this._page);
    this._rows = rows;
    this._today = today;

    // Colour levels split the visible prices in thirds; the header badge always
    // uses the "upcoming" window so it doesn't change while browsing days.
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
    const curLevel = current !== undefined ? levelFn(windowRows)(current) : "normal";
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

    // Highlighted hours: best/worst still ahead in the rolling window, min/max of a day page.
    const pool = isNow ? rows.filter((r) => r.t >= curT) : rows;
    const low = pool.length ? pool.reduce((a, b) => (b.p < a.p ? b : a)) : undefined;
    const high = pool.length ? pool.reduce((a, b) => (b.p > a.p ? b : a)) : undefined;
    const lowTag = isNow ? t.bestTag : t.minTag;
    const highTag = isNow ? t.worstTag : t.maxTag;

    const dayPrices = all.filter((r) => r.date === (isNow ? today : this._page)).map((r) => r.p);
    const avg = isNow && Number.isFinite(Number(attrs.average))
      ? Number(attrs.average)
      : dayPrices.length ? dayPrices.reduce((a, b) => a + b, 0) / dayPrices.length : NaN;

    const hi = Math.max(...rows.map((r) => r.p));
    const scale = hi * 1.15 || 1; // headroom for the best/worst tags
    const dimPast = isNow || this._page === today;
    const n = rows.length;

    const bars = rows
      .map((r, i) => {
        const marked = r === low ? lowTag : r === high ? highTag : "";
        const cls = ["bar", `lvl-${r.level}`, dimPast && r.past && "past", marked && "mark"]
          .filter(Boolean).join(" ");
        const height = ((r.p / scale) * 100).toFixed(2);
        const edge = i < 2 ? " start" : i > n - 3 ? " end" : "";
        const tag = marked
          ? `<span class="tag lvl-${r.level}${edge}" style="bottom:${height}%">${marked}</span>`
          : "";
        const dot = r.now ? `<span class="nowdot"></span>` : "";
        return `<div class="col"><div class="${cls}" style="height:${height}%"></div>${tag}${dot}</div>`;
      })
      .join("");

    const axis = rows
      .map((r) => `<span>${r.hour % 3 === 0 ? pad2(r.hour) : ""}</span>`)
      .join("");
    const midnights = rows
      .map((r, i) =>
        i > 0 && r.date !== rows[i - 1].date
          ? `<div class="midnight${i / n > 0.8 ? " end" : ""}" style="left:${((i / n) * 100).toFixed(3)}%"><span>${escapeHtml(this._dayLabel(r.date, today))}</span></div>`
          : ""
      )
      .join("");
    const avgLine = Number.isFinite(avg) && avg > 0
      ? `<div class="avg" style="bottom:${((avg / scale) * 100).toFixed(2)}%"><span>${t.average} ${this._fmt(avg)}</span></div>`
      : "";

    const chip = (label, row) => row
      ? `<button class="chip lvl-${row.level}" data-index="${rows.indexOf(row)}">
           <div class="k">${label}</div>
           <div class="v">${this._fmt(row.p)}</div>
           <div class="t">${pad2(row.hour)}${isNow ? ` · ${escapeHtml(this._dayLabel(row.date, today))}` : ""}</div>
         </button>`
      : "";
    const avgChip = Number.isFinite(avg)
      ? `<div class="chip"><div class="k">${isNow ? t.avgToday : t.avgDay}</div><div class="v">${this._fmt(avg)}</div><div class="t">${unit}</div></div>`
      : "";

    // "Hoy 12 dic" / "Ayer 11 dic"; older days just "Lun, 7 dic"
    const named = !isNow && this._page >= shiftDate(today, -1);
    const longDate = isNow ? "" : this._longDate(this._page);
    const pageLabel = isNow
      ? t.upcoming
      : named
        ? `${escapeHtml(this._dayLabel(this._page, today))}<small>${escapeHtml(longDate)}</small>`
        : escapeHtml(longDate.charAt(0).toUpperCase() + longDate.slice(1));
    const dots = pages.length > 1
      ? `<div class="dots" aria-hidden="true">${pages.map((_, i) => `<span class="${i === pageIdx ? "on" : ""}"></span>`).join("")}</div>`
      : "";
    const svg = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"></path></svg>`;

    const summary = `${t.chart}: ${rows.length}h, ${this._fmt(Math.min(...rows.map((r) => r.p)))}–${this._fmt(hi)} ${unit}`;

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
        ${isNow ? "" : `<button class="now" data-go="${NOW_PAGE}">${t.backToNow}</button>`}
        <button data-go="${pages[pageIdx - 1] ?? ""}" aria-label="${t.prev}" ${pageIdx > 0 ? "" : "disabled"}>${svg(CHEVRON_LEFT)}</button>
        <button data-go="${pages[pageIdx + 1] ?? ""}" aria-label="${t.nextPage}" ${pageIdx < pages.length - 1 ? "" : "disabled"}>${svg(CHEVRON_RIGHT)}</button>
      </div>
      <div class="chart${this._animate ? " anim" : ""}">
        <div class="plot" role="img" aria-label="${escapeHtml(summary)}">
          <div class="bars">${bars}</div>
          ${midnights}
          ${avgLine}
          <div class="tip" aria-live="polite"></div>
        </div>
        <div class="axis" aria-hidden="true">${axis}</div>
      </div>
      <div class="chips">
        ${chip(isNow ? t.best : t.min, low)}
        ${chip(isNow ? t.worst : t.max, high)}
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
      const idx = this._pages.indexOf(this._page) + (dx < 0 ? 1 : -1);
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
    tip.innerHTML = `<div class="when">${escapeHtml(this._dayLabel(r.date, this._today))} · ${this._range(r)}</div>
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
