import crypto from "node:crypto";
import type { Request } from "express";
import { normalizeLang, type Lang } from "../shared/i18n";
import type { Config } from "./config";
import { bad } from "./errors";

export type TgIdentity = {
  id: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  languageCode?: string;
};

const MAX_AGE_SEC = 24 * 60 * 60;

export function signInitData(fields: Record<string, string>, botToken: string): string {
  const dataCheckString = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = crypto.createHmac("sha256", secret).update(dataCheckString).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

export function verifyInitData(raw: string, botToken: string, nowSec = Math.floor(Date.now() / 1000)): TgIdentity {
  if (!botToken) throw bad("unauthorized", 401);
  const params = new URLSearchParams(raw);
  const hash = params.get("hash");
  if (!hash) throw bad("unauthorized", 401);
  const fields: Record<string, string> = {};
  for (const [key, value] of params.entries()) {
    if (key !== "hash") fields[key] = value;
  }
  const dataCheckString = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = crypto.createHmac("sha256", secret).update(dataCheckString).digest("hex");
  const a = Buffer.from(hash);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw bad("unauthorized", 401);
  const authDate = Number(fields.auth_date);
  if (!Number.isFinite(authDate) || nowSec - authDate > MAX_AGE_SEC || authDate > nowSec + 60) {
    throw bad("unauthorized", 401);
  }
  if (!fields.user) throw bad("unauthorized", 401);
  let parsed: { id?: number; username?: string; first_name?: string; last_name?: string; language_code?: string };
  try {
    parsed = JSON.parse(fields.user) as typeof parsed;
  } catch {
    throw bad("unauthorized", 401);
  }
  if (!parsed.id || !Number.isInteger(parsed.id)) throw bad("unauthorized", 401);
  return {
    id: parsed.id,
    username: parsed.username,
    firstName: parsed.first_name,
    lastName: parsed.last_name,
    languageCode: parsed.language_code,
  };
}

export function readIdentity(req: Request, config: Config): TgIdentity | null {
  const header = req.header("x-telegram-init-data");
  if (header) return verifyInitData(header, config.botToken);
  if (!config.devMode) return null;
  const dev = req.header("x-dev-user-id");
  if (!dev) return null;
  const id = Number(dev);
  if (!Number.isInteger(id) || id <= 0) throw bad("unauthorized", 401);
  return { id, firstName: "Dev", username: `dev${id}`, languageCode: "ru" };
}

export function langOf(identity: TgIdentity, saved?: string | null): Lang {
  if (saved === "ru" || saved === "ro" || saved === "en" || saved === "it") return saved;
  return normalizeLang(identity.languageCode);
}
