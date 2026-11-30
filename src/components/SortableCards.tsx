"use client";

import { useEffect, useRef, useState } from "react";

// The cards of a business owner's page, in the order visitors see them. Each has a bar to drag it by (mouse) and Up / Down buttons
// (touch and keyboard). Only the bar is draggable, so text inside a card can still be selected and edited.
export type Card = { label: string; node: React.ReactNode };

export function SortableCards<K extends string>({ order, cards, onOrder, gap = "gap-5" }: { order: K[]; cards: Partial<Record<K, Card>>; onOrder: (next: K[]) => void; gap?: string }) {
  const shown = order.filter((k) => cards[k]);
  const [dragging, setDragging] = useState<K | null>(null);
  const [over, setOver] = useState<K | null>(null);
  const [said, setSaid] = useState("");
  const focus = useRef<{ key: K; dir: -1 | 1 } | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  // after a move by button, stay on that card's button (or its twin, once it reaches an end)
  useEffect(() => {
    const f = focus.current;
    if (!f) return;
    focus.current = null;
    const b = buttons.current.get(`${f.key}${f.dir}`);
    const el = b && !b.disabled ? b : buttons.current.get(`${f.key}${-f.dir}`);
    el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  }, [order]);

  const place = (key: K, at: number) => {
    // positions are among the cards on screen; cards that are not shown keep their place in the saved order
    const next = shown.filter((k) => k !== key);
    next.splice(at, 0, key);
    let i = 0;
    onOrder(order.map((k) => (cards[k] ? next[i++] : k)));
    setSaid(`${cards[key]!.label} moved to position ${at + 1} of ${next.length}.`);
  };
  const step = (key: K, dir: -1 | 1) => {
    focus.current = { key, dir };
    place(key, shown.indexOf(key) + dir);
  };
  const arrow = "inline-flex h-8 items-center gap-1 rounded-full border border-line-strong bg-paper px-3 text-xs font-medium text-ink hover:bg-matcha-soft disabled:cursor-default disabled:opacity-35 disabled:hover:bg-paper";

  return (
    <div className={`flex flex-col ${gap}`}>
      <p className="sr-only" role="status" aria-live="polite">{said}</p>
      {shown.map((key, i) => (
        <div
          key={key}
          data-card={key}
          onDragOver={(e) => { if (dragging) { e.preventDefault(); setOver(key); } }}
          onDrop={(e) => { e.preventDefault(); if (dragging && dragging !== key) place(dragging, i); setDragging(null); setOver(null); }}
          className={`rounded-md transition ${dragging === key ? "opacity-40" : ""} ${over === key && dragging && dragging !== key ? "ring-4 ring-matcha/40" : ""}`}
        >
          <div
            draggable
            onDragStart={(e) => { setDragging(key); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", key); if (e.currentTarget.parentElement) e.dataTransfer.setDragImage(e.currentTarget.parentElement, 24, 18); }}
            onDragEnd={() => { setDragging(null); setOver(null); }}
            className="mb-2 flex cursor-grab items-center justify-between gap-3 rounded-sm border border-dashed border-matcha/60 bg-matcha-soft/60 px-3 py-1.5 active:cursor-grabbing"
          >
            <span className="flex min-w-0 items-center gap-2">
              <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" className="shrink-0 text-forest" aria-hidden="true">
                {[2, 8, 14].flatMap((y) => [3, 9].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
              </svg>
              <span className="truncate font-mono text-xs uppercase tracking-[0.2em] text-forest">{cards[key]!.label}</span>
            </span>
            <span className="flex shrink-0 gap-1.5">
              <button type="button" ref={(el) => { if (el) buttons.current.set(`${key}-1`, el); }} disabled={i === 0} onClick={() => step(key, -1)} aria-label={`Move ${cards[key]!.label} up`} className={arrow}>&#8593; Up</button>
              <button type="button" ref={(el) => { if (el) buttons.current.set(`${key}1`, el); }} disabled={i === shown.length - 1} onClick={() => step(key, 1)} aria-label={`Move ${cards[key]!.label} down`} className={arrow}>&#8595; Down</button>
            </span>
          </div>
          {cards[key]!.node}
        </div>
      ))}
    </div>
  );
}
