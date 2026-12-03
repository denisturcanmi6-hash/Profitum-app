import crypto from "node:crypto";
import fs from "node:fs";
import { CATEGORIES, coversLocation, getLocation, isCategory, type CategoryId } from "../shared/catalog";
import { isLang, normalizeLang, t, type Lang } from "../shared/i18n";
import { categoryLabel, describeWhen, money, placeLabel, roleLabel } from "../shared/labels";
import { cleanInt, cleanLine, cleanPhone, cleanText, cleanTg, csvCell, normalizeCode } from "../shared/text";
import { formatInChisinau, parseSchedule } from "../shared/time";
import type { TgIdentity } from "./auth";
import type { Config } from "./config";
import { isAdmin } from "./config";
import { all, get, run, tx, type DB } from "./db";
import { bad } from "./errors";
import { processImage, storeImage } from "./images";
import type { Notifier } from "./notify";

export type UserRow = {
  telegram_id: number;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  language: string;
  role: string | null;
  display_name: string | null;
  phone: string | null;
  contact_telegram: string | null;
  show_contacts: number;
  city_id: string | null;
  bio: string | null;
  experience_years: number | null;
  categories: string;
  notifications_enabled: number;
  news_opt_in: number;
  started_bot: number;
  bot_blocked: number;
  verified: number;
  vip_until: number | null;
  discount_type: string | null;
  discount_value: number | null;
  discount_promo_id: number | null;
  created_at: number;
  updated_at: number;
  last_seen_at: number;
};

type TaskRow = {
  id: number;
  author_id: number;
  title: string;
  description: string;
  category: string;
  budget_mdl: number;
  location_id: string;
  schedule_type: string;
  schedule_start: number | null;
  schedule_end: number | null;
  status: string;
  chosen_response_id: number | null;
  chosen_master_id: number | null;
  created_at: number;
  updated_at: number;
};

type PromoRow = {
  id: number;
  code: string;
  type: string;
  value: number;
  valid_from: number | null;
  valid_until: number | null;
  max_uses: number | null;
  max_uses_per_user: number;
  active: number;
  batch_id: string | null;
  note: string | null;
  created_by: number | null;
  created_at: number;
};

const DAY = 24 * 60 * 60 * 1000;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function userLang(user: { language?: string | null } | null | undefined): Lang {
  return isLang(user?.language) ? user.language : "ru";
}

export function parseCategories(raw: string | null): CategoryId[] {
  try {
    const value = JSON.parse(raw || "[]") as unknown;
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is CategoryId => typeof item === "string" && isCategory(item));
  } catch {
    return [];
  }
}

export function profileComplete(user: UserRow): boolean {
  if (!user.role || !user.display_name || !user.city_id) return false;
  if (!user.phone && !user.contact_telegram) return false;
  if (user.role === "master" || user.role === "both") {
    if (!parseCategories(user.categories).length) return false;
    if (user.experience_years == null) return false;
    if (!user.bio || user.bio.trim().length < 10) return false;
  }
  return true;
}

export function upsertFromTelegram(db: DB, identity: TgIdentity, startedBot: boolean): UserRow {
  const now = Date.now();
  const existing = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", identity.id);
  if (!existing) {
    run(
      db,
      `INSERT INTO users (telegram_id, username, first_name, last_name, language, started_bot, news_opt_in, notifications_enabled, categories, created_at, updated_at, last_seen_at, bot_blocked, show_contacts, verified)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, '[]', ?, ?, ?, 0, 0, 0)`,
      identity.id,
      identity.username ?? null,
      identity.firstName ?? null,
      identity.lastName ?? null,
      normalizeLang(identity.languageCode),
      startedBot ? 1 : 0,
      now,
      now,
      now,
    );
  } else {
    run(
      db,
      `UPDATE users SET username = ?, first_name = ?, last_name = ?, last_seen_at = ?, updated_at = ?,
        started_bot = CASE WHEN ? = 1 THEN 1 ELSE started_bot END,
        bot_blocked = CASE WHEN ? = 1 THEN 0 ELSE bot_blocked END
       WHERE telegram_id = ?`,
      identity.username ?? existing.username,
      identity.firstName ?? existing.first_name,
      identity.lastName ?? existing.last_name,
      now,
      now,
      startedBot ? 1 : 0,
      startedBot ? 1 : 0,
      identity.id,
    );
  }
  return get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", identity.id)!;
}

function rating(db: DB, masterId: number): { avg: number | null; count: number } {
  const row = get<{ avg: number | null; count: number }>(db, "SELECT AVG(stars) AS avg, COUNT(*) AS count FROM reviews WHERE master_id = ?", masterId);
  return { avg: row?.avg == null ? null : Math.round(row.avg * 10) / 10, count: row?.count ?? 0 };
}

function photoIds(db: DB, taskId: number): number[] {
  return all<{ id: number }>(db, "SELECT id FROM media WHERE kind = 'task' AND task_id = ? ORDER BY id", taskId).map((row) => row.id);
}

export function toMe(db: DB, user: UserRow, config: Config) {
  const rate = rating(db, user.telegram_id);
  const portfolio = all<{ id: number }>(db, "SELECT id FROM media WHERE kind = 'portfolio' AND owner_id = ? ORDER BY id", user.telegram_id).map((row) => row.id);
  return {
    telegramId: user.telegram_id,
    username: user.username,
    firstName: user.first_name,
    language: userLang(user),
    role: user.role,
    displayName: user.display_name,
    phone: user.phone,
    contactTelegram: user.contact_telegram,
    showContacts: user.show_contacts === 1,
    cityId: user.city_id,
    bio: user.bio,
    experienceYears: user.experience_years,
    categories: parseCategories(user.categories),
    notificationsEnabled: user.notifications_enabled === 1,
    newsOptIn: user.news_opt_in === 1,
    verified: user.verified === 1,
    vipUntil: user.vip_until,
    discount: user.discount_type ? { type: user.discount_type, value: user.discount_value } : null,
    profileComplete: profileComplete(user),
    isAdmin: isAdmin(config, user.telegram_id),
    ratingAvg: rate.avg,
    ratingCount: rate.count,
    portfolio,
    startedBot: user.started_bot === 1,
  };
}

