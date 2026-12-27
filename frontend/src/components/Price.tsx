"use client";

import { useEffect, useRef } from "react";
import { formatPrice } from "@/lib/format";

const HOLD_MS = 80;

/** A price that flashes green or red on every change, then fades (see `.price` in globals.css). */
export function Price({ value, testId, className = "" }: { value: number; testId?: string; className?: string }) {
  const element = useRef<HTMLSpanElement>(null);
  const previous = useRef(value);

  useEffect(() => {
    const el = element.current;
    if (!el || value === previous.current) return;
    el.dataset.flash = value > previous.current ? "up" : "down";
    previous.current = value;
    const timer = setTimeout(() => delete el.dataset.flash, HOLD_MS);
    return () => {
      clearTimeout(timer);
      delete el.dataset.flash;
    };
  }, [value]);

  return (
    <span ref={element} data-testid={testId} className={`price ${className}`}>
      {formatPrice(value)}
    </span>
  );
}
