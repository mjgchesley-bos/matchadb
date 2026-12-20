"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";

// May this person use payments here? Asked once per person per visit. Everything about payments stays hidden until the answer is yes
// (in test mode that is only the site's own staff and testers: see mayPay in pay-server).
type Config = { enabled: boolean; other: boolean; test: boolean };
const off: Config = { enabled: false, other: false, test: false };
let asked: { uid: string; answer: Promise<Config> } | null = null;

async function ask(): Promise<Config> {
  const { data } = await supabase().auth.getSession();
  const res = await fetch("/api/pay/config", { headers: data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {} });
  return (await res.json()) as Config;
}

export function usePayConfig(): Config {
  const uid = useAuth().user?.id ?? "";
  const [got, setGot] = useState<{ uid: string; config: Config }>({ uid: "", config: off });
  useEffect(() => {
    if (!uid) return;
    let live = true;
    if (asked?.uid !== uid) asked = { uid, answer: ask().catch(() => off) };
    void asked.answer.then((config) => live && setGot({ uid, config }));
    return () => { live = false; };
  }, [uid]);
  return uid && got.uid === uid ? got.config : off;
}

export async function payPost<T>(path: string, body: unknown): Promise<T | null> {
  const { data } = await supabase().auth.getSession();
  if (!data.session) return null;
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` }, body: JSON.stringify(body) });
  return (await res.json().catch(() => null)) as T | null;
}
