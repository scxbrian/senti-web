import { api, isAbort } from "../api/client.js";
import { html, setHTML } from "../lib/dom.js";
import { formatKES } from "../lib/money.js";
import { formatDayLong } from "../lib/dates.js";
import { icon } from "../components/icon.js";
import { errorNotice } from "../components/notice.js";
import { showToast } from "../components/toast.js";

const PHONE_RE = /^(?:\+?254|0)[17]\d{8}$/;

function extractRuleTarget(tx) {
  const ref = (tx.counterparty_ref || "").trim();
  if (ref) {
    const digits = ref.replace(/[\s\-()]/g, "");
    if (PHONE_RE.test(digits)) {
      return { matchType: "counterparty_ref", matchValue: digits, label: digits, isPhone: true };
    }
    return { matchType: "counterparty_ref", matchValue: ref, label: `Account/Till ${ref}`, isPhone: false };
  }

  const rawName = (tx.counterparty_name || tx.title || "")
    .replace(/^(?:Sent to|Received from|Pochi La Biashara ·)\s+/i, "")
    .trim();
  if (!rawName) return null;

  const digits = rawName.replace(/[\s\-()]/g, "");
  if (PHONE_RE.test(digits)) {
    return { matchType: "counterparty_ref", matchValue: digits, label: digits, isPhone: true };
  }

  return { matchType: "merchant_key", matchValue: rawName, label: rawName, isPhone: false };
}

