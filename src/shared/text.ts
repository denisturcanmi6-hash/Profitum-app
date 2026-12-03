const BIDI = /[\u202A-\u202E\u2066-\u2069\u200E\u200F]/g;

export function cleanText(input: unknown, max: number): string {
  if (typeof input !== "string") return "";
  return input.normalize("NFC").replace(/\u0000/g, "").replace(BIDI, "").trim().slice(0, max);
}

export function cleanLine(input: unknown, max: number): string {
  return cleanText(input, max).replace(/\s+/g, " ").trim();
}

export function normalizeCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input.trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) return null;
  return code;
}

export function cleanPhone(input: unknown): string | null {
  const s = cleanLine(input, 32);
  if (!s) return null;
  if (!/^\+?[0-9][0-9\s()-]{5,20}$/.test(s)) return null;
  return s;
}

export function cleanTg(input: unknown): string | null {
  let s = cleanLine(input, 33);
  if (!s) return null;
  if (s.startsWith("@")) s = s.slice(1);
  if (!/^[a-zA-Z0-9_]{5,32}$/.test(s)) return null;
  return s;
}

export function cleanInt(input: unknown, min: number, max: number): number | null {
  const n = typeof input === "number" ? input : typeof input === "string" && input.trim() !== "" ? Number(input) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

export function csvCell(value: unknown): string {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function taskListState(
  error: boolean,
  tasks: unknown[] | null,
): "loading" | "error" | "empty" | "ready" {
  if (error) return "error";
  if (!tasks) return "loading";
  if (tasks.length === 0) return "empty";
  return "ready";
}
