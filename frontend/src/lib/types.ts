export type Direction = "up" | "down" | "flat";
export type Side = "buy" | "sell";

export interface Quote {
  ticker: string;
  price: number;
  previous_price: number;
  direction: Direction;
  change_percent: number;
  timestamp: string;
}

export interface PricePoint {
  time: string;
  price: number;
}

export interface Position {
  ticker: string;
  quantity: number;
  avg_cost: number;
  current_price: number;
  market_value: number;
  unrealized_pnl: number;
  unrealized_pnl_percent: number;
  weight: number;
}

export interface Portfolio {
  cash_balance: number;
  positions_value: number;
  total_value: number;
  unrealized_pnl: number;
  unrealized_pnl_percent: number;
  positions: Position[];
}

export interface Snapshot {
  total_value: number;
  recorded_at: string;
}

export interface TradeResult {
  trade: { id: string; ticker: string; side: Side; quantity: number; price: number; executed_at: string };
  cash_balance: number;
}

interface ActionOutcome {
  status: "executed" | "failed";
  error?: { code: string; message: string };
}

export interface TradeAction extends ActionOutcome {
  ticker: string;
  side: Side;
  quantity: number;
  price?: number;
}

export interface WatchlistAction extends ActionOutcome {
  ticker: string;
  action: "add" | "remove";
}

export interface ChatActions {
  trades: TradeAction[];
  watchlist_changes: WatchlistAction[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions: ChatActions | null;
}
