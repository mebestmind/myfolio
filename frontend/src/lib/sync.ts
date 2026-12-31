/**
 * /api/user-store 클라우드 DB 동기화 엔진
 * - 1인 모드: X-Sync-Key(동기화 키) 기반 PC↔스마트폰 동기화
 * - 향후 회원가입 전환 시: OAuth/Access 세션이 user_id를 자동 결정하므로 프론트/DB 구조 유지
 */

const SYNC_KEY_STORAGE = "myfolio_sync_key";
const SYNC_VERSION_STORAGE = "myfolio_sync_version";
const SYNC_UPDATED_STORAGE = "myfolio_sync_updated_at";

export type SyncStatus = "idle" | "syncing" | "synced" | "conflict" | "offline" | "unconfigured";

export interface SyncState {
  status: SyncStatus;
  version: number;
  updatedAt: string | null;
  userId: string | null;
  backupCount: number;
  message: string;
  conflictServerVersion?: number;
  conflictServerUpdatedAt?: string | null;
}

let cachedEndpoint: string | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let authSessionActive = false;

export function setAuthSyncActive(active: boolean) {
  authSessionActive = !!active;
}

let currentState: SyncState = {
  status: "idle",
  version: 0,
  updatedAt: null,
  userId: null,
  backupCount: 0,
  message: "",
};

const listeners = new Set<(state: SyncState) => void>();

function emit(patch: Partial<SyncState>) {
  currentState = { ...currentState, ...patch };
  listeners.forEach((fn) => fn(currentState));
}

export function getSyncState(): SyncState {
  if (typeof window !== "undefined" && currentState.version === 0) {
    const v = Number(localStorage.getItem(SYNC_VERSION_STORAGE) || "0");
    const u = localStorage.getItem(SYNC_UPDATED_STORAGE);
    if (v > 0 || u) {
      currentState = { ...currentState, version: v, updatedAt: u };
    }
  }
  return currentState;
}

export function subscribeSyncState(fn: (state: SyncState) => void): () => void {
  listeners.add(fn);
  fn(getSyncState());
  return () => listeners.delete(fn);
}

export function getSyncKey(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(SYNC_KEY_STORAGE) || "";
}

export function setSyncKey(key: string) {
  if (typeof window === "undefined") return;
  const trimmed = key.trim();
  if (trimmed) {
    localStorage.setItem(SYNC_KEY_STORAGE, trimmed);
  } else {
    localStorage.removeItem(SYNC_KEY_STORAGE);
  }
  // 키 변경 시 로컬 버전 리셋 (새 네임스페이스에서 pull)
  localStorage.removeItem(SYNC_VERSION_STORAGE);
  localStorage.removeItem(SYNC_UPDATED_STORAGE);
  emit({ version: 0, updatedAt: null, status: "idle", message: "" });
}

function getStoredVersion(): number {
  if (typeof window === "undefined") return 0;
  return Number(localStorage.getItem(SYNC_VERSION_STORAGE) || "0") || 0;
}

function saveSyncMeta(version: number, updatedAt: string | null) {
  if (typeof window === "undefined") return;
  localStorage.setItem(SYNC_VERSION_STORAGE, String(version));
  if (updatedAt) localStorage.setItem(SYNC_UPDATED_STORAGE, updatedAt);
}

async function fetchUserStore(init: RequestInit): Promise<Response> {
  const key = getSyncKey();
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string>),
  };
  if (key) headers["X-Sync-Key"] = key;

  const isLocalHost =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

  const primaryUrl = cachedEndpoint || "/api/user-store";
  let res = await fetch(primaryUrl, { ...init, headers });

  // 로컬 Next.js dev(3005)에서는 /api/user-store가 404이므로 FastAPI(8000)로 자동 폴백
  if (res.status === 404 && isLocalHost && primaryUrl === "/api/user-store") {
    const fallbackUrl = "http://127.0.0.1:8000/api/user-store";
    res = await fetch(fallbackUrl, { ...init, headers });
    if (res.status !== 404) {
      cachedEndpoint = fallbackUrl;
    }
  }
  return res;
}