export function saveProfile(db: DB, user: UserRow, body: Record<string, unknown>): UserRow {
  const role = body.role;
  if (role !== "customer" && role !== "master" && role !== "both") throw bad("validation");
  const displayName = cleanLine(body.displayName, 80);
  if (displayName.length < 2) throw bad("validation");
  const phone = cleanPhone(body.phone);
  const contactTelegram = cleanTg(body.contactTelegram);
  if (!phone && !contactTelegram) throw bad("validation");
  const cityId = typeof body.cityId === "string" ? body.cityId : "";
  if (!getLocation(cityId)) throw bad("validation");
  const language = isLang(body.language) ? body.language : userLang(user);
  let categories: CategoryId[] = [];
  let experience: number | null = null;
  let bio: string | null = null;
  if (role === "master" || role === "both") {
    const raw = Array.isArray(body.categories) ? body.categories : [];
    categories = raw.filter((item): item is CategoryId => typeof item === "string" && isCategory(item));
    if (!categories.length) throw bad("validation");
    experience = cleanInt(body.experienceYears, 0, 60);
    if (experience == null) throw bad("validation");
    bio = cleanText(body.bio, 600);
    if (bio.length < 10) throw bad("validation");
  }
  const now = Date.now();
  run(
    db,
    `UPDATE users SET role=?, display_name=?, phone=?, contact_telegram=?, show_contacts=?, city_id=?, bio=?, experience_years=?, categories=?, language=?,
      notifications_enabled=?, news_opt_in=?, updated_at=? WHERE telegram_id=?`,
    role,
    displayName,
    phone,
    contactTelegram,
    body.showContacts ? 1 : 0,
    cityId,
    bio,
    experience,
    JSON.stringify(categories),
    language,
    body.notificationsEnabled === false ? 0 : 1,
    body.newsOptIn === false ? 0 : 1,
    now,
    user.telegram_id,
  );
  return get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", user.telegram_id)!;
}

export function setNews(db: DB, telegramId: number, on: boolean): void {
  run(db, "UPDATE users SET news_opt_in = ?, updated_at = ? WHERE telegram_id = ?", on ? 1 : 0, Date.now(), telegramId);
}

export function setNotify(db: DB, telegramId: number, on: boolean): void {
  run(db, "UPDATE users SET notifications_enabled = ?, updated_at = ? WHERE telegram_id = ?", on ? 1 : 0, Date.now(), telegramId);
}

export function setLanguage(db: DB, telegramId: number, language: Lang): void {
  run(db, "UPDATE users SET language = ?, updated_at = ? WHERE telegram_id = ?", language, Date.now(), telegramId);
}

function taskCard(db: DB, task: TaskRow, author: UserRow) {
  const count = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM responses WHERE task_id = ?", task.id);
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    category: task.category,
    budgetMdl: task.budget_mdl,
    locationId: task.location_id,
    scheduleType: task.schedule_type,
    scheduleStart: task.schedule_start,
    scheduleEnd: task.schedule_end,
    status: task.status,
    authorId: task.author_id,
    authorName: author.display_name || author.first_name || "—",
    authorVip: (author.vip_until ?? 0) > Date.now(),
    createdAt: task.created_at,
    photoIds: photoIds(db, task.id),
    responseCount: count?.n ?? 0,
    chosenMasterId: task.chosen_master_id,
  };
}

export function listTasks(db: DB, query: { q?: string; category?: string; location?: string; status?: string }) {
  const where = ["1=1"];
  const params: unknown[] = [];
  if (query.status && query.status !== "all") {
    where.push("t.status = ?");
    params.push(query.status);
  } else if (!query.status) {
    where.push("t.status = 'open'");
  }
  if (query.category && query.category !== "all") {
    if (!isCategory(query.category)) throw bad("validation");
    where.push("t.category = ?");
    params.push(query.category);
  }
  if (query.location && query.location !== "all") {
    if (!getLocation(query.location)) throw bad("validation");
    where.push("t.location_id = ?");
    params.push(query.location);
  }
  if (query.q && query.q.trim()) {
    const needle = `%${query.q.trim().toLowerCase().replace(/[\\%_]/g, "")}%`;
    where.push("(lower(t.title) LIKE ? OR lower(t.description) LIKE ?)");
    params.push(needle, needle);
  }
  const rows = all<TaskRow & UserRow>(
    db,
    `SELECT t.*, u.display_name, u.first_name, u.vip_until, u.language, u.telegram_id AS author_tg
     FROM tasks t JOIN users u ON u.telegram_id = t.author_id
     WHERE ${where.join(" AND ")}
     ORDER BY CASE WHEN u.vip_until > ? THEN 0 ELSE 1 END, t.created_at DESC
     LIMIT 100`,
    ...params,
    Date.now(),
  );
  return rows.map((row) => {
    const task = row as unknown as TaskRow;
    const author = {
      display_name: (row as unknown as { display_name: string | null }).display_name,
      first_name: (row as unknown as { first_name: string | null }).first_name,
      vip_until: (row as unknown as { vip_until: number | null }).vip_until,
    };
    return taskCard(db, task, author as UserRow);
  });
}

function requireProfile(user: UserRow, roles: string[]): void {
  if (!profileComplete(user) || !user.role || !roles.includes(user.role)) throw bad("profile");
}

