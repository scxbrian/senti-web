import { $ } from "./lib/dom.js";
import { showToast } from "./components/toast.js";
import { openEntrySheet } from "./components/entry-sheet.js";
import { fetchSession, signOut } from "./api/auth.js";
import { checkConnection } from "./api/health.js";
import { getState, setState, subscribe } from "./state.js";
import { startRouter } from "./router.js";

const IDLE_LIMIT_MS = 15 * 60 * 1000;
const LAST_ACTIVE_KEY = "synchela_last_active";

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

function setupIdleAutoLogout() {
  let timer = null;
  let lastRecorded = Date.now();

  const stampActivity = () => {
    const now = Date.now();
    if (now - lastRecorded < 5000) return;
    lastRecorded = now;
    try {
      localStorage.setItem(LAST_ACTIVE_KEY, String(now));
    } catch {
      /* ignore storage errors */
    }
    resetTimer();
  };

  const expireSession = async () => {
    if (!getState().user) return;
    try {
      await signOut();
    } catch {
      /* session may already have expired server-side */
    }
    setState({ user: null });
    showToast("Signed out after 15 minutes of inactivity.");
  };

  const resetTimer = () => {
    clearTimeout(timer);
    if (!getState().user) return;
    timer = setTimeout(expireSession, IDLE_LIMIT_MS);
  };

  for (const evt of ["pointerdown", "keydown", "touchstart", "scroll"]) {
    window.addEventListener(evt, stampActivity, { passive: true });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !getState().user) return;
    let last = lastRecorded;
    try {
      const stored = Number(localStorage.getItem(LAST_ACTIVE_KEY));
      if (stored > last) last = stored;
    } catch {
      /* ignore */
    }
    if (Date.now() - last >= IDLE_LIMIT_MS) expireSession();
    else resetTimer();
  });

  window.addEventListener("storage", (e) => {
    if (e.key === LAST_ACTIVE_KEY && e.newValue) {
      lastRecorded = Number(e.newValue) || Date.now();
      resetTimer();
    }
  });

  subscribe(({ user }) => {
    if (user) {
      lastRecorded = Date.now();
      try {
        localStorage.setItem(LAST_ACTIVE_KEY, String(lastRecorded));
      } catch {
        /* ignore */
      }
      resetTimer();
    } else {
      clearTimeout(timer);
    }
  });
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

function setupNavScrollBehavior() {
  const sidebar = document.querySelector(".sidebar");
  if (!sidebar) return;

  const FADE_DISTANCE = 140;
  const START_THRESHOLD = 24;
  let progress = 0;
  let lastY = Math.max(0, window.scrollY || window.pageYOffset || 0);
  let ticking = false;

  const setProgress = (next) => {
    const clamped = Math.max(0, Math.min(1, next));
    if (Math.abs(clamped - progress) < 0.005 && clamped !== 0 && clamped !== 1) return;
    progress = clamped;
    sidebar.style.setProperty("--nav-progress", progress.toFixed(3));
    sidebar.style.pointerEvents = progress > 0.85 ? "none" : "auto";
  };

  const isZoomed = () => Boolean(window.visualViewport && window.visualViewport.scale > 1.05);

  const onScroll = () => {
    ticking = false;
    if (window.innerWidth >= 900) {
      setProgress(0);
      lastY = Math.max(0, window.scrollY || window.pageYOffset || 0);
      return;
    }

    if (isZoomed()) return;

    const currentY = Math.max(0, window.scrollY || window.pageYOffset || 0);
    const delta = currentY - lastY;
    lastY = currentY;

    if (currentY <= START_THRESHOLD && delta < 0) {
      setProgress(0);
      return;
    }

    if (delta > 0 && currentY > START_THRESHOLD) {
      setProgress(progress + delta / FADE_DISTANCE);
    } else if (delta < 0) {
      setProgress(progress + delta / FADE_DISTANCE);
    }
  };

  window.addEventListener("scroll", () => {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(onScroll);
    }
  }, { passive: true });

  window.visualViewport?.addEventListener("resize", () => {
    if (isZoomed()) setProgress(0);
  });
}

async function boot() {
  const appName = window.FINANCE_CONFIG?.appName || "SyncHela";
  const brandEl = document.querySelector(".brand-name");
  if (brandEl) brandEl.textContent = appName;

  bindConnectionStatus();
  setupIdleAutoLogout();
  setupNavScrollBehavior();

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