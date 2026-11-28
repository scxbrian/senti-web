import { html, setHTML } from "../lib/dom.js";
import { openEntrySheet } from "../components/entry-sheet.js";

export function render(outlet) {
  setHTML(
    outlet,
    html`
      <div class="stack">
        <section class="card stack">
          <div class="card-head">
            <div>
              <h2 class="card-title">Scan receipt</h2>
              <p class="eyebrow">Snap or upload a receipt photo to log an expense.</p>
            </div>
          </div>

          <label class="file-drop" for="receipt-input">
            <input id="receipt-input" type="file" accept="image/*" capture="environment" class="visually-hidden">
            <span id="receipt-label">Tap to take photo or choose receipt image…</span>
          </label>

          <img id="receipt-preview" alt="Selected receipt" class="receipt-preview" hidden>

          <button type="button" id="receipt-log-btn" class="btn btn-primary btn-block">
            Log expense from receipt
          </button>
        </section>
      </div>
    `,
  );

  const input = outlet.querySelector("#receipt-input");
  const label = outlet.querySelector("#receipt-label");
  const preview = outlet.querySelector("#receipt-preview");
  const logBtn = outlet.querySelector("#receipt-log-btn");

  let objectUrl = null;

  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file) return;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    label.textContent = file.name;
    preview.src = objectUrl;
    preview.hidden = false;
  });

  logBtn.addEventListener("click", () => {
    openEntrySheet({ defaultKind: "expense" });
  });

  return () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  };
}