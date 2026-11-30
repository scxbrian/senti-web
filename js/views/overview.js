import { api, isAbort } from "../api/client.js";
import { getState } from "../state.js";
import { $, html, setHTML } from "../lib/dom.js";
import { formatKES, parseKES } from "../lib/money.js";
import { formatMonth, formatRange } from "../lib/dates.js";
import { icon } from "../components/icon.js";
import { statCard } from "../components/stat-card.js";
import { transactionRow } from "../components/transaction-row.js";
import { notice } from "../components/notice.js";
import { openEntrySheet } from "../components/entry-sheet.js";
import { openTxDetailSheet } from "../components/tx-detail-sheet.js";
import { showToast } from "../components/toast.js";

const ACCOUNT_ICONS = { mpesa: "phone", bank: "bank", cash: "cash", savings: "wallet" };

export async function render(outlet, { signal }) {
  setHTML(outlet, skeleton());

  let data;
  let reconcileData = null;
  try {
    [data, reconcileData] = await Promise.all([
      api.get("/overview", { query: { month: getState().month }, signal }),
      api.get("/reconcile", { signal }).catch((err) => {
        if (isAbort(err)) throw err;
        return null;
      }),
    ]);
  } catch (err) {
    if (isAbort(err)) return;
    throw err;
  }
  if (signal.aborted) return;

  setHTML(outlet, page(data, reconcileData));

  const reload = () => render(outlet, { signal });
  const txMap = new Map((data.recent_transactions || []).map((tx) => [String(tx.id), tx]));
  const acctMap = new Map((data.accounts || []).map((a) => [String(a.id), a]));

  outlet.querySelector('[data-qa="add"]')?.addEventListener("click", () => {
    openEntrySheet({ defaultKind: "expense", onSaved: reload });
  });
  outlet.querySelector('[data-qa="transfer"]')?.addEventListener("click", () => {
    openEntrySheet({ defaultKind: "transfer", onSaved: reload });
  });

  outlet.addEventListener("click", (event) => {
    const acctRow = event.target.closest("[data-account-id]");
    if (acctRow) {
      const acct = acctMap.get(acctRow.dataset.accountId);
      if (acct) openAnchorSheet(acct, { onSaved: reload });
      return;
    }

    const row = event.target.closest("[data-tx-id]");
    if (!row) return;
    const tx = txMap.get(row.dataset.txId);
    if (tx) openTxDetailSheet(tx, { onUpdated: reload });
  });
}

function openAnchorSheet(acct, { onSaved } = {}) {
  const sheet = $("#sheet");
  if (!sheet) return;

  const currentMajor = (Number(acct.balance_minor || 0) / 100).toFixed(2);
  setHTML(
    sheet,
    html`
      <div class="sheet-body stack">
        <div class="sheet-head">
          <h2 class="sheet-title">Set ${acct.name} balance</h2>
          <button type="button" id="sheet-close" class="icon-btn" aria-label="Close">✕</button>
        </div>
        <p class="eyebrow">
          Current ledger balance is ${formatKES(acct.balance_minor)}. Enter your actual current balance to anchor it.
        </p>
        <form id="anchor-form" class="stack" novalidate>
          <label class="field">
            <span>Actual balance (KES)</span>
            <input class="input" name="balance" inputmode="decimal" value="${currentMajor}" required>
          </label>
          <p id="anchor-error" class="form-error" role="alert" hidden></p>
          <button type="submit" id="anchor-submit" class="btn btn-primary btn-block">Update balance</button>
        </form>
      </div>
    `,
  );

  if (typeof sheet.showModal === "function" && !sheet.open) sheet.showModal();
  else sheet.setAttribute("open", "");

  const close = () => {
    if (typeof sheet.close === "function" && sheet.open) sheet.close();
    else sheet.removeAttribute("open");
  };
  sheet.querySelector("#sheet-close")?.addEventListener("click", close);

  const form = sheet.querySelector("#anchor-form");
  const errEl = sheet.querySelector("#anchor-error");
  const submitBtn = sheet.querySelector("#anchor-submit");

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const raw = form.elements.balance.value.trim();
    const minor = raw === "0" || raw === "0.00" ? 0 : parseKES(raw);
    if (minor === null || Number.isNaN(minor)) {
      errEl.textContent = "Enter a valid balance in KES.";
      errEl.hidden = false;
      return;
    }

    errEl.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = "Updating…";

    try {
      await api.post(`/accounts/${acct.id}/balance`, { balance_minor: minor });
      close();
      showToast(`${acct.name} balance anchored.`);
      if (typeof onSaved === "function") onSaved();
    } catch (err) {
      errEl.textContent = err?.message || "Could not update balance.";
      errEl.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Update balance";
    }
  });
}

function skeleton() {
  return html`
    <div class="stack" aria-hidden="true">
      <div class="skeleton skeleton--hero"></div>
      <div class="skeleton skeleton--strip"></div>
      <div class="skeleton skeleton--card"></div>
    </div>
  `;
}

