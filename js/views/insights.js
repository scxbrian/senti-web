import { api, isAbort } from "../api/client.js";
import { getState, subscribe } from "../state.js";
import { html, setHTML } from "../lib/dom.js";
import { formatKES } from "../lib/money.js";
import { formatRange, todayISO } from "../lib/dates.js";
import { icon } from "../components/icon.js";
import { errorNotice, notice } from "../components/notice.js";
import { mountPeriodStepper } from "../components/month-nav.js";

function outflowLabel(granularity, anchorDate) {
  if (granularity === "day") return anchorDate === todayISO() ? "Today's outflow" : "Daily outflow";
  if (granularity === "week") return "Weekly outflow";
  if (granularity === "year") return "Yearly outflow";
  if (granularity === "all") return "All-time outflow";
  return "Monthly outflow";
}

function computeScoresFromOverview(ov, categories) {
  const income = Number(ov.summary?.income_minor || 0);
  const spent = Number(ov.summary?.expenses_minor || 0);
  const saved = Number(ov.summary?.saved_minor || 0);

  const savingsRatePct = income > 0 ? Math.round((saved / income) * 100) : null;
  const savingsScore =
    savingsRatePct === null ? 50 : Math.max(0, Math.min(100, Math.round(savingsRatePct * 2.5)));

  const uncatRow = (categories || []).find((c) => c.name === "Uncategorised");
  const uncatMinor = Number(uncatRow?.minor || 0);
  const uncatCount = Number(uncatRow?.count || 0);
  const totalCatMinor = (categories || []).reduce((acc, c) => acc + Number(c.minor || 0), 0);
  const categorisedPct =
    totalCatMinor > 0 ? Math.max(0, Math.round(((totalCatMinor - uncatMinor) / totalCatMinor) * 100)) : 100;
  const spendScore = categorisedPct;

  const overall = Math.round(savingsScore * 0.55 + spendScore * 0.45);
  return {
    overall,
    savingsScore,
    spendScore,
    savingsRatePct,
    saved_minor: saved,
    categorisedPct,
    uncategorised: uncatCount,
  };
}

function scoreGrade(score) {
  if (score >= 80) return "Strong";
  if (score >= 60) return "Steady";
  if (score >= 40) return "Watch";
  return "Tight";
}

