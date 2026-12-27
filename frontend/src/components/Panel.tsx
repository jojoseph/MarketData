import type { ReactNode } from "react";

interface PanelProps {
  title: string;
  aside?: ReactNode;
  className?: string;
  testId?: string;
  children: ReactNode;
}

export function Panel({ title, aside, className = "", testId, children }: PanelProps) {
  return (
    <section aria-label={title} data-testid={testId} className={`flex min-h-0 min-w-0 flex-col bg-panel ${className}`}>
      <header className="flex h-9 shrink-0 items-center justify-between gap-3 px-3">
        <h2 className="truncate font-semibold">{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function PanelMessage({ children }: { children: ReactNode }) {
  return <p className="m-auto max-w-[36ch] p-4 text-center text-muted">{children}</p>;
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="m-auto flex max-w-[36ch] flex-col items-center gap-2 p-4 text-center">
      <p className="text-down">{message}</p>
      <button type="button" onClick={onRetry} className="rounded-[3px] border border-control px-3 py-1 hover:bg-raised">
        Try again
      </button>
    </div>
  );
}
