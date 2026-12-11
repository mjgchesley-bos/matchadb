"use client";

import Link from "@/i18n/Link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLang, useT } from "@/i18n/client";
import { localePath } from "@/i18n/config";

const SHIP = ["us", "ca", "eu", "au", "nz", "jp", "kr", "sea", "hktw"] as const;
const GRADES = ["ceremonial", "culinary"] as const;
const NEEDS = ["samples", "lowMin", "prices", "organic", "privateLabel"] as const;

// The top of a café owner's own page: three questions that open the wholesale directory already filtered.
export function WholesaleSearchBanner() {
  const router = useRouter();
  const lang = useLang();
  const t = useT();
  const [ship, setShip] = useState("");
  const [grade, setGrade] = useState("");
  const [need, setNeed] = useState("");
  const label = "mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-paper/85";
  const select = "w-full rounded-md border border-line-strong bg-paper px-3 py-2.5 text-sm text-ink focus:outline-2 focus:outline-gold";
  return (
    <section aria-labelledby="owner-wholesale" className="mb-6 rounded-md bg-forest p-5 text-paper sm:p-6">
      <h2 id="owner-wholesale" className="font-display text-2xl font-semibold">Find your matcha supplier</h2>
      <p className="mt-1 text-sm text-paper/85">Answer any of the three, then ask suppliers for a quote or a sample.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const query = new URLSearchParams(Object.entries({ ship, grade, need }).filter(([, v]) => v)).toString();
          router.push(localePath(lang, "/wholesale") + (query ? `?${query}` : ""));
        }}
        className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
      >
        <div>
          <label className={label} htmlFor="owner-ship">{t("c.ws.f.shipsTo")}</label>
          <select id="owner-ship" value={ship} onChange={(e) => setShip(e.target.value)} className={select}>
            <option value="">{t("c.ws.anywhere")}</option>
            {SHIP.map((c) => <option key={c} value={c}>{t(`c.ws.serves.${c}`)}</option>)}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="owner-grade">{t("c.ws.f.grade")}</label>
          <select id="owner-grade" value={grade} onChange={(e) => setGrade(e.target.value)} className={select}>
            <option value="">{t("c.ws.f.anyGrade")}</option>
            {GRADES.map((g) => <option key={g} value={g}>{t(`c.ws.g.${g}`)}</option>)}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="owner-need">{t("c.ws.f.must")}</label>
          <select id="owner-need" value={need} onChange={(e) => setNeed(e.target.value)} className={select}>
            <option value="">No preference</option>
            {NEEDS.map((m) => <option key={m} value={m}>{t(`c.ws.f.${m}`)}</option>)}
          </select>
        </div>
        <button type="submit" className="rounded-md bg-paper px-5 py-2.5 text-sm font-semibold text-forest hover:bg-matcha-soft">
          Show suppliers
        </button>
      </form>
      <Link href="/wholesale" className="mt-3 inline-block text-sm text-paper underline underline-offset-2">
        See all wholesale suppliers
      </Link>
    </section>
  );
}
