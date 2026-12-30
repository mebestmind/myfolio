"use client";

import { useEffect, useState } from "react";

const BADGE_CACHE = "myfolio-badge";
const BADGE_KEY = "/__badge_count__";
const BUILD_VERSION_KEY = "myfolio.buildVersion";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function PwaBootstrap() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissedInstall, setDismissedInstall] = useState(false);

  useEffect(() => {
    // 1. 프레임 버스팅 (클릭재킹 방어)
    if (typeof window !== "undefined" && window.top && window.top !== window.self) {
      try {
        window.top.location.replace(window.location.href);
        return;
      } catch {
        // Cross-origin iframe 차단 환경
      }
    }

    // 2. Service Worker 등록 및 업데이트 확인
    let swReg: ServiceWorkerRegistration | null = null;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          swReg = reg;
          reg.update().catch(() => {});
        })
        .catch(() => {});
    }

    // 3. 앱 배지 동기화 (SW가 올린 배지 수 확인 후 포그라운드 진입 시 초기화)
    const syncAppBadge = async () => {
      try {
        if (!("caches" in window)) return;
        const cache = await caches.open(BADGE_CACHE);
        const res = await cache.match(BADGE_KEY);
        const swCount = res ? Number(await res.text()) || 0 : 0;
        if (swCount > 0) {
          await cache.put(
            BADGE_KEY,
            new Response("0", { headers: { "Content-Type": "text/plain" } })
          );
          if ("clearAppBadge" in navigator && typeof navigator.clearAppBadge === "function") {
            await navigator.clearAppBadge().catch(() => {});
          }
          swReg?.active?.postMessage({ type: "SET_BADGE", count: 0 });
        }
      } catch {
        // 무시
      }
    };

    // 4. /build.json 버전 체크 (새 배포 감지)
    const checkBuildVersion = async () => {
      try {
        const res = await fetch(`/build.json?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const remoteVer = typeof data?.version === "string" ? data.version : "";
        if (!remoteVer) return;
        const prevVer = localStorage.getItem(BUILD_VERSION_KEY);
        if (prevVer && prevVer !== remoteVer) {
          setUpdateAvailable(true);
        } else {
          localStorage.setItem(BUILD_VERSION_KEY, remoteVer);
        }
      } catch {
        // 오프라인/로컬 환경 무시
      }
    };

    syncAppBadge();
    checkBuildVersion();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncAppBadge();
        checkBuildVersion();
        swReg?.update().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    // 5. PWA 홈 화면 설치 프롬프트 캡처
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, []);

  const handleReloadUpdate = async () => {
    try {
      const res = await fetch(`/build.json?t=${Date.now()}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data?.version) localStorage.setItem(BUILD_VERSION_KEY, data.version);
      }
    } catch {
      // 무시
    }
    window.location.reload();
  };

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstallPrompt(null);
    } else {
      setDismissedInstall(true);
    }
  };

  return (
    <>
      {updateAvailable && (
        <div className="sticky top-0 z-50 flex items-center justify-between gap-2 bg-[#11203F] px-3 py-2 text-xs text-white shadow">
          <span>새 버전이 배포되었습니다.</span>
          <button
            type="button"
            onClick={handleReloadUpdate}
            className="rounded-md bg-blue-500 px-2.5 py-1 font-semibold text-white hover:bg-blue-600"
          >
            새로고침
          </button>
        </div>
      )}

      {installPrompt && !dismissedInstall && (
        <div className="mx-3 mt-2 flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-slate-800">
          <span>홈 화면에 앱으로 추가해 빠르게 열 수 있어요.</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="rounded-lg bg-[#11203F] px-2.5 py-1 font-semibold text-white"
            >
              앱 설치
            </button>
            <button
              type="button"
              onClick={() => setDismissedInstall(true)}
              className="px-1.5 py-1 text-slate-500"
              aria-label="닫기"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </>
  );
}
