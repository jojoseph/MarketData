"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { priceStore, useConnectionStatus } from "@/lib/priceStore";
import { useResource } from "@/lib/useResource";
import { ChatPanel } from "./ChatPanel";
import { Header } from "./Header";
import { Heatmap } from "./Heatmap";
import { MainChart } from "./MainChart";
import { PnlChart } from "./PnlChart";
import { PositionsTable } from "./PositionsTable";
import { TradeBar } from "./TradeBar";
import { Watchlist } from "./Watchlist";

const SNAPSHOT_INTERVAL_MS = 30_000;
const WIDE_SCREEN = "(min-width: 1200px)";

function useWideScreen(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE_SCREEN);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE_SCREEN).matches,
    () => true,
  );
}

export function Workstation() {
  const watchlist = useResource(api.watchlist);
  const portfolio = useResource(api.portfolio);
  const history = useResource(api.portfolioHistory);
  const [picked, setPicked] = useState<string | null>(null);
  const [chatChoice, setChatChoice] = useState<boolean | null>(null);
  const wide = useWideScreen();
  const chatOpen = chatChoice ?? wide;

  // Tracked tickers are the watched ones plus the held ones.
  const watched = watchlist.data?.map((item) => item.ticker) ?? [];
  const held = portfolio.data?.positions.map((p) => p.ticker) ?? [];
  const selected = picked && [...watched, ...held].includes(picked) ? picked : (watched[0] ?? held[0] ?? null);

  const { reload: reloadWatchlist } = watchlist;
  const { reload: reloadPortfolio } = portfolio;
  const { reload: reloadHistory } = history;

  const refreshPortfolio = useCallback(() => {
    void reloadPortfolio();
    void reloadHistory();
  }, [reloadPortfolio, reloadHistory]);

  const refreshAll = useCallback(() => {
    void reloadWatchlist();
    refreshPortfolio();
  }, [reloadWatchlist, refreshPortfolio]);

  useEffect(() => priceStore.connect(), []);

  useEffect(() => {
    const timer = setInterval(refreshPortfolio, SNAPSHOT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refreshPortfolio]);

  // Catch up after an interruption. The first connection needs no reload.
  const status = useConnectionStatus();
  const wasConnected = useRef(false);
  useEffect(() => {
    if (status !== "connected") return;
    if (wasConnected.current) refreshAll();
    wasConnected.current = true;
  }, [status, refreshAll]);

  return (
    <div className="workstation" data-chat={chatOpen ? "open" : "closed"}>
      <div className="[grid-area:header]">
        <Header portfolio={portfolio.data} chatOpen={chatOpen} onToggleChat={() => setChatChoice(!chatOpen)} />
      </div>
      <div className="min-h-0 min-w-0 [grid-area:watchlist]">
        <Watchlist watchlist={watchlist} selected={selected} onSelect={setPicked} />
      </div>
      <main className="flex min-h-0 min-w-0 flex-col gap-px [grid-area:chart]">
        <MainChart ticker={selected} />
        <TradeBar selected={selected} onTraded={refreshPortfolio} />
      </main>
      <div className="min-h-0 min-w-0 [grid-area:value]">
        <PnlChart history={history} />
      </div>
      <div className="min-h-0 min-w-0 [grid-area:positions]">
        <PositionsTable portfolio={portfolio} selected={selected} onSelect={setPicked} />
      </div>
      <div className="min-h-0 min-w-0 [grid-area:heatmap]">
        <Heatmap portfolio={portfolio} onSelect={setPicked} />
      </div>
      <ChatPanel open={chatOpen} onActions={refreshAll} onClose={() => setChatChoice(false)} />
    </div>
  );
}
