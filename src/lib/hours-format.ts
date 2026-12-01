// Opening hours for display. Sources write them every which way ("Monday, Tuesday 07:00-16:00", "Mo-Sa 08:30-18:00", "Friday 8:00 am-3:00 pm",
// "Monday: 7am-4pm"); this turns each line into { days, time } and writes the clock the way the café's country does.

// Countries where shop hours are normally written with AM / PM. Everywhere else keeps the 24-hour clock.
const TWELVE_HOUR = new Set(["US", "CA", "AU", "NZ", "GB", "IE", "PH", "IN", "PK", "BD", "LK", "MY", "SG", "EG", "SA", "AE", "JO", "CO", "MX"]);
export const usesTwelveHourClock = (cc: string | null | undefined) => TWELVE_HOUR.has((cc || "US").toUpperCase());

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dayIndex = (w: string) => {
  const k = w.toLowerCase().slice(0, 2);
  return ["mo", "tu", "we", "th", "fr", "sa", "su"].indexOf(k);
};

const to12 = (h: number, m: number) => `${h % 12 === 0 ? 12 : h % 12}${m ? ":" + String(m).padStart(2, "0") : ""} ${h % 24 < 12 ? "AM" : "PM"}`;
const to24 = (h: number, m: number) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

// One clock time in the target style. Accepts "07:00", "7:00:00", "8:00 am", "7am", "4 PM".
function clock(raw: string, twelve: boolean): string {
  const m = raw.trim().match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([ap])\.?\s*m?\.?$/i) ?? raw.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return raw.trim();
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  const ap = (m[3] || "").toLowerCase();
  if (h > 24 || min > 59) return raw.trim();
  if (ap === "p" && h < 12) h += 12;
  if (ap === "a" && h === 12) h = 0;
  return twelve ? to12(h, min) : to24(h % 24, min);
}

const TIME = String.raw`\d{1,2}(?::\d{2}){0,2}(?:\s*[ap]\.?\s*m\.?)?`;
const RANGE = new RegExp(`(${TIME})\\s*(?:-|–|—|to)\\s*(${TIME})`, "gi");

function times(raw: string, twelve: boolean): string {
  let hit = false;
  const out = raw.replace(RANGE, (_, a: string, b: string) => {
    // "8:00 - 3:00 pm": a bare first number is not a clock time on its own; leave such lines as written
    if (!/[:ap]/i.test(a) || !/[:ap]/i.test(b)) return _;
    hit = true;
    return `${clock(a, twelve)} – ${clock(b, twelve)}`;
  });
  return hit ? out.replace(/\s*[,;]\s*/g, ", ").trim() : raw.trim();
}

// "Monday, Tuesday, Wednesday" -> "Mon – Wed"; "Mo-Sa" -> "Mon – Sat"; single days stay spelled out.
function days(raw: string): string {
  const s = raw.replace(/[:,]\s*$/, "").trim();
  const span = s.match(/^([A-Za-z]{2,9})\.?\s*(?:-|–|—|to)\s*([A-Za-z]{2,9})\.?$/);
  if (span) {
    const a = dayIndex(span[1]), b = dayIndex(span[2]);
    return a >= 0 && b >= 0 ? `${SHORT[a]} – ${SHORT[b]}` : s;
  }
  const parts = s.split(/\s*,\s*/).filter(Boolean);
  const idx = parts.map(dayIndex);
  if (!parts.length || idx.some((i) => i < 0)) return s;
  if (idx.length === 1) return DAY_NAMES[idx[0]];
  const set = [...new Set(idx)].sort((a, b) => a - b);
  if (set.length === 7) return "Every day";
  // runs of consecutive days; a list that wraps the week (Sun, Mon, Tue) reads from Sunday
  let order = set;
  if (set.includes(6) && set.includes(0) && !set.every((v, i) => i === 0 || v === set[i - 1] + 1)) {
    const gap = set.findIndex((v, i) => i > 0 && v !== set[i - 1] + 1);
    order = [...set.slice(gap), ...set.slice(0, gap)];
  }
  const runs: number[][] = [];
  for (const d of order) {
    const last = runs[runs.length - 1];
    if (last && (last[last.length - 1] + 1) % 7 === d) last.push(d);
    else runs.push([d]);
  }
  return runs.map((r) => (r.length >= 3 ? `${SHORT[r[0]]} – ${SHORT[r[r.length - 1]]}` : r.map((d) => SHORT[d]).join(", "))).join(", ");
}

export type HoursRow = { days: string; time: string };
export function formatHours(lines: string[], cc: string | null | undefined): HoursRow[] {
  const twelve = usesTwelveHourClock(cc);
  const rows = lines
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.replace(/[\s,]/g, ""))
    .map((l) => {
      const at = l.search(/\d|\b(closed|open 24|24 hours)\b/i);
      if (at <= 0) return { days: "", time: times(l, twelve) };
      return { days: l.slice(0, at), time: times(l.slice(at), twelve) };
    });
  // Days listed one per line with the same hours (an owner's Monday ... Friday) read as one row: "Mon – Fri".
  const out: HoursRow[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    const single = (s: string) => /^[A-Za-z]{2,9}[.:]?\s*$/.test(s.trim()) && dayIndex(s.trim()) >= 0;
    if (last && last.time === r.time && single(r.days) && last.days.split(",").every(single)) last.days += "," + r.days.replace(/[.:]\s*$/, "");
    else out.push({ days: r.days.replace(/[.:]\s*$/, ""), time: r.time });
  }
  return out.map((r) => ({ days: r.days ? days(r.days) : "", time: r.time }));
}
