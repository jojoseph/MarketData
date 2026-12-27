import { formatSignedMoney, formatSignedPercent, toneOf, toneText } from "@/lib/format";

/** A signed change. The sign and arrow repeat what the color says. */
export function Change({ percent, money, className = "" }: { percent: number; money?: number; className?: string }) {
  const tone = toneOf(money ?? percent);
  const arrow = tone === "positive" ? "▲" : tone === "negative" ? "▼" : "";
  return (
    <span className={`whitespace-nowrap ${toneText[tone]} ${className}`}>
      {arrow && (
        <span aria-hidden className="mr-1 text-[0.65em]">
          {arrow}
        </span>
      )}
      {money === undefined ? formatSignedPercent(percent) : `${formatSignedMoney(money)} (${formatSignedPercent(percent)})`}
    </span>
  );
}
