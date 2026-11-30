import { $ } from "./lib/dom.js";
import { showToast } from "./components/toast.js";
import { openEntrySheet } from "./components/entry-sheet.js";
import { fetchSession, signOut } from "./api/auth.js";
import { checkConnection } from "./api/health.js";
import { getState, setState, subscribe } from "./state.js";
import { startRouter } from "./router.js";

const STATUS_LABELS = {
  unknown: "Checking…",
  online: "Connected",
  offline: "Offline",
  unconfigured: "No backend",
  mock: "Mock data",
};

function greetingForHour() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function bindConnectionStatus() {
  const el = $("#conn-status");
  if (!el) return;
  const paint = ({ connection }) => {
    el.dataset.state = connection;
    el.textContent = STATUS_LABELS[connection] ?? connection;
  };
  paint(getState());
  subscribe(paint);
}

async function refreshConnection() {
  setState({ connection: await checkConnection() });
}

export async function handleSignOut() {
  try {
    await signOut();
  } catch (err) {
    showToast(err.message);
    return;
  }
  setState({ user: null });
}

function paintProfile(user) {
  const nameEl = $("#profile-name");
  const greetEl = $("#profile-greeting");
  const avatarEl = $("#profile-avatar");
  if (!nameEl || !avatarEl) return;

  const fullName = (user?.display_name || user?.email || "Account").trim();
  const firstName = fullName.split(/\s+/)[0];
  nameEl.textContent = firstName;
  if (greetEl) greetEl.textContent = greetingForHour();
  avatarEl.textContent = (firstName[0] || "S").toUpperCase();
}

async function boot() {
  const appName = window.FINANCE_CONFIG?.appName || "Senti";
  const brandEl = document.querySelector(".brand-name");
  if (brandEl) brandEl.textContent = appName;

  bindConnectionStatus();

  window.addEventListener("api:unauthorized", () => setState({ user: null }));
  const paintAuth = ({ user }) => {
    document.body.dataset.auth = user ? "in" : "out";
    paintProfile(user);
  };
  subscribe(paintAuth);

  setState({ user: await fetchSession() });
  paintAuth(getState());

  $("#add-btn")?.addEventListener("click", () => openEntrySheet());

  startRouter({
    outlet: $("#view"),
    titleEl: $("#page-title"),
    announcer: $("#route-announcer"),
    controlsEl: $("#topbar-controls"),
  });

  refreshConnection();
  window.addEventListener("online", refreshConnection);
  window.addEventListener("offline", refreshConnection);
}

boot();