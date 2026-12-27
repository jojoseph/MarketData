import { formatMoney, formatQuantity } from "@/lib/format";
import type { ChatActions, TradeAction, WatchlistAction } from "@/lib/types";

function tradeText({ side, quantity, ticker, status, price }: TradeAction): string {
  const order = `${formatQuantity(quantity)} ${ticker}`;
  if (status === "failed") return `Could not ${side} ${order}`;
  const verb = side === "buy" ? "Bought" : "Sold";
  return price === undefined ? `${verb} ${order}` : `${verb} ${order} at ${formatMoney(price)}`;
}

function watchlistText({ action, ticker, status }: WatchlistAction): string {
  const add = action === "add";
  if (status === "failed") return `Could not ${action} ${ticker}`;
  return add ? `Added ${ticker} to watchlist` : `Removed ${ticker} from watchlist`;
}

export function ChatActionList({ actions }: { actions: ChatActions }) {
  const items = [
    ...actions.watchlist_changes.map((a) => ({ ...a, text: watchlistText(a) })),
    ...actions.trades.map((a) => ({ ...a, text: tradeText(a) })),
  ];
  if (items.length === 0) return null;

  return (
    <ul className="mt-2 space-y-1">
      {items.map((item, i) => {
        const failed = item.status === "failed";
        return (
          <li
            key={i}
            data-testid="chat-action"
            data-status={item.status}
            className="flex gap-2 rounded-[3px] bg-raised px-2 py-1.5"
          >
            <span aria-hidden className={`font-bold ${failed ? "text-down" : "text-up"}`}>
              {failed ? "✕" : "✓"}
            </span>
            <span className="min-w-0">
              <span className="font-medium">{item.text}</span>
              {item.error && <span className="block text-down">{item.error.message}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
