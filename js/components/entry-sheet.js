import { $, html, setHTML } from "../lib/dom.js";
import { parseKES } from "../lib/money.js";
import { todayISO } from "../lib/dates.js";
import { api } from "../api/client.js";
import { showToast } from "./toast.js";

function nairobiTimestamp(dateISO) {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `${dateISO}T${hh}:${mm}:${ss}+03:00`;
}

export async function openEntrySheet({ defaultKind = "expense", prefill = {}, onSaved } = {}) {
  const sheet = $("#sheet");
  if (!sheet) return;

  setHTML(
    sheet,
    html`
      <div class="sheet-body">
        <div class="sheet-head">
          <h2 class="sheet-title">Record transaction</h2>
          <button type="button" id="sheet-close" class="icon-btn" aria-label="Close">✕</button>
        </div>
        <p class="eyebrow">Loading accounts…</p>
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

  let accounts = [];
  try {
    const res = await api.get("/accounts");
    accounts = res.accounts || [];
  } catch (err) {
    setHTML(
      sheet,
      html`
        <div class="sheet-body">
          <div class="sheet-head">
            <h2 class="sheet-title">Record transaction</h2>
            <button type="button" id="sheet-close" class="icon-btn" aria-label="Close">✕</button>
          </div>
          <p class="form-error">${err?.message || "Could not load accounts."}</p>
        </div>
      `,
    );
    sheet.querySelector("#sheet-close")?.addEventListener("click", close);
    return;
  }

  const wallets = accounts.filter((a) => a.kind === "asset" || a.kind === "liability");
  const expenseCats = accounts.filter((a) => a.kind === "expense");
  const incomeCats = accounts.filter((a) => a.kind === "income");

  if (wallets.length === 0) {
    setHTML(
      sheet,
      html`
        <div class="sheet-body stack">
          <div class="sheet-head">
            <h2 class="sheet-title">Create your first wallet</h2>
            <button type="button" id="sheet-close" class="icon-btn" aria-label="Close">✕</button>
          </div>
          <p class="eyebrow">Add an account such as M-Pesa, Bank, or Cash before logging a transaction.</p>
          <form id="quick-wallet-form" class="stack">
            <label class="field">
              <span>Wallet name</span>
              <input class="input" name="name" value="M-Pesa" required>
            </label>
            <label class="field">
              <span>Type</span>
              <select class="input" name="subtype">
                <option value="mpesa">M-Pesa</option>
                <option value="bank">Bank</option>
                <option value="cash">Cash</option>
                <option value="mmf">Money Market Fund (MMF)</option>
              </select>
            </label>
            <button type="submit" class="btn btn-primary btn-block">Create wallet &amp; continue</button>
          </form>
        </div>
      `,
    );
    sheet.querySelector("#sheet-close")?.addEventListener("click", close);
    sheet.querySelector("#quick-wallet-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api.post("/accounts", {
          name: String(fd.get("name") || "").trim(),
          kind: "asset",
          subtype: String(fd.get("subtype") || "mpesa"),
        });
        openEntrySheet({ defaultKind, onSaved });
      } catch (err) {
        showToast(err?.message || "Could not create wallet.");
      }
    });
    return;
  }

  let kind = defaultKind;

  function renderForm() {
    const cats = kind === "income" ? incomeCats : expenseCats;
    const isTransfer = kind === "transfer";

    setHTML(
      sheet,
      html`
        <div class="sheet-body stack">
          <div class="sheet-head">
            <h2 class="sheet-title">New entry</h2>
            <button type="button" id="sheet-close" class="icon-btn" aria-label="Close">✕</button>
          </div>

          <div class="chips" role="group" aria-label="Transaction kind">
            <button type="button" class="chip-btn" data-entry-kind="expense" aria-pressed="${String(kind === "expense")}">Expense</button>
            <button type="button" class="chip-btn" data-entry-kind="income" aria-pressed="${String(kind === "income")}">Income</button>
            <button type="button" class="chip-btn" data-entry-kind="transfer" aria-pressed="${String(kind === "transfer")}">Transfer</button>
          </div>

          <form id="entry-form" class="stack" novalidate>
            <label class="field">
              <span>Amount (KES)</span>
              <input class="input" name="amount" inputmode="decimal" placeholder="0.00" required>
            </label>

            <label class="field">
              <span>Title</span>
              <input class="input" name="title" placeholder="${isTransfer ? "Move to M-Pesa" : "Naivas groceries"}" required>
            </label>

            <div class="grid-2">
              <label class="field">
                <span>${isTransfer ? "From wallet" : "Wallet"}</span>
                <select class="input" name="account_id">
                  ${wallets.map((w) => html`<option value="${w.id}">${w.name}</option>`)}
                </select>
              </label>

              ${isTransfer
                ? html`
                    <label class="field">
                      <span>To wallet</span>
                      <select class="input" name="to_account_id">
                        ${wallets.map((w, idx) => html`<option value="${w.id}" ?selected="${idx === Math.min(1, wallets.length - 1)}">${w.name}</option>`)}
                      </select>
                    </label>
                  `
                : html`
                    <label class="field">
                      <span>Category</span>
                      <select class="input" name="category_id">
                        <option value="">Uncategorised</option>
                        ${cats.map((c) => html`<option value="${c.id}">${c.name}</option>`)}
                      </select>
                    </label>
                  `}
            </div>

            <div class="grid-2">
              <label class="field">
                <span>Date</span>
                <input class="input" type="date" name="occurred_on" value="${todayISO()}" required>
              </label>

              <label class="field">
                <span>Transaction fee (KES)</span>
                <input class="input" name="fee" inputmode="decimal" placeholder="0">
              </label>
            </div>

            <label class="field">
              <span>Note (optional)</span>
              <input class="input" name="note" placeholder="Any context for later">
            </label>

            <p id="entry-error" class="form-error" role="alert" hidden></p>

            <button type="submit" id="entry-submit" class="btn btn-primary btn-block">Save transaction</button>
          </form>
        </div>
      `,
    );

    sheet.querySelector("#sheet-close")?.addEventListener("click", close);
    sheet.querySelectorAll("[data-entry-kind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        kind = btn.dataset.entryKind;
        renderForm();
      });
    });

    const form = sheet.querySelector("#entry-form");
    const errEl = sheet.querySelector("#entry-error");
    const submitBtn = sheet.querySelector("#entry-submit");

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const amountMinor = parseKES(form.elements.amount.value);
      const feeRaw = form.elements.fee.value.trim();
      const feeMinor = feeRaw ? parseKES(feeRaw) : 0;
      const title = form.elements.title.value.trim();
      const accountId = form.elements.account_id.value;
      const occurredOn = form.elements.occurred_on.value;
      const note = form.elements.note.value.trim() || null;

      if (!amountMinor || amountMinor <= 0) {
        errEl.textContent = "Enter a valid amount in KES.";
        errEl.hidden = false;
        return;
      }
      if (feeMinor === null || feeMinor < 0) {
        errEl.textContent = "Enter a valid fee amount (or leave blank).";
        errEl.hidden = false;
        return;
      }
      if (!title) {
        errEl.textContent = "Enter a title for this entry.";
        errEl.hidden = false;
        return;
      }

      const payload = {
        kind,
        title,
        amount_minor: amountMinor,
        occurred_at: nairobiTimestamp(occurredOn),
        account_id: accountId,
        fee_minor: feeMinor,
        note,
      };

      if (kind === "transfer") {
        const toId = form.elements.to_account_id?.value;
        if (!toId || toId === accountId) {
          errEl.textContent = "Choose two different wallets for a transfer.";
          errEl.hidden = false;
          return;
        }
        payload.to_account_id = toId;
      } else {
        const catId = form.elements.category_id?.value;
        payload.category_id = catId || null;
      }

      errEl.hidden = true;
      submitBtn.disabled = true;
      submitBtn.textContent = "Saving…";

      try {
        await api.post("/transactions", payload);
        close();
        showToast("Transaction recorded.");
        if (typeof onSaved === "function") onSaved();
        else window.dispatchEvent(new Event("hashchange"));
      } catch (err) {
        errEl.textContent = err?.message || "Could not save transaction.";
        errEl.hidden = false;
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Save transaction";
      }
    });
  }

  renderForm();
}