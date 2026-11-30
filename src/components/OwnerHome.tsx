"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth, SIGNIN_KEY } from "@/components/AuthProvider";
import { useAccountType } from "@/lib/use-account-type";
import { useLang } from "@/i18n/client";
import { localePath } from "@/i18n/config";

const LANDED_KEY = "mdb-owner-landed";

// A business account's home (café owner or wholesaler) is their page editor, so that is where they go:
//  - every time they sign in, wherever they signed in from;
//  - the first time they open the site in a browser tab (home page), and whenever they open the personal My matcha page.
// Anywhere else on the site they can browse as usual (reading a café page from Google does not bounce them).
export function OwnerHome() {
  const { ready, user } = useAuth();
  const type = useAccountType();
  const router = useRouter();
  const pathname = usePathname() || "/";
  const lang = useLang();

  useEffect(() => {
    if (!ready || !user || (type !== "cafe_owner" && type !== "wholesaler")) return;
    const bare = pathname.replace(/^\/(ja|ko|zh|es|fr|de)(?=\/|$)/, "") || "/";
    let fresh = false;
    let landed = false;
    try {
      fresh = sessionStorage.getItem(SIGNIN_KEY) === "1";
      landed = sessionStorage.getItem(LANDED_KEY) === "1";
    } catch { /* storage unavailable: fall back to the page rules below */ }
    if (bare.startsWith("/business") || bare.startsWith("/admin")) {
      try { sessionStorage.removeItem(SIGNIN_KEY); sessionStorage.setItem(LANDED_KEY, "1"); } catch { /* ignore */ }
      return;
    }
    const go = fresh || bare === "/account" || (bare === "/" && !landed);
    try { sessionStorage.removeItem(SIGNIN_KEY); sessionStorage.setItem(LANDED_KEY, "1"); } catch { /* ignore */ }
    if (go) router.replace(localePath(lang, "/business"));
  }, [ready, user, type, pathname, lang, router]);

  return null;
}
