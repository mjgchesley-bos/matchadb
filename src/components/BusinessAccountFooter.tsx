"use client";

import { AccountTypePanel } from "@/components/AccountTypePanel";
import { useAuth } from "@/components/AuthProvider";
import { CONTACT_EMAIL } from "@/lib/site";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

// The account-level items a café owner still needs (business name and website, who can message them, sign out, delete the account),
// shown under the café page editor so they never have to visit the personal member screens.
export function BusinessAccountFooter() {
  const t = useT();
  const { user, signOut } = useAuth();
  if (!user) return null;
  return (
    <div className="mt-10 flex flex-col gap-6">
      <AccountTypePanel />
      <section className="border-t border-line pt-6 text-sm text-ink-muted">
        <button type="button" onClick={() => void signOut()} className="underline hover:text-ink">
          {t("c.acct.signOut")}
        </button>
        <p className="mt-3">
          {rich(t("c.acct.deleteAcct", { email: "{email}" }), {
            email: (
              <a className="text-matcha underline" href={`mailto:${CONTACT_EMAIL}?subject=Delete%20my%20MatchaDB%20account`}>
                {CONTACT_EMAIL}
              </a>
            ),
          })}
        </p>
      </section>
    </div>
  );
}
