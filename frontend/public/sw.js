/* MyFolio Service Worker: 오프라인 셸 캐시, 무페이로드 웹 푸시, 앱 배지 동기화 */
const SHELL_CACHE = "myfolio-shell-v1";
const BADGE_CACHE = "myfolio-badge";
const BADGE_KEY = "/__badge_count__";

const SHELL_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== BADGE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // API, build.json, sw.js는 항상 네트워크 우선(캐시 오염 방지)
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname === "/build.json" ||
    url.pathname === "/sw.js"
  ) {
    return;
  }

  // 문서 내비게이션: 네트워크 우선, 오프라인 시 캐시 폴백
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match("/")))
    );
    return;
  }

  // 정적 아이콘/매니페스트 등: 캐시 우선 후 백그라운드 갱신
  if (
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".svg") ||
    url.pathname.endsWith(".webmanifest")
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
  }
});

async function readBadgeCount() {
  try {
    const cache = await caches.open(BADGE_CACHE);
    const res = await cache.match(BADGE_KEY);
    if (!res) return 0;
    const n = Number(await res.text());
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

async function writeBadgeCount(count) {
  const safe = Math.max(0, Math.floor(Number(count) || 0));
  try {
    const cache = await caches.open(BADGE_CACHE);
    await cache.put(BADGE_KEY, new Response(String(safe), { headers: { "Content-Type": "text/plain" } }));
    if (self.navigator && typeof self.navigator.setAppBadge === "function") {
      if (safe > 0) await self.navigator.setAppBadge(safe);
      else if (typeof self.navigator.clearAppBadge === "function") await self.navigator.clearAppBadge();
    }
  } catch {
    // 일부 브라우저는 Badging API 미지원
  }
  return safe;
}

/* 무페이로드 웹 푸시 수신: 민감 내용을 페이로드에 싣지 않고 기본 문구와 배지만 갱신 */
self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let title = "마이폴리오 새 알림";
      let body = "앱을 열어 최신 포트폴리오·시장 소식을 확인해 보세요.";
      let targetUrl = "/";

      if (event.data) {
        try {
          const payload = event.data.json();
          if (payload?.title) title = String(payload.title);
          if (payload?.body) body = String(payload.body);
          if (payload?.url && String(payload.url).startsWith("/")) {
            targetUrl = String(payload.url);
          }
        } catch {
          // 무페이로드 또는 텍스트 푸시는 기본 문구 유지
        }
      }

      const nextCount = (await readBadgeCount()) + 1;
      await writeBadgeCount(nextCount);

      await self.registration.showNotification(title, {
        body,
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: "myfolio-update",
        data: { url: targetUrl }
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          client.navigate?.(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});

self.addEventListener("message", (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;
  if (msg.type === "SET_BADGE") {
    event.waitUntil(writeBadgeCount(msg.count));
  } else if (msg.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
