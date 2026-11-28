import { $, html, setHTML } from "../lib/dom.js";
import { formatKES } from "../lib/money.js";
import { formatDayLong } from "../lib/dates.js";
import { api } from "../api/client.js";
import { showToast } from "./toast.js";

export async function openTxDetailSheet(tx, { onUpdated } = {}) {
  const sheet = $("#sheet");
  if (!sheet || !tx) return;

  const close = () => {
    if (typeof sheet.close === "function" && sheet.open) sheet.close();
    else sheet.removeAttribute("open");
  };

  let categories = [];
  if (tx.kind === "expense" || tx.kind === "income") {
    try {
      const res = await api.get("/accounts");
      categories = (res.accounts || []).filter((a) => a.kind === tx.kind);
    } catch {
      categories = [];
    }
  }

  setHTML(
    sheet,
    html`
      <div class="sheet-body stack">
        <div class="sheet-head">
          <div>
            <h2 class="sheet-title">${tx.title}</h2>
            <p class="eyebrow">${formatDayLong(tx.occurred_on)} · ${tx.account?.name || ""}</p>
          </div>
          <button type="button" id="sheet-close" class="icon-btn" aria-label="Close">✕</button>
        </div>

        <div class="card">
          <span class="eyebrow">Amount</span>
          <div class="stat-value num">${formatKES(tx.amount_minor)}</div>
          ${tx.fee_minor ? html`<p class="eyebrow">Includes ${formatKES(tx.fee_minor)} fee</p>` : ""}
        </div>

        <form id="tx-edit-form" class="stack">
          <label class="field">
            <span>Title</span>
            <input class="input" name="title" value="${tx.title}" required>
          </label>

          ${categories.length > 0
            ? html`
                <label class="field">
                  <span>Category</span>
                  <select class="input" name="category_id">
                    <option value="">Keep current (${tx.category || "Uncategorised"})</option>
                    ${categories.map(
                      (c) => html`<option value="${c.id}" ?selected="${c.name === tx.category}">${c.name}</option>`,
                    )}
                  </select>
                </label>
              `
            : ""}

          <label class="field">
            <span>Note</span>
            <input class="input" name="note" value="${tx.note || ""}" placeholder="Add a note…">
          </label>

          <p id="tx-edit-err" class="form-error" role="alert" hidden></p>

          <button type="submit" id="tx-save-btn" class="btn btn-primary btn-block">Save changes</button>
        </form>
      </div>
    `,
  );

  if (typeof sheet.showModal === "function" && !sheet.open) sheet.showModal();
  else sheet.setAttribute("open", "");

  sheet.querySelector("#sheet-close")?.addEventListener("click", close);

  const form = sheet.querySelector("#tx-edit-form");
  const errEl = sheet.querySelector("#tx-edit-err");
  const saveBtn = sheet.querySelector("#tx-save-btn");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const newTitle = form.elements.title.value.trim();
    const newNote = form.elements.note.value.trim() || null;
    const newCatId = form.elements.category_id?.value || "";

    if (!newTitle) {
      errEl.textContent = "Title cannot be empty.";
      errEl.hidden = false;
      return;
    }

    errEl.hidden = true;
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving…";

    try {
      if (newTitle !== tx.title || newNote !== (tx.note || null)) {
        await api.patch(`/transactions/${tx.id}`, { title: newTitle, note: newNote });
      }
      if (newCatId) {
        const selectedName = categories.find((c) => c.id === newCatId)?.name;
        if (selectedName && selectedName !== tx.category) {
          await api.patch(`/transactions/${tx.id}/category`, { category_id: newCatId });
        }
      }
      close();
      showToast("Transaction updated.");
      if (typeof onUpdated === "function") onUpdated();
      else window.dispatchEvent(new Event("hashchange"));
    } catch (err) {
      errEl.textContent = err?.message || "Could not update transaction.";
      errEl.hidden = false;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save changes";
    }
  });
}