function page(d, reconcileData) {
  const basis = `vs ${formatRange(d.previous_period.from, d.previous_period.to)}`;
  const { summary } = d;
  const previous = summary.previous;
  const liquidAccounts = (d.accounts || []).filter((a) => a.type !== "savings");
  const savingsAccounts = (d.accounts || []).filter((a) => a.type === "savings");

  return html`
    <div class="stack">
      <p class="eyebrow">${formatMonth(d.month)} · ${formatRange(d.period.from, d.period.to)}</p>

      ${reconciliationNotice(reconcileData)}

      <div class="grid-cards">
        <section class="card" aria-label="Total balance">
          <div class="stat">
            <div class="stat-head"><span class="tile">${icon("wallet")}</span><span>Total balance</span></div>
            <div class="stat-value stat-value--hero num">${formatKES(d.total_balance_minor, { cents: false })}</div>
            <div class="stat-foot">
              <span>Across ${liquidAccounts.length} liquid ${liquidAccounts.length === 1 ? "account" : "accounts"}</span>
            </div>
          </div>
        </section>

        <section class="card" aria-label="Total saved">
          <div class="stat">
            <div class="stat-head"><span class="tile">${icon("wallet")}</span><span>Total saved</span></div>
            <div class="stat-value stat-value--hero num">${formatKES(d.total_saved_minor ?? 0, { cents: false })}</div>
            <div class="stat-foot">
              <span>Across ${savingsAccounts.length} savings ${savingsAccounts.length === 1 ? "account" : "accounts"}</span>
            </div>
          </div>
        </section>
      </div>

      <section class="strip" tabindex="0" aria-label="This period">
        ${statCard({
          iconName: "income", label: "Income", basis,
          minor: summary.income_minor, previous: previous?.income_minor, goodWhen: "up",
        })}
        ${statCard({
          iconName: "expense", label: "Expenses", basis,
          minor: summary.expenses_minor, previous: previous?.expenses_minor, goodWhen: "down",
        })}
        ${statCard({
          iconName: "wallet", label: "Saved this month", basis,
          minor: summary.saved_minor, previous: previous?.saved_minor, goodWhen: "up",
        })}
      </section>

      ${quickActions()}

      <div class="grid-cards">
        ${accountsCard(d.accounts)}
        ${recentCard(d.recent_transactions)}
      </div>
    </div>
  `;
}
function quickActions() {
  return html`
    <section class="card" aria-labelledby="qa-title">
      <div class="card-head"><h2 id="qa-title" class="card-title">Quick actions</h2></div>
      <div class="actions">
        <button type="button" class="action" data-qa="add">
          <span class="tile">${icon("plus")}</span><span>Add</span>
        </button>
        <a class="action" href="#scan">
          <span class="tile">${icon("camera")}</span><span>Scan</span>
        </a>
        <button type="button" class="action" data-qa="transfer">
          <span class="tile">${icon("transfer")}</span><span>Transfer</span>
        </button>
        <a class="action" href="#onboarding">
          <span class="tile">${icon("message")}</span><span>Sync Setup</span>
        </a>
      </div>
    </section>
  `;
}

function accountsCard(accounts) {
  if (accounts.length === 0) {
    return notice({ title: "No accounts yet", body: "Accounts appear here as your transactions come in." });
  }
  return html`
    <section class="card" aria-labelledby="acc-title">
      <div class="card-head">
        <h2 id="acc-title" class="card-title">Accounts</h2>
        <span class="eyebrow">Tap to set balance</span>
      </div>
      <ul class="rows">
        ${accounts.map(
          (a) => html`
            <li class="row row--interactive" data-account-id="${a.id}" role="button" tabindex="0">
              <span class="tile">${icon(ACCOUNT_ICONS[a.type] ?? "wallet")}</span>
              <div class="row-main"><span class="row-title">${a.name}</span></div>
              <span class="amount num" data-tone="${a.balance_minor < 0 ? "neg" : ""}">${formatKES(a.balance_minor)}</span>
            </li>
          `,
        )}
      </ul>
    </section>
  `;
}
function recentCard(transactions) {
  return html`
    <section class="card" aria-labelledby="recent-title">
      <div class="card-head">
        <h2 id="recent-title" class="card-title">Recent activity</h2>
        <a class="card-link" href="#ledger">View all</a>
      </div>
      ${transactions.length
        ? html`<ul class="rows">${transactions.map(transactionRow)}</ul>`
        : html`<p class="eyebrow">Nothing recorded in this period yet.</p>`}
    </section>
  `;
}

function reconciliationNotice(reconcileData) {
  const flagged = (reconcileData?.providers || []).filter((p) => Array.isArray(p.mismatches) && p.mismatches.length > 0);
  if (flagged.length === 0) return "";

  const parts = flagged.map((p) => {
    const latest = p.mismatches[p.mismatches.length - 1];
    const count = p.mismatches.length;
    const label = p.provider.toUpperCase();
    return `${label}: ${count} ${count === 1 ? "mismatch" : "mismatches"} (latest delta ${formatKES(latest.delta_minor, { sign: true })})`;
  });

  return notice({
    tone: "warn",
    title: "Balance discrepancy detected",
    body: parts.join(" · "),
  });
}