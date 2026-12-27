"use client";

import type { ReactNode } from "react";
import { formatMoney } from "@/lib/format";
import { useLivePortfolio } from "@/lib/portfolio";
import { useConnectionStatus, type ConnectionStatus } from "@/lib/priceStore";
import type { Portfolio } from "@/lib/types";
import { Change } from "./Change";

const connection: Record<ConnectionStatus, { label: string; dot: string }> = {
  connected: { label: "Live", dot: "bg-up" },
  reconnecting: { label: "Connecting", dot: "bg-brand" },
  disconnected: { label: "Offline", dot: "bg-down" },
};

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col leading-tight">
      <dt className="text-xs text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

interface HeaderProps {
  portfolio: Portfolio | null;
  chatOpen: boolean;
  onToggleChat: () => void;
}

export function Header({ portfolio, chatOpen, onToggleChat }: HeaderProps) {
  const live = useLivePortfolio(portfolio);
  const status = useConnectionStatus();
  const { label, dot } = connection[status];

  return (
    <header className="flex flex-wrap items-center gap-x-8 gap-y-2 bg-panel px-3 py-2">
      <h1 className="type-wide text-base font-bold text-brand">Market Data</h1>
      <dl className="flex flex-wrap items-end gap-x-7 gap-y-1">
        <Figure label="Total value">
          <span data-testid="total-value" className="type-wide text-xl font-semibold">
            {live ? formatMoney(live.total_value) : "–"}
          </span>
        </Figure>
        <Figure label="Cash">
          <span data-testid="cash-balance" className="text-base font-medium">
            {live ? formatMoney(live.cash_balance) : "–"}
          </span>
        </Figure>
        <Figure label="Unrealized P&L">
          {live ? (
            <Change money={live.unrealized_pnl} percent={live.unrealized_pnl_percent} className="text-base font-medium" />
          ) : (
            "–"
          )}
        </Figure>
      </dl>
      <div className="ml-auto flex items-center gap-4">
        <div role="status" className="flex items-center gap-2 text-muted">
          <span data-testid="connection-status" data-status={status} className={`size-2.5 rounded-full ${dot}`} />
          {label}
        </div>
        <button
          type="button"
          data-testid="chat-toggle"
          aria-expanded={chatOpen}
          aria-controls="chat-panel"
          onClick={onToggleChat}
          className="h-8 rounded-[3px] border border-control px-3 hover:bg-raised"
        >
          {chatOpen ? "Hide FinAlly" : "Ask FinAlly"}
        </button>
      </div>
    </header>
  );
}
