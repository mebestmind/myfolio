"use client";

import { useState, useEffect, useCallback } from "react";
import Header from "@/components/Header";
import BottomNav, { TabKey } from "@/components/BottomNav";
import HomeTab from "@/components/tabs/HomeTab";
import AssetsTab from "@/components/tabs/AssetsTab";
import StrategyTab from "@/components/tabs/StrategyTab";
import MarketTab from "@/components/tabs/MarketTab";
import NotesTab from "@/components/tabs/NotesTab";
import AssetEditSheet from "@/components/modals/AssetEditSheet";
import OcrUploadModal from "@/components/modals/OcrUploadModal";
import WaterDownModal from "@/components/modals/WaterDownModal";
import SyncModal from "@/components/modals/SyncModal";
import LoginModal from "@/components/modals/LoginModal";
import { api } from "@/lib/api";
import { loadDb, saveDbLocalOnly } from "@/lib/store";
import { pullFromServer, setAuthSyncActive, subscribeSyncState, SyncStatus } from "@/lib/sync";
import { fetchAuthState, restoreSavedHash, AuthState } from "@/lib/auth";

const TAB_TITLES: Record<TabKey, string> = {
  home: "홈",
  strategy: "내 전략",
  notes: "투자노트",
  market: "시장",
  assets: "내 자산",
};

export default function AppPage() {
  const [activeTab, setActiveTab] = useState<TabKey>("assets");
  const [summary, setSummary] = useState<any>(null);
  const [indices, setIndices] = useState<any[]>([]);
  const [strategies, setStrategies] = useState<any[]>([]);
  const [macro, setMacro] = useState<any>(null);
  const [notes, setNotes] = useState<any[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [loginOpen, setLoginOpen] = useState(false);
  const [auth, setAuth] = useState<AuthState>({
    authenticated: false,
    user: null,
    providers: { kakao: false, google: false },
    allowlist_enabled: false,
  });
  const [authError, setAuthError] = useState<{ code: string; provider?: string; email?: string } | null>(null);
  const [waterDownHolding, setWaterDownHolding] = useState<any>(null);

  const loadAll = useCallback(
    async (refresh = false, accId: number | null = selectedAccountId) => {
      if (refresh) setRefreshing(true);
      try {
        const [sumRes, idxRes, stratRes, macroRes, noteRes] = await Promise.all([
          api.getAssetsSummary(accId, refresh),
          api.getMarketIndices(refresh),
          api.getStrategyPortfolios(),
          api.getMacroSummary(),
          api.getNotes(),
        ]);
        setSummary(sumRes);
        setIndices(idxRes.indices || []);
        setStrategies(stratRes || []);
        setMacro(macroRes);
        setNotes(noteRes.notes || []);
      } catch (err) {
        console.error("데이터 로드 오류:", err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedAccountId]
  );

  const refreshAuthAndSync = useCallback(async () => {
    const authRes = await fetchAuthState();
    setAuth(authRes);
    setAuthSyncActive(!!authRes.authenticated);
    const syncRes = await pullFromServer({
      getLocalDb: loadDb,
      applyLocalDb: saveDbLocalOnly,
    });
    if (syncRes.updated) loadAll(false, selectedAccountId);
  }, [loadAll, selectedAccountId]);

  useEffect(() => {
    restoreSavedHash();
    const qs = new URLSearchParams(window.location.search);
    const errCode = qs.get("auth_error");
    if (errCode) {
      setAuthError({
        code: errCode,
        provider: qs.get("provider") || undefined,
        email: qs.get("email") || undefined,
      });
      setLoginOpen(true);
      window.history.replaceState({}, "", window.location.pathname + window.location.hash);
    }

    const unsub = subscribeSyncState((s) => setSyncStatus(s.status));
    refreshAuthAndSync();
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadAll(false, selectedAccountId);
  }, [selectedAccountId, loadAll]);

  // 1분마다 실시간 시세 자동 갱신
  useEffect(() => {
    const timer = setInterval(() => {
      loadAll(false, selectedAccountId);
    }, 60_000);
    return () => clearInterval(timer);
  }, [selectedAccountId, loadAll]);

  const handleSelectAccount = (id: number | null) => {
    setSelectedAccountId(id);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        title={TAB_TITLES[activeTab]}
        onRefresh={() => loadAll(true, selectedAccountId)}
        refreshing={refreshing}
        syncStatus={syncStatus}
        onOpenSync={() => setSyncOpen(true)}
        authUser={auth.user}
        onOpenAuth={() => setLoginOpen(true)}
      />

      <main className="flex-1">
        {loading && !summary ? (
          <div className="p-8 text-center text-sm text-slate-500">
            포트폴리오와 실시간 시세를 불러오는 중...
          </div>
        ) : (
          <>
            {activeTab === "home" && (
              <HomeTab
                summary={summary}
                indices={indices}
                strategies={strategies}
                macro={macro}
                onNavigate={setActiveTab}
                onOpenOcr={() => setOcrOpen(true)}
                onSelectWaterDown={setWaterDownHolding}
              />
            )}

            {activeTab === "assets" && (
              <AssetsTab
                summary={summary}
                selectedAccountId={selectedAccountId}
                onSelectAccountId={handleSelectAccount}
                onOpenEdit={() => setEditOpen(true)}
                onOpenOcr={() => setOcrOpen(true)}
                onReload={() => loadAll(false, selectedAccountId)}
                onSelectWaterDown={setWaterDownHolding}
              />
            )}

            {activeTab === "strategy" && (
              <StrategyTab
                strategies={strategies}
                summary={summary}
                onReload={() => loadAll(false, selectedAccountId)}
              />
            )}

            {activeTab === "market" && <MarketTab indices={indices} macro={macro} />}

            {activeTab === "notes" && (
              <NotesTab notes={notes} onReload={() => loadAll(false, selectedAccountId)} />
            )}
          </>
        )}
      </main>

      <BottomNav active={activeTab} onChange={setActiveTab} />

      <AssetEditSheet
        open={editOpen}
        accounts={summary?.accounts || []}
        onClose={() => setEditOpen(false)}
        onSaved={() => loadAll(false, selectedAccountId)}
        onOpenOcr={() => setOcrOpen(true)}
      />

      <OcrUploadModal
        open={ocrOpen}
        accounts={summary?.accounts || []}
        onClose={() => setOcrOpen(false)}
        onApplied={() => loadAll(false, selectedAccountId)}
      />

      <WaterDownModal
        holding={waterDownHolding}
        onClose={() => setWaterDownHolding(null)}
      />

      <SyncModal
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        onSynced={() => loadAll(false, selectedAccountId)}
      />

      <LoginModal
        open={loginOpen}
        auth={auth}
        authError={authError}
        onClose={() => {
          setLoginOpen(false);
          setAuthError(null);
        }}
        onAuthChanged={() => refreshAuthAndSync()}
      />
    </div>
  );
}
