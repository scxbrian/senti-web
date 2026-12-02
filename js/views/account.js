import { html, setHTML } from "../lib/dom.js";
import { api, isAbort } from "../api/client.js";
import { signOut } from "../api/auth.js";
import { getState, setState } from "../state.js";
import { showToast } from "../components/toast.js";
import { notice } from "../components/notice.js";
import { icon } from "../components/icon.js";
import { formatKES } from "../lib/money.js";

const THEME_KEY = "ft-theme";

function syncThemeColor() {
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
}

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(next) {
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    /* private browsing */
  }
  syncThemeColor();
}

function reconciliationNotice(reconcileData) {
  const flagged = (reconcileData?.providers || []).filter(
    (p) => Array.isArray(p.mismatches) && p.mismatches.length > 0,
  );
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

export async function render(outlet, { signal } = {}) {
  const user = getState().user || {};
  const displayName = user.display_name || "Senti User";
  const email = user.email || "";
  const initial = (displayName.trim()[0] || email[0] || "S").toUpperCase();
  const isDark = currentTheme() === "dark";

  let reconcileData = null;
  try {
    reconcileData = await api.get("/reconcile", { signal });
  } catch (err) {
    if (isAbort(err)) return;
    reconcileData = null;
  }
  if (signal?.aborted) return;

  window.dispatchEvent(new Event("reconcile:updated"));

  setHTML(
    outlet,
    html`
      <div class="stack">
        <section class="card" aria-label="Profile details">
          <div class="account-hero">
            <span class="profile-avatar profile-avatar--lg" aria-hidden="true">${initial}</span>
            <div class="account-meta">
              <h2 class="card-title">${displayName}</h2>
              ${email ? html`<p class="eyebrow">${email}</p>` : ""}
              <p class="eyebrow">Argon2id session · Zero-retention SMS parsing</p>
            </div>
          </div>
        </section>

        ${reconciliationNotice(reconcileData)}

        <section class="card" aria-label="Appearance settings">
          <div class="card-head">
            <h2 class="card-title">Appearance</h2>
            <span class="eyebrow" id="theme-state-label">${isDark ? "Dark mode" : "Light mode"}</span>
          </div>
          <div class="account-row">
            <div>
              <strong>Theme</strong>
              <p class="eyebrow">Switch between crisp light mode and dark mode.</p>
            </div>
            <button
              type="button"
              id="account-theme-btn"
              class="theme-circle-btn"
              aria-label="${isDark ? "Switch to light mode" : "Switch to dark mode"}"
              aria-pressed="${isDark ? "true" : "false"}"
              title="${isDark ? "Switch to Light" : "Switch to Dark"}"
            >
              ${icon("contrast")}
            </button>
          </div>
        </section>

        <section class="card" aria-label="Sync and tools">
          <div class="card-head">
            <h2 class="card-title">Sync &amp; Tools</h2>
          </div>
          <div class="stack">
            <a href="#import" class="btn btn-primary btn-block">Import Statement PDF &amp; Receipts</a>
            <a href="#onboarding" class="btn btn-soft btn-block">SMS Token &amp; Forwarder Setup</a>
          </div>
        </section>

        <section class="card" aria-label="Session and account actions">
          <div class="card-head">
            <h2 class="card-title">Session &amp; Account</h2>
          </div>
          <div class="stack">
            <button type="button" id="account-logout-btn" class="btn btn-soft btn-block">Log out</button>
            <button type="button" id="account-delete-btn" class="btn btn-danger btn-block">Delete account</button>
          </div>
        </section>
      </div>
    `,
  );

  const themeBtn = outlet.querySelector("#account-theme-btn");
  const themeLabel = outlet.querySelector("#theme-state-label");
  const logoutBtn = outlet.querySelector("#account-logout-btn");
  const deleteBtn = outlet.querySelector("#account-delete-btn");

  themeBtn?.addEventListener("click", () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    applyTheme(next);
    const nowDark = next === "dark";
    themeBtn.setAttribute("aria-pressed", nowDark ? "true" : "false");
    themeBtn.setAttribute("aria-label", nowDark ? "Switch to light mode" : "Switch to dark mode");
    themeBtn.title = nowDark ? "Switch to Light" : "Switch to Dark";
    if (themeLabel) themeLabel.textContent = nowDark ? "Dark mode" : "Light mode";
    showToast(nowDark ? "Dark mode enabled." : "Light mode enabled.");
  });

  logoutBtn?.addEventListener("click", async () => {
    logoutBtn.disabled = true;
    logoutBtn.textContent = "Logging out…";
    try {
      await signOut();
      setState({ user: null });
    } catch (err) {
      showToast(err?.message || "Could not log out.");
      logoutBtn.disabled = false;
      logoutBtn.textContent = "Log out";
    }
  });

  deleteBtn?.addEventListener("click", async () => {
    const confirmed = window.confirm(
      "Permanently delete your account and all ledger entries? This cannot be undone.",
    );
    if (!confirmed) return;

    deleteBtn.disabled = true;
    deleteBtn.textContent = "Deleting account…";
    try {
      await api.delete("/auth/me");
      showToast("Account deleted.");
      setState({ user: null });
    } catch (err) {
      showToast(err?.message || "Could not delete account.");
      deleteBtn.disabled = false;
      deleteBtn.textContent = "Delete account";
    }
  });
}