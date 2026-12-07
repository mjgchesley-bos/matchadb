"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

// Is payment set up on this site? Asked once per visit. Everything about payments stays hidden until the answer is yes.
type Config = { enabled: boolean; test: boolean };
let asked: Promise<Config> | null = null;

export function usePayConfig(): Config {
  const [config, setConfig] = useState<Config>({ enabled: false, test: false });
  useEffect(() => {
    let live = true;
    asked ??= fetch("/api/pay/config").then((r) => r.json() as Promise<Config>).catch(() => ({ enabled: false, test: false }));
    void asked.then((c) => live && setConfig(c));
    return () => { live = false; };
  }, []);
  return config;
}

export async function payPost<T>(path: string, body: unknown): Promise<T | null> {
  const { data } = await supabase().auth.getSession();
  if (!data.session) return null;
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` }, body: JSON.stringify(body) });
  return (await res.json().catch(() => null)) as T | null;
}
