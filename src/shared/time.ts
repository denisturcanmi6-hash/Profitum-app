export const APP_TZ = "Europe/Chisinau";

function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = Object.fromEntries(dtf.formatToParts(new Date(utcMs)).map((p) => [p.type, p.value]));
  const hour = parts.hour === "24" ? 0 : Number(parts.hour);
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    hour,
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - utcMs;
}

/** Interpret a wall-clock `YYYY-MM-DDTHH:mm` as Europe/Chisinau and return UTC milliseconds. */
export function zonedLocalToUtcMs(local: string, timeZone = APP_TZ): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const h = Number(m[4]);
  const mi = Number(m[5]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const utcGuess = Date.UTC(y, mo - 1, d, h, mi, 0);
  const utc = utcGuess - zoneOffsetMs(utcGuess - zoneOffsetMs(utcGuess, timeZone), timeZone);
  const check = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(utc));
  const normalized = check.replace(", ", "T");
  const hourFixed = normalized.replace(/T24:/, "T00:");
  if (hourFixed.slice(0, 16) !== `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`) return null;
  return utc;
}

export function formatInChisinau(ms: number, lang: string): string {
  const locale = lang === "ru" ? "ru-RU" : lang === "ro" ? "ro-RO" : lang === "it" ? "it-IT" : "en-GB";
  return new Intl.DateTimeFormat(locale, {
    timeZone: APP_TZ,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

export type ScheduleType = "asap" | "datetime" | "window";

export type Schedule = {
  type: ScheduleType;
  start: number | null;
  end: number | null;
};

const DAY = 24 * 60 * 60 * 1000;

export function parseSchedule(
  typeRaw: unknown,
  startRaw: unknown,
  endRaw: unknown,
  now = Date.now(),
): Schedule | null {
  if (typeRaw !== "asap" && typeRaw !== "datetime" && typeRaw !== "window") return null;
  if (typeRaw === "asap") return { type: "asap", start: null, end: null };
  const start = typeof startRaw === "string" ? zonedLocalToUtcMs(startRaw) : null;
  if (start == null) return null;
  if (start < now - DAY || start > now + 366 * DAY) return null;
  if (typeRaw === "datetime") return { type: "datetime", start, end: null };
  const end = typeof endRaw === "string" ? zonedLocalToUtcMs(endRaw) : null;
  if (end == null || end <= start || end - start > 14 * DAY) return null;
  return { type: "window", start, end };
}
