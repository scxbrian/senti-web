import { html, setHTML } from "../lib/dom.js";
import { signIn, signUp } from "../api/auth.js";
import { setState } from "../state.js";
import { showToast } from "../components/toast.js";

export function failureMessage(err) {
  if (err?.code === "network") return "Can't reach the server. Check your connection and try again.";
  if (err?.code === "timeout") return "The server took too long to respond. Try again.";
  if (err?.code === "not_configured") return "No backend is configured for this site.";
  return err?.message || "Something went wrong. Try again.";
}

function appName() {
  return window.FINANCE_CONFIG?.appName || "SyncHela";
}

function readOAuthErrorFromHash() {
  const hash = window.location.hash || "";
  const qIndex = hash.indexOf("?");
  if (qIndex === -1) return null;
  const params = new URLSearchParams(hash.slice(qIndex + 1));
  const err = params.get("oauth_error");
  if (!err) return null;

  const cleanHash = hash.slice(0, qIndex);
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${cleanHash}`);
  return decodeURIComponent(err).replace(/\+/g, " ");
}

function triggerOAuth(provider) {
  const rawBase = (window.FINANCE_CONFIG?.apiBase || "").trim().replace(/\/+$/, "");
  if (!rawBase) {
    return `${provider[0].toUpperCase()}${provider.slice(1)} sign-in endpoint isn't configured yet.`;
  }
  const apiPrefix = rawBase === "same-origin" ? `${window.location.origin}/api` : rawBase;
  window.location.assign(`${apiPrefix}/auth/oauth/${provider}/start`);
  return null;
}

export function render(outlet) {
  const brand = appName();
  let mode = "signin"; // "signin" | "signup"

  setHTML(
    outlet,
    html`
      <div class="welcome-screen">
        <div class="welcome-card">
          <div class="welcome-top">
            <div class="welcome-brand">
              <img src="assets/sentisvg.svg" alt="" width="20" height="20">
              <span>${brand}</span>
            </div>
            <span class="welcome-tag">KES · Nairobi</span>
          </div>

          <div class="cascade-stage" aria-hidden="true">
            <div class="cascade-card cascade-card--1">
              <div class="cascade-card-top">
                <span>Ziidi MMF</span>
                <span class="cascade-badge">Savings</span>
              </div>
              <div class="cascade-card-bottom">
                <span>KES</span>
                <span>MMF Yield</span>
              </div>
            </div>

            <div class="cascade-card cascade-card--2">
              <div class="cascade-card-top">
                <span>Bank &amp; Cash</span>
                <span class="cascade-badge">Liquid</span>
              </div>
              <div class="cascade-card-bottom">
                <span>KES</span>
                <span>Everyday</span>
              </div>
            </div>

            <div class="cascade-card cascade-card--3">
              <div class="cascade-card-top">
                <span>M-Pesa Primary</span>
                <span class="cascade-badge">Active</span>
              </div>
              <div class="cascade-card-bottom">
                <span>KES</span>
                <span>Double-Entry</span>
              </div>
            </div>
          </div>

          <div class="welcome-copy">
            <h1 id="auth-title" class="welcome-title">Your money, all in one calm place.</h1>
            <p id="auth-subtitle" class="welcome-subtitle">
              Track liquid cash, MMF savings, and M-Pesa/bank activity in Kenyan shillings without noise.
            </p>
          </div>

          <div class="oauth-row" role="group" aria-label="Quick sign in">
            <button type="button" id="oauth-google" class="oauth-pill">
              <span class="oauth-mark" aria-hidden="true">G</span>
              <span>Google</span>
            </button>
            <button type="button" id="oauth-apple" class="oauth-pill oauth-pill--dark">
              <span class="oauth-mark" aria-hidden="true"></span>
              <span>Apple</span>
            </button>
          </div>

          <button type="button" id="use-email-pill" class="email-pill" aria-expanded="false" aria-controls="email-drawer">
            Use email
          </button>

          <dialog id="email-drawer" class="sheet" aria-labelledby="sheet-title">
           <div class="sheet-body auth-sheet-body">
            <div class="sheet-head">
              <h2 id="sheet-title" class="sheet-title">Continue with email</h2>
              <button type="button" id="close-sheet" class="sheet-close">Close</button>
            </div>
            <p id="auth-error" class="form-error" role="alert" hidden></p>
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

              <button type="submit" id="auth-submit" class="btn btn-primary btn-block">Sign in</button>
            </form>

            <div class="auth-switch">
              <span id="auth-switch-text">New to ${brand}?</span>
              <button type="button" id="auth-switch-btn" class="auth-switch-btn">Create an account</button>
            </div>
           </div>
          </dialog>
        </div>
      </div>
    `,
  );

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      outlet.querySelector(".cascade-stage")?.classList.add("is-entered");
    });
  });

  const useEmailPill = outlet.querySelector("#use-email-pill");
  const emailDrawer = outlet.querySelector("#email-drawer");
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

  const oauthError = readOAuthErrorFromHash();
  if (oauthError) {
    showToast(`Sign-in failed: ${oauthError}`);
  }

  useEmailPill.addEventListener("click", () => {
    emailDrawer.showModal();
    useEmailPill.setAttribute("aria-expanded", "true");
    form.elements.email.focus();
  });
  outlet.querySelector("#close-sheet").addEventListener("click", () => emailDrawer.close());
  emailDrawer.addEventListener("click", (event) => {
    if (event.target === emailDrawer) emailDrawer.close();
  });
  emailDrawer.addEventListener("close", () => {
    useEmailPill.setAttribute("aria-expanded", "false");
    errorEl.hidden = true;
    passwordInput.value = "";
  });

  for (const [id, provider] of [
    ["#oauth-google", "google"],
    ["#oauth-apple", "apple"],
  ]) {
    const btn = outlet.querySelector(id);
    btn?.addEventListener("click", () => {
      const labelSpan = btn.lastElementChild;
      const originalText = labelSpan?.textContent || "";
      btn.disabled = true;
      if (labelSpan) labelSpan.textContent = "Redirecting…";

      const msg = triggerOAuth(provider);
      if (msg) {
        btn.disabled = false;
        if (labelSpan) labelSpan.textContent = originalText;
        showToast(msg);
      }
    });
  }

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
    titleEl.textContent = isSignUp
      ? "Create your account."
      : "Your money, all in one calm place.";
    subtitleEl.textContent = isSignUp
      ? "Set up your personal ledger in seconds."
      : "Track liquid cash, MMF savings, and M-Pesa/bank activity in Kenyan shillings without noise.";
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

  return () => {
    if (emailDrawer.open) emailDrawer.close();
  };
}