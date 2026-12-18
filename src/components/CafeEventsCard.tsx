import { eventMediaUrl, type CafeEvent } from "@/lib/cafe-events";

// The "Events" card on a café's page, above "The matcha". Shown only when the café's owner has made an event that is not over yet.
const day = (iso: string, lang: string) => {
  try { return new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`)); } catch { return iso; }
};

export function CafeEventsCard({ events, lang, preview = false }: { events: CafeEvent[]; lang: string; preview?: boolean }) {
  if (!events.length) return null;
  return (
    <section aria-labelledby="cafe-events" className="overflow-hidden rounded-md border-2 border-matcha bg-paper-raised shadow-sm">
      <div className="border-b border-line bg-matcha-soft px-4 py-2.5">
        <h2 id="cafe-events" className="font-mono text-xs uppercase tracking-[0.2em] text-forest">{events.length > 1 ? "Events" : "Event"}</h2>
      </div>
      <div className="divide-y divide-line">
        {events.map((e) => {
          const imgs = e.media.filter((m) => m.kind === "image");
          const vids = e.media.filter((m) => m.kind === "video");
          const pdfs = e.media.filter((m) => m.kind === "pdf");
          const when = e.ends_on && e.ends_on !== e.starts_on ? `${day(e.starts_on, lang)} to ${day(e.ends_on, lang)}` : day(e.starts_on, lang);
          return (
            <article key={e.id} className="p-4">
              {imgs[0] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={eventMediaUrl(imgs[0].path)} alt={imgs[0].caption || e.title} loading="lazy" className="mb-3 max-h-80 w-full rounded-sm border border-line object-cover" />
              )}
              <h3 className="font-display text-lg text-forest">{e.title}</h3>
              <p className="mt-1 text-sm font-medium text-ink">
                {when}{e.time_text ? `, ${e.time_text}` : ""}
              </p>
              {(e.place || e.price_text) && (
                <p className="mt-0.5 text-sm text-ink-muted">{[e.place ? `At ${e.place}` : null, e.price_text].filter(Boolean).join(" · ")}</p>
              )}
              {e.description && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">{e.description}</p>}
              {imgs.length > 1 && (
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {imgs.slice(1).map((m) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={m.path} src={eventMediaUrl(m.path)} alt={m.caption || e.title} loading="lazy" className="aspect-square w-full rounded-sm border border-line object-cover" />
                  ))}
                </div>
              )}
              {vids.map((m) => (
                <video key={m.path} controls preload="metadata" playsInline className="mt-3 max-h-80 w-full rounded-sm border border-line bg-black">
                  <source src={eventMediaUrl(m.path)} />
                </video>
              ))}
              {(e.url || pdfs.length > 0) && (
                <p className="mt-3 flex flex-wrap gap-2 text-sm">
                  {e.url && <a href={e.url} target="_blank" rel="noopener noreferrer" className="rounded-full border border-matcha bg-matcha px-4 py-1.5 font-medium text-paper hover:bg-forest">More details →</a>}
                  {pdfs.map((m) => <a key={m.path} href={eventMediaUrl(m.path)} target="_blank" rel="noopener noreferrer" className="rounded-full border border-matcha px-4 py-1.5 font-medium text-matcha hover:bg-matcha-soft">{m.caption || "Flyer (PDF)"}</a>)}
                </p>
              )}
              {e.source_url && !preview && <p className="mt-2 text-xs text-ink-faint">Details from {new URL(e.source_url).hostname.replace(/^www\./, "")}</p>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
