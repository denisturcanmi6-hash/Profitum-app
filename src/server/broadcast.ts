import { t, type Lang } from "../shared/i18n";
import { cleanText } from "../shared/text";
import type { Config } from "./config";
import { isAdmin } from "./config";
import { all, get, run, type DB } from "./db";
import { bad } from "./errors";
import { listAudience, markBlocked, type Audience } from "./domain";
import { classifySendError, type Notifier } from "./notify";

const AUDIENCES: Audience[] = ["all", "masters", "customers", "vip"];

export function isAudience(value: unknown): value is Audience {
  return typeof value === "string" && (AUDIENCES as string[]).includes(value);
}

async function deliverOne(notifier: Notifier, chatId: number, text: string, photoPath: string | undefined, button: string, sleep: (ms: number) => Promise<void>): Promise<"sent" | "failed" | "blocked"> {
  const attempt = () =>
    notifier.send({
      chatId,
      text,
      photoPath,
      buttons: [{ text: button, callbackData: "news:off" }],
      meta: { kind: "broadcast" },
    });
  try {
    await attempt();
    return "sent";
  } catch (error) {
    const classified = classifySendError(error);
    if (classified.kind === "retry") {
      await sleep(classified.retryAfterMs);
      try {
        await attempt();
        return "sent";
      } catch (again) {
        const second = classifySendError(again);
        return second.kind === "blocked" ? "blocked" : "failed";
      }
    }
    return classified.kind === "blocked" ? "blocked" : "failed";
  }
}

export function startBroadcast(
  db: DB,
  config: Config,
  adminId: number,
  audience: Audience,
  textRaw: unknown,
  photoPath: string | undefined,
  notifier: Notifier,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): { id: number } {
  if (!isAdmin(config, adminId)) throw bad("forbidden", 403);
  const text = cleanText(textRaw, 3500);
  if (text.length < 1) throw bad("validation");
  const busy = get<{ id: number }>(db, "SELECT id FROM broadcasts WHERE status = 'sending' LIMIT 1");
  if (busy) throw bad("broadcast_busy", 409);
  const recipients = listAudience(db, audience);
  const now = Date.now();
  const id = run(
    db,
    `INSERT INTO broadcasts (admin_id, audience, text, photo_path, status, recipient_count, created_at)
     VALUES (?, ?, ?, ?, 'sending', ?, ?)`,
    adminId,
    audience,
    text,
    photoPath ?? null,
    recipients.length,
    now,
  ).lastId;
  if (!recipients.length) {
    run(db, "UPDATE broadcasts SET status = 'done', finished_at = ? WHERE id = ?", Date.now(), id);
    return { id };
  }
  void execute(db, config, id, text, photoPath, recipients, notifier, sleep).catch((error) => {
    console.error("broadcast", error);
    run(db, "UPDATE broadcasts SET status = 'failed', finished_at = ? WHERE id = ?", Date.now(), id);
  });
  return { id };
}

async function execute(
  db: DB,
  config: Config,
  id: number,
  text: string,
  photoPath: string | undefined,
  recipients: { telegramId: number; language: Lang }[],
  notifier: Notifier,
  sleep: (ms: number) => Promise<void>,
): Promise<void> {
  let sent = 0;
  let failed = 0;
  let blocked = 0;
  for (let i = 0; i < recipients.length; i += 1) {
    const person = recipients[i];
    const body = `${text}\n\n${t(person.language, "broadcast.footer")}`;
    const result = await deliverOne(notifier, person.telegramId, body, photoPath, t(person.language, "broadcast.unsubscribe"), sleep);
    if (result === "sent") sent += 1;
    else if (result === "blocked") {
      blocked += 1;
      markBlocked(db, person.telegramId);
    } else failed += 1;
    run(db, "UPDATE broadcasts SET sent = ?, failed = ?, blocked = ? WHERE id = ?", sent, failed, blocked, id);
    if (i < recipients.length - 1 && config.broadcastIntervalMs > 0) await sleep(config.broadcastIntervalMs);
  }
  run(db, "UPDATE broadcasts SET status = 'done', finished_at = ? WHERE id = ?", Date.now(), id);
}

export async function sendBroadcastTest(db: DB, config: Config, adminId: number, textRaw: unknown, photoPath: string | undefined, notifier: Notifier): Promise<void> {
  if (!isAdmin(config, adminId)) throw bad("forbidden", 403);
  const text = cleanText(textRaw, 3500);
  if (text.length < 1) throw bad("validation");
  const admin = get<{ language: string }>(db, "SELECT language FROM users WHERE telegram_id = ?", adminId);
  const language: Lang = admin?.language === "ro" || admin?.language === "en" || admin?.language === "it" ? admin.language : "ru";
  await notifier.send({
    chatId: adminId,
    text: `${text}\n\n${t(language, "broadcast.footer")}`,
    photoPath,
    buttons: [{ text: t(language, "broadcast.unsubscribe"), callbackData: "news:off" }],
    meta: { kind: "broadcast" },
  });
}

export function listBroadcasts(db: DB) {
  return all<{
    id: number;
    audience: string;
    text: string;
    status: string;
    recipient_count: number;
    sent: number;
    failed: number;
    blocked: number;
    created_at: number;
    finished_at: number | null;
  }>(db, "SELECT id, audience, text, status, recipient_count, sent, failed, blocked, created_at, finished_at FROM broadcasts ORDER BY id DESC LIMIT 20");
}
