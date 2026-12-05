import { $, html, setHTML } from "../lib/dom.js";
import { toMinor } from "../lib/money.js";
import { api } from "../api/client.js";
import { showToast } from "./toast.js";
import { trackImportJob } from "../lib/import-jobs.js";

const KINDS = [
  ["expense", "Expense"],
  ["income", "Income"],
  ["transfer", "Transfer"],
  ["import", "Import PDF"],
];

const STATEMENT_PROVIDERS = [
  { id: "auto", name: "Auto-detect", tag: "Smart match", keywords: "auto detect any" },
  { id: "mpesa", name: "Safaricom M-Pesa", tag: "Mobile money", keywords: "safaricom mpesa m-pesa till paybill" },
  { id: "coop", name: "Co-operative Bank", tag: "Bank", keywords: "co-op coop cooperative yea app bank" },
  { id: "equity", name: "Equity Bank", tag: "Bank", keywords: "equity equitel eazzy bank" },
  { id: "etica", name: "Etica Capital MMF", tag: "MMF", keywords: "etica mmf wealth money market" },
];

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function runBackgroundStatementImport(file, { provider, accountId }) {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("provider_key", provider || "auto");
  if (accountId) fd.append("account_id", accountId);

  showToast("Uploading statement…");

  api
    .upload("/import/statement", fd)
    .then((res) => {
      if (res?.job_id) {
        trackImportJob(res);
        showToast("Processing in background — keep browsing.");
      } else {
        showToast("Statement finished processing.");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }
    })
    .catch((err) => {
      showToast(err?.message || "Statement upload failed.");
    });
}

