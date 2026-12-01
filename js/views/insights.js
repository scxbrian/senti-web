import { api, isAbort } from "../api/client.js";
import { getState } from "../state.js";
import { html, setHTML } from "../lib/dom.js";
import { formatKES } from "../lib/money.js";
import { formatMonth, formatRange } from "../lib/dates.js";
import { icon } from "../components/icon.js";
import { notice } from "../components/notice.js";
import { computeScores } from "./scores.js";

async function fetchAllMonthTransactions(month, signal) {
  const limit = 200;
  let offset = 0;
  let all = [];
  while (true) {
    const res = await api.get("/transactions", { query: { month, limit, offset }, signal });
    const batch = res.transactions || [];
    all = all.concat(batch);
    if (all.length >= (res.total ?? all.length) || batch.length === 0) break;
    offset += batch.length;
  }
  return all;
}

export async function render(outlet, { signal }) {
  setHTML(
    outlet,
    html`
      <div class="stack" aria-hidden="true">
        <div class="skeleton skeleton--hero"></div>
        <div class="skeleton skeleton--card"></div>
      </div>
    `,
  );

  const month = getState().month;
  let overview;
  let txs;
  try {
    [overview, txs] = await Promise.all([
      api.get("/overview", { query: { month }, signal }),
      fetchAllMonthTransactions(month, signal),
    ]);
  } catch (err) {
    if (isAbort(err)) return;
    throw err;
  }
  if (signal.aborted) return;

  setHTML(outlet, page(overview, txs));
}

function summarize(txs) {
  const byCategory = new Map();
  const byWallet = new Map();
  const byMerchant = new Map();
  let totalSpent = 0;
  let totalFees = 0;
  let expenseCount = 0;

  for (const tx of txs) {
    totalFees += tx.fee_minor || 0;
    if (tx.kind !== "expense" && tx.kind !== "fee") continue;

    expenseCount += 1;
    totalSpent += tx.amount_minor;

    const cat = tx.category || "Uncategorised";
    const catRow = byCategory.get(cat) || { name: cat, minor: 0, count: 0 };
    catRow.minor += tx.amount_minor;
    catRow.count += 1;
    byCategory.set(cat, catRow);

    const wallet = tx.account?.name || "Other";
    const walletRow = byWallet.get(wallet) || { name: wallet, minor: 0, count: 0 };
    walletRow.minor += tx.amount_minor;
    walletRow.count += 1;
    byWallet.set(wallet, walletRow);

    const title = (tx.title || "Untitled").trim();
    const merchRow = byMerchant.get(title) || { name: title, minor: 0, count: 0 };
    merchRow.minor += tx.amount_minor;
    merchRow.count += 1;
    byMerchant.set(title, merchRow);
  }

  const sortDesc = (a, b) => b.minor - a.minor;
  return {
    totalSpent,
    totalFees,
    expenseCount,
    categories: [...byCategory.values()].sort(sortDesc),
    wallets: [...byWallet.values()].sort(sortDesc),
    merchants: [...byMerchant.values()].sort(sortDesc).slice(0, 5),
  };
}

function barRows(items, totalMinor, emptyText) {
  if (items.length === 0) {
    return html`<p class="eyebrow">${emptyText}</p>`;
  }
  return html`
    <ul class="insight-bars">
      ${items.map((item) => {
        const pct = totalMinor > 0 ? Math.min(100, Math.round((item.minor / totalMinor) * 100)) : 0;
        return html`
          <li class="insight-bar-item">
            <div class="insight-bar-top">
              <span class="row-title">${item.name}</span>
              <span class="amount num">${formatKES(item.minor, { cents: false })} · ${pct}%</span>
            </div>
            <div class="insight-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
              <div class="insight-fill" style="width: ${pct}%"></div>
            </div>
            <span class="row-meta">${item.count} ${item.count === 1 ? "transaction" : "transactions"}</span>
          </li>
        `;
      })}
    </ul>
  `;
}

