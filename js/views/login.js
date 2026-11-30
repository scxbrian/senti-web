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
          <div class="auth-hero-top">
            <div class="auth-brand-pill">
              <img src="assets/sentisvg.svg" alt="" width="22" height="22">
              <span>${brand}</span>
            </div>
            <span class="hero-pill">KES · Nairobi</span>
          </div>

          <div class="wallet-stack" aria-hidden="true">
            <div class="wallet-card wallet-card--back">
              <span>Ziidi MMF</span>
              <strong>Savings</strong>
            </div>
            <div class="wallet-card wallet-card--mid">
              <span>Bank &amp; Cash</span>
              <strong>Liquid</strong>
            </div>
            <div class="wallet-card wallet-card--front">
              <span>M-Pesa Primary</span>
              <strong>Double-Entry Ledger</strong>
            </div>
          </div>

          <div class="auth-hero-copy">
            <h2 class="auth-hero-headline">Your money, all in one calm place.</h2>
            <p class="auth-hero-sub">
              Track liquid cash, MMF savings, and M-Pesa/bank activity in Kenyan shillings without noise.
            </p>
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
                  <input class="input" name="display_name" type="text" autocomplete="name"
                         placeholder="Brian Kennedy" maxlength="120">
                </div>
              </label>

              <label class="field">
                <span>Email</span>
                <div class="input-wrap">
                  <input class="input" name="email" type="email" autocomplete="username" inputmode="email"
                         autocapitalize="none" spellcheck="false" placeholder="you@example.com" required>
                </div>
              </label>

              <label class="field">
                <span>Password</span>
                <div class="input-wrap input-wrap--password">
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

            <p class="auth-trust">Argon2id sessions · HttpOnly cookies · Zero-retention SMS parsing</p>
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