function barRows(items, totalMinor, emptyText, { clickableCounterparty = false } = {}) {
  if (!items || items.length === 0) {
    return html`<p class="eyebrow">${emptyText}</p>`;
  }
  return html`
    <ul class="insight-bars">
      ${items.map((item) => {
        const pct = totalMinor > 0 ? Math.min(100, Math.round((item.minor / totalMinor) * 100)) : 0;
        const inner = html`
          <div class="insight-bar-top">
            <span class="row-title">${item.name}${clickableCounterparty ? " ›" : ""}</span>
            <span class="amount num">${formatKES(item.minor, { cents: false })} · ${pct}%</span>
          </div>
          <progress class="insight-progress" value="${pct}" max="100"></progress>
          <span class="row-meta">${item.count} ${item.count === 1 ? "transaction" : "transactions"}</span>
        `;
        return html`
          <li class="insight-bar-item">
            ${clickableCounterparty
              ? html`<button type="button" class="insight-cp-btn" data-cp-name="${item.name}">${inner}</button>`
              : inner}
          </li>
        `;
      })}
    </ul>
  `;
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
          <progress class="insight-progress" value="${s.savingsScore}" max="100"></progress>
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
          <progress class="insight-progress" value="${s.spendScore}" max="100"></progress>
          <span class="row-meta">
            ${s.categorisedPct}% categorised${s.uncategorised > 0 ? ` (${s.uncategorised} uncategorised)` : ""}
          </span>
        </div>
      </div>
    </section>
  `;
}

function page(data) {
  const ov = data.overview;
  const st = getState();
  const granularity = ov.granularity || st.granularity || "month";
  const anchorDate = ov.anchor_date || st.anchorDate || todayISO();
  const income = Number(ov.summary?.income_minor || 0);
  const spent = Number(ov.summary?.expenses_minor || 0);
  const fees = Number(ov.summary?.fees_minor || 0);
  const burnRatio = income > 0 ? Math.round((spent / income) * 100) : null;

  const categories = data.categories || [];
  const wallets = data.wallets || [];
  const channels = data.channels || [];
  const counterparties = data.counterparties || [];

  const catTotal = categories.reduce((acc, c) => acc + c.minor, 0) || spent;
  const walletTotal = wallets.reduce((acc, w) => acc + w.minor, 0) || spent;
  const channelTotal = channels.reduce((acc, ch) => acc + ch.minor, 0) || spent;
  const hasActivity = spent > 0 || income > 0 || categories.length > 0;

  return html`
    <div class="stack">
      <div class="card-head">
        <p class="eyebrow">
          ${granularity === "all"
            ? "All recorded history"
            : formatRange(ov.period.from, ov.period.to)}
        </p>
        <div id="insights-period-stepper"></div>
      </div>

      <section class="card">
        <div class="stat">
          <div class="stat-head">
            <span class="tile">${icon("expense")}</span>
            <span>${outflowLabel(granularity, anchorDate)}</span>
          </div>
          <div class="stat-value stat-value--hero num">${formatKES(spent, { cents: false })}</div>
          <div class="stat-foot">
            <span>
              ${burnRatio !== null ? `${burnRatio}% of period income` : "Recorded outflows"}
              ${fees > 0 ? ` · ${formatKES(fees)} in transaction fees` : ""}
            </span>
          </div>
        </div>
      </section>

      ${scoresSection(computeScoresFromOverview(ov, categories))}

      ${!hasActivity
        ? notice({
            title: "No activity in this period yet",
            body: "Record an expense or sync M-Pesa SMS messages to unlock channel, category, and wallet trends.",
          })
        : html`
            <div class="grid-cards">
              <section class="card" aria-labelledby="ins-chan-title">
                <div class="card-head">
                  <h2 id="ins-chan-title" class="card-title">Payment channels</h2>
                </div>
                ${barRows(channels, channelTotal, "No payment channel data yet.")}
              </section>

              <section class="card" aria-labelledby="ins-cat-title">
                <div class="card-head">
                  <h2 id="ins-cat-title" class="card-title">Spending by category</h2>
                </div>
                ${barRows(categories, catTotal, "No categorized expenses yet.")}
              </section>
            </div>

            <div class="grid-cards">
              <section class="card" aria-labelledby="ins-wallet-title">
                <div class="card-head">
                  <h2 id="ins-wallet-title" class="card-title">Outflow by wallet</h2>
                </div>
                ${barRows(wallets, walletTotal, "No wallet outflows yet.")}
              </section>

              <section class="card" aria-labelledby="ins-merch-title">
                <div class="card-head">
                  <h2 id="ins-merch-title" class="card-title">Top counterparties</h2>
                </div>
                ${barRows(counterparties, spent, "No counterparties recorded yet.", {
                  clickableCounterparty: true,
                })}
              </section>
            </div>
          `}
    </div>
  `;
}

export async function render(outlet, { signal }) {
  let activeFetch = null;
  let unmountStepper = () => {};

  const load = async () => {
    if (activeFetch) activeFetch.abort();
    const ctrl = new AbortController();
    activeFetch = ctrl;
    const onOuterAbort = () => ctrl.abort();
    signal.addEventListener("abort", onOuterAbort, { once: true });

    setHTML(
      outlet,
      html`
        <div class="stack" aria-hidden="true">
          <div class="skeleton skeleton--hero"></div>
          <div class="skeleton skeleton--card"></div>
        </div>
      `,
    );

    const st = getState();
    const granularity = st.granularity || "month";
    const dateParam =
      granularity === "month" && st.month && (!st.anchorDate || !st.anchorDate.startsWith(st.month))
        ? `${st.month}-01`
        : st.anchorDate || todayISO();

    try {
      const data = await api.get("/insights", {
        query: { granularity, date: dateParam },
        signal: ctrl.signal,
      });
      if (signal.aborted || ctrl.signal.aborted) return;

      unmountStepper();
      setHTML(outlet, page(data));
      unmountStepper = mountPeriodStepper(outlet.querySelector("#insights-period-stepper"));
    } catch (err) {
      if (isAbort(err) || signal.aborted) return;
      setHTML(outlet, errorNotice(err));
    } finally {
      signal.removeEventListener("abort", onOuterAbort);
      if (activeFetch === ctrl) activeFetch = null;
    }
  };

  const onClick = (event) => {
    const cpBtn = event.target.closest("[data-cp-name]");
    if (!cpBtn) return;
    const name = cpBtn.dataset.cpName;
    if (name) sessionStorage.setItem("synchela_ledger_q", name);
    location.hash = "#ledger";
  };

  outlet.addEventListener("click", onClick);

  const unsubscribe = subscribe((_state, changed) => {
    if (changed.includes("granularity") || changed.includes("anchorDate") || changed.includes("month")) {
      load();
    }
  });

  await load();

  return () => {
    if (activeFetch) activeFetch.abort();
    unsubscribe();
    unmountStepper();
    outlet.removeEventListener("click", onClick);
  };
}