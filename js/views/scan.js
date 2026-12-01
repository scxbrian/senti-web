import { html, setHTML } from "../lib/dom.js";
import { api } from "../api/client.js";
import { formatKES, toMinor } from "../lib/money.js";
import { openEntrySheet } from "../components/entry-sheet.js";
import { showToast } from "../components/toast.js";

const TESSERACT_CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
let tesseractPromise = null;

function loadTesseract() {
  if (window.Tesseract?.recognize) return Promise.resolve(window.Tesseract);
  if (tesseractPromise) return tesseractPromise;

  tesseractPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${TESSERACT_CDN}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(window.Tesseract), { once: true });
      existing.addEventListener("error", () => reject(new Error("Failed to load OCR engine")), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = TESSERACT_CDN;
    script.async = true;
    script.onload = () => resolve(window.Tesseract);
    script.onerror = () => reject(new Error("Failed to load OCR engine"));
    document.head.appendChild(script);
  });

  return tesseractPromise;
}

async function downscaleToDataUrl(file, maxDim = 1000, quality = 0.82) {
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

async function buildOcrCanvas(file) {
  if (typeof createImageBitmap !== "function") return null;

  let bitmap = null;
  try {
    bitmap = await createImageBitmap(file);
    // Focus on central receipt column to reduce dark background noise
    const sx = Math.round(bitmap.width * 0.2);
    const sy = Math.round(bitmap.height * 0.08);
    const sw = Math.max(1, Math.round(bitmap.width * 0.6));
    const sh = Math.max(1, Math.round(bitmap.height * 0.84));

    const targetW = Math.min(1400, sw);
    const targetH = Math.max(1, Math.round((sh / sw) * targetW));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext("2d", { willReadFrequently: false });
    if (!ctx) return null;
    ctx.filter = "grayscale(1) contrast(1.45)";
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, targetW, targetH);
    return canvas;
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

async function runReceiptOcr(source) {
  if (!source) return "";
  const Tesseract = await loadTesseract();
  if (!Tesseract?.recognize) return "";
  const result = await Tesseract.recognize(source, "eng");
  return (result?.data?.text || "").trim();
}

function normalizeReceipt(rawRes) {
  const r = rawRes?.receipt || rawRes?.data || rawRes;
  if (!r || typeof r !== "object") return null;

  let totalMinor = Number(r.total_minor ?? r.amount_minor ?? 0) || 0;
  if (!totalMinor && r.total != null) {
    totalMinor = toMinor(String(r.total));
  }

  let vatMinor = Number(r.vat_minor ?? r.tax_minor ?? 0) || 0;
  if (!vatMinor && (r.vat != null || r.tax != null)) {
    vatMinor = toMinor(String(r.vat ?? r.tax));
  }

  const merchant = String(r.merchant || r.merchant_name || r.payee || r.vendor || "").trim();
  const occurredOn = String(r.occurred_on || r.date || r.receipt_date || "").slice(0, 10);
  const invoiceNumber = String(r.invoice_number || r.receipt_number || r.ref || "").trim();
  const qrUrl = String(r.qr_url || "").trim();

  const hasAny = Boolean(merchant || totalMinor || occurredOn || invoiceNumber || qrUrl);
  if (!hasAny) return null;

  return {
    merchant,
    total_minor: totalMinor,
    vat_minor: vatMinor,
    occurred_on: occurredOn,
    invoice_number: invoiceNumber,
    qr_url: qrUrl,
  };
}

function buildReceiptNote(parsed) {
  const noteParts = [];
  if (parsed?.invoice_number) noteParts.push(`Invoice: ${parsed.invoice_number}`);
  if (parsed?.vat_minor) noteParts.push(`VAT: ${formatKES(parsed.vat_minor)}`);
  if (parsed?.qr_url) noteParts.push(`KRA: ${parsed.qr_url}`);
  return noteParts.join(" · ");
}

async function findMatchingTransaction(parsed) {
  if (!parsed?.total_minor) return null;
  const month = (parsed.occurred_on || "").slice(0, 7);
  try {
    const res = await api.get("/transactions", {
      query: month ? { month, limit: 200, offset: 0 } : { limit: 100, offset: 0 },
    });
    const txs = res?.transactions || [];
    const targetAmt = Number(parsed.total_minor);
    const targetDate = (parsed.occurred_on || "").slice(0, 10);
    const merchantWords = (parsed.merchant || "")
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3);

    let match = txs.find(
      (t) =>
        (t.kind === "expense" || t.kind === "fee") &&
        Number(t.amount_minor) === targetAmt &&
        (!targetDate || String(t.occurred_at || "").slice(0, 10) === targetDate),
    );

    if (!match && merchantWords.length > 0) {
      match = txs.find((t) => {
        if (t.kind !== "expense" && t.kind !== "fee") return false;
        if (Number(t.amount_minor) !== targetAmt) return false;
        const title = (t.title || "").toLowerCase();
        return merchantWords.some((w) => title.includes(w));
      });
    }

    return match || null;
  } catch {
    return null;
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
              <p class="eyebrow">Snap a KRA eTIMS / till receipt or paste receipt text to match or log an expense.</p>
            </div>
          </div>

          <label class="file-drop" for="receipt-input">
            <input id="receipt-input" type="file" accept="image/*" capture="environment" class="visually-hidden">
            <span id="receipt-label">Tap to take photo or choose receipt image…</span>
          </label>

          <img id="receipt-preview" alt="Selected receipt" class="receipt-preview" hidden>

          <label class="field">
            <span>Receipt text or KRA QR link (optional)</span>
            <textarea id="receipt-raw-text" class="input" rows="4"
              placeholder="Auto-filled from QR code or receipt OCR, or paste receipt lines…"></textarea>
          </label>

          <div id="receipt-summary" class="notice" hidden></div>

          <div id="receipt-match" class="card stack" hidden>
            <div class="card-head">
              <h3 class="card-title">Matching transaction found</h3>
              <span id="match-amount" class="amount num"></span>
            </div>
            <p id="match-meta" class="row-meta"></p>
            <div class="chips">
              <button type="button" id="match-attach-btn" class="btn btn-primary">Attach receipt to match</button>
              <button type="button" id="match-new-btn" class="chip-btn">Log as new expense anyway</button>
            </div>
          </div>

          <div class="stack">
            <button type="button" id="receipt-log-btn" class="btn btn-primary btn-block">
              Extract &amp; review expense
            </button>
            <button type="button" id="receipt-manual-btn" class="chip-btn">
              Open blank expense form
            </button>
          </div>
        </section>
      </div>
    `,
  );

  const input = outlet.querySelector("#receipt-input");
  const label = outlet.querySelector("#receipt-label");
  const preview = outlet.querySelector("#receipt-preview");
  const rawTextEl = outlet.querySelector("#receipt-raw-text");
  const summaryEl = outlet.querySelector("#receipt-summary");
  const matchBox = outlet.querySelector("#receipt-match");
  const matchAmtEl = outlet.querySelector("#match-amount");
  const matchMetaEl = outlet.querySelector("#match-meta");
  const matchAttachBtn = outlet.querySelector("#match-attach-btn");
  const matchNewBtn = outlet.querySelector("#match-new-btn");
  const logBtn = outlet.querySelector("#receipt-log-btn");
  const manualBtn = outlet.querySelector("#receipt-manual-btn");

  let detectedQr = null;
  let lastParsed = null;
  let matchedTx = null;

  function openPrefilledSheet(parsed) {
    openEntrySheet({
      kind: "expense",
      title: parsed?.merchant || "",
      amount: parsed?.total_minor ? (parsed.total_minor / 100).toFixed(2) : "",
      occurredOn: parsed?.occurred_on ? String(parsed.occurred_on).slice(0, 10) : "",
      note: buildReceiptNote(parsed),
    });
  }

  async function requestReceiptParse() {
    const rawText = rawTextEl.value.trim();
    if (!detectedQr && !rawText) return null;

    const rawRes = await api.post("/import/receipt", {
      qr_text: detectedQr || null,
      raw_text: rawText || null,
    });
    return normalizeReceipt(rawRes);
  }

  async function analyzeReceipt() {
    const parsed = await requestReceiptParse();
    lastParsed = parsed;

    if (!parsed) {
      summaryEl.textContent =
        "No receipt fields extracted yet. Edit the text above or tap 'Open blank expense form'.";
      summaryEl.hidden = false;
      matchBox.hidden = true;
      matchedTx = null;
      return null;
    }

    const parts = [];
    if (parsed.merchant) parts.push(`Merchant: ${parsed.merchant}`);
    if (parsed.total_minor) parts.push(`Total: ${formatKES(parsed.total_minor)}`);
    if (parsed.vat_minor) parts.push(`VAT: ${formatKES(parsed.vat_minor)}`);
    if (parsed.occurred_on) parts.push(`Date: ${parsed.occurred_on}`);
    if (parsed.invoice_number) parts.push(`Ref: ${parsed.invoice_number}`);

    summaryEl.textContent = parts.join(" · ");
    summaryEl.hidden = false;

    matchedTx = await findMatchingTransaction(parsed);
    if (matchedTx) {
      matchAmtEl.textContent = formatKES(matchedTx.amount_minor);
      const dateStr = String(matchedTx.occurred_at || "").slice(0, 10);
      const acctName = matchedTx.account?.name || "Wallet";
      matchMetaEl.textContent = `${matchedTx.title} · ${acctName}${dateStr ? ` · ${dateStr}` : ""}`;
      matchBox.hidden = false;
    } else {
      matchBox.hidden = true;
    }

    return parsed;
  }

  rawTextEl.addEventListener("input", () => {
    lastParsed = null;
    matchedTx = null;
    matchBox.hidden = true;
  });

  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;

    detectedQr = null;
    lastParsed = null;
    matchedTx = null;
    matchBox.hidden = true;
    label.textContent = file.name;
    summaryEl.textContent = "Reading receipt image & QR code…";
    summaryEl.hidden = false;

    const thumbUrl = await downscaleToDataUrl(file);
    if (thumbUrl) {
      preview.src = thumbUrl;
      preview.hidden = false;
    } else {
      preview.removeAttribute("src");
      preview.hidden = true;
    }

    detectedQr = await detectQrFromFile(file);

    let ocrError = null;
    const ocrCanvas = await buildOcrCanvas(file);
    try {
      summaryEl.textContent = detectedQr
        ? "KRA QR detected — reading receipt text with OCR…"
        : "Running OCR on receipt image…";
      const ocrText = await runReceiptOcr(ocrCanvas || thumbUrl || file);
      if (ocrText) {
        rawTextEl.value = ocrText;
      } else if (detectedQr) {
        rawTextEl.value = detectedQr;
      }
    } catch (err) {
      ocrError = err?.message || "OCR failed";
      if (detectedQr && !rawTextEl.value.trim()) {
        rawTextEl.value = detectedQr;
      }
    } finally {
      if (ocrCanvas) {
        ocrCanvas.width = 0;
        ocrCanvas.height = 0;
      }
    }

    try {
      const parsed = await analyzeReceipt();
      if (!parsed && ocrError) {
        summaryEl.textContent = `${ocrError} — paste receipt text above or tap 'Open blank expense form'.`;
        summaryEl.hidden = false;
      }
    } catch (err) {
      summaryEl.textContent =
        err?.message || "Could not parse receipt details. Edit text above or enter manually.";
      summaryEl.hidden = false;
    }
  });

  matchAttachBtn?.addEventListener("click", async () => {
    if (!matchedTx) return;
    matchAttachBtn.disabled = true;
    try {
      const receiptNote = buildReceiptNote(lastParsed) || "KRA receipt verified";
      const mergedNote = matchedTx.note ? `${matchedTx.note} · ${receiptNote}` : receiptNote;
      await api.patch(`/transactions/${matchedTx.id}`, {
        note: mergedNote,
        ...(lastParsed?.merchant && !matchedTx.title ? { title: lastParsed.merchant } : {}),
      });
      showToast("Receipt attached to existing transaction.");
      matchBox.hidden = true;
      matchedTx = null;
    } catch (err) {
      showToast(err?.message || "Could not attach receipt to transaction.");
    } finally {
      matchAttachBtn.disabled = false;
    }
  });

  matchNewBtn?.addEventListener("click", () => {
    openPrefilledSheet(lastParsed);
  });

  manualBtn?.addEventListener("click", () => {
    openEntrySheet({ kind: "expense" });
  });

  logBtn.addEventListener("click", async () => {
    logBtn.disabled = true;
    logBtn.textContent = "Reading receipt…";
    try {
      const parsed = lastParsed || (await analyzeReceipt().catch(() => null));
      if (!parsed) {
        showToast("No receipt details extracted yet — add receipt text or open blank form.");
        return;
      }
      openPrefilledSheet(parsed);
    } finally {
      logBtn.disabled = false;
      logBtn.textContent = "Extract & review expense";
    }
  });

  return () => {
    preview.removeAttribute("src");
  };
}