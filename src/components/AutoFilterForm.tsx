"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

// A GET filter form that applies itself: ticking a box, choosing from a list or finishing a text field reloads the results straight away,
// with no Apply button (Product database, chosen design 2026-12-02). Empty fields are left out of the address, and the page number is
// dropped so a new filter starts at page one. Without scripts it is still an ordinary form: the Apply button inside <noscript> submits it.
export function AutoFilterForm({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    const form = ref.current;
    if (!form) return;
    const go = () => {
      const qs = new URLSearchParams();
      for (const [k, v] of new FormData(form)) if (typeof v === "string" && v.trim() !== "") qs.append(k, v);
      const s = qs.toString();
      router.push(s ? `${pathname}?${s}` : pathname, { scroll: false });
    };
    const onSubmit = (e: Event) => {
      e.preventDefault();
      go();
    };
    // the browser's own "change" event: fires when a box is ticked, a list choice is made, or a text field is left or Enter is pressed
    form.addEventListener("change", go);
    form.addEventListener("submit", onSubmit);
    return () => {
      form.removeEventListener("change", go);
      form.removeEventListener("submit", onSubmit);
    };
  }, [router, pathname]);
  return (
    <form ref={ref} method="get" className={className}>
      {children}
    </form>
  );
}
