import { html, setHTML } from "../lib/dom.js";
import { api, isAbort } from "../api/client.js";
import { signOut } from "../api/auth.js";
import { getState, setState } from "../state.js";
import { showToast } from "../components/toast.js";
import { icon } from "../components/icon.js";

export async function render(outlet, { signal } = {}) {
  const user = getState().user;
  const fullName = (user?.display_name || user?.email || "Account").trim();
  const initial = (fullName[0] || "B").toUpperCase();
  const email = user?.email || "";

  let mismatchCount = 0;
  try {
    const reconcileData = await api.get("/reconcile", { signal });
    for (const p of reconcileData?.providers || []) {
      if (Array.isArray(p.mismatches)) mismatchCount += p.mismatches.length;
    }
  } catch (err) {
    if (isAbort(err)) return;
  }
  if (signal?.aborted) return;

  window.dispatchEvent(new Event("reconcile:updated"));

  setHTML(
    outlet,
    html`
      <div class="stack">
        <section class="card hub-profile" aria-label="Profile">
          <div class="hub-profile-head">
            <span class="hub-avatar" aria-hidden="true">${initial}</span>
            <div class="row-main">
              <h2 class="hub-name">${fullName}</h2>
              <p class="row-meta">${email || "Personal ledger"}</p>
            </div>
          </div>
          <a href="#settings" class="hub-row hub-row--inset">
            <span class="tile tile--circle" data-cat-tone="emerald">${icon("user")}</span>
            <div class="row-main">
              <span class="row-title">Account &amp; balances</span>
              <span class="row-meta">
                ${mismatchCount > 0
                  ? `${mismatchCount} ${mismatchCount === 1 ? "discrepancy" : "discrepancies"} to review`
                  : "All balances in sync"}
              </span>
            </div>
            ${mismatchCount > 0 ? html`<span class="hub-badge">${mismatchCount}</span>` : ""}
            <span class="row-action" aria-hidden="true">${icon("chevron-right")}</span>
          </a>
        </section>

        <nav class="card hub-menu" aria-label="Account menu">
          <a href="#insights" class="hub-row">
            <span class="tile tile--circle" data-cat-tone="cyan">${icon("chart")}</span>
            <span class="row-main">
              <span class="row-title">Financial stats</span>
              <span class="row-meta">Monthly spending, income &amp; trends</span>
            </span>
            <span class="row-action" aria-hidden="true">${icon("chevron-right")}</span>
          </a>

          <a href="#ledger" class="hub-row">
            <span class="tile tile--circle" data-cat-tone="olive">${icon("list")}</span>
            <span class="row-main">
              <span class="row-title">Recent activity</span>
              <span class="row-meta">Search &amp; filter full transaction history</span>
            </span>
            <span class="row-action" aria-hidden="true">${icon("chevron-right")}</span>
          </a>

          <a href="#import" class="hub-row">
            <span class="tile tile--circle" data-cat-tone="amber">${icon("plus")}</span>
            <span class="row-main">
              <span class="row-title">Import &amp; sync</span>
              <span class="row-meta">M-Pesa PDF statements, receipts &amp; SMS</span>
            </span>
            <span class="row-action" aria-hidden="true">${icon("chevron-right")}</span>
          </a>

          <a href="#settings" class="hub-row">
            <span class="tile tile--circle" data-cat-tone="purple">${icon("settings")}</span>
            <span class="row-main">
              <span class="row-title">Settings and privacy</span>
              <span class="row-meta">Theme, reconciliation, SMS token &amp; security</span>
            </span>
            ${mismatchCount > 0 ? html`<span class="hub-badge">${mismatchCount}</span>` : ""}
            <span class="row-action" aria-hidden="true">${icon("chevron-right")}</span>
          </a>
        </nav>

        <section class="card hub-menu" aria-label="Session">
          <button type="button" id="hub-logout-btn" class="hub-row hub-row--btn">
            <span class="tile tile--circle" data-cat-tone="coral">${icon("logout")}</span>
            <span class="row-main">
              <span class="row-title">Log out</span>
              <span class="row-meta">End current session on this device</span>
            </span>
          </button>
        </section>
      </div>
    `,
  );

  const logoutBtn = outlet.querySelector("#hub-logout-btn");
  logoutBtn?.addEventListener("click", async () => {
    logoutBtn.disabled = true;
    try {
      await signOut();
      setState({ user: null });
    } catch (err) {
      showToast(err?.message || "Could not log out.");
      logoutBtn.disabled = false;
    }
  });
}