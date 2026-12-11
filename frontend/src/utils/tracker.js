// Kullanıcı etkinliği izleyicisi: sayfa görüntüleme, tıklama ve aktif süre.
// Yalnız giriş yapmış kullanıcı için AppLayout tarafından başlatılır.
// Toplanan veriler backend'e gider; yalnız admin görebilir.

import axiosClient from "../api/axiosClient";

const API_BASE = `${import.meta.env.VITE_API_BASE_URL}/api`;

const TICK_MS = 5000; // aktif süre sayacı adımı
const HEARTBEAT_MS = 20000; // sunucuya süre bildirimi
const FLUSH_MS = 8000; // olay kuyruğunu gönderme
const MAX_QUEUE = 40;

let state = null;

function newSessionId() {
  try {
    const existing = sessionStorage.getItem("clover_sid");
    if (existing) return existing;
    const id =
      (crypto.randomUUID && crypto.randomUUID()) ||
      `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    sessionStorage.setItem("clover_sid", id);
    return id;
  } catch {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}

function labelForElement(el) {
  if (!el) return undefined;
  const text = (el.innerText || el.textContent || "").trim().replace(/\s+/g, " ");
  if (text) return text.slice(0, 80);
  if (el.getAttribute("aria-label")) return el.getAttribute("aria-label").slice(0, 80);
  if (el.getAttribute("title")) return el.getAttribute("title").slice(0, 80);
  if (el.getAttribute("alt")) return el.getAttribute("alt").slice(0, 80);
  return undefined;
}

function describeTarget(node) {
  // En yakın anlamlı (tıklanabilir) öğeyi bul.
  const el =
    node.closest &&
    node.closest("a, button, [role='button'], input, select, label, nav a, [data-track]");
  const target = el || node;
  const tag = (target.tagName || "").toLowerCase();
  const details = { tag };
  if (target.getAttribute) {
    const href = target.getAttribute("href");
    if (href) details.href = href.slice(0, 200);
    const type = target.getAttribute("type");
    if (type) details.inputType = type;
  }
  return { label: labelForElement(target), details };
}

function enqueue(event) {
  if (!state) return;
  state.queue.push({ ...event, ts: Date.now() });
  if (state.queue.length >= MAX_QUEUE) flush();
}

export function trackPageView(path) {
  if (!state) return;
  state.pageViews += 1;
  enqueue({ type: "page_view", path, label: document.title });
}

function onClick(e) {
  try {
    const { label, details } = describeTarget(e.target);
    enqueue({
      type: "click",
      path: window.location.pathname,
      label,
      details,
    });
  } catch {
    // yut
  }
}

function tick() {
  if (!state) return;
  if (document.visibilityState === "visible") {
    state.activeMs += TICK_MS;
  }
}

async function flush() {
  if (!state || state.queue.length === 0) return;
  const events = state.queue.splice(0, state.queue.length);
  try {
    await axiosClient.post("/activity", { sessionId: state.sessionId, events });
  } catch {
    // başarısızsa olayları düşür (giriş düşmüş olabilir); sonsuz birikmeyi önle
  }
}

async function heartbeat() {
  if (!state) return;
  try {
    await axiosClient.post("/activity/heartbeat", {
      sessionId: state.sessionId,
      activeMs: state.activeMs,
      pageViews: state.pageViews,
    });
  } catch {
    // yut
  }
}

function sendOnUnload() {
  if (!state) return;
  const headers = { "Content-Type": "application/json" };
  const common = { keepalive: true, credentials: "include", method: "POST", headers };
  try {
    if (state.queue.length) {
      const events = state.queue.splice(0, state.queue.length);
      fetch(`${API_BASE}/activity`, {
        ...common,
        body: JSON.stringify({ sessionId: state.sessionId, events }),
      }).catch(() => {});
    }
    fetch(`${API_BASE}/activity/heartbeat`, {
      ...common,
      body: JSON.stringify({
        sessionId: state.sessionId,
        activeMs: state.activeMs,
        pageViews: state.pageViews,
      }),
    }).catch(() => {});
  } catch {
    // yut
  }
}

function onVisibility() {
  if (document.visibilityState === "hidden") {
    flush();
    heartbeat();
  }
}

export function startTracking(user) {
  if (state) return; // zaten çalışıyor
  const sessionId = newSessionId();

  // Her istekle oturum kimliğini taşı (sunucu tarafı loglar da aynı oturuma bağlansın)
  axiosClient.defaults.headers.common["x-session-id"] = sessionId;

  state = {
    sessionId,
    user,
    queue: [],
    activeMs: 0,
    pageViews: 0,
    timers: [],
  };

  state.timers.push(setInterval(tick, TICK_MS));
  state.timers.push(setInterval(flush, FLUSH_MS));
  state.timers.push(setInterval(heartbeat, HEARTBEAT_MS));

  document.addEventListener("click", onClick, true);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", sendOnUnload);

  // İlk sayfa görüntüleme ve ilk nabız
  trackPageView(window.location.pathname);
  heartbeat();
}

export function stopTracking() {
  if (!state) return;
  flush();
  heartbeat();
  state.timers.forEach(clearInterval);
  document.removeEventListener("click", onClick, true);
  document.removeEventListener("visibilitychange", onVisibility);
  window.removeEventListener("pagehide", sendOnUnload);
  delete axiosClient.defaults.headers.common["x-session-id"];
  try {
    sessionStorage.removeItem("clover_sid");
  } catch {
    // yut
  }
  state = null;
}
