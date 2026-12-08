"use client";

import NextLink from "next/link";
import type { ComponentProps } from "react";
import { useLang } from "./client";
import { localePath } from "./config";

// Drop-in for next/link: internal links keep the visitor's language (/browse -> /ja/browse).
// NO background pre-loading (2026-12-08): Next fetches every link on screen before anyone clicks, and each fetch is paid server time.
// It was half of all requests to the site. Pages load when asked for; pass prefetch only for a link nearly everyone follows.
export default function Link({ href, prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  const rest = { ...props, prefetch };
  const lang = useLang();
  if (typeof href === "string") return <NextLink href={localePath(lang, href)} {...rest} />;
  if (href && typeof href === "object" && typeof href.pathname === "string") return <NextLink href={{ ...href, pathname: localePath(lang, href.pathname) }} {...rest} />;
  return <NextLink href={href} {...rest} />;
}