export async function createTask(
  db: DB,
  config: Config,
  user: UserRow,
  fields: Record<string, unknown>,
  files: Buffer[],
  notifier: Notifier,
): Promise<{ id: number }> {
  requireProfile(user, ["customer", "both"]);
  const title = cleanLine(fields.title, 120);
  const description = cleanText(fields.description, 2000);
  if (title.length < 4 || description.length < 10) throw bad("validation");
  if (typeof fields.category !== "string" || !isCategory(fields.category)) throw bad("validation");
  const budget = cleanInt(fields.budgetMdl, 1, 1_000_000);
  if (budget == null) throw bad("validation");
  if (typeof fields.locationId !== "string" || !getLocation(fields.locationId)) throw bad("validation");
  const schedule = parseSchedule(fields.scheduleType, fields.scheduleStart, fields.scheduleEnd);
  if (!schedule) throw bad("validation");
  if (files.length > 4) throw bad("too_many");
  const images = files.map((file) => processImage(file));
  const stored = images.map((image) => storeImage(config.uploadDir, image));
  const now = Date.now();
  let id = 0;
  try {
    tx(db, () => {
      id = run(
        db,
        `INSERT INTO tasks (author_id, title, description, category, budget_mdl, location_id, schedule_type, schedule_start, schedule_end, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
        user.telegram_id,
        title,
        description,
        fields.category,
        budget,
        fields.locationId,
        schedule.type,
        schedule.start,
        schedule.end,
        now,
        now,
      ).lastId;
      for (const file of stored) {
        run(
          db,
          "INSERT INTO media (owner_id, kind, task_id, path, mime, bytes, created_at) VALUES (?, 'task', ?, ?, ?, ?, ?)",
          user.telegram_id,
          id,
          file.abs,
          file.mime,
          file.bytes,
          now,
        );
      }
    });
  } catch (error) {
    for (const file of stored) fs.rmSync(file.abs, { force: true });
    throw error;
  }
  const pending = notifyNewTask(db, notifier, id);
  if (config.awaitSideEffects) await pending;
  else pending.catch((error) => console.error("notify task", error));
  return { id };
}

async function notifyNewTask(db: DB, notifier: Notifier, taskId: number): Promise<void> {
  const task = get<TaskRow>(db, "SELECT * FROM tasks WHERE id = ?", taskId);
  if (!task) return;
  const masters = all<UserRow>(
    db,
    `SELECT * FROM users WHERE role IN ('master','both') AND notifications_enabled = 1 AND started_bot = 1 AND bot_blocked = 0 AND telegram_id != ?`,
    task.author_id,
  );
  for (const master of masters) {
    if (!parseCategories(master.categories).includes(task.category as CategoryId)) continue;
    if (!master.city_id || !coversLocation(master.city_id, task.location_id)) continue;
    const lang = userLang(master);
    await notifier.send({
      chatId: master.telegram_id,
      text: t(lang, "bot.newTask", {
        category: categoryLabel(lang, task.category),
        place: placeLabel(lang, task.location_id),
        title: task.title,
        budget: money(lang, task.budget_mdl),
        when: describeWhen(lang, task.schedule_type, task.schedule_start, task.schedule_end),
      }),
      meta: { kind: "task", taskId },
    });
  }
}

function publicMaster(db: DB, user: UserRow, reveal: boolean) {
  const rate = rating(db, user.telegram_id);
  return {
    telegramId: user.telegram_id,
    displayName: user.display_name || user.first_name || "—",
    role: user.role,
    cityId: user.city_id,
    bio: user.bio,
    experienceYears: user.experience_years,
    categories: parseCategories(user.categories),
    verified: user.verified === 1,
    vip: (user.vip_until ?? 0) > Date.now(),
    ratingAvg: rate.avg,
    ratingCount: rate.count,
    portfolio: all<{ id: number }>(db, "SELECT id FROM media WHERE kind = 'portfolio' AND owner_id = ? ORDER BY id", user.telegram_id).map((row) => row.id),
    contacts: reveal || user.show_contacts ? { phone: user.phone, telegram: user.contact_telegram } : null,
  };
}

export function listMasters(db: DB, query: { q?: string; category?: string; location?: string }) {
  const where = [
    "role IN ('master','both')",
    "display_name IS NOT NULL",
    "city_id IS NOT NULL",
    "(phone IS NOT NULL OR contact_telegram IS NOT NULL)",
    "experience_years IS NOT NULL",
    "bio IS NOT NULL",
    "length(trim(bio)) >= 10",
  ];
  const params: unknown[] = [];
  if (query.q && query.q.trim()) {
    const needle = `%${query.q.trim().toLowerCase().replace(/[\\%_]/g, "")}%`;
    where.push("(lower(display_name) LIKE ? OR lower(bio) LIKE ?)");
    params.push(needle, needle);
  }
  const now = Date.now();
  const rows = all<UserRow>(
    db,
    `SELECT * FROM users WHERE ${where.join(" AND ")}
     ORDER BY CASE WHEN vip_until > ? THEN 0 ELSE 1 END, display_name COLLATE NOCASE
     LIMIT 200`,
    ...params,
    now,
  );
  return rows
    .filter((user) => profileComplete(user))
    .filter((user) => !query.category || query.category === "all" || parseCategories(user.categories).includes(query.category as CategoryId))
    .filter((user) => !query.location || query.location === "all" || (user.city_id != null && coversLocation(user.city_id, query.location)))
    .slice(0, 100)
    .map((user) => {
      const card = publicMaster(db, user, false);
      return {
        telegramId: card.telegramId,
        displayName: card.displayName,
        cityId: card.cityId,
        bio: card.bio,
        experienceYears: card.experienceYears,
        categories: card.categories,
        verified: card.verified,
        vip: card.vip,
        ratingAvg: card.ratingAvg,
        ratingCount: card.ratingCount,
      };
    });
}

export function publicProfile(db: DB, id: number, viewer: UserRow | null) {
  const user = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", id);
  if (!user || !user.display_name) throw bad("not_found", 404);
  const paired = viewer ? sharesDeal(db, viewer.telegram_id, id) : false;
  const reviews = all<{ stars: number; text: string; created_at: number; title: string }>(
    db,
    `SELECT r.stars, r.text, r.created_at, t.title FROM reviews r JOIN tasks t ON t.id = r.task_id
     WHERE r.master_id = ? ORDER BY r.id DESC LIMIT 10`,
    id,
  ).map((row) => ({ stars: row.stars, text: row.text, createdAt: row.created_at, taskTitle: row.title }));
  return { ...publicMaster(db, user, paired), reviews };
}

function sharesDeal(db: DB, a: number, b: number): boolean {
  const row = get<{ id: number }>(
    db,
    `SELECT id FROM tasks WHERE status IN ('in_progress','completed') AND (
      (author_id = ? AND chosen_master_id = ?) OR (author_id = ? AND chosen_master_id = ?)
    ) LIMIT 1`,
    a,
    b,
    b,
    a,
  );
  return Boolean(row);
}

export function taskDetail(db: DB, taskId: number, viewer: UserRow | null, config: Config) {
  const task = get<TaskRow>(db, "SELECT * FROM tasks WHERE id = ?", taskId);
  if (!task) throw bad("not_found", 404);
  const author = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", task.author_id)!;
  const isAuthor = viewer?.telegram_id === task.author_id;
  const isAdminViewer = viewer ? isAdmin(config, viewer.telegram_id) : false;
  const now = Date.now();
  const responses = all<{ id: number; master_id: number; price_mdl: number; message: string; status: string; created_at: number }>(
    db,
    `SELECT r.* FROM responses r JOIN users u ON u.telegram_id = r.master_id
     WHERE r.task_id = ?
     ORDER BY CASE WHEN u.vip_until > ? THEN 0 ELSE 1 END, r.created_at ASC, r.id ASC`,
    taskId,
    now,
  );
  const visible = responses.filter((item) => isAuthor || isAdminViewer || item.master_id === viewer?.telegram_id);
  const mapped = visible.map((item) => {
    const master = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", item.master_id)!;
    return {
      id: item.id,
      masterId: item.master_id,
      priceMdl: item.price_mdl,
      message: item.message,
      status: item.status,
      createdAt: item.created_at,
      master: publicMaster(db, master, false),
    };
  });
  const partnerIds = new Set<number>();
  if (isAuthor || isAdminViewer) for (const item of responses) partnerIds.add(item.master_id);
  if (viewer && responses.some((item) => item.master_id === viewer.telegram_id)) partnerIds.add(viewer.telegram_id);
  const threads = [...partnerIds].map((masterId) => {
    const master = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", masterId)!;
    const messages = all<{ id: number; sender_id: number; body: string; created_at: number }>(
      db,
      "SELECT id, sender_id, body, created_at FROM messages WHERE task_id = ? AND master_id = ? ORDER BY id",
      taskId,
      masterId,
    ).map((item) => ({ id: item.id, senderId: item.sender_id, body: item.body, createdAt: item.created_at }));
    const canPost =
      task.status !== "cancelled" &&
      ((isAuthor && (task.status === "open" || task.chosen_master_id === masterId)) ||
        (viewer?.telegram_id === masterId && (task.status === "open" || task.chosen_master_id === masterId)));
    return {
      masterId,
      masterName: master.display_name || master.first_name || "—",
      masterVip: (master.vip_until ?? 0) > now,
      messages,
      canPost,
    };
  });
  threads.sort((a, b) => Number(b.masterVip) - Number(a.masterVip) || a.masterName.localeCompare(b.masterName));
  const reveal = Boolean(viewer && task.chosen_master_id && (task.status === "in_progress" || task.status === "completed") && (isAuthor || viewer.telegram_id === task.chosen_master_id || isAdminViewer));
  const chosen = task.chosen_master_id ? get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", task.chosen_master_id) : undefined;
  const review = get<{ stars: number; text: string; created_at: number }>(db, "SELECT stars, text, created_at FROM reviews WHERE task_id = ?", taskId);
  return {
    task: taskCard(db, task, author),
    author: publicMaster(db, author, reveal && !isAuthor),
    chosen: chosen ? publicMaster(db, chosen, reveal && isAuthor) : null,
    responses: isAuthor || isAdminViewer ? mapped : mapped.filter((item) => item.masterId === viewer?.telegram_id),
    threads: viewer ? threads.filter((thread) => isAuthor || isAdminViewer || thread.masterId === viewer.telegram_id) : [],
    review: review ? { stars: review.stars, text: review.text, createdAt: review.created_at } : null,
    canRespond: Boolean(viewer && profileComplete(viewer) && (viewer.role === "master" || viewer.role === "both") && viewer.telegram_id !== task.author_id && task.status === "open"),
    canChoose: Boolean(isAuthor && task.status === "open"),
    canComplete: Boolean(isAuthor && task.status === "in_progress"),
    canCancel: Boolean(isAuthor && (task.status === "open" || task.status === "in_progress")),
    canReview: Boolean(isAuthor && task.status === "completed" && task.chosen_master_id && !review),
  };
}

export async function addResponse(db: DB, config: Config, user: UserRow, taskId: number, body: Record<string, unknown>, notifier: Notifier): Promise<{ id: number }> {
  requireProfile(user, ["master", "both"]);
  const task = get<TaskRow>(db, "SELECT * FROM tasks WHERE id = ?", taskId);
  if (!task) throw bad("not_found", 404);
  if (task.author_id === user.telegram_id) throw bad("own_task");
  if (task.status !== "open") throw bad("status");
  const price = cleanInt(body.priceMdl, 1, 1_000_000);
  const message = cleanText(body.message, 500);
  if (price == null || message.length < 2) throw bad("validation");
  const existing = get<{ id: number }>(db, "SELECT id FROM responses WHERE task_id = ? AND master_id = ?", taskId, user.telegram_id);
  const now = Date.now();
  let id = existing?.id ?? 0;
  if (existing) {
    run(db, "UPDATE responses SET price_mdl = ?, message = ?, status = 'pending' WHERE id = ?", price, message, existing.id);
  } else {
    id = run(
      db,
      "INSERT INTO responses (task_id, master_id, price_mdl, message, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)",
      taskId,
      user.telegram_id,
      price,
      message,
      now,
    ).lastId;
  }
  const author = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", task.author_id)!;
  const pending = (async () => {
    if (author.notifications_enabled && author.started_bot && !author.bot_blocked) {
      const lang = userLang(author);
      await notifier.send({
        chatId: author.telegram_id,
        text: t(lang, "bot.newResponse", {
          title: task.title,
          master: user.display_name || user.first_name || "—",
          price,
          message,
        }),
        meta: { kind: "response", taskId },
      });
    }
  })();
  if (config.awaitSideEffects) await pending;
  else pending.catch((error) => console.error("notify response", error));
  return { id };
}

export function chooseResponse(db: DB, user: UserRow, taskId: number, responseId: number): void {
  const task = get<TaskRow>(db, "SELECT * FROM tasks WHERE id = ?", taskId);
  if (!task) throw bad("not_found", 404);
  if (task.author_id !== user.telegram_id) throw bad("forbidden", 403);
  if (task.status !== "open") throw bad("status");
  const response = get<{ id: number; master_id: number; status: string }>(db, "SELECT * FROM responses WHERE id = ? AND task_id = ?", responseId, taskId);
  if (!response || response.status === "rejected") throw bad("not_found", 404);
  const now = Date.now();
  tx(db, () => {
    run(db, "UPDATE responses SET status = 'rejected' WHERE task_id = ? AND id != ?", taskId, response.id);
    run(db, "UPDATE responses SET status = 'accepted' WHERE id = ?", response.id);
    run(db, "UPDATE tasks SET status = 'in_progress', chosen_response_id = ?, chosen_master_id = ?, updated_at = ? WHERE id = ?", response.id, response.master_id, now, taskId);
  });
}

export function setStatus(db: DB, config: Config, user: UserRow, taskId: number, status: string, notifier: Notifier): void {
  if (status !== "open" && status !== "in_progress" && status !== "completed" && status !== "cancelled") throw bad("validation");
  const task = get<TaskRow>(db, "SELECT * FROM tasks WHERE id = ?", taskId);
  if (!task) throw bad("not_found", 404);
  const admin = isAdmin(config, user.telegram_id);
  const author = task.author_id === user.telegram_id;
  if (!admin && !author) throw bad("forbidden", 403);
  if ((status === "in_progress" || status === "completed") && !task.chosen_master_id) throw bad("choose_master");
  if (!admin) {
    const ok = (task.status === "open" && status === "cancelled") || (task.status === "in_progress" && (status === "completed" || status === "cancelled"));
    if (!ok) throw bad("status");
  }
  const review = get<{ id: number }>(db, "SELECT id FROM reviews WHERE task_id = ?", taskId);
  if (status === "open" && review) throw bad("status");
  const now = Date.now();
  tx(db, () => {
    if (status === "open") {
      run(db, "UPDATE responses SET status = 'pending' WHERE task_id = ? AND status = 'accepted'", taskId);
      run(db, "UPDATE tasks SET status = 'open', chosen_response_id = NULL, chosen_master_id = NULL, updated_at = ? WHERE id = ?", now, taskId);
    } else {
      run(db, "UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?", status, now, taskId);
    }
  });
  if (config.awaitSideEffects) {
    /* customer/master notifications for status are the in-app state; payouts are not part of this build */
  }
  void notifier;
}

export function addReview(db: DB, user: UserRow, taskId: number, body: Record<string, unknown>): void {
  const task = get<TaskRow>(db, "SELECT * FROM tasks WHERE id = ?", taskId);
  if (!task) throw bad("not_found", 404);
  if (task.author_id !== user.telegram_id) throw bad("forbidden", 403);
  if (task.status !== "completed" || !task.chosen_master_id) throw bad("status");
  const stars = cleanInt(body.stars, 1, 5);
  const text = cleanText(body.text, 800);
  if (stars == null || text.length < 1) throw bad("validation");
  const existing = get<{ id: number }>(db, "SELECT id FROM reviews WHERE task_id = ?", taskId);
  if (existing) throw bad("already_reviewed");
  run(
    db,
    "INSERT INTO reviews (task_id, customer_id, master_id, stars, text, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    taskId,
    user.telegram_id,
    task.chosen_master_id,
    stars,
    text,
    Date.now(),
  );
}

export async function postMessage(db: DB, config: Config, user: UserRow, taskId: number, masterId: number, textRaw: unknown, notifier: Notifier): Promise<void> {
  const text = cleanText(textRaw, 1000);
  if (text.length < 1) throw bad("validation");
  const task = get<TaskRow>(db, "SELECT * FROM tasks WHERE id = ?", taskId);
  if (!task || task.status === "cancelled") throw bad("chat");
  const response = get<{ id: number }>(db, "SELECT id FROM responses WHERE task_id = ? AND master_id = ?", taskId, masterId);
  if (!response && task.chosen_master_id !== masterId) throw bad("chat");
  const isAuthor = user.telegram_id === task.author_id;
  const isMaster = user.telegram_id === masterId;
  if (!isAuthor && !isMaster) throw bad("chat");
  if (task.chosen_master_id && task.chosen_master_id !== masterId && task.status !== "open") throw bad("chat");
  run(
    db,
    "INSERT INTO messages (task_id, master_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
    taskId,
    masterId,
    user.telegram_id,
    text,
    Date.now(),
  );
  const otherId = isAuthor ? masterId : task.author_id;
  const other = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", otherId);
  if (!other || !other.notifications_enabled || !other.started_bot || other.bot_blocked) return;
  const lang = userLang(other);
  const pending = notifier.send({
    chatId: other.telegram_id,
    text: t(lang, "bot.chatIn", { title: task.title, name: user.display_name || user.first_name || "—", text }),
    meta: { kind: "chat", taskId, threadMasterId: masterId },
  });
  if (config.awaitSideEffects) await pending;
  else pending.catch((error) => console.error("notify chat", error));
}

export function quoteVip(user: UserRow, config: Config) {
  let amount = config.vipPriceMdl;
  if (user.discount_type === "percent" && user.discount_value) amount = Math.max(0, Math.round(config.vipPriceMdl * (100 - user.discount_value) / 100));
  if (user.discount_type === "fixed" && user.discount_value) amount = Math.max(0, config.vipPriceMdl - user.discount_value);
  return {
    priceMdl: config.vipPriceMdl,
    dueMdl: amount,
    days: config.vipDays,
    cardNumber: config.vipCardNumber,
    cardHolder: config.vipCardHolder,
    discount: user.discount_type ? { type: user.discount_type, value: user.discount_value } : null,
    vipUntil: user.vip_until,
  };
}

export async function createVipClaim(db: DB, config: Config, user: UserRow, notifier: Notifier, photo?: { abs: string; mime: string; bytes: number }): Promise<{ id: number; notified: boolean; reason?: string }> {
  const pending = get<{ id: number }>(db, "SELECT id FROM vip_claims WHERE telegram_id = ? AND status = 'pending'", user.telegram_id);
  if (pending) throw bad("pending_claim");
  const quote = quoteVip(user, config);
  const now = Date.now();
  const id = run(
    db,
    `INSERT INTO vip_claims (telegram_id, amount_mdl, plan_days, discount_type, discount_value, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    user.telegram_id,
    quote.dueMdl,
    quote.days,
    user.discount_type,
    user.discount_value,
    now,
  ).lastId;
  if (user.discount_type) run(db, "UPDATE users SET discount_type = NULL, discount_value = NULL, discount_promo_id = NULL, updated_at = ? WHERE telegram_id = ?", now, user.telegram_id);
  if (photo) {
    run(db, "INSERT INTO media (owner_id, kind, claim_id, path, mime, bytes, created_at) VALUES (?, 'vip', ?, ?, ?, ?, ?)", user.telegram_id, id, photo.abs, photo.mime, photo.bytes, now);
  }
  if (!config.adminIds.length) return { id, notified: false, reason: "no_admins" };
  let notified = false;
  for (const adminId of config.adminIds) {
    const admin = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", adminId);
    const lang = userLang(admin);
    const tg = user.username ? `@${user.username}` : "—";
    try {
      await notifier.send({
        chatId: adminId,
        text: `${t(lang, "bot.vipTitle")}\n\n${t(lang, "bot.vipBody", {
          name: user.display_name || user.first_name || "—",
          tg,
          id: user.telegram_id,
          role: roleLabel(lang, user.role),
          days: quote.days,
          amount: quote.dueMdl,
          time: formatInChisinau(now, lang),
        })}`,
        photoPath: photo?.abs,
        buttons: [
          { text: t(lang, "bot.vipGrant"), callbackData: `vg:${id}` },
          { text: t(lang, "bot.vipReject"), callbackData: `vr:${id}` },
        ],
        meta: { kind: "vip", claimId: id },
      });
      notified = true;
    } catch (error) {
      console.error("vip notify", error);
    }
  }
  return { id, notified, reason: notified ? undefined : "notify_failed" };
}

export async function resolveVipClaim(db: DB, config: Config, adminId: number, claimId: number, action: "grant" | "reject", notifier: Notifier): Promise<{ already: boolean }> {
  if (!isAdmin(config, adminId)) throw bad("forbidden", 403);
  const claim = get<{ id: number; telegram_id: number; plan_days: number; status: string; discount_type: string | null; discount_value: number | null }>(
    db,
    "SELECT * FROM vip_claims WHERE id = ?",
    claimId,
  );
  if (!claim) throw bad("not_found", 404);
  if (claim.status !== "pending") return { already: true };
  const now = Date.now();
  const user = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", claim.telegram_id)!;
  if (action === "grant") {
    const base = Math.max(now, user.vip_until ?? 0);
    const until = base + claim.plan_days * DAY;
    tx(db, () => {
      run(db, "UPDATE users SET vip_until = ?, updated_at = ? WHERE telegram_id = ?", until, now, user.telegram_id);
      run(db, "UPDATE vip_claims SET status = 'granted', resolved_at = ?, resolved_by = ? WHERE id = ?", now, adminId, claimId);
    });
    const lang = userLang(user);
    await notifier.send({ chatId: user.telegram_id, text: t(lang, "bot.vipGrantedUser", { until: formatInChisinau(until, lang) }) });
  } else {
    tx(db, () => {
      run(db, "UPDATE vip_claims SET status = 'rejected', resolved_at = ?, resolved_by = ? WHERE id = ?", now, adminId, claimId);
      if (claim.discount_type && !user.discount_type) {
        run(db, "UPDATE users SET discount_type = ?, discount_value = ?, updated_at = ? WHERE telegram_id = ?", claim.discount_type, claim.discount_value, now, user.telegram_id);
      }
    });
    await notifier.send({ chatId: user.telegram_id, text: t(userLang(user), "bot.vipRejectedUser") });
  }
  return { already: false };
}

const CODE_ALPHABET = ALPHABET;

function randomBody(): string {
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i += 1) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

export function generateVipWeekBatch(db: DB, config: Config, adminId: number, quantityRaw: unknown, expiresOn: unknown): { batchId: string; codes: string[] } {
  if (!isAdmin(config, adminId)) throw bad("forbidden", 403);
  const quantity = cleanInt(quantityRaw ?? 50, 1, 500);
  if (quantity == null) throw bad("validation");
  let validUntil: number | null = null;
  if (typeof expiresOn === "string" && expiresOn.trim()) {
    const ms = parseSchedule("datetime", `${expiresOn.trim()}T23:59`, null)?.start ?? null;
    if (ms == null || ms < Date.now()) throw bad("validation");
    validUntil = ms;
  }
  const batchId = crypto.randomBytes(8).toString("hex");
  const codes: string[] = [];
  const now = Date.now();
  tx(db, () => {
    const seen = new Set<string>();
    while (codes.length < quantity) {
      const code = `VIP-${randomBody()}`;
      if (seen.has(code)) continue;
      const exists = get<{ id: number }>(db, "SELECT id FROM promo_codes WHERE code = ?", code);
      if (exists) continue;
      seen.add(code);
      run(
        db,
        `INSERT INTO promo_codes (code, type, value, valid_from, valid_until, max_uses, max_uses_per_user, active, batch_id, note, created_by, created_at)
         VALUES (?, 'vip_days', 7, NULL, ?, 1, 1, 1, ?, ?, ?, ?)`,
        code,
        validUntil,
        batchId,
        "giveaway-week",
        adminId,
        now,
      );
      codes.push(code);
    }
  });
  return { batchId, codes };
}

export function createCustomPromo(db: DB, config: Config, adminId: number, body: Record<string, unknown>): { id: number; code: string } {
  if (!isAdmin(config, adminId)) throw bad("forbidden", 403);
  const code = normalizeCode(body.code);
  if (!code) throw bad("validation");
  const type = body.type === "percent" || body.type === "fixed" || body.type === "vip_days" ? body.type : null;
  if (!type) throw bad("validation");
  const maxValue = type === "percent" ? 100 : type === "vip_days" ? 365 : 1_000_000;
  const value = cleanInt(body.value, 1, maxValue);
  if (value == null) throw bad("validation");
  const perUser = cleanInt(body.maxUsesPerUser ?? 1, 1, 1000);
  if (perUser == null) throw bad("validation");
  let maxUses: number | null = null;
  if (body.maxUses !== undefined && body.maxUses !== null && body.maxUses !== "") {
    maxUses = cleanInt(body.maxUses, 1, 100000);
    if (maxUses == null) throw bad("validation");
  }
  let validUntil: number | null = null;
  if (typeof body.expiresOn === "string" && body.expiresOn.trim()) {
    validUntil = parseSchedule("datetime", `${body.expiresOn.trim()}T23:59`, null)?.start ?? null;
    if (validUntil == null) throw bad("validation");
  }
  if (get(db, "SELECT id FROM promo_codes WHERE code = ?", code)) throw bad("validation");
  const id = run(
    db,
    `INSERT INTO promo_codes (code, type, value, valid_until, max_uses, max_uses_per_user, active, note, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
    code,
    type,
    value,
    validUntil,
    maxUses,
    perUser,
    cleanLine(body.note, 200) || null,
    adminId,
    Date.now(),
  ).lastId;
  return { id, code };
}

export function disablePromo(db: DB, config: Config, adminId: number, promoId: number): void {
  if (!isAdmin(config, adminId)) throw bad("forbidden", 403);
  const changed = run(db, "UPDATE promo_codes SET active = 0 WHERE id = ?", promoId).changes;
  if (!changed) throw bad("not_found", 404);
}

export type PromoListItem = {
  id: number;
  code: string;
  type: string;
  value: number;
  validUntil: number | null;
  maxUses: number | null;
  maxUsesPerUser: number;
  active: boolean;
  batchId: string | null;
  useCount: number;
  usedById: number | null;
  usedByName: string | null;
  usedAt: number | null;
  createdAt: number;
};

export function listPromos(db: DB, config: Config, adminId: number, batchId?: string): PromoListItem[] {
  if (!isAdmin(config, adminId)) throw bad("forbidden", 403);
  const rows = all<
    PromoRow & { use_count: number; used_by: number | null; used_at: number | null; used_name: string | null; used_user: string | null }
  >(
    db,
    `SELECT p.*,
      (SELECT COUNT(*) FROM promo_redemptions r WHERE r.promo_id = p.id) AS use_count,
      (SELECT telegram_id FROM promo_redemptions r WHERE r.promo_id = p.id ORDER BY r.id DESC LIMIT 1) AS used_by,
      (SELECT redeemed_at FROM promo_redemptions r WHERE r.promo_id = p.id ORDER BY r.id DESC LIMIT 1) AS used_at,
      (SELECT display_name FROM users u JOIN promo_redemptions r ON r.telegram_id = u.telegram_id WHERE r.promo_id = p.id ORDER BY r.id DESC LIMIT 1) AS used_name,
      (SELECT username FROM users u JOIN promo_redemptions r ON r.telegram_id = u.telegram_id WHERE r.promo_id = p.id ORDER BY r.id DESC LIMIT 1) AS used_user
     FROM promo_codes p
     ${batchId ? "WHERE p.batch_id = ?" : ""}
     ORDER BY p.id DESC LIMIT 500`,
    ...(batchId ? [batchId] : []),
  );
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    type: row.type,
    value: row.value,
    validUntil: row.valid_until,
    maxUses: row.max_uses,
    maxUsesPerUser: row.max_uses_per_user,
    active: row.active === 1,
    batchId: row.batch_id,
    useCount: row.use_count,
    usedById: row.used_by,
    usedByName: row.used_name || (row.used_user ? `@${row.used_user}` : null),
    usedAt: row.used_at,
    createdAt: row.created_at,
  }));
}

export function exportPromos(db: DB, config: Config, adminId: number, format: "csv" | "txt", batchId?: string): string {
  const items = listPromos(db, config, adminId, batchId);
  if (format === "txt") return items.map((item) => item.code).join("\n") + (items.length ? "\n" : "");
  const lines = [["code", "status", "type", "value", "used_by", "used_at", "expires", "batch"].join(",")];
  for (const item of items) {
    const status = !item.active ? "disabled" : item.maxUses != null && item.useCount >= item.maxUses ? "used" : item.useCount > 0 ? "partial" : "unused";
    lines.push(
      [item.code, status, item.type, item.value, item.usedByName ?? "", item.usedAt ? new Date(item.usedAt).toISOString() : "", item.validUntil ? new Date(item.validUntil).toISOString() : "", item.batchId ?? ""]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n") + "\n";
}

export function redeemPromo(db: DB, user: UserRow, codeRaw: unknown): { effect: string; days?: number; value?: number; vipUntil?: number } {
  const code = normalizeCode(codeRaw);
  if (!code) throw bad("promo_invalid");
  let result: { effect: string; days?: number; value?: number; vipUntil?: number } | null = null;
  tx(db, () => {
    const promo = get<PromoRow>(db, "SELECT * FROM promo_codes WHERE code = ?", code);
    if (!promo) throw bad("promo_not_found");
    if (!promo.active) throw bad("promo_disabled");
    const now = Date.now();
    if (promo.valid_from && now < promo.valid_from) throw bad("promo_not_yet");
    if (promo.valid_until && now > promo.valid_until) throw bad("promo_expired");
    const total = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM promo_redemptions WHERE promo_id = ?", promo.id)?.n ?? 0;
    const mine = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM promo_redemptions WHERE promo_id = ? AND telegram_id = ?", promo.id, user.telegram_id)?.n ?? 0;
    if (mine >= promo.max_uses_per_user) throw bad("promo_user_limit");
    if (promo.max_uses != null && total >= promo.max_uses) {
      throw bad(promo.max_uses === 1 ? "promo_used_once" : "promo_total_limit");
    }
    if (promo.type === "percent" || promo.type === "fixed") {
      const fresh = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", user.telegram_id)!;
      if (fresh.discount_type) throw bad("promo_has_discount");
    }
    run(db, "INSERT INTO promo_redemptions (promo_id, telegram_id, redeemed_at) VALUES (?, ?, ?)", promo.id, user.telegram_id, now);
    if (promo.type === "vip_days") {
      const fresh = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", user.telegram_id)!;
      const until = Math.max(now, fresh.vip_until ?? 0) + promo.value * DAY;
      run(db, "UPDATE users SET vip_until = ?, updated_at = ? WHERE telegram_id = ?", until, now, user.telegram_id);
      result = { effect: "vip", days: promo.value, vipUntil: until };
    } else {
      run(db, "UPDATE users SET discount_type = ?, discount_value = ?, discount_promo_id = ?, updated_at = ? WHERE telegram_id = ?", promo.type, promo.value, promo.id, now, user.telegram_id);
      result = { effect: promo.type, value: promo.value };
    }
  });
  return result!;
}

export type Audience = "all" | "masters" | "customers" | "vip";

export function listAudience(db: DB, audience: Audience): { telegramId: number; language: Lang }[] {
  const where = ["started_bot = 1", "news_opt_in = 1", "bot_blocked = 0"];
  const params: unknown[] = [];
  if (audience === "masters") where.push("role IN ('master','both')");
  else if (audience === "customers") where.push("role IN ('customer','both')");
  else if (audience === "vip") {
    where.push("vip_until > ?");
    params.push(Date.now());
  } else if (audience !== "all") {
    throw bad("validation");
  }
  return all<{ telegram_id: number; language: string }>(db, `SELECT telegram_id, language FROM users WHERE ${where.join(" AND ")} ORDER BY telegram_id`, ...params).map((row) => ({
    telegramId: row.telegram_id,
    language: userLang(row),
  }));
}

export function markBlocked(db: DB, telegramId: number): void {
  run(db, "UPDATE users SET bot_blocked = 1, updated_at = ? WHERE telegram_id = ?", Date.now(), telegramId);
}

export function adminStats(db: DB) {
  const now = Date.now();
  const count = (sql: string, ...params: unknown[]) => get<{ n: number }>(db, sql, ...params)?.n ?? 0;
  return {
    users: count("SELECT COUNT(*) AS n FROM users"),
    customers: count("SELECT COUNT(*) AS n FROM users WHERE role IN ('customer','both')"),
    masters: count("SELECT COUNT(*) AS n FROM users WHERE role IN ('master','both')"),
    newUsers7d: count("SELECT COUNT(*) AS n FROM users WHERE created_at > ?", now - 7 * DAY),
    vipActive: count("SELECT COUNT(*) AS n FROM users WHERE vip_until > ?", now),
    verified: count("SELECT COUNT(*) AS n FROM users WHERE verified = 1 AND role IN ('master','both')"),
    openTasks: count("SELECT COUNT(*) AS n FROM tasks WHERE status = 'open'"),
    redemptions: count("SELECT COUNT(*) AS n FROM promo_redemptions"),
  };
}

export function adminUsers(db: DB) {
  return all<UserRow>(db, "SELECT * FROM users ORDER BY created_at DESC LIMIT 500").map((user) => ({
    telegramId: user.telegram_id,
    username: user.username,
    displayName: user.display_name,
    role: user.role,
    phone: user.phone,
    contactTelegram: user.contact_telegram,
    cityId: user.city_id,
    verified: user.verified === 1,
    vipUntil: user.vip_until,
    newsOptIn: user.news_opt_in === 1,
    startedBot: user.started_bot === 1,
    createdAt: user.created_at,
  }));
}

export function usersCsv(db: DB): string {
  const header = ["telegram_id", "username", "role", "display_name", "phone", "contact_telegram", "show_contacts", "city_id", "categories", "experience_years", "verified", "vip_until", "news_opt_in", "started_bot", "created_at"];
  const lines = [header.join(",")];
  for (const user of all<UserRow>(db, "SELECT * FROM users ORDER BY telegram_id")) {
    lines.push(
      [user.telegram_id, user.username, user.role, user.display_name, user.phone, user.contact_telegram, user.show_contacts, user.city_id, user.categories, user.experience_years, user.verified, user.vip_until, user.news_opt_in, user.started_bot, new Date(user.created_at).toISOString()]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n") + "\n";
}

export function grantVip(db: DB, config: Config, adminId: number, userId: number, days: number): void {
  if (!isAdmin(config, adminId)) throw bad("forbidden", 403);
  const user = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", userId);
  if (!user) throw bad("not_found", 404);
  const safeDays = cleanInt(days, 1, 365);
  if (safeDays == null) throw bad("validation");
  const now = Date.now();
  const until = Math.max(now, user.vip_until ?? 0) + safeDays * DAY;
  run(db, "UPDATE users SET vip_until = ?, updated_at = ? WHERE telegram_id = ?", until, now, userId);
}

export function setVerified(db: DB, config: Config, adminId: number, userId: number, verified: boolean): void {
  if (!isAdmin(config, adminId)) throw bad("forbidden", 403);
  const changed = run(db, "UPDATE users SET verified = ?, updated_at = ? WHERE telegram_id = ?", verified ? 1 : 0, Date.now(), userId).changes;
  if (!changed) throw bad("not_found", 404);
}

export function deleteTask(db: DB, config: Config, adminId: number, taskId: number): void {
  if (!isAdmin(config, adminId)) throw bad("forbidden", 403);
  const photos = all<{ path: string }>(db, "SELECT path FROM media WHERE task_id = ?", taskId);
  tx(db, () => {
    run(db, "DELETE FROM messages WHERE task_id = ?", taskId);
    run(db, "DELETE FROM responses WHERE task_id = ?", taskId);
    run(db, "DELETE FROM reviews WHERE task_id = ?", taskId);
    run(db, "DELETE FROM media WHERE task_id = ?", taskId);
    const changed = run(db, "DELETE FROM tasks WHERE id = ?", taskId).changes;
    if (!changed) throw bad("not_found", 404);
  });
  for (const photo of photos) fs.rmSync(photo.path, { force: true });
}

export function addPortfolio(db: DB, config: Config, user: UserRow, file: Buffer): { id: number } {
  requireProfile(user, ["master", "both"]);
  const count = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM media WHERE kind = 'portfolio' AND owner_id = ?", user.telegram_id)?.n ?? 0;
  if (count >= 8) throw bad("too_many");
  const stored = storeImage(config.uploadDir, processImage(file));
  const id = run(
    db,
    "INSERT INTO media (owner_id, kind, path, mime, bytes, created_at) VALUES (?, 'portfolio', ?, ?, ?, ?)",
    user.telegram_id,
    stored.abs,
    stored.mime,
    stored.bytes,
    Date.now(),
  ).lastId;
  return { id };
}

export function deletePortfolio(db: DB, user: UserRow, mediaId: number): void {
  const row = get<{ path: string; owner_id: number; kind: string }>(db, "SELECT * FROM media WHERE id = ?", mediaId);
  if (!row || row.owner_id !== user.telegram_id || row.kind !== "portfolio") throw bad("not_found", 404);
  run(db, "DELETE FROM media WHERE id = ?", mediaId);
  fs.rmSync(row.path, { force: true });
}

export function getMedia(db: DB, id: number, viewer: UserRow | null, config: Config): { path: string; mime: string } {
  const row = get<{ path: string; mime: string; kind: string; owner_id: number; task_id: number | null }>(db, "SELECT * FROM media WHERE id = ?", id);
  if (!row) throw bad("not_found", 404);
  if (row.kind === "vip") {
    const allowed = viewer && (viewer.telegram_id === row.owner_id || isAdmin(config, viewer.telegram_id));
    if (!allowed) throw bad("forbidden", 403);
  }
  return { path: row.path, mime: row.mime };
}

export function findReplyThread(db: DB, chatId: number, messageId: number): { taskId: number; masterId: number } | null {
  const row = get<{ task_id: number; thread_master_id: number; kind: string }>(
    db,
    "SELECT * FROM bot_messages WHERE chat_id = ? AND message_id = ? AND kind = 'chat'",
    chatId,
    messageId,
  );
  if (!row?.task_id || !row.thread_master_id) return null;
  return { taskId: row.task_id, masterId: row.thread_master_id };
}

export function rememberBotMessage(db: DB, chatId: number, messageId: number, meta: { kind: string; taskId?: number; threadMasterId?: number; claimId?: number }): void {
  run(
    db,
    "INSERT INTO bot_messages (chat_id, message_id, kind, task_id, thread_master_id, claim_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    chatId,
    messageId,
    meta.kind,
    meta.taskId ?? null,
    meta.threadMasterId ?? null,
    meta.claimId ?? null,
    Date.now(),
  );
}

export const CATEGORY_IDS = CATEGORIES;
