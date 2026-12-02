import { errorNotice } from "./components/notice.js";
import { mountMonthNav } from "./components/month-nav.js";
import { setHTML } from "./lib/dom.js";
import { getState, subscribe } from "./state.js";

export const routes = {
  login:      { title: "Sign in",    public: true,  load: () => import("./views/login.js") },
  onboarding: { title: "Welcome",    bare: true,    load: () => import("./views/onboarding.js") },
  overview:   { title: "Home",       months: true,  load: () => import("./views/overview.js") },
  ledger:     { title: "Ledger",     months: true,  load: () => import("./views/ledger.js") },
  import:     { title: "Import",                    load: () => import("./views/import.js") },
  scan:       { title: "Import",                    load: () => import("./views/import.js") },
  insights:   { title: "Insights",   months: true,  load: () => import("./views/insights.js") },
  scores:     { title: "Insights",   months: true,  load: () => import("./views/insights.js") },
  categories: { title: "Categories",                load: () => import("./views/categories.js") },
  account:    { title: "Account",                   load: () => import("./views/account.js") },
};
const DEFAULT_ROUTE = "overview";

export function isOnboardingPending(user) {
  if (!user?.id) return false;
  try {
    return localStorage.getItem(`onboarding_pending:${user.id}`) === "1";
  } catch {
    return false;
  }
}

export function resolveRoute(hash, user, table = routes) {
  const requested = hash.replace(/^#/, "");
  const name = table[requested] ? requested : DEFAULT_ROUTE;

  if (!table[name].public && !user) return { name: "login", redirected: true };
  if (user && table.onboarding && isOnboardingPending(user) && name !== "onboarding") {
    return { name: "onboarding", redirected: true };
  }
  if (name === "onboarding" && user && !isOnboardingPending(user)) {
    return { name: DEFAULT_ROUTE, redirected: true };
  }
  if (name === "login" && user) return { name: DEFAULT_ROUTE, redirected: true };
  return { name, redirected: name !== requested };
}

function markActive(name) {
  document.querySelectorAll("[data-route]").forEach((link) => {
    if (link.dataset.route === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

export function startRouter({ outlet, titleEl, announcer, controlsEl, table = routes }) {
  let controller = null;
  let teardown = null;
  let teardownMonths = null;
  let firstRender = true;
  let active = null;

  async function show() {
    const { name, redirected } = resolveRoute(location.hash, getState().user, table);
    const route = table[name];
    if (redirected) history.replaceState(null, "", `#${name}`);

    controller?.abort();
    teardown?.();
    teardown = null;
    teardownMonths?.();
    teardownMonths = null;
    active = route;

    controller = new AbortController();
    const { signal } = controller;

    if (document.body) document.body.dataset.view = name;
    
    markActive(name);
    const appName = window.FINANCE_CONFIG?.appName || "Senti";
    titleEl.textContent = route.title;
    document.title = `${route.title} · ${appName}`;
    if (route.months) teardownMonths = mountMonthNav(controlsEl);
    outlet.setAttribute("aria-busy", "true");

    const root = document.createElement("div");
    root.className = "view-root";
    outlet.replaceChildren(root);

    try {
      const view = await route.load();
      if (signal.aborted) return;

      const result = await view.render(root, { signal });
      if (signal.aborted) {
        if (typeof result === "function") result();
        return;
      }
      teardown = typeof result === "function" ? result : null;
    } catch (err) {
      if (signal.aborted) return;
      setHTML(root, errorNotice(err));
    }

    outlet.removeAttribute("aria-busy");
    if (!firstRender) {
      window.scrollTo(0, 0);
      outlet.focus({ preventScroll: true });
      announcer.textContent = route.title;
    }
    firstRender = false;
  }

  window.addEventListener("hashchange", show);
  const unsubscribe = subscribe((_state, changed) => {
    if (changed.includes("user") || (changed.includes("month") && active?.months)) show();
  });
  show();

  return function stop() {
    window.removeEventListener("hashchange", show);
    unsubscribe();
    controller?.abort();
    teardown?.();
    teardownMonths?.();
  };
}