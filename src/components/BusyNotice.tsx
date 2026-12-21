"use client";

import { useEffect, useState } from "react";

// A small pop-up while an owner's changes or uploads are being saved, so nobody wonders whether the click worked.
// It appears only if the wait lasts more than a moment, so quick saves don't flash it.
export function BusyNotice({ show }: { show: boolean }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!show) { setVisible(false); return; }
    const t = setTimeout(() => setVisible(true), 350);
    return () => clearTimeout(t);
  }, [show]);
  if (!visible) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/40 px-4" role="alertdialog" aria-modal="true" aria-live="polite" aria-labelledby="busy-note">
      <div className="w-full max-w-sm rounded-md border-2 border-matcha bg-paper-raised p-6 text-center shadow-lg">
        <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-matcha border-t-transparent" aria-hidden="true" />
        <p id="busy-note" className="text-base leading-relaxed text-ink">Please allow a brief moment while we upload this to your page.</p>
      </div>
    </div>
  );
}