function formatTimestamp(tx) {
  if (tx.occurred_at) {
    const d = new Date(tx.occurred_at);
    if (!Number.isNaN(d.getTime())) {
      const dateStr = d.toLocaleDateString("en-KE", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
      const timeStr = d.toLocaleTimeString("en-KE", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
      return `${dateStr} · ${timeStr}`;
    }
  }
  return formatDayLong(tx.occurred_on);
}

function directionMeta(tx) {
  if (tx.kind === "income") {
    return {
      iconName: "income",
      sign: "+",
      tone: "pos",
      status: "Received",
      bg: "var(--pos-wash)",
      fg: "var(--pos-ink)",
    };
  }
  if (tx.kind === "transfer") {
    return {
      iconName: "transfer",
      sign: "",
      tone: "neutral",
      status: tx.to_account?.name ? `Moved to ${tx.to_account.name}` : "Transfer",
      bg: "var(--accent-wash)",
      fg: "var(--accent)",
    };
  }
  return {
    iconName: "expense",
    sign: "-",
    tone: "neg",
    status: "Sent",
    bg: "var(--neg-wash)",
    fg: "var(--neg-ink)",
  };
}

function cleanSpotlightQuery(tx) {
  return (tx.counterparty_name || tx.title || "")
    .replace(/^(?:Sent to|Received from)\s+/i, "")
    .trim();
}

export async function render(outlet, { signal, params }) {
  const txId = params?.id;
  if (!txId) {
    location.hash = "#ledger";
    return;
  }

  setHTML(
    outlet,
    html`
      <div class="stack">
        <div class="skeleton skeleton--strip"></div>
        <div class="skeleton skeleton--hero"></div>
        <div class="skeleton skeleton--card"></div>
      </div>
    `,
  );

  let tx = null;
  let categories = [];

  async function fetchAll() {
    const [txRes, acctRes] = await Promise.all([
      api.get(`/transactions/${encodeURIComponent(txId)}`, { signal }),
      api.get("/accounts", { signal }).catch(() => ({ accounts: [] })),
    ]);
    tx = txRes.transaction;
    categories = (acctRes.accounts || []).filter((a) => a.kind === tx.kind);
  }

  try {
    await fetchAll();
  } catch (err) {
    if (isAbort(err)) return;
    setHTML(outlet, errorNotice(err));
    return;
  }
  if (signal.aborted || !tx) return;

  let editingField = null; // "title" | "category" | "note" | null
  let showRawNarration = false;

  function paint() {
    const dir = directionMeta(tx);
    const ruleTarget = tx.kind === "expense" ? extractRuleTarget(tx) : null;
    const isUncategorised = tx.kind === "expense" && (!tx.category || tx.category === "Uncategorised");
    const acctLine =
      tx.kind === "transfer" && tx.to_account?.name
        ? `${tx.account?.name || "Account"} → ${tx.to_account.name}`
        : tx.account?.name || "Account";

    const rowStyle =
      "display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.9rem 0; border-bottom: 1px solid var(--line);";
    const lastRowStyle =
      "display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.9rem 0;";
    const leftGroupStyle = "display: flex; align-items: center; gap: 0.85rem; min-width: 0; flex: 1;";
    const iconWrapStyle =
      "width: 2.25rem; height: 2.25rem; border-radius: 12px; background: var(--surface-2); color: var(--ink-2); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;";

    setHTML(
      outlet,
      html`
        <div class="stack" style="padding-bottom: 2rem;">
          <!-- Top App Bar -->
          <header style="display: flex; align-items: center; justify-content: space-between; padding: 0.25rem 0;">
            <div style="display: flex; align-items: center; gap: 0.65rem;">
              <button type="button" id="tx-back-btn" class="icon-btn" aria-label="Back">←</button>
              <h2 class="card-title" style="font-size: var(--fs-lg); margin: 0;">Transaction</h2>
            </div>
            <button type="button" id="tx-share-btn" class="icon-btn" aria-label="Share receipt" title="Share receipt">
              ↗
            </button>
          </header>

          <!-- Centered Hero Receipt Summary -->
          <section style="text-align: center; padding: 0.75rem 0.5rem 0.25rem;">
            <div
              style="width: 3.5rem; height: 3.5rem; border-radius: 999px; background: ${dir.bg}; color: ${dir.fg}; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 0.75rem;"
            >
              ${icon(dir.iconName)}
            </div>

            <div>
              <button
                type="button"
                id="tx-spotlight-jump"
                style="background: none; border: 0; color: var(--ink); font: inherit; font-weight: 700; font-size: 1.05rem; cursor: pointer; display: inline-flex; align-items: center; gap: 0.35rem;"
                title="View all-time history for ${cleanSpotlightQuery(tx)}"
              >
                <span>${tx.title}</span>
                <span aria-hidden="true" style="color: var(--ink-3);">›</span>
              </button>
            </div>

            <div
              class="num"
              style="font-size: 2rem; font-weight: 800; letter-spacing: -0.02em; margin-top: 0.35rem; color: ${dir.tone === "pos"
                ? "var(--pos-ink)"
                : dir.tone === "neg"
                  ? "var(--neg-ink)"
                  : "var(--ink)"};"
            >
              ${dir.sign}${formatKES(tx.amount_minor)}
            </div>

            <p class="eyebrow" style="margin-top: 0.2rem; font-weight: 600;">${dir.status}</p>
            <p class="eyebrow" style="margin-top: 0.15rem;">${formatTimestamp(tx)} · ${acctLine}</p>
          </section>

          ${isUncategorised && ruleTarget
            ? html`
                <div class="notice">
                  <strong>${ruleTarget.isPhone ? "Personal phone transfer" : "Uncategorised payment"}</strong>
                  <p class="eyebrow">
                    Tap <strong>Category</strong> below to classify ${ruleTarget.label} and auto-remember future entries.
                  </p>
                </div>
              `
            : ""}

          <!-- Details Card -->
          <div class="stack" style="gap: 0.45rem;">
            <h3 class="eyebrow" style="padding-left: 0.25rem; font-weight: 700;">Details</h3>
            <section class="card" style="padding: 0.25rem 1.15rem;">
              <div style="${rowStyle}">
                <div style="${leftGroupStyle}">
                  <span style="${iconWrapStyle}">${icon("bank")}</span>
                  <div>
                    <div style="font-weight: 600; font-size: var(--fs-sm);">Account</div>
                    <div class="eyebrow">${acctLine}</div>
                  </div>
                </div>
              </div>

              ${tx.external_ref
                ? html`
                    <div style="${rowStyle}">
                      <div style="${leftGroupStyle}">
                        <span style="${iconWrapStyle}">#</span>
                        <div>
                          <div style="font-weight: 600; font-size: var(--fs-sm);">Reference code</div>
                          <div class="eyebrow num" style="letter-spacing: 0.03em;">${tx.external_ref}</div>
                        </div>
                      </div>
                      <button type="button" id="tx-copy-ref" class="icon-btn" aria-label="Copy reference code" title="Copy code">
                        ⧉
                      </button>
                    </div>
                  `
                : ""}

              <div style="${tx.balance_after_minor != null ? rowStyle : lastRowStyle}">
                <div style="${leftGroupStyle}">
                  <span style="${iconWrapStyle}">${icon("tag")}</span>
                  <div>
                    <div style="font-weight: 600; font-size: var(--fs-sm);">Transaction fee</div>
                    <div class="eyebrow num">${formatKES(tx.fee_minor || 0)}</div>
                  </div>
                </div>
              </div>

              ${tx.balance_after_minor != null
                ? html`
                    <div style="${lastRowStyle}">
                      <div style="${leftGroupStyle}">
                        <span style="${iconWrapStyle}">${icon("wallet")}</span>
                        <div>
                          <div style="font-weight: 600; font-size: var(--fs-sm);">Balance after</div>
                          <div class="eyebrow num">${formatKES(tx.balance_after_minor)}</div>
                        </div>
                      </div>
                    </div>
                  `
                : ""}
            </section>
          </div>

          <!-- Your Notes & Classification Card -->
          <div class="stack" style="gap: 0.45rem;">
            <h3 class="eyebrow" style="padding-left: 0.25rem; font-weight: 700;">Your notes</h3>
            <section class="card" style="padding: 0.25rem 1.15rem;">
              <!-- Name / Title -->
              <div style="${rowStyle}">
                <div style="${leftGroupStyle}">
                  <span style="${iconWrapStyle}">✎</span>
                  <div style="flex: 1; min-width: 0;">
                    <div style="font-weight: 600; font-size: var(--fs-sm);">Name</div>
                    ${editingField === "title"
                      ? html`
                          <form id="tx-title-form" style="display: flex; gap: 0.5rem; margin-top: 0.4rem;">
                            <input class="input" name="title" value="${tx.title}" required autofocus>
                            <button type="submit" class="btn btn-primary">Save</button>
                          </form>
                        `
                      : html`<div class="eyebrow">${tx.title}</div>`}
                  </div>
                </div>
                ${editingField === "title"
                  ? ""
                  : html`<button type="button" class="icon-btn" data-edit-field="title" aria-label="Edit name">✎</button>`}
              </div>

              <!-- Category -->
              ${categories.length > 0
                ? html`
                    <div style="${rowStyle}">
                      <div style="${leftGroupStyle}">
                        <span style="${iconWrapStyle}">${icon("tag")}</span>
                        <div style="flex: 1; min-width: 0;">
                          <div style="font-weight: 600; font-size: var(--fs-sm);">Category</div>
                          ${editingField === "category"
                            ? html`
                                <form id="tx-cat-form" class="stack" style="margin-top: 0.45rem; gap: 0.5rem;">
                                  <select class="input" name="category_id">
                                    ${categories.map(
                                      (c) =>
                                        html`<option value="${c.id}" ?selected="${c.name === tx.category}">${c.name}</option>`,
                                    )}
                                  </select>
                                  ${ruleTarget
                                    ? html`
                                        <label style="display: flex; align-items: center; gap: 0.5rem; font-size: var(--fs-xs); color: var(--ink-2);">
                                          <input type="checkbox" name="remember_rule" checked>
                                          <span>Always categorize <strong>${ruleTarget.label}</strong> this way</span>
                                        </label>
                                      `
                                    : ""}
                                  <button type="submit" class="btn btn-primary">Apply category</button>
                                </form>
                              `
                            : html`<div class="eyebrow">${tx.category || "Uncategorised"}</div>`}
                        </div>
                      </div>
                      ${editingField === "category"
                        ? ""
                        : html`<button type="button" class="icon-btn" data-edit-field="category" aria-label="Change category">›</button>`}
                    </div>
                  `
                : ""}

              <!-- Note -->
              <div style="${tx.note ? rowStyle : lastRowStyle}">
                <div style="${leftGroupStyle}">
                  <span style="${iconWrapStyle}">≡</span>
                  <div style="flex: 1; min-width: 0;">
                    <div style="font-weight: 600; font-size: var(--fs-sm);">Note</div>
                    ${editingField === "note"
                      ? html`
                          <form id="tx-note-form" style="display: flex; gap: 0.5rem; margin-top: 0.4rem;">
                            <input class="input" name="note" value="${tx.note || ""}" placeholder="Add a note…" autofocus>
                            <button type="submit" class="btn btn-primary">Save</button>
                          </form>
                        `
                      : html`<div class="eyebrow">${tx.note || "Add a note"}</div>`}
                  </div>
                </div>
                ${editingField === "note"
                  ? ""
                  : html`<button type="button" class="icon-btn" data-edit-field="note" aria-label="Edit note">✎</button>`}
              </div>

              <!-- Original SMS / Statement Narration -->
              ${tx.note
                ? html`
                    <div style="${lastRowStyle}">
                      <div style="${leftGroupStyle}">
                        <span style="${iconWrapStyle}">💬</span>
                        <div style="flex: 1; min-width: 0;">
                          <div style="font-weight: 600; font-size: var(--fs-sm);">Original statement / SMS narration</div>
                          ${showRawNarration
                            ? html`<p class="eyebrow" style="margin-top: 0.35rem; word-break: break-word;">${tx.note}</p>`
                            : html`<div class="eyebrow">Tap to inspect raw source text</div>`}
                        </div>
                      </div>
                      <button type="button" id="tx-toggle-raw" class="icon-btn" aria-label="Toggle raw text">
                        ${showRawNarration ? "▴" : "›"}
                      </button>
                    </div>
                  `
                : ""}
            </section>
          </div>
        </div>
      `,
    );

    // Wire events
    outlet.querySelector("#tx-back-btn")?.addEventListener("click", () => {
      if (window.history.length > 1) window.history.back();
      else location.hash = "#ledger";
    });

    outlet.querySelector("#tx-share-btn")?.addEventListener("click", async () => {
      const summaryText = `${tx.title}: ${dir.sign}${formatKES(tx.amount_minor)} (${formatTimestamp(tx)})${
        tx.external_ref ? ` · Ref: ${tx.external_ref}` : ""
      }`;
      if (navigator.share) {
        try {
          await navigator.share({ title: tx.title, text: summaryText });
          return;
        } catch {
          /* fall back to clipboard */
        }
      }
      await navigator.clipboard?.writeText(summaryText);
      showToast("Receipt summary copied.");
    });

    outlet.querySelector("#tx-spotlight-jump")?.addEventListener("click", () => {
      const q = cleanSpotlightQuery(tx);
      if (q) sessionStorage.setItem("synchela_ledger_q", q);
      location.hash = "#ledger";
    });

    outlet.querySelector("#tx-copy-ref")?.addEventListener("click", async () => {
      if (!tx.external_ref) return;
      await navigator.clipboard?.writeText(tx.external_ref);
      showToast(`Copied ${tx.external_ref}`);
    });

    outlet.querySelector("#tx-toggle-raw")?.addEventListener("click", () => {
      showRawNarration = !showRawNarration;
      paint();
    });

    outlet.querySelectorAll("[data-edit-field]").forEach((btn) =>
      btn.addEventListener("click", () => {
        editingField = btn.dataset.editField;
        paint();
      }),
    );

    outlet.querySelector("#tx-title-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const val = e.target.elements.title.value.trim();
      if (!val) return;
      await api.patch(`/transactions/${tx.id}`, { title: val });
      tx.title = val;
      editingField = null;
      showToast("Name updated.");
      paint();
    });

    outlet.querySelector("#tx-note-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const val = e.target.elements.note.value.trim() || null;
      await api.patch(`/transactions/${tx.id}`, { note: val });
      tx.note = val;
      editingField = null;
      showToast("Note saved.");
      paint();
    });

    outlet.querySelector("#tx-cat-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const newCatId = e.target.elements.category_id.value;
      const rememberRule = Boolean(e.target.elements.remember_rule?.checked);
      const selectedCat = categories.find((c) => c.id === newCatId);
      if (!selectedCat) return;

      await api.patch(`/transactions/${tx.id}/category`, { category_id: newCatId });
      tx.category = selectedCat.name;

      let updatedPast = 0;
      if (rememberRule && ruleTarget && selectedCat.name !== "Uncategorised") {
        const res = await api.post("/rules", {
          match_type: ruleTarget.matchType,
          match_value: ruleTarget.matchValue,
          category_account_id: newCatId,
          apply_to_existing: true,
        });
        updatedPast = res?.updated_existing_entries || 0;
      }

      editingField = null;
      showToast(
        updatedPast > 0
          ? `Category saved & updated ${updatedPast} past ${updatedPast === 1 ? "entry" : "entries"}.`
          : "Category updated.",
      );
      paint();
    });
  }

  paint();
}