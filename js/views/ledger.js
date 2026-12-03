import { api, isAbort } from "../api/client.js";
import { getState } from "../state.js";
import { html, setHTML } from "../lib/dom.js";
import { formatKES } from "../lib/money.js";
import { formatDayLong, formatRange } from "../lib/dates.js";
import { errorNotice, notice } from "../components/notice.js";
import { transactionRow } from "../components/transaction-row.js";

export const PAGE_SIZE = 50;
export const KINDS = [
  ["all", "All"],
  ["expense", "Spending"],
  ["income", "Income"],
  ["transfer", "Transfers"],
  ["uncategorised", "Uncategorised"],
];

const QUICK_SEARCHES = ["Pochi La Biashara", "Naivas", "Kenya Power", "Spotify"];
const PHONE_IN_TEXT_RE = /(?:\+?254|0)[17]\d{8}/;

export function buildQuery({ month, kind, q, category, offset }) {
  const hasSearch = Boolean((q && q.trim()) || (category && category.trim()));
  const query = { limit: PAGE_SIZE, offset };
  if (hasSearch) {
    query.all_time = true;
  } else {
    query.month = month;
  }
  if (kind && kind !== "all" && kind !== "uncategorised") query.kind = kind;
  if (q && q.trim()) query.q = q.trim();
  if (category && category.trim()) query.category = category.trim();
  return query;
}

export function groupByDay(rows) {
  const groups = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.day === row.occurred_on) last.rows.push(row);
    else groups.push({ day: row.occurred_on, rows: [row] });
  }
  return groups;
}

function isUncategorisedExpense(row) {
  return row.kind === "expense" && (!row.category || row.category === "Uncategorised");
}

function spotlightCard({ label, summary }) {
  if (!summary || summary.tx_count === 0) return "";

  const spent = Number(summary.spent_minor || 0);
  const received = Number(summary.received_minor || 0);
  const transfers = Number(summary.transfer_minor || 0);
  const count = Number(summary.tx_count || 0);
  const span =
    summary.first_seen && summary.last_seen
      ? formatRange(summary.first_seen, summary.last_seen)
      : "All time";

  const isTwoWay = spent > 0 && received > 0;
  let leftLabel = "Total spent";
  let leftMinor = spent;
  let rightLabel = "Avg per entry";
  let rightValue = formatKES(count > 0 ? Math.round(spent / count) : 0, { cents: false });

  if (isTwoWay) {
    leftLabel = "Money sent";
    leftMinor = spent;
    rightLabel = "Money received";
    rightValue = formatKES(received, { cents: false });
  } else if (received > 0 && spent === 0) {
    leftLabel = "Total received";
    leftMinor = received;
    rightLabel = "Avg received";
    rightValue = formatKES(count > 0 ? Math.round(received / count) : 0, { cents: false });
  } else if (spent === 0 && received === 0 && transfers > 0) {
    leftLabel = "Total moved";
    leftMinor = transfers;
    rightLabel = "Transfers";
    rightValue = `${count} ${count === 1 ? "entry" : "entries"}`;
  }

  return html`
    <article class="card" style="margin-bottom: 0.9rem;" aria-label="All-time search summary">
      <div class="card-head" style="margin-bottom: 0.55rem;">
        <div>
          <span class="eyebrow">All-time spotlight</span>
          <h3 class="card-title" style="margin-top: 0.1rem;">${label}</h3>
        </div>
        <span class="eyebrow">${span} · ${count} ${count === 1 ? "entry" : "entries"}</span>
      </div>
      <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.65rem;">
        <div class="stat" style="padding: 0.65rem 0.75rem; border-radius: 0.75rem; background: var(--surface-2, rgba(0,0,0,0.03));">
          <span class="eyebrow">${leftLabel}</span>
          <div class="stat-value num" style="font-size: 1.15rem; margin-top: 0.15rem;">
            ${formatKES(leftMinor, { cents: false })}
          </div>
        </div>
        <div class="stat" style="padding: 0.65rem 0.75rem; border-radius: 0.75rem; background: var(--surface-2, rgba(0,0,0,0.03));">
          <span class="eyebrow">${rightLabel}</span>
          <div class="stat-value num" style="font-size: 1.15rem; margin-top: 0.15rem;">
            ${rightValue}
          </div>
        </div>
      </div>
    </article>
  `;
}

const shell = () => html`
  <section class="card">
    <div class="card-head">
      <div>
        <h2 class="card-title">Transactions</h2>
        <p id="ledger-count" class="eyebrow" aria-live="polite">Loading…</p>
      </div>
    </div>
    <div class="filters">
      <input id="ledger-search" class="input" type="search" placeholder="Search Spotify, Kenya Power, Naivas, Pochi, or phone…"
             aria-label="Search transactions" autocomplete="off">
      <div id="ledger-quick" class="chips" role="group" aria-label="Quick search">
        ${QUICK_SEARCHES.map(
          (term) => html`<button type="button" class="chip-btn" data-quick-q="${term}">${term}</button>`,
        )}
      </div>
      <div class="chips" role="group" aria-label="Type">
        ${KINDS.map(
          ([value, label]) => html`<button type="button" class="chip-btn" data-kind="${value}"
            aria-pressed="${value === "all" ? "true" : "false"}">${label}</button>`,
        )}
      </div>
    </div>
    <div id="ledger-spotlight" hidden></div>
    <div id="ledger-prompt" hidden></div>
    <div id="ledger-list" aria-busy="true"></div>
    <button type="button" id="ledger-more" class="btn btn-soft btn-block" hidden>Show more</button>
  </section>
`;

