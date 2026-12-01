import { html, setHTML } from "../lib/dom.js";
import { currentMonth, shiftMonth } from "../lib/dates.js";
import { getState, setState, subscribe } from "../state.js";
import { icon } from "./icon.js";

const GRANULARITIES = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
  { value: "all", label: "All time" },
];

function parseDate(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

function toISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shiftDays(iso, deltaDays) {
  const dt = parseDate(iso);
  dt.setDate(dt.getDate() + deltaDays);
  return toISO(dt);
}

export function formatPeriodLabel(state) {
  const gran = state.granularity || "month";
  if (gran === "all") return "All time";

  if (gran === "year") {
    return (state.month || "").slice(0, 4) || String(parseDate(state.anchorDate).getFullYear());
  }

  if (gran === "month") {
    const [y, m] = (state.month || currentMonth()).split("-").map(Number);
    const dt = new Date(y, (m || 1) - 1, 1);
    return dt.toLocaleDateString("en-KE", { month: "long" });
  }

  if (gran === "day") {
    const dt = parseDate(state.anchorDate);
    return dt.toLocaleDateString("en-KE", { weekday: "long" });
  }

  // "week" — compact label until exact week display format is chosen
  const dt = parseDate(state.anchorDate);
  const start = new Date(dt);
  start.setDate(dt.getDate() - dt.getDay());
  const shortDay = start.toLocaleDateString("en-KE", { day: "numeric", month: "short" });
  return `Wk · ${shortDay}`;
}

export function stepGranularity(state, dir) {
  const gran = state.granularity || "month";
  if (gran === "month") {
    const nextMonth = shiftMonth(state.month || currentMonth(), dir);
    const [y, m] = nextMonth.split("-");
    return { month: nextMonth, anchorDate: `${y}-${m}-01` };
  }
  if (gran === "year") {
    const [yStr, mStr = "01"] = (state.month || currentMonth()).split("-");
    const nextYear = String(Number(yStr) + dir);
    return { month: `${nextYear}-${mStr}`, anchorDate: `${nextYear}-${mStr}-01` };
  }
  if (gran === "day") {
    const nextAnchor = shiftDays(state.anchorDate, dir);
    return { anchorDate: nextAnchor, month: nextAnchor.slice(0, 7) };
  }
  if (gran === "week") {
    const nextAnchor = shiftDays(state.anchorDate, dir * 7);
    return { anchorDate: nextAnchor, month: nextAnchor.slice(0, 7) };
  }
  return {};
}

export function mountPeriodStepper(el) {
  if (!el) return () => {};

  const paint = (state) => {
    const gran = state.granularity || "month";
    const isAll = gran === "all";
    const atLatestMonth = (state.month || currentMonth()) >= currentMonth() && gran === "month";

    setHTML(
      el,
      html`
        <div class="month-nav" role="group" aria-label="Period navigation">
          <button
            type="button"
            class="icon-btn"
            data-step="-1"
            aria-label="Previous"
            ${isAll ? "disabled" : ""}
          >${icon("chevron-left")}</button>
          <span class="month-label" aria-live="polite">${formatPeriodLabel(state)}</span>
          <button
            type="button"
            class="icon-btn"
            data-step="1"
            aria-label="Next"
            ${isAll || atLatestMonth ? "disabled" : ""}
          >${icon("chevron-right")}</button>
        </div>
      `,
    );
  };

  const onClick = (event) => {
    const button = event.target.closest("[data-step]");
    if (!button || button.disabled) return;
    setState(stepGranularity(getState(), Number(button.dataset.step)));
  };

  paint(getState());
  el.addEventListener("click", onClick);
  const unsubscribe = subscribe((_state, changed) => {
    if (changed.includes("month") || changed.includes("granularity") || changed.includes("anchorDate")) {
      paint(getState());
    }
  });

  return () => {
    el.removeEventListener("click", onClick);
    unsubscribe();
    el.textContent = "";
  };
}

export function mountMonthNav(el) {
  const paint = (state) => {
    const gran = state.granularity || "month";
    setHTML(
      el,
      html`
        <div class="period-bar">
          <label class="period-dropdown-wrap">
            <select class="period-select" data-granularity aria-label="Timeframe filter">
              ${GRANULARITIES.map(
                (opt) =>
                  html`<option value="${opt.value}" ${gran === opt.value ? "selected" : ""}>${opt.label}</option>`,
              )}
            </select>
          </label>
        </div>
      `,
    );
  };

  const onChange = (event) => {
    const select = event.target.closest("[data-granularity]");
    if (!select) return;
    setState({ granularity: select.value });
  };

  paint(getState());
  el.addEventListener("change", onChange);
  const unsubscribe = subscribe((_state, changed) => {
    if (changed.includes("granularity")) {
      paint(getState());
    }
  });

  return () => {
    el.removeEventListener("change", onChange);
    unsubscribe();
    el.textContent = "";
  };
}