import { api, isAbort } from "../api/client.js";
import { html, setHTML } from "../lib/dom.js";
import { formatKES } from "../lib/money.js";
import { formatDayLong, formatRange } from "../lib/dates.js";
import { errorNotice, notice } from "../components/notice.js";
import { transactionRow } from "../components/transaction-row.js";
import { showToast } from "../components/toast.js";

const SYSTEM_PROTECTED = new Set(["Uncategorised", "Uncategorised Income", "Fees"]);

function groupByDay(rows) {
  const groups = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.day === row.occurred_on) last.rows.push(row);
    else groups.push({ day: row.occurred_on, rows: [row] });
  }
  return groups;
}

export async function render(outlet, { signal, params }) {
  const catId = params?.id;
  if (!catId) {
    location.hash = "#categories";
    return;
  }

  setHTML(
    outlet,
    html`
      <div class="stack" aria-hidden="true">
        <div class="skeleton skeleton--strip"></div>
        <div class="skeleton skeleton--hero"></div>
        <div class="skeleton skeleton--card"></div>
      </div>
    `,
  );

  let data;
  try {
    data = await api.get(`/categories/${encodeURIComponent(catId)}`, { signal });
  } catch (err) {
    if (isAbort(err)) return;
    setHTML(outlet, errorNotice(err));
    return;
  }
  if (signal.aborted || !data) return;

  const cat = data.category;
  const sum = data.summary || {};
  const txs = data.transactions || [];
  const isProtected = SYSTEM_PROTECTED.has(cat.name);
  const accountsList = sum.accounts || [];
  const span =
    sum.first_seen && sum.last_seen
      ? formatRange(sum.first_seen, sum.last_seen)
      : "All recorded history";

  setHTML(
    outlet,
    html`
      <div class="stack">
        <header class="tx-topbar">
          <div class="tx-topbar-left">
            <button type="button" id="cat-back-btn" class="tx-ghost-btn" aria-label="Back to categories">←</button>
            <div>
              <h2 class="tx-topbar-title">${cat.name}</h2>
              <p class="eyebrow">${cat.kind === "income" ? "Income category" : "Expense category"} · ${span}</p>
            </div>
          </div>
          ${isProtected
            ? ""
            : html`
                <div class="chips">
                  <button type="button" id="cat-rename-btn" class="chip-btn">Rename</button>
                  <button type="button" id="cat-delete-btn" class="chip-btn">Delete</button>
                </div>
              `}
        </header>

        <section class="card stack" aria-label="Category totals">
          <div class="grid-2">
            <div class="stat">
              <span class="eyebrow">Total amount in</span>
              <div class="stat-value num pos">${formatKES(sum.total_in_minor || 0, { cents: false })}</div>
            </div>
            <div class="stat">
              <span class="eyebrow">Total amount out</span>
              <div class="stat-value num neg">${formatKES(sum.total_out_minor || 0, { cents: false })}</div>
            </div>
          </div>

          <div class="grid-2">
            <div class="stat">
              <span class="eyebrow">Different accounts</span>
              <div class="stat-value num">${sum.account_count || 0}</div>
              <span class="row-meta">
                ${accountsList.length > 0 ? accountsList.join(" · ") : "No accounts yet"}
              </span>
            </div>
            <div class="stat">
              <span class="eyebrow">Number of entries</span>
              <div class="stat-value num">${sum.entry_count || 0}</div>
              <span class="row-meta">
                ${sum.entry_count === 1 ? "1 recorded transaction" : `${sum.entry_count || 0} recorded transactions`}
              </span>
            </div>
          </div>
        </section>

        <section class="card stack" aria-label="Category transactions">
          <div class="card-head">
            <h3 class="card-title">Transactions</h3>
            <span class="eyebrow">${txs.length} shown</span>
          </div>

          ${txs.length === 0
            ? notice({
                title: "No entries in this category yet",
                body: "Assign transactions to this category from any transaction receipt screen.",
              })
            : html`
                <div>
                  ${groupByDay(txs).map(
                    (group) => html`
                      <section class="day">
                        <h4 class="day-title">${formatDayLong(group.day)}</h4>
                        <ul class="rows">${group.rows.map(transactionRow)}</ul>
                      </section>
                    `,
                  )}
                </div>
              `}
        </section>
      </div>
    `,
  );

  outlet.querySelector("#cat-back-btn")?.addEventListener("click", () => {
    if (window.history.length > 1) window.history.back();
    else location.hash = "#categories";
  });

  outlet.querySelector("#cat-rename-btn")?.addEventListener("click", async () => {
    const next = window.prompt("Rename category", cat.name);
    if (!next || !next.trim() || next.trim() === cat.name) return;
    try {
      await api.patch(`/accounts/${cat.id}`, { name: next.trim() });
      showToast("Category renamed.");
      await render(outlet, { signal, params });
    } catch (err) {
      showToast(err?.message || "Could not rename category.");
    }
  });

  outlet.querySelector("#cat-delete-btn")?.addEventListener("click", async () => {
    if (!window.confirm(`Delete "${cat.name}"?`)) return;
    try {
      await api.del(`/accounts/${cat.id}`);
      showToast(`Deleted "${cat.name}".`);
      location.hash = "#categories";
    } catch (err) {
      showToast(err?.message || "Could not delete category.");
    }
  });

  outlet.addEventListener("click", (event) => {
    const row = event.target.closest("[data-tx-id]");
    if (!row) return;
    location.hash = `#tx/${encodeURIComponent(row.dataset.txId)}`;
  });
}