export async function openEntrySheet(prefill = {}) {
  const sheet = $("#sheet");
  if (!sheet) return;

  const close = () => {
    if (typeof sheet.close === "function" && sheet.open) sheet.close();
    else sheet.removeAttribute("open");
  };

  let accounts = [];
  try {
    const res = await api.get("/accounts");
    accounts = res.accounts || [];
  } catch {
    accounts = [];
  }

  const wallets = accounts.filter((a) => a.kind === "asset" || a.kind === "liability");
  const expenseCats = accounts.filter((a) => a.kind === "expense");
  const incomeCats = accounts.filter((a) => a.kind === "income");

  const draft = {
    kind: prefill.kind || prefill.defaultKind || "expense",
    title: prefill.title || "",
    amount: prefill.amount != null ? String(prefill.amount) : "",
    occurredOn: prefill.occurredOn || todayIso(),
    accountId: prefill.accountId || wallets[0]?.id || "",
    toAccountId: prefill.toAccountId || wallets[1]?.id || wallets[0]?.id || "",
    categoryId: prefill.categoryId || "",
    fee: prefill.fee != null ? String(prefill.fee) : "",
    note: prefill.note || "",
    provider: prefill.provider || "auto",
    providerQuery: "",
    pdfFile: null,
  };

  function captureForm() {
    const form = sheet.querySelector("#entry-form");
    if (!form) return;
    draft.title = form.elements.title?.value ?? draft.title;
    draft.amount = form.elements.amount?.value ?? draft.amount;
    draft.occurredOn = form.elements.occurred_on?.value ?? draft.occurredOn;
    draft.accountId = form.elements.account_id?.value ?? draft.accountId;
    if (form.elements.to_account_id) draft.toAccountId = form.elements.to_account_id.value;
    if (form.elements.category_id) draft.categoryId = form.elements.category_id.value;
    if (form.elements.fee) draft.fee = form.elements.fee.value;
    draft.note = form.elements.note?.value ?? draft.note;
  }

  function renderProviderOptions() {
    const listEl = sheet.querySelector("#provider-list");
    if (!listEl) return;
    const q = draft.providerQuery.trim().toLowerCase();
    const filtered = q
      ? STATEMENT_PROVIDERS.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.tag.toLowerCase().includes(q) ||
            p.keywords.includes(q),
        )
      : STATEMENT_PROVIDERS;

    if (filtered.length === 0) {
      setHTML(listEl, html`<p class="eyebrow" style="padding: 8px 10px;">No matching bank or MMF found.</p>`);
      return;
    }

    setHTML(
      listEl,
      filtered
        .map(
          (p) => html`
            <button
              type="button"
              class="provider-option"
              data-provider-id="${p.id}"
              aria-selected="${draft.provider === p.id ? "true" : "false"}"
            >
              <span>${p.name}</span>
              <span class="provider-tag">${p.tag}</span>
            </button>
          `,
        )
        .join(""),
    );
  }

  function renderImportForm() {
    const selectedProvider =
      STATEMENT_PROVIDERS.find((p) => p.id === draft.provider) || STATEMENT_PROVIDERS[0];

    setHTML(
      sheet,
      html`
        <div class="sheet-body stack">
          <div class="sheet-head">
            <h2 class="sheet-title">Import PDF statement</h2>
            <button type="button" id="sheet-close" class="icon-btn" aria-label="Close">✕</button>
          </div>

          <div class="chips" role="group" aria-label="Action type">
            ${KINDS.map(
              ([val, label]) => html`
                <button type="button" class="chip-btn" data-entry-kind="${val}"
                  aria-pressed="${draft.kind === val ? "true" : "false"}">${label}</button>
              `,
            )}
          </div>

          <form id="import-form" class="stack" novalidate>
            <label class="field">
              <span>Search bank, mobile money, or MMF</span>
              <input
                class="input"
                id="provider-search"
                type="search"
                placeholder="Type M-Pesa, Co-op, Etica, Cytonn…"
                value="${draft.providerQuery}"
                autocomplete="off"
              >
            </label>

            <div id="provider-list" class="provider-list" role="listbox" aria-label="Statement provider"></div>

            <p class="eyebrow">Selected parser: <strong>${selectedProvider.name}</strong></p>

            ${wallets.length
              ? html`
                  <label class="field">
                    <span>Target wallet / MMF (optional)</span>
                    <select class="input" name="import_account_id">
                      <option value="">Auto-match or create from statement</option>
                      ${wallets.map(
                        (w) => html`<option value="${w.id}">${w.name}</option>`,
                      )}
                    </select>
                  </label>
                `
              : ""}

            <label class="file-drop" for="pdf-file-input">
              <strong id="pdf-file-label">
                ${draft.pdfFile ? draft.pdfFile.name : "Choose PDF statement"}
              </strong>
              <span class="eyebrow">
                ${draft.pdfFile
                  ? `${(draft.pdfFile.size / (1024 * 1024)).toFixed(2)} MB · Ready to upload`
                  : "Runs in the background so you can keep using SyncHela"}
              </span>
              <input id="pdf-file-input" name="file" type="file" accept="application/pdf,.pdf">
            </label>

            <p id="import-err" class="form-error" role="alert" hidden></p>

            <button type="submit" id="import-submit" class="btn btn-primary btn-block">
              Start background import
            </button>
          </form>
        </div>
      `,
    );

    sheet.querySelector("#sheet-close")?.addEventListener("click", close);

    sheet.querySelectorAll("[data-entry-kind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        draft.kind = btn.dataset.entryKind;
        renderCurrent();
      });
    });

    renderProviderOptions();

    const searchInput = sheet.querySelector("#provider-search");
    searchInput?.addEventListener("input", (e) => {
      draft.providerQuery = e.target.value;
      renderProviderOptions();
    });

    sheet.querySelector("#provider-list")?.addEventListener("click", (e) => {
      const opt = e.target.closest("[data-provider-id]");
      if (!opt) return;
      draft.provider = opt.dataset.providerId;
      renderImportForm();
    });

    const fileInput = sheet.querySelector("#pdf-file-input");
    fileInput?.addEventListener("change", () => {
      const picked = fileInput.files?.[0] || null;
      draft.pdfFile = picked;
      const labelEl = sheet.querySelector("#pdf-file-label");
      if (labelEl && picked) labelEl.textContent = picked.name;
    });

    const importForm = sheet.querySelector("#import-form");
    const errEl = sheet.querySelector("#import-err");
    importForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!draft.pdfFile) {
        errEl.textContent = "Select a PDF statement first.";
        errEl.hidden = false;
        return;
      }
      const accountId = importForm.elements.import_account_id?.value || "";
      const fileToUpload = draft.pdfFile;
      close();
      runBackgroundStatementImport(fileToUpload, {
        provider: draft.provider,
        accountId,
      });
    });
  }

  function renderForm() {
    const isTransfer = draft.kind === "transfer";
    const cats = draft.kind === "income" ? incomeCats : expenseCats;

    setHTML(
      sheet,
      html`
        <div class="sheet-body stack">
          <div class="sheet-head">
            <h2 class="sheet-title">Record transaction</h2>
            <button type="button" id="sheet-close" class="icon-btn" aria-label="Close">✕</button>
          </div>

          <div class="chips" role="group" aria-label="Transaction kind">
            ${KINDS.map(
              ([val, label]) => html`
                <button type="button" class="chip-btn" data-entry-kind="${val}"
                  aria-pressed="${draft.kind === val ? "true" : "false"}">${label}</button>
              `,
            )}
          </div>

          <form id="entry-form" class="stack" novalidate>
            <label class="field">
              <span>Amount (KES)</span>
              <input class="input" name="amount" type="number" step="0.01" min="0.01"
                     inputmode="decimal" placeholder="0.00" value="${draft.amount}" required>
            </label>

            <label class="field">
              <span>${isTransfer ? "Description" : "Title / Payee"}</span>
              <input class="input" name="title" type="text"
                     placeholder="${isTransfer ? "M-Pesa to Ziidi" : "Naivas Supermarket"}"
                     value="${draft.title}" required>
            </label>

            <div class="grid-cards">
              <label class="field">
                <span>${isTransfer ? "From wallet" : "Wallet"}</span>
                <select class="input" name="account_id">
                  ${wallets.map(
                    (w) => html`<option value="${w.id}" ?selected="${w.id === draft.accountId}">${w.name}</option>`,
                  )}
                </select>
              </label>

              ${isTransfer
                ? html`
                    <label class="field">
                      <span>To wallet</span>
                      <select class="input" name="to_account_id">
                        ${wallets.map(
                          (w) => html`<option value="${w.id}" ?selected="${w.id === draft.toAccountId}">${w.name}</option>`,
                        )}
                      </select>
                    </label>
                  `
                : html`
                    <label class="field">
                      <span>Category</span>
                      <select class="input" name="category_id">
                        <option value="">Uncategorised</option>
                        ${cats.map(
                          (c) => html`<option value="${c.id}" ?selected="${c.id === draft.categoryId}">${c.name}</option>`,
                        )}
                      </select>
                    </label>
                  `}
            </div>

            <div class="grid-cards">
              <label class="field">
                <span>Date</span>
                <input class="input" name="occurred_on" type="date" value="${draft.occurredOn}" required>
              </label>

              ${draft.kind === "expense"
                ? html`
                    <label class="field">
                      <span>Fee (KES, optional)</span>
                      <input class="input" name="fee" type="number" step="0.01" min="0"
                             inputmode="decimal" placeholder="0.00" value="${draft.fee}">
                    </label>
                  `
                : ""}
            </div>

            <label class="field">
              <span>Note (optional)</span>
              <input class="input" name="note" type="text" placeholder="Receipt # or details" value="${draft.note}">
            </label>

            <p id="entry-err" class="form-error" role="alert" hidden></p>

            <button type="submit" id="entry-submit" class="btn btn-primary btn-block">Save entry</button>
          </form>
        </div>
      `,
    );

    sheet.querySelector("#sheet-close")?.addEventListener("click", close);

    sheet.querySelectorAll("[data-entry-kind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        captureForm();
        draft.kind = btn.dataset.entryKind;
        draft.categoryId = "";
        renderCurrent();
      });
    });

    const form = sheet.querySelector("#entry-form");
    const errEl = sheet.querySelector("#entry-err");
    const submitBtn = sheet.querySelector("#entry-submit");

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      captureForm();

      const amountMinor = toMinor(draft.amount);
      const feeMinor = draft.kind === "expense" && draft.fee ? toMinor(draft.fee) : 0;

      if (!amountMinor || amountMinor <= 0) {
        errEl.textContent = "Enter a valid amount greater than zero.";
        errEl.hidden = false;
        return;
      }
      if (!draft.title.trim()) {
        errEl.textContent = "Enter a title or description.";
        errEl.hidden = false;
        return;
      }
      if (!draft.accountId) {
        errEl.textContent = "Select a wallet.";
        errEl.hidden = false;
        return;
      }
      if (draft.kind === "transfer" && (!draft.toAccountId || draft.toAccountId === draft.accountId)) {
        errEl.textContent = "Choose two different wallets for a transfer.";
        errEl.hidden = false;
        return;
      }

      errEl.hidden = true;
      submitBtn.disabled = true;
      submitBtn.textContent = "Saving…";

      try {
        await api.post("/transactions", {
          kind: draft.kind,
          title: draft.title.trim(),
          amount_minor: amountMinor,
          occurred_at: `${draft.occurredOn}T12:00:00+03:00`,
          account_id: draft.accountId,
          category_id: draft.kind === "transfer" ? null : draft.categoryId || null,
          to_account_id: draft.kind === "transfer" ? draft.toAccountId : null,
          fee_minor: feeMinor || 0,
          note: draft.note.trim() || null,
        });
        close();
        showToast("Entry saved.");
        if (typeof prefill.onSaved === "function") prefill.onSaved();
        else window.dispatchEvent(new Event("hashchange"));
      } catch (err) {
        errEl.textContent = err?.message || "Could not save entry.";
        errEl.hidden = false;
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Save entry";
      }
    });
  }

  function renderCurrent() {
    if (draft.kind === "import") renderImportForm();
    else renderForm();
  }

  renderCurrent();
  if (typeof sheet.showModal === "function" && !sheet.open) sheet.showModal();
  else sheet.setAttribute("open", "");
}