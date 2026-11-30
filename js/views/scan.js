import { html, setHTML } from "../lib/dom.js";
import { api } from "../api/client.js";
import { formatKES } from "../lib/money.js";
import { openEntrySheet } from "../components/entry-sheet.js";
import { showToast } from "../components/toast.js";

async function downscaleToDataUrl(file, maxDim = 960, quality = 0.78) {
  if (typeof createImageBitmap !== "function") return null;

  let bitmap = null;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d", { willReadFrequently: false });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);

    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    canvas.width = 0;
    canvas.height = 0;
    return dataUrl;
  } catch {
    return null;
  } finally {
    bitmap?.close?.();
  }
}

async function detectQrFromFile(file) {
  if (!("BarcodeDetector" in window) || typeof createImageBitmap !== "function") {
    return null;
  }

  const maxDim = 1280;
  let bitmap = null;

  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d", { willReadFrequently: false });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);

    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    const codes = await detector.detect(canvas);

    canvas.width = 0;
    canvas.height = 0;
    return codes?.[0]?.rawValue || null;
  } catch {
    return null;
  } finally {
    bitmap?.close?.();
  }
}

export function render(outlet) {
  setHTML(
    outlet,
    html`
      <div class="stack">
        <section class="card stack">
          <div class="card-head">
            <div>
              <h2 class="card-title">Scan receipt</h2>
              <p class="eyebrow">Snap a KRA eTIMS / till receipt or paste receipt text to prefill an expense.</p>
            </div>
          </div>

          <label class="file-drop" for="receipt-input">
            <input id="receipt-input" type="file" accept="image/*" capture="environment" class="visually-hidden">
            <span id="receipt-label">Tap to take photo or choose receipt image…</span>
          </label>

          <img id="receipt-preview" alt="Selected receipt" class="receipt-preview" hidden>

          <label class="field">
            <span>Receipt text or KRA QR link (optional)</span>
            <textarea id="receipt-raw-text" class="input" rows="3"
              placeholder="Auto-filled if KRA QR code is detected, or paste receipt lines…"></textarea>
          </label>

          <div id="receipt-summary" class="notice" hidden></div>

          <button type="button" id="receipt-log-btn" class="btn btn-primary btn-block">
            Extract &amp; review expense
          </button>
        </section>
      </div>
    `,
  );

  const input = outlet.querySelector("#receipt-input");
  const label = outlet.querySelector("#receipt-label");
  const preview = outlet.querySelector("#receipt-preview");
  const rawTextEl = outlet.querySelector("#receipt-raw-text");
  const summaryEl = outlet.querySelector("#receipt-summary");
  const logBtn = outlet.querySelector("#receipt-log-btn");

  let detectedQr = null;
  let lastParsed = null;

  async function analyzeReceipt() {
    const rawText = rawTextEl.value.trim();
    if (!detectedQr && !rawText) return null;

    const parsed = await api.post("/import/receipt", {
      qr_text: detectedQr || null,
      raw_text: rawText || null,
    });
    lastParsed = parsed;

    const parts = [];
    if (parsed.merchant) parts.push(`Merchant: ${parsed.merchant}`);
    if (parsed.total_minor) parts.push(`Total: ${formatKES(parsed.total_minor)}`);
    if (parsed.vat_minor) parts.push(`VAT: ${formatKES(parsed.vat_minor)}`);
    if (parsed.invoice_number) parts.push(`Ref: ${parsed.invoice_number}`);

    if (parts.length > 0) {
      summaryEl.textContent = parts.join(" · ");
      summaryEl.hidden = false;
    }
    return parsed;
  }

  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;

    detectedQr = null;
    lastParsed = null;
    label.textContent = file.name;

    const thumbUrl = await downscaleToDataUrl(file);
    if (thumbUrl) {
      preview.src = thumbUrl;
      preview.hidden = false;
    } else {
      preview.removeAttribute("src");
      preview.hidden = true;
    }

    detectedQr = await detectQrFromFile(file);
    if (detectedQr) {
      rawTextEl.value = detectedQr;
      showToast("KRA QR code detected.");
      await analyzeReceipt().catch(() => {});
    }
  });

  logBtn.addEventListener("click", async () => {
    logBtn.disabled = true;
    logBtn.textContent = "Reading receipt…";
    try {
      const parsed = lastParsed || (await analyzeReceipt().catch(() => null));
      const noteParts = [];
      if (parsed?.invoice_number) noteParts.push(`Invoice: ${parsed.invoice_number}`);
      if (parsed?.vat_minor) noteParts.push(`VAT: ${formatKES(parsed.vat_minor)}`);
      if (parsed?.qr_url) noteParts.push(`KRA: ${parsed.qr_url}`);

      openEntrySheet({
        defaultKind: "expense",
        prefill: {
          title: parsed?.merchant || "",
          amount: parsed?.total_minor ? (parsed.total_minor / 100).toFixed(2) : "",
          occurredOn: parsed?.occurred_on || "",
          note: noteParts.join(" · "),
        },
      });
    } finally {
      logBtn.disabled = false;
      logBtn.textContent = "Extract & review expense";
    }
  });

  return () => {
    preview.removeAttribute("src");
  };
}