"use client";

import { deviceSaves, setDeviceSaves } from "@/lib/device-saves";
import { randomAvatarCode } from "@/lib/avatar-design";
import Link from "@/i18n/Link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { useT, useLang } from "@/i18n/client";
import GoogleButton from "@/components/GoogleButton";
import { rich } from "@/i18n/rich";

// Who is signed in, plus the sign-in dialog any component can open with signIn("why").
// Sign-in is Google only for now. The session lives in the browser, so the (static) pages
// stay fast and cacheable and each signed-in widget loads its own data.

// What My matcha and the header show about a member: tier, points and activity counts. The numbers and
// tier thresholds come from the database (my_stats), the single source of truth.
export type MemberStats = {
  points: number;
  tier: string;
  next_tier: string | null;
  next_at: number | null;
  ratings: number;
  cafe_ratings?: number;
  reviews: number;
  comments: number;
  photos: number;
  saves: number;
  brands: number;
  cafes: number;
  shelf: number;
  bookmarks: number;
  days: number;
};

type Auth = {
  ready: boolean;
  user: User | null;
  displayName: string | null;
  isPublic: boolean;
  setPublic: (v: boolean) => void;
  avatar: { key: string | null; path: string | null };
  setAvatar: (key: string | null, path: string | null) => void;
  stats: MemberStats | null;
  refreshStats: () => Promise<void>;
  signIn: (reason?: string) => void;
  signOut: () => Promise<void>;
  setDisplayName: (name: string) => void;
  namePending: boolean;
};

export const AuthContext = createContext<Auth>({
  ready: false,
  user: null,
  displayName: null,
  isPublic: false,
  setPublic: () => {},
  avatar: { key: null, path: null },
  setAvatar: () => {},
  stats: null,
  refreshStats: async () => {},
  signIn: () => {},
  signOut: async () => {},
  setDisplayName: () => {},
  namePending: false,
});

export const useAuth = () => useContext(AuthContext);

// New accounts start with a neutral public name (set by the database); the first time someone
// signs in they are invited to pick their own. Names that could pass for the site or its
// moderators (admin, moderator, official, matchadb) are refused by the database unless the member
// is on the private staff list.
export const DEFAULT_NAME = /^Matcha fan [0-9a-f]{5}$/;
// The username box is part of signing up: it is shown once, right after someone comes back from Google,
// never on an ordinary page load. This flag lives in the browser tab only for that round trip.
const FLOW_KEY = "mdb-name-prompt";
const inSignupFlow = (): boolean => {
  try {
    return sessionStorage.getItem(FLOW_KEY) === "1";
  } catch {
    return false;
  }
};
const endSignupFlow = () => {
  try {
    sessionStorage.removeItem(FLOW_KEY);
  } catch {}
};
// The "Which describes you?" box is also part of signing up: set when someone starts signing in, read by
// AccountTypeWelcome once the username step is over, cleared when they answer or skip. Not shown on ordinary page loads.
export const TYPE_KEY = "mdb-type-prompt";
// Set at every sign-in start; read by OwnerHome, which sends a café owner to their café page editor.
export const SIGNIN_KEY = "mdb-signed-in-now";
const startTypeFlow = () => {
  try {
    sessionStorage.setItem(SIGNIN_KEY, "1");
    sessionStorage.setItem(TYPE_KEY, "1");
  } catch {}
};

