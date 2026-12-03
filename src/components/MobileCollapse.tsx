"use client";

import { useState, type ReactNode } from "react";

// On a phone the filter rail would push every product a long way down the page, so it folds behind one button there.
// From tablet width up the button is hidden and the contents always show.
export function MobileCollapse({ label, startOpen = false, children }: { label: string; startOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between rounded-full border border-line-strong bg-paper-raised px-5 py-2.5 text-sm font-medium text-ink md:hidden"
      >
        {label}
        <span aria-hidden="true" className="text-ink-faint">{open ? "−" : "+"}</span>
      </button>
      <div className={`${open ? "mt-5 block" : "hidden"} md:mt-0 md:block`}>{children}</div>
    </>
  );
}
