import { api, isAbort } from "../api/client.js";
import { html, setHTML } from "../lib/dom.js";
import { icon } from "../components/icon.js";
import { notice } from "../components/notice.js";
import { showToast } from "../components/toast.js";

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

  let categories = [];
  try {
    const res = await api.get("/accounts", { signal });
    const all = res.accounts || [];
    categories = all.filter((a) => a.kind === "expense" || a.kind === "income");
  } catch (err) {
    if (isAbort(err)) return;
    throw err;
  }
  if (signal.aborted) return;

  const reload = () => render(outlet, { signal });

  const expenseCats = categories.filter((c) => c.kind === "expense");
  const incomeCats = categories.filter((c) => c.kind === "income");

  const renderGroup = (title, items, emptyMsg) => html`
    <section class="card stack" aria-label="${title}">
      <div class="card-head">
        <h2 class="card-title">${title}</h2>
        <span class="eyebrow">${items.length}</span>
      </div>
      ${items.length === 0
        ? html`<p class="eyebrow">${emptyMsg}</p>`
        : html`
            <ul class="rows">
              ${items.map(
                (c) => html`
                  <li class="row" data-cat-id="${c.id}">
                    <span class="tile">${icon("list")}</span>
                    <div class="row-main">
                      <span class="row-title">${c.name}</span>
                      <span class="row-meta">${c.kind}</span>
                    </div>
                    <div class="chips">
                      <button type="button" class="chip-btn" data-rename-id="${c.id}" data-rename-name="${c.name}">
                        Rename
                      </button>
                      <button type="button" class="chip-btn" data-delete-id="${c.id}" data-delete-name="${c.name}">
                        Delete
                      </button>
                    </div>
                  </li>
                `,
              )}
            </ul>
          `}
    </section>
  `;

  setHTML(
    outlet,
    html`
      <div class="stack">
        <section class="card stack" aria-labelledby="new-cat-title">
          <div class="card-head">
            <h2 id="new-cat-title" class="card-title">Add category</h2>
            <button type="button" id="retro-cat-btn" class="chip-btn">Categorize past entries</button>
          </div>
          <form id="create-cat-form" class="grid-cards" novalidate>
            <label class="field">
              <span>Category name</span>
              <input class="input" name="name" type="text" placeholder="e.g. Groceries, Utilities, Side Hustle" required>
            </label>
            <label class="field">
              <span>Type</span>
              <select class="input" name="kind">
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </label>
            <div style="grid-column: 1 / -1;">
              <button type="submit" id="create-cat-submit" class="btn btn-primary btn-block">Create category</button>
            </div>
          </form>
          <p id="cat-err" class="form-error" role="alert" hidden></p>
        </section>

        ${renderGroup("Expense categories", expenseCats, "No expense categories yet.")}
        ${renderGroup("Income categories", incomeCats, "No income categories yet.")}

        ${categories.length === 0
          ? notice({ title: "Manage your categories", body: "Create categories here to organize expenses and income across your ledger." })
          : ""}
      </div>
    `,
  );

  const form = outlet.querySelector("#create-cat-form");
  const errEl = outlet.querySelector("#cat-err");
  const submitBtn = outlet.querySelector("#create-cat-submit");

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = (form.elements.name?.value || "").trim();
    const kind = form.elements.kind?.value || "expense";
    if (!name) {
      errEl.textContent = "Enter a category name.";
      errEl.hidden = false;
      return;
    }

    errEl.hidden = true;
    submitBtn.disabled = true;
    try {
      await api.post("/accounts", { name, kind });
      showToast(`Created "${name}".`);
      await reload();
    } catch (err) {
      errEl.textContent = err?.message || "Could not create category.";
      errEl.hidden = false;
    } finally {
      submitBtn.disabled = false;
    }
  });

  outlet.querySelector("#retro-cat-btn")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const res = await api.post("/categories/recategorize", {});
      const updated = res?.updated ?? res?.count ?? 0;
      showToast(`Updated ${updated} past ${updated === 1 ? "transaction" : "transactions"}.`);
    } catch (err) {
      showToast(err?.message || "Retroactive categorization endpoint will run once wired on backend.");
    } finally {
      btn.disabled = false;
    }
  });

  outlet.addEventListener("click", async (e) => {
    const renameBtn = e.target.closest("[data-rename-id]");
    if (renameBtn) {
      const id = renameBtn.dataset.renameId;
      const current = renameBtn.dataset.renameName || "";
      const next = window.prompt("Rename category", current);
      if (!next || !next.trim() || next.trim() === current) return;
      try {
        await api.patch(`/accounts/${id}`, { name: next.trim() });
        showToast("Category renamed.");
        await reload();
      } catch (err) {
        showToast(err?.message || "Could not rename category.");
      }
      return;
    }

    const delBtn = e.target.closest("[data-delete-id]");
    if (delBtn) {
      const id = delBtn.dataset.deleteId;
      const name = delBtn.dataset.deleteName || "this category";
      if (!window.confirm(`Delete "${name}"?`)) return;
      try {
        await api.del(`/accounts/${id}`);
        showToast(`Deleted "${name}".`);
        await reload();
      } catch (err) {
        showToast(err?.message || "Could not delete category.");
      }
    }
  });
}