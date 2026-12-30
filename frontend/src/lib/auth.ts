/**
 * 소셜 로그인(카카오·Google) 클라이언트 헬퍼
 * - /api/auth/me 조회 (로컬 localhost:3005에서는 FastAPI 8000 자동 폴백)
 * - 인앱 브라우저(카카오톡·네이버·인스타 등) Google OAuth 차단 감지
 * - 로그인 전 딥링크 해시(#...) 보존 및 복원
 */

export interface AuthUser {
  email: string;
  name: string;
  provider: "kakao" | "google" | string;
  role: "owner" | "member" | string;
}

export interface AuthState {
  authenticated: boolean;
  user: AuthUser | null;
  providers: {
    kakao: boolean;
    google: boolean;
  };
  allowlist_enabled: boolean;
}

const NEXT_HASH_KEY = "myfolio_next_hash";
const LAST_PROV_KEY = "myfolio_last_prov";

let cachedAuthOrigin: string | null = null;

async function fetchAuthApi(path: string, init: RequestInit = {}): Promise<Response> {
  const isLocal =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

  const base = cachedAuthOrigin ?? "";
  let res = await fetch(`${base}${path}`, {
    ...init,
    credentials: "include",
    cache: "no-store",
  });

  if (res.status === 404 && isLocal && base === "") {
    const fallback = "http://127.0.0.1:8000";
    res = await fetch(`${fallback}${path}`, {
      ...init,
      credentials: "include",
      cache: "no-store",
    });
    if (res.status !== 404) cachedAuthOrigin = fallback;
  }
  return res;
}

export async function fetchAuthState(): Promise<AuthState> {
  try {
    const res = await fetchAuthApi("/api/auth/me");
    if (!res.ok) {
      return {
        authenticated: false,
        user: null,
        providers: { kakao: false, google: false },
        allowlist_enabled: false,
      };
    }
    return await res.json();
  } catch {
    return {
      authenticated: false,
      user: null,
      providers: { kakao: false, google: false },
      allowlist_enabled: false,
    };
  }
}

export function getLoginUrl(provider: "kakao" | "google"): string {
  if (typeof window !== "undefined" && window.location.hash) {
    try {
      sessionStorage.setItem(NEXT_HASH_KEY, `${window.location.hash}|${Date.now()}`);
    } catch {
      // 무시
    }
  }
  try {
    localStorage.setItem(LAST_PROV_KEY, provider);
  } catch {
    // 무시
  }
  const base = cachedAuthOrigin ?? "";
  return `${base}/api/auth/login/${provider}`;
}

export async function logoutUser(): Promise<void> {
  try {
    await fetchAuthApi("/api/auth/logout", { method: "POST" });
  } catch {
    // 무시
  }
}

export function restoreSavedHash(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = sessionStorage.getItem(NEXT_HASH_KEY);
    if (!raw) return;
    sessionStorage.removeItem(NEXT_HASH_KEY);
    const [hash, tsStr] = raw.split("|");
    const ts = Number(tsStr || 0);
    if (hash && hash.startsWith("#") && Date.now() - ts < 10 * 60 * 1000) {
      window.location.hash = hash;
    }
  } catch {
    // 무시
  }
}

export function detectInAppBrowser(): { isInApp: boolean; isKakao: boolean } {
  if (typeof navigator === "undefined") return { isInApp: false, isKakao: false };
  const ua = navigator.userAgent || "";
  const isKakao = /KAKAOTALK/i.test(ua);
  const isInApp = /KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\//i.test(ua);
  return { isInApp, isKakao };
}