function page(overview, txs) {
  const stats = summarize(txs);
  const income = overview.summary?.income_minor || 0;
  const spent = stats.totalSpent || overview.summary?.expenses_minor || 0;
  const burnRatio = income > 0 ? Math.round((spent / income) * 100) : null;

  return html`
    <div class="stack">
      <p class="eyebrow">${formatMonth(overview.month)} · ${formatRange(overview.period.from, overview.period.to)}</p>

      <section class="card">
        <div class="stat">
          <div class="stat-head"><span class="tile">${icon("expense")}</span><span>Monthly outflow</span></div>
          <div class="stat-value stat-value--hero num">${formatKES(spent, { cents: false })}</div>
          <div class="stat-foot">
            <span>
              ${burnRatio !== null ? `${burnRatio}% of monthly income` : `${stats.expenseCount} recorded outflows`}
              ${stats.totalFees > 0 ? ` · ${formatKES(stats.totalFees)} in M-Pesa/bank fees` : ""}
            </span>
          </div>
        </div>
      </section>

      ${scoresSection(computeScores(overview, txs))}

      ${txs.length === 0
        ? notice({
            title: "No activity in this month yet",
            body: "Record an expense or sync M-Pesa SMS messages to unlock category and wallet trends.",
          })
        : html`
            <div class="grid-cards">
              <section class="card" aria-labelledby="ins-cat-title">
                <div class="card-head">
                  <h2 id="ins-cat-title" class="card-title">Spending by category</h2>
                </div>
                ${barRows(stats.categories, stats.totalSpent, "No categorized expenses yet.")}
              </section>

              <section class="card" aria-labelledby="ins-wallet-title">
                <div class="card-head">
                  <h2 id="ins-wallet-title" class="card-title">Outflow by wallet</h2>
                </div>
                ${barRows(stats.wallets, stats.totalSpent, "No wallet outflows yet.")}
              </section>
            </div>

            <section class="card" aria-labelledby="ins-merch-title">
              <div class="card-head">
                <h2 id="ins-merch-title" class="card-title">Top payees &amp; merchants</h2>
              </div>
              ${barRows(stats.merchants, stats.totalSpent, "No payees recorded yet.")}
            </section>
          `}
    </div>
  `;
}

function scoreGrade(score) {
  if (score >= 80) return "Strong";
  if (score >= 60) return "Steady";
  if (score >= 40) return "Watch";
  return "Tight";
}

function scoresSection(s) {
  return html`
    <section class="card stack" aria-labelledby="ins-score-title">
      <div class="card-head">
        <h2 id="ins-score-title" class="card-title">Ledger score</h2>
        <span class="amount num">${s.overall} / 100 · ${scoreGrade(s.overall)}</span>
      </div>
      <div class="grid-cards">
        <div class="stack">
          <div class="insight-bar-top">
            <span class="row-title">Savings score</span>
            <span class="amount num">${s.savingsScore} / 100</span>
          </div>
          <div class="insight-track"><div class="insight-fill" style="width: ${s.savingsScore}%"></div></div>
          <span class="row-meta">
            ${s.savingsRatePct !== null
              ? `${s.savingsRatePct}% retained · ${formatKES(s.saved_minor, { sign: true, cents: false })}`
              : "Record income to measure savings rate"}
          </span>
        </div>
        <div class="stack">
          <div class="insight-bar-top">
            <span class="row-title">Spend discipline</span>
            <span class="amount num">${s.spendScore} / 100</span>
          </div>
          <div class="insight-track"><div class="insight-fill" style="width: ${s.spendScore}%"></div></div>
          <span class="row-meta">
            ${s.categorisedPct}% categorised${s.uncategorised > 0 ? ` (${s.uncategorised} uncategorised)` : ""}
          </span>
        </div>
      </div>
    </section>
  `;
}