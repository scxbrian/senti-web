import { html, setHTML } from "../lib/dom.js";
import { api } from "../api/client.js";
import { getState, setState } from "../state.js";
import { showToast } from "../components/toast.js";

function appName() {
  return window.FINANCE_CONFIG?.appName || "Senti";
}

function finishOnboarding(user) {
  if (user?.id) {
    try {
      localStorage.removeItem(`onboarding_pending:${user.id}`);
      localStorage.setItem(`onboarding_done:${user.id}`, "1");
    } catch {
      /* ignore */
    }
  }
  location.hash = "#overview";
  setState({ user: { ...user } });
}

export function render(outlet) {
  const brand = appName();
  const user = getState().user;
  const firstName = (user?.display_name || "there").split(/\s+/)[0];

  setHTML(
    outlet,
    html`
      <div class="onboard-shell">
        <div class="onboard-card">
          <header class="onboard-head">
            <span class="onboard-step">Step 1 of 1 · Account Setup</span>
            <h1 class="onboard-title">Karibu, ${firstName}. How should we load your history?</h1>
            <p class="onboard-sub">
              Choose how to bring your Kenyan shilling activity into ${brand}. Raw SMS bodies are parsed and purged immediately.
            </p>
          </header>

          <div class="onboard-options">
            <!-- Path 1: SMS Sync (Android) -->
            <section class="onboard-option" aria-labelledby="opt-sms-title">
              <div class="onboard-option-head">
                <span class="tile">
                  <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#message"></use></svg>
                </span>
                <div>
                  <h2 id="opt-sms-title" class="onboard-option-title">Sync M-Pesa &amp; Bank SMS</h2>
                  <p class="onboard-option-desc">
                    Scan existing financial SMS on your Android phone (M-Pesa, Co-op, Ziidi, Etica) and auto-sync new alerts.
                  </p>
                </div>
              </div>

              <div id="sms-token-box" class="onboard-drawer" hidden>
                <p class="field-hint">
                  Paste this ingest token into your Android companion app or SMS forwarder. It is shown only once:
                </p>
                <div class="token-row">
                  <code id="sms-token-value" class="token-code">Generating…</code>
                  <button type="button" id="copy-token-btn" class="btn btn-soft">Copy</button>
                </div>
              </div>

              <button type="button" id="gen-sms-token-btn" class="btn btn-primary btn-block">
                Generate Android Sync Token
              </button>
            </section>

            <!-- Path 2: Statement PDF Upload -->
            <section class="onboard-option" aria-labelledby="opt-pdf-title">
              <div class="onboard-option-head">
                <span class="tile">
                  <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#list"></use></svg>
                </span>
                <div>
                  <h2 id="opt-pdf-title" class="onboard-option-title">Upload M-Pesa or Bank Statement</h2>
                  <p class="onboard-option-desc">
                    Import historical PDF statements from Safaricom M-Pesa or your bank (supports ID-protected PDFs).
                  </p>
                </div>
              </div>

              <form id="pdf-onboard-form" class="stack">
                <label class="file-drop" for="statement-file">
                  <input id="statement-file" name="statement" type="file" accept="application/pdf,.pdf" class="visually-hidden">
                  <span id="statement-file-label">Choose PDF statement…</span>
                </label>
                <div id="pdf-extra" class="stack" hidden>
                  <label class="field">
                    <span>PDF Password (National ID / PIN if protected)</span>
                    <input class="input" type="password" name="pdf_password" placeholder="Optional">
                  </label>
                  <button type="submit" id="upload-pdf-btn" class="btn btn-primary btn-block">Queue Statement Import</button>
                </div>
              </form>
            </section>
          </div>

          <!-- Starter Wallets -->
          <section class="onboard-wallets">
            <div class="onboard-wallets-head">
              <strong>Create starter wallets now</strong>
              <span>Sets up M-Pesa, Bank, and Cash so you can log transactions immediately.</span>
            </div>
            <button type="button" id="seed-wallets-btn" class="btn btn-soft btn-block">
              Create M-Pesa, Bank &amp; Cash Wallets
            </button>
          </section>

          <footer class="onboard-foot">
            <button type="button" id="finish-onboard-btn" class="btn btn-primary btn-block">
              Continue to my ledger
            </button>
          </footer>
        </div>
      </div>
    `,
  );

  const genTokenBtn = outlet.querySelector("#gen-sms-token-btn");
  const tokenBox = outlet.querySelector("#sms-token-box");
  const tokenValEl = outlet.querySelector("#sms-token-value");
  const copyBtn = outlet.querySelector("#copy-token-btn");
  const fileInput = outlet.querySelector("#statement-file");
  const fileLabel = outlet.querySelector("#statement-file-label");
  const pdfExtra = outlet.querySelector("#pdf-extra");
  const pdfForm = outlet.querySelector("#pdf-onboard-form");
  const seedWalletsBtn = outlet.querySelector("#seed-wallets-btn");
  const finishBtn = outlet.querySelector("#finish-onboard-btn");

  genTokenBtn.addEventListener("click", async () => {
    genTokenBtn.disabled = true;
    genTokenBtn.textContent = "Generating token…";
    try {
      const res = await api.post("/auth/tokens", {
        name: `Android Sync ${new Date().toISOString().slice(0, 10)}`,
        scope: "ingest",
      });
      tokenValEl.textContent = res.token;
      tokenBox.hidden = false;
      genTokenBtn.hidden = true;
      showToast("Ingest token created.");
    } catch (err) {
      showToast(err?.message || "Could not create sync token.");
      genTokenBtn.disabled = false;
      genTokenBtn.textContent = "Generate Android Sync Token";
    }
  });

  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(tokenValEl.textContent);
      copyBtn.textContent = "Copied";
      showToast("Token copied to clipboard.");
    } catch {
      showToast("Select and copy the token manually.");
    }
  });

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) {
      fileLabel.textContent = `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
      pdfExtra.hidden = false;
    }
  });

  pdfForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = fileInput.files?.[0];
    if (!file) return;

    const uploadBtn = outlet.querySelector("#upload-pdf-btn");
    const password = pdfForm.elements.pdf_password?.value || "";
    const fd = new FormData();
    fd.append("file", file);
    fd.append("provider_key", "auto");
    if (password) fd.append("password", password);

    uploadBtn.disabled = true;
    uploadBtn.textContent = "Importing statement…";
    try {
      const res = await api.upload("/import/statement", fd);
      showToast(
        `Imported ${res.imported} entries into ${res.account_name}` +
          (res.duplicates_skipped ? ` (${res.duplicates_skipped} duplicates skipped)` : "") +
          ".",
      );
      finishOnboarding(user);
    } catch (err) {
      showToast(err?.message || "Could not parse PDF statement.");
    } finally {
      uploadBtn.disabled = false;
      uploadBtn.textContent = "Queue Statement Import";
    }
  });

  seedWalletsBtn.addEventListener("click", async () => {
    seedWalletsBtn.disabled = true;
    seedWalletsBtn.textContent = "Creating wallets…";
    const starters = [
      { name: "M-Pesa", kind: "asset", subtype: "mpesa" },
      { name: "Bank", kind: "asset", subtype: "bank" },
      { name: "Cash", kind: "asset", subtype: "cash" },
    ];
    try {
      const existing = await api.get("/accounts");
      const names = new Set((existing.accounts || []).map((a) => a.name.toLowerCase()));
      for (const w of starters) {
        if (!names.has(w.name.toLowerCase())) {
          await api.post("/accounts", w);
        }
      }
      seedWalletsBtn.textContent = "Wallets ready (M-Pesa, Bank, Cash)";
      showToast("Starter wallets created.");
    } catch (err) {
      showToast(err?.message || "Could not create starter wallets.");
      seedWalletsBtn.disabled = false;
      seedWalletsBtn.textContent = "Create M-Pesa, Bank & Cash Wallets";
    }
  });

  finishBtn.addEventListener("click", () => finishOnboarding(user));
}