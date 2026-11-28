import { html, setHTML } from "../lib/dom.js";
import { signIn, signUp } from "../api/auth.js";
import { setState } from "../state.js";

export function failureMessage(err) {
  if (err?.code === "network") return "Can't reach the server. Check your connection and try again.";
  if (err?.code === "timeout") return "The server took too long to respond. Try again.";
  if (err?.code === "not_configured") return "No backend is configured for this site.";
  return err?.message || "Something went wrong. Try again.";
}

function appName() {
  return window.FINANCE_CONFIG?.appName || "Senti";
}

export function render(outlet) {
  const brand = appName();
  let mode = "signin"; // "signin" | "signup"

  setHTML(
    outlet,
    html`
      <div class="auth-shell">
        <section class="auth-hero" aria-label="${brand} overview">
          <!-- Architectural monochrome-indigo geometric landscape SVG -->
          <svg class="auth-hero-art" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs>
              <linearGradient id="ridge-1" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#6b6fe4" stop-opacity="0.34" />
                <stop offset="100%" stop-color="#181b2e" stop-opacity="0" />
              </linearGradient>
              <linearGradient id="ridge-2" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#ffffff" stop-opacity="0.09" />
                <stop offset="100%" stop-color="#ffffff" stop-opacity="0.01" />
              </linearGradient>
            </defs>
            <circle cx="640" cy="110" r="140" fill="url(#ridge-1)" />
            <path d="M0 430 Q190 310 380 395 T800 320 L800 600 L0 600 Z" fill="url(#ridge-2)" />
            <path d="M0 495 Q240 415 470 470 T800 420 L800 600 L0 600 Z" fill="rgb(107 111 228 / 0.14)" />
            <g stroke="rgb(255 255 255 / 0.07)" stroke-width="1" fill="none">
              <line x1="0" y1="160" x2="800" y2="160" />
              <line x1="0" y1="320" x2="800" y2="320" />
              <line x1="220" y1="0" x2="220" y2="600" />
              <line x1="580" y1="0" x2="580" y2="600" />
            </g>
          </svg>

          <div class="auth-hero-top">
            <div class="auth-brand-pill">
              <img src="assets/sentisvg.svg" alt="" width="22" height="22">
              <span>${brand}</span>
            </div>
            <button type="button" id="auth-theme-btn" class="auth-theme-btn" aria-label="Switch theme">
              <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#contrast"></use></svg>
            </button>
          </div>

          <div class="auth-hero-copy">
            <p class="auth-hero-kicker">Double-entry clarity · KES</p>
            <h2 class="auth-hero-headline">Every shilling across M-Pesa, bank, and Ziidi in one calm ledger.</h2>
          </div>

          <div class="auth-hero-points">
            <div class="auth-point">
              <span class="auth-point-badge">01</span>
              <div>
                <strong>Automatic M-Pesa &amp; Bank Sync</strong>
                <span>Transactions, tariffs, and internal transfers reconciled to the cent in Nairobi time.</span>
              </div>
            </div>
            <div class="auth-point">
              <span class="auth-point-badge">02</span>
              <div>
                <strong>Zero-Retention Message Privacy</strong>
                <span>SMS bodies are parsed in memory and purged immediately—never warehoused on disk.</span>
              </div>
            </div>
            <div class="auth-point">
              <span class="auth-point-badge">03</span>
              <div>
                <strong>Real Net Worth, Not Guesswork</strong>
                <span>Transfers between M-Pesa, Co-op, and Ziidi never inflate your monthly spending.</span>
              </div>
            </div>
          </div>
        </section>

        <section class="auth-panel" aria-labelledby="auth-title">
          <div class="auth-card">
            <header class="auth-header">
              <h1 id="auth-title" class="auth-title">Welcome back</h1>
              <p id="auth-subtitle" class="auth-subtitle">Sign in to open your ledger.</p>
            </header>

            <form id="auth-form" class="stack" novalidate>
              <label id="name-field" class="field" hidden>
                <span>Your name</span>
                <div class="input-wrap">
                  <svg class="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 20c1.8-3.6 5-5 8-5s6.2 1.4 8 5" />
                  </svg>
                  <input class="input" name="display_name" type="text" autocomplete="name"
                         placeholder="Brian Kennedy" maxlength="120">
                </div>
              </label>

              <label class="field">
                <span>Email</span>
                <div class="input-wrap">
                  <svg class="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="m3 7 9 6 9-6" />
                  </svg>
                  <input class="input" name="email" type="email" autocomplete="username" inputmode="email"
                         autocapitalize="none" spellcheck="false" placeholder="you@example.com" required>
                </div>
              </label>

              <label class="field">
                <span>Password</span>
                <div class="input-wrap input-wrap--password">
                  <svg class="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <rect x="4" y="11" width="16" height="9" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                  <input class="input" name="password" type="password" autocomplete="current-password"
                         placeholder="••••••••••••" required>
                  <button type="button" id="toggle-password" class="input-eye" aria-label="Show password">
                    <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  </button>
                </div>
                <span id="password-hint" class="field-hint" hidden>Use at least 12 characters—a short passphrase works best.</span>
              </label>

              <p id="auth-error" class="form-error" role="alert" hidden></p>

              <button type="submit" id="auth-submit" class="btn btn-primary btn-block">Sign in</button>
            </form>

            <div class="auth-switch">
              <span id="auth-switch-text">New to ${brand}?</span>
              <button type="button" id="auth-switch-btn" class="auth-switch-btn">Create an account</button>
            </div>

            <p class="auth-trust">Protected by Argon2id, httpOnly cookies, and zero-retention SMS parsing.</p>
          </div>
        </section>
      </div>
    `,
  );

  const form = outlet.querySelector("#auth-form");
  const titleEl = outlet.querySelector("#auth-title");
  const subtitleEl = outlet.querySelector("#auth-subtitle");
  const nameField = outlet.querySelector("#name-field");
  const passwordHint = outlet.querySelector("#password-hint");
  const errorEl = outlet.querySelector("#auth-error");
  const submitBtn = outlet.querySelector("#auth-submit");
  const switchText = outlet.querySelector("#auth-switch-text");
  const switchBtn = outlet.querySelector("#auth-switch-btn");
  const passwordInput = form.elements.password;
  const togglePwdBtn = outlet.querySelector("#toggle-password");

  // Wire the welcome screen theme button to the existing topbar theme toggle
  outlet.querySelector("#auth-theme-btn")?.addEventListener("click", () => {
    document.querySelector("#theme-toggle")?.click();
  });

  togglePwdBtn.addEventListener("click", () => {
    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";
    togglePwdBtn.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });

  function syncMode() {
    const isSignUp = mode === "signup";
    errorEl.hidden = true;
    nameField.hidden = !isSignUp;
    passwordHint.hidden = !isSignUp;
    passwordInput.autocomplete = isSignUp ? "new-password" : "current-password";
    titleEl.textContent = isSignUp ? "Create your account" : "Welcome back";
    subtitleEl.textContent = isSignUp
      ? "Set up your personal ledger in seconds."
      : "Sign in to open your ledger.";
    submitBtn.textContent = isSignUp ? "Create account" : "Sign in";
    switchText.textContent = isSignUp ? "Already have an account?" : `New to ${brand}?`;
    switchBtn.textContent = isSignUp ? "Sign in" : "Create an account";
    (isSignUp ? form.elements.display_name : form.elements.email).focus();
  }

  switchBtn.addEventListener("click", () => {
    mode = mode === "signin" ? "signup" : "signin";
    syncMode();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = form.elements.email.value.trim();
    const password = passwordInput.value;
    const displayName = form.elements.display_name.value.trim();

    if (mode === "signup" && !displayName) {
      errorEl.textContent = "Enter your name.";
      errorEl.hidden = false;
      form.elements.display_name.focus();
      return;
    }
    if (!email || !password) {
      errorEl.textContent = "Enter your email and password.";
      errorEl.hidden = false;
      return;
    }
    if (mode === "signup" && password.length < 12) {
      errorEl.textContent = "Use at least 12 characters for your password.";
      errorEl.hidden = false;
      passwordInput.focus();
      return;
    }

    errorEl.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = mode === "signup" ? "Creating account…" : "Signing in…";

    try {
      const user =
        mode === "signup"
          ? await signUp(email, displayName, password)
          : await signIn(email, password);
      if (mode === "signup" && user?.id) {
        try {
          localStorage.setItem(`onboarding_pending:${user.id}`, "1");
        } catch {
          /* ignore storage restrictions */
        }
      }
      setState({ user });
    } catch (err) {
      errorEl.textContent = failureMessage(err);
      errorEl.hidden = false;
      passwordInput.value = "";
      passwordInput.focus();
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = mode === "signup" ? "Create account" : "Sign in";
    }
  });

  outlet.querySelector("input[name=email]").focus();
}