export function render(outlet, { signal }) {
  setHTML(outlet, shell());
  const countEl = outlet.querySelector("#ledger-count");
  const spotlightEl = outlet.querySelector("#ledger-spotlight");
  const promptEl = outlet.querySelector("#ledger-prompt");
  const listEl = outlet.querySelector("#ledger-list");
  const moreEl = outlet.querySelector("#ledger-more");
  const searchEl = outlet.querySelector("#ledger-search");
  const chips = [...outlet.querySelectorAll("[data-kind]")];
  const quickBtns = [...outlet.querySelectorAll("[data-quick-q]")];

  const filters = { kind: "all", q: "", category: "" };
  const prefillQ = sessionStorage.getItem("synchela_ledger_q");
  if (prefillQ) {
    sessionStorage.removeItem("synchela_ledger_q");
    filters.q = prefillQ;
    searchEl.value = prefillQ;
  }

  let rows = [];
  let total = 0;
  let summary = null;
  let isAllTime = false;
  let current = null;
  let timer = null;

  function paint() {
    const uncatRows = rows.filter(isUncategorisedExpense);
    const phoneUncat = uncatRows.filter(
      (r) => PHONE_IN_TEXT_RE.test(r.counterparty_ref || "") || PHONE_IN_TEXT_RE.test(r.title || ""),
    );
    const visibleRows = filters.kind === "uncategorised" ? uncatRows : rows;

    countEl.textContent =
      filters.kind === "uncategorised"
        ? `${visibleRows.length} uncategorised`
        : `${total} ${total === 1 ? "entry" : "entries"}${isAllTime ? " · all time" : ""}`;

    const activeLabel = (filters.q || filters.category || "").trim();
    if (isAllTime && activeLabel && summary && summary.tx_count > 0) {
      spotlightEl.hidden = false;
      setHTML(spotlightEl, spotlightCard({ label: activeLabel, summary }));
    } else {
      spotlightEl.hidden = true;
      spotlightEl.replaceChildren();
    }

    if (uncatRows.length > 0 && filters.kind !== "uncategorised") {
      promptEl.hidden = false;
      const sample = phoneUncat[0]?.title || uncatRows[0]?.title || "";
      setHTML(
        promptEl,
        html`
          <div class="notice" style="margin-bottom: 0.75rem;">
            <strong>${uncatRows.length} ${uncatRows.length === 1 ? "payment needs" : "payments need"} a category</strong>
            <p class="eyebrow">
              ${phoneUncat.length > 0
                ? `Includes ${phoneUncat.length} phone-number ${phoneUncat.length === 1 ? "transfer" : "transfers"} (e.g. ${sample}). Tap any row to categorize & auto-remember.`
                : `Tap any uncategorised row (e.g. ${sample}) to assign a category once and remember it.`}
            </p>
          </div>
        `,
      );
    } else {
      promptEl.hidden = true;
      promptEl.replaceChildren();
    }

    if (visibleRows.length === 0) {
      const filtered = filters.kind !== "all" || filters.q.trim() || filters.category.trim();
      setHTML(listEl, notice({
        title: filtered ? "Nothing matches" : "Nothing recorded this month",
        body: filtered ? "Try a different search or filter." : "Transactions appear here as they are recorded.",
      }));
    } else {
      setHTML(listEl, html`${groupByDay(visibleRows).map((group) => html`
        <section class="day">
          <h3 class="day-title">${formatDayLong(group.day)}</h3>
          <ul class="rows">${group.rows.map(transactionRow)}</ul>
        </section>`)}`);
    }
    listEl.removeAttribute("aria-busy");
    moreEl.hidden = rows.length >= total;
  }

  async function load(reset) {
    current?.abort();
    const controller = new AbortController();
    current = controller;
    signal.addEventListener("abort", () => controller.abort(), { once: true });
    if (reset) listEl.setAttribute("aria-busy", "true");

    try {
      const query = buildQuery({ month: getState().month, ...filters, offset: reset ? 0 : rows.length });
      const data = await api.get("/transactions", { query, signal: controller.signal });
      if (controller.signal.aborted) return;
      rows = reset ? data.transactions : rows.concat(data.transactions);
      total = data.total;
      summary = data.summary || null;
      isAllTime = Boolean(data.all_time);
      paint();
    } catch (err) {
      if (isAbort(err)) return;
      countEl.textContent = "";
      spotlightEl.hidden = true;
      promptEl.hidden = true;
      moreEl.hidden = true;
      setHTML(listEl, errorNotice(err));
      listEl.removeAttribute("aria-busy");
    }
  }

  listEl.addEventListener("click", (event) => {
    const row = event.target.closest("[data-tx-id]");
    if (!row) return;
    location.hash = `#tx/${encodeURIComponent(row.dataset.txId)}`;
  });

  quickBtns.forEach((btn) =>
    btn.addEventListener("click", () => {
      const term = btn.dataset.quickQ || "";
      const next = filters.q.trim().toLowerCase() === term.toLowerCase() ? "" : term;
      searchEl.value = next;
      filters.q = next;
      load(true);
    }),
  );

  chips.forEach((chip) =>
    chip.addEventListener("click", () => {
      filters.kind = chip.dataset.kind;
      chips.forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      load(true);
    }),
  );
  searchEl.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      filters.q = searchEl.value;
      load(true);
    }, 300);
  });
  moreEl.addEventListener("click", () => load(false));

  load(true);
  return () => {
    clearTimeout(timer);
    current?.abort();
  };
}