export async function pullFromServer(options: {
  getLocalDb: () => any;
  applyLocalDb: (db: any) => void;
}): Promise<{ updated: boolean; state: SyncState }> {
  if (typeof window === "undefined") return { updated: false, state: currentState };

  const isLocalHost =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  const key = getSyncKey();
  if (!isLocalHost && !authSessionActive && key.length < 4) {
    emit({
      status: "unconfigured",
      message: "소셜 로그인 또는 동기화 키(4자 이상)를 설정하면 자동 동기화됩니다.",
    });
    return { updated: false, state: currentState };
  }

  emit({ status: "syncing", message: "서버와 동기화 중..." });
  try {
    const res = await fetchUserStore({ method: "GET", cache: "no-store" });
    if (res.status === 401) {
      const err = await res.json().catch(() => ({}));
      emit({
        status: "unconfigured",
        message: err.message || err.detail || "동기화 키를 확인해 주세요.",
      });
      return { updated: false, state: currentState };
    }
    if (res.status === 503) {
      const err = await res.json().catch(() => ({}));
      emit({
        status: "offline",
        message: err.message || "서버 DB가 아직 연결되지 않아 로컬 모드로 동작합니다.",
      });
      return { updated: false, state: currentState };
    }
    if (!res.ok) {
      emit({ status: "offline", message: `동기화 응답 오류 (HTTP ${res.status})` });
      return { updated: false, state: currentState };
    }

    const data = await res.json();
    if (data.exists && data.payload) {
      options.applyLocalDb(data.payload);
      saveSyncMeta(Number(data.version || 1), data.updated_at || null);
      emit({
        status: "synced",
        version: Number(data.version || 1),
        updatedAt: data.updated_at || null,
        userId: data.user_id || null,
        backupCount: Number(data.backup_count || 0),
        message: `서버 최신본(v${data.version})을 불러왔습니다.`,
      });
      return { updated: true, state: currentState };
    }

    // 서버에 아직 데이터가 없으면 현재 로컬 DB로 초기 시드 업로드
    const pushRes = await pushToServer(options.getLocalDb(), { force: true });
    return { updated: false, state: pushRes };
  } catch {
    emit({ status: "offline", message: "오프라인 또는 로컬 전용 모드로 동작 중입니다." });
    return { updated: false, state: currentState };
  }
}

export async function pushToServer(
  db: any,
  opts: { force?: boolean } = {}
): Promise<SyncState> {
  if (typeof window === "undefined") return currentState;

  const isLocalHost =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  const key = getSyncKey();
  if (!isLocalHost && !authSessionActive && key.length < 4) {
    emit({ status: "unconfigured", message: "로그인 또는 동기화 키 미설정 (로컬 저장됨)" });
    return currentState;
  }

  emit({ status: "syncing", message: "서버에 저장 중..." });
  try {
    const baseVersion = getStoredVersion();
    const res = await fetchUserStore({
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payload: db,
        base_version: baseVersion > 0 ? baseVersion : null,
        force: !!opts.force,
      }),
    });

    if (res.status === 409) {
      const conflict = await res.json().catch(() => ({}));
      emit({
        status: "conflict",
        conflictServerVersion: conflict.server_version,
        conflictServerUpdatedAt: conflict.server_updated_at,
        message:
          conflict.message ||
          `다른 기기에서 저장된 최신 버전(v${conflict.server_version})과 충돌했습니다.`,
      });
      return currentState;
    }

    if (res.status === 401) {
      const err = await res.json().catch(() => ({}));
      emit({
        status: "unconfigured",
        message: err.message || err.detail || "동기화 키 인증 실패",
      });
      return currentState;
    }

    if (!res.ok) {
      emit({ status: "offline", message: `서버 저장 실패 (HTTP ${res.status}, 로컬은 저장됨)` });
      return currentState;
    }

    const data = await res.json();
    saveSyncMeta(Number(data.version || 1), data.updated_at || null);
    emit({
      status: "synced",
      version: Number(data.version || 1),
      updatedAt: data.updated_at || null,
      userId: data.user_id || currentState.userId,
      conflictServerVersion: undefined,
      conflictServerUpdatedAt: undefined,
      message: `클라우드 저장 완료 (v${data.version})`,
    });
    return currentState;
  } catch {
    emit({ status: "offline", message: "오프라인 상태 (로컬에 안전하게 저장됨)" });
    return currentState;
  }
}

export function scheduleServerPush(db: any) {
  if (typeof window === "undefined") return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    pushToServer(db).catch(() => {});
  }, 500);
}

export async function resetServerStore(): Promise<{
  ok: boolean;
  backedUpVersion: number;
  message: string;
}> {
  try {
    const res = await fetchUserStore({ method: "DELETE" });
    if (!res.ok) {
      return { ok: false, backedUpVersion: 0, message: `서버 초기화 실패 (HTTP ${res.status})` };
    }
    const data = await res.json();
    saveSyncMeta(0, null);
    emit({
      status: "idle",
      version: 0,
      updatedAt: null,
      backupCount: currentState.backupCount + (data.backed_up_version > 0 ? 1 : 0),
      message:
        data.backed_up_version > 0
          ? `v${data.backed_up_version} 자동 백업 후 초기화 완료`
          : "초기화 완료",
    });
    return {
      ok: true,
      backedUpVersion: Number(data.backed_up_version || 0),
      message: currentState.message,
    };
  } catch {
    return { ok: false, backedUpVersion: 0, message: "서버에 연결할 수 없어 로컬만 초기화했습니다." };
  }
}