// Google refuses to sign people in from inside another app's built-in browser (Instagram, Facebook,
// TikTok and similar, which is also how many iPhone links open), and the page can end up blank.
// Spot it so we can tell the person to open the site in Safari or Chrome instead.
const inAppBrowser = (): boolean => {
  const ua = navigator.userAgent;
  if (/FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|BytedanceWebview|Snapchat|Line\/|LinkedInApp|Pinterest|MicroMessenger|Twitter/i.test(ua)) return true;
  // An iPhone or iPad browser that is not Safari/Chrome/Firefox/Edge is an embedded web view.
  return /iPhone|iPad|iPod/.test(ua) && !/Safari\//.test(ua);
};
const noopSubscribe = () => () => {};

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" />
      <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 010-9.4l-7.9-6.1a24 24 0 000 21.6l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const t = useT();
  const lang = useLang();
  const [gisFailed, setGisFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<{ uid: string; name: string | null; isPublic: boolean; avatar: string | null; avatarPath: string | null } | null>(null);
  const [dialog, setDialog] = useState<{ reason: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const embedded = useSyncExternalStore(noopSubscribe, inAppBrowser, () => false);
  const [skippedUid, setSkippedUid] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);

  useEffect(() => {
    const sb = supabase();
    let live = true;
    sb.auth.getSession().then(({ data }) => {
      if (!live) return;
      setUser(data.session?.user ?? null);
      setReady(true);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session) setDialog(null);
    });
    return () => {
      live = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // The public username (never the email or real name) lives in the profiles table.
  const uid = user?.id ?? null;
  useEffect(() => {
    if (!uid) return;
    let live = true;
    supabase()
      .from("profiles")
      .select("display_name, is_public, avatar, avatar_path")
      .eq("id", uid)
      .maybeSingle()
      .then(async ({ data }) => {
        if (!live) return;
        let avatar: string | null = data?.avatar ?? null;
        // Everyone has an avatar: an account that has neither a picked one nor a photo gets a random one (new sign-ups; the database also fills it in).
        if (data && !avatar && !data.avatar_path) {
          const code = randomAvatarCode();
          const { error } = await supabase().from("profiles").update({ avatar: code }).eq("id", uid);
          if (!error) avatar = code;
        }
        if (live) setProfile({ uid, name: data?.display_name ?? null, isPublic: !!data?.is_public, avatar, avatarPath: data?.avatar_path ?? null });
      });
    return () => {
      live = false;
    };
  }, [uid]);
  const displayName = profile && profile.uid === uid ? profile.name : null;

  // Cafés saved before signing in move to the account (and stay on the device if that fails, to try again).
  useEffect(() => {
    if (!uid) return;
    const ids = deviceSaves();
    if (!ids.length) return;
    supabase()
      .from("favorite_cafes")
      .upsert(ids.map((cafe_id) => ({ user_id: uid, cafe_id })), { onConflict: "user_id,cafe_id", ignoreDuplicates: true })
      .then(({ error }) => {
        if (!error) setDeviceSaves([]);
      });
  }, [uid]);

  // Measuring: a new account counts once; staff browsers stop being counted at all (see the analytics script in the layout).
  const createdAt = user?.created_at ?? null;
  useEffect(() => {
    if (!uid) return;
    try {
      if (createdAt && Date.now() - Date.parse(createdAt) < 15 * 60 * 1000 && !localStorage.getItem(`mdb-signup-${uid}`)) {
        localStorage.setItem(`mdb-signup-${uid}`, "1");
        window.gtag?.("event", "sign_up", { method: "google" });
      }
      if (!localStorage.getItem("mdb-notrack"))
        supabase()
          .rpc("is_staff")
          .then(({ data }) => {
            if (data === true) localStorage.setItem("mdb-notrack", "1");
          });
    } catch {
      /* storage unavailable: nothing to remember */
    }
  }, [uid, createdAt]);

  // Record today as a visit (once per day per member), then load tier and counts.
  const [statsState, setStatsState] = useState<{ uid: string; value: MemberStats | null } | null>(null);
  const stats = statsState && statsState.uid === uid ? statsState.value : null;
  const refreshStats = useCallback(async () => {
    if (!uid) return;
    const { data } = await supabase().rpc("my_stats");
    setStatsState({ uid, value: (data as MemberStats | null) ?? null });
  }, [uid]);
  useEffect(() => {
    if (!uid) return;
    let live = true;
    const sb = supabase();
    sb.from("member_days")
      .upsert({ user_id: uid }, { onConflict: "user_id,day", ignoreDuplicates: true })
      .then(() => sb.rpc("my_stats"))
      .then(({ data }) => live && setStatsState({ uid, value: (data as MemberStats | null) ?? null }));
    return () => {
      live = false;
    };
  }, [uid]);
  const isPublic = profile && profile.uid === uid ? profile.isPublic : false;
  const mine = profile && profile.uid === uid ? profile : null;
  const avatar = useMemo(() => ({ key: mine?.avatar ?? null, path: mine?.avatarPath ?? null }), [mine?.avatar, mine?.avatarPath]);
  const patchProfile = useCallback(
    (patch: Partial<{ name: string | null; isPublic: boolean; avatar: string | null; avatarPath: string | null }>) => {
      if (!uid) return;
      setProfile((p) => ({ name: null, isPublic: false, avatar: null, avatarPath: null, ...(p && p.uid === uid ? p : {}), ...patch, uid }));
    },
    [uid]
  );
  const setDisplayName = useCallback((name: string) => patchProfile({ name }), [patchProfile]);
  const setPublic = useCallback((v: boolean) => patchProfile({ isPublic: v }), [patchProfile]);
  const setAvatar = useCallback((key: string | null, path: string | null) => patchProfile({ avatar: key, avatarPath: path }), [patchProfile]);

  const signIn = useCallback((reason?: string) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError(null);
    setDialog({ reason: reason ?? t("c.auth.defaultReason") });
  }, [t]);

  const close = useCallback(() => {
    setDialog(null);
    opener.current?.focus();
  }, []);

  const signOut = useCallback(async () => {
    await supabase().auth.signOut();
    setUser(null);
  }, []);

  const google = async () => {
    setBusy(true);
    setError(null);
    try {
      sessionStorage.setItem(FLOW_KEY, "1");
    } catch {}
    startTypeFlow();
    const { error: err } = await supabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}${window.location.pathname}` },
    });
    if (err) {
      endSignupFlow();
      setError(t("c.auth.googleFail"));
      setBusy(false);
    }
  };

  // Google's own button hands back a signed token; Supabase turns it into a session. No redirect, so the
  // person never sees the Supabase address.
  const googleToken = async (idToken: string, nonce: string) => {
    setBusy(true);
    setError(null);
    try {
      sessionStorage.setItem(FLOW_KEY, "1");
    } catch {}
    startTypeFlow();
    const { error: err } = await supabase().auth.signInWithIdToken({ provider: "google", token: idToken, nonce });
    if (err) {
      endSignupFlow();
      setError(t("c.auth.googleFail"));
    }
    setBusy(false);
  };

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dialog, close]);

  const needsName = !!user && !!displayName && DEFAULT_NAME.test(displayName) && skippedUid !== user.id && inSignupFlow();

  const skipName = () => {
    if (!user) return;
    setSkippedUid(user.id);
    endSignupFlow();
  };

  const saveName = async () => {
    if (!user) return;
    const next = nameDraft.trim();
    if (next.length < 2 || next.length > 30) return setNameMsg(t("c.auth.nameLen"));
    if (DEFAULT_NAME.test(next)) return setNameMsg(t("c.auth.nameUnavailable"));
    setSavingName(true);
    setNameMsg(null);
    const { error: err } = await supabase().from("profiles").update({ display_name: next }).eq("id", user.id);
    setSavingName(false);
    if (err) return setNameMsg(err.code === "23505" ? t("c.auth.nameTaken") : t("c.auth.nameUnavailable"));
    setDisplayName(next);
    endSignupFlow();
  };

  const value = useMemo<Auth>(
    () => ({ ready, user, displayName, isPublic, setPublic, avatar, setAvatar, stats, refreshStats, signIn, signOut, setDisplayName, namePending: needsName }),
    [ready, user, displayName, isPublic, setPublic, avatar, setAvatar, stats, refreshStats, signIn, signOut, setDisplayName, needsName]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {dialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 px-4"
          onMouseDown={(e) => e.target === e.currentTarget && close()}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="signin-title" className="w-full max-w-sm rounded-md border border-line bg-paper-raised p-6 shadow-lg">
            <h2 id="signin-title" className="font-display text-xl font-semibold text-ink">
              {t("c.auth.title")}
            </h2>
            <p className="mt-2 text-sm text-ink-muted">{dialog.reason}</p>
            {embedded && (
              <p className="mt-3 rounded-sm border border-line-strong bg-matcha-soft px-3 py-2 text-sm text-ink">
                {t("c.auth.embedded")}
              </p>
            )}
            {!embedded && !gisFailed ? (
              <GoogleButton locale={lang} onCredential={googleToken} onUnavailable={() => setGisFailed(true)} />
            ) : (
              <button
                type="button"
                onClick={google}
                disabled={busy}
                autoFocus
                className="mt-5 flex w-full items-center justify-center gap-3 rounded-full border border-line-strong bg-paper px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-matcha-soft disabled:opacity-60"
              >
                <GoogleMark />
                {t("c.auth.google")}
              </button>
            )}
            {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
            <p className="mt-4 text-xs text-ink-faint">
              {rich(t("c.auth.privacy", { terms: "{terms}", privacy: "{privacy}" }), {
                terms: (
                  <Link href="/terms" className="underline">
                    {t("c.auth.terms")}
                  </Link>
                ),
                privacy: (
                  <Link href="/privacy" className="underline">
                    {t("c.auth.privacyLink")}
                  </Link>
                ),
              })}
            </p>
            <button type="button" onClick={close} className="mt-4 text-sm text-ink-muted underline hover:text-ink">
              {t("c.auth.notNow")}
            </button>
          </div>
        </div>
      )}
      {needsName && !dialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 px-4">
          <div role="dialog" aria-modal="true" aria-labelledby="name-title" className="w-full max-w-sm rounded-md border border-line bg-paper-raised p-6 shadow-lg">
            <h2 id="name-title" className="font-display text-xl font-semibold text-ink">
              {t("c.auth.nameTitle")}
            </h2>
            <p className="mt-2 text-sm text-ink-muted">
              {t("c.auth.nameP")}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveName();
              }}
            >
              <label htmlFor="new-display-name" className="mt-4 block text-sm font-medium text-ink">
                {t("c.auth.nameLabel")}
              </label>
              <input
                id="new-display-name"
                value={nameDraft}
                onChange={(e) => {
                  setNameDraft(e.target.value);
                  setNameMsg(null);
                }}
                maxLength={30}
                autoFocus
                autoComplete="username"
                className="mt-1.5 w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-2 focus:outline-matcha"
              />
              {nameMsg && <p className="mt-2 text-sm text-red-700">{nameMsg}</p>}
              <div className="mt-4 flex items-center gap-4">
                <button
                  type="submit"
                  disabled={savingName || nameDraft.trim().length < 2}
                  className="rounded-full bg-matcha px-5 py-2 text-sm font-medium text-paper transition-colors hover:bg-forest disabled:opacity-50"
                >
                  {t("c.auth.save")}
                </button>
                <button type="button" onClick={skipName} className="text-sm text-ink-muted underline hover:text-ink">
                  {t("c.auth.skip")}
                </button>
              </div>
            </form>
            <p className="mt-4 text-xs text-ink-faint">{t("c.auth.nameNote")}</p>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}
