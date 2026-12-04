import { api, isAbort } from "../api/client.js";
import { html, setHTML } from "../lib/dom.js";
import { icon } from "../components/icon.js";
import { notice } from "../components/notice.js";
import { showToast } from "../components/toast.js";

const SYSTEM_PROTECTED = new Set(["Uncategorised", "Uncategorised Income", "Fees"]);

const QUICK_SUGGESTIONS = {
  income: [
    "Client & Freelance",
    "Business & Sales",
    "Gifts & Family",
    "Refunds & Reversals",
    "Chama & Group Payouts",
    "Allowances & Grants",
    "Dividends & MMF",
    "Consulting & Retainers",
  ],
  expense: [
    "Subscriptions & Software",
    "Personal Care",
    "Education & Books",
    "Charity & Giving",
    "Debt & Loan Repayment",
    "Travel & Trips",
  ],
};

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
  const existingNames = new Set(categories.map((c) => c.name.toLowerCase()));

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
              ${items.map((c) => {
                const isProtected = SYSTEM_PROTECTED.has(c.name);
                return html`
                  <li class="row" data-cat-id="${c.id}">
                    <span class="tile">${icon(c.kind === "income" ? "income" : "tag")}</span>
                    <div class="row-main">
                      <span class="row-title">${c.name}</span>
                      <span class="row-meta">Tap to view totals &amp; entries</span>
                    </div>
                    <div class="chips">
                      ${isProtected
                        ? ""
                        : html`
                            <button
                              type="button"
                              class="chip-btn"
                              data-rename-id="${c.id}"
                              data-rename-name="${c.name}"
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              class="chip-btn"
                              data-delete-id="${c.id}"
                              data-delete-name="${c.name}"
                            >
                              Delete
                            </button>
                          `}
                    </div>
                  </li>
                `;
              })}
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
            <button type="button" id="retro-cat-btn" class="chip-btn">Auto-categorize past</button>
          </div>
          <form id="create-cat-form" class="stack" novalidate>
            <div class="grid-cards">
              <label class="field">
                <span>Category name</span>
                <input
                  class="input"
                  id="cat-name-input"
                  name="name"
                  type="text"
                  placeholder="e.g. Client & Freelance, Chama Payouts, Groceries"
                  required
                >
              </label>
              <label class="field">
                <span>Type</span>
                <select class="input" id="cat-kind-select" name="kind">
                  <option value="income">Income (Money In)</option>
                  <option value="expense" selected>Expense (Money Out)</option>
                </select>
              </label>
            </div>
            <div id="cat-suggestions" class="chips" aria-label="One-tap category ideas"></div>
            <button type="submit" id="create-cat-submit" class="btn btn-primary btn-block">Create category</button>
          </form>
          <p id="cat-err" class="form-error" role="alert" hidden></p>
        </section>

        ${renderGroup("Income categories", incomeCats, "No income categories yet.")}
        ${renderGroup("Expense categories", expenseCats, "No expense categories yet.")}

        ${categories.length === 0
          ? notice({
              title: "Manage your categories",
              body: "Create categories here to organize expenses and income across your ledger.",
            })
          : ""}
      </div>
    `,
  );

  const form = outlet.querySelector("#create-cat-form");
  const nameInput = outlet.querySelector("#cat-name-input");
  const kindSelect = outlet.querySelector("#cat-kind-select");
  const suggestionsEl = outlet.querySelector("#cat-suggestions");
  const errEl = outlet.querySelector("#cat-err");
  const submitBtn = outlet.querySelector("#create-cat-submit");

  function renderSuggestions() {
    const kind = kindSelect?.value || "expense";
    const ideas = (QUICK_SUGGESTIONS[kind] || []).filter((s) => !existingNames.has(s.toLowerCase()));
    if (!suggestionsEl) return;
    if (ideas.length === 0) {
      suggestionsEl.replaceChildren();
      return;
    }
    setHTML(
      suggestionsEl,
      html`${ideas.map(
        (label) => html`<button type="button" class="chip-btn" data-quick-add="${label}">+ ${label}</button>`,
      )}`,
    );
  }

  renderSuggestions();
  kindSelect?.addEventListener("change", renderSuggestions);

  async function createCategory(name, kind) {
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
  }

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = (nameInput?.value || "").trim();
    const kind = kindSelect?.value || "expense";
    if (!name) {
      errEl.textContent = "Enter a category name.";
      errEl.hidden = false;
      return;
    }
    await createCategory(name, kind);
  });

  outlet.querySelector("#retro-cat-btn")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const res = await api.post("/categories/recategorize", {});
      const updated = res?.updated ?? res?.count ?? 0;
      showToast(`Updated ${updated} past ${updated === 1 ? "transaction" : "transactions"}.`);
    } catch (err) {
      showToast(err?.message || "Could not run auto-categorization.");
    } finally {
      btn.disabled = false;
    }
  });

  outlet.addEventListener("click", async (e) => {
    const quickBtn = e.target.closest("[data-quick-add]");
    if (quickBtn) {
      const label = quickBtn.dataset.quickAdd;
      const kind = kindSelect?.value || "expense";
      if (label) await createCategory(label, kind);
      return;
    }

    const renameBtn = e.target.closest("[data-rename-id]");
    if (renameBtn) {
      e.stopPropagation();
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
      e.stopPropagation();
      const id = delBtn.dataset.deleteId;
      const name = delBtn.dataset.deleteName || "this category";
      if (!window.confirm(`Delete "${name}"? Existing entries will move to Uncategorised.`)) return;
      try {
        await api.del(`/accounts/${id}`);
        showToast(`Deleted "${name}".`);
        await reload();
      } catch (err) {
        showToast(err?.message || "Could not delete category.");
      }
      return;
    }

    const row = e.target.closest("[data-cat-id]");
    if (row) {
      location.hash = `#category/${encodeURIComponent(row.dataset.catId)}`;
    }
  });
}