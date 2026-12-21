// Café events (supabase/cafe_events.sql): shared type, media addresses and the public read. An event only exists when the café's owner made it.
import { supabaseAnon } from "@/lib/supabase-server";
import { mayHaveOwnerContent } from "@/lib/owned-cafes";

export type EventMedia = { path: string; kind: "image" | "video" | "pdf"; caption?: string | null };
export type CafeEvent = {
  id: string;
  cafe_id: string;
  title: string;
  starts_on: string;
  ends_on: string | null;
  time_text: string | null;
  place: string | null;
  description: string | null;
  price_text: string | null;
  url: string | null;
  source_url: string | null;
  media: EventMedia[];
};

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://gropvtwigbddfikcujhz.supabase.co";
export const eventMediaUrl = (path: string): string => `${SUPABASE_URL}/storage/v1/object/public/cafe-event-media/${path}`;
export const EVENT_COLS = "id, cafe_id, title, starts_on, ends_on, time_text, place, description, price_text, url, source_url, media";

// An event is shown until its last day has passed (the day itself still counts).
export const isOver = (e: Pick<CafeEvent, "starts_on" | "ends_on">, today = new Date().toISOString().slice(0, 10)) => (e.ends_on ?? e.starts_on) < today;

export async function getCafeEvents(cafeId: string): Promise<CafeEvent[]> {
  if (!(await mayHaveOwnerContent(cafeId))) return [];   // not on the owned-cafés list: nothing to ask
  try {
    const today = new Date().toISOString().slice(0, 10);
    const { data, error } = await supabaseAnon().from("cafe_events").select(EVENT_COLS).eq("cafe_id", cafeId).or(`ends_on.gte.${today},and(ends_on.is.null,starts_on.gte.${today})`).order("starts_on").limit(6);
    return error ? [] : ((data ?? []) as CafeEvent[]);
  } catch {
    return [];
  }
}
