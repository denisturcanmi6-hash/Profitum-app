import zlib from "node:zlib";
import { processImage, storeImage } from "./images";
import { run, get, type DB } from "./db";
import type { Config } from "./config";

function crc32(buf: Buffer): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

function demoPhoto(): Buffer {
  const width = 640;
  const height = 400;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const wood = (x + y) % 12 < 2;
      raw[row + 1 + x * 3] = wood ? 92 : 196;
      raw[row + 2 + x * 3] = wood ? 64 : 154;
      raw[row + 3 + x * 3] = wood ? 40 : 106;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export function seedDemo(db: DB, config: Config): void {
  if (get(db, "SELECT id FROM tasks LIMIT 1")) return;
  const now = Date.now();
  const people = [
    [1001, "ana", "Ana", "customer", "Ana Popescu", "centru", "[]", 0, null],
    [1002, "ion", "Ion", "master", "Ion Rusu", "c-centru", '["repair","assembly"]', 1, "Собираю мебель и чиню двери в Кишинёве."],
    [1003, "demo", "Demo", "both", "Demo Admin", "c-chisinau", '["repair","cleaning","assembly","it","beauty","other"]', 0, "Профиль для локальной проверки."],
  ] as const;
  for (const person of people) {
    run(
      db,
      `INSERT INTO users (telegram_id, username, first_name, language, role, display_name, phone, contact_telegram, show_contacts, city_id, bio, experience_years, categories, notifications_enabled, news_opt_in, started_bot, bot_blocked, verified, created_at, updated_at, last_seen_at)
       VALUES (?, ?, ?, 'ru', ?, ?, NULL, ?, 0, ?, ?, 6, ?, 1, 1, 1, 0, ?, ?, ?, ?)`,
      person[0],
      person[1],
      person[2],
      person[3],
      person[4],
      person[1],
      person[5] === "centru" ? "c-centru" : person[5],
      person[8],
      person[6],
      person[7],
      now,
      now,
      now,
    );
  }
  const wardrobe = run(
    db,
    `INSERT INTO tasks (author_id, title, description, category, budget_mdl, location_id, schedule_type, schedule_start, schedule_end, status, created_at, updated_at)
     VALUES (1001, 'Собрать шкаф', 'Нужно собрать шкаф в спальне, фурнитура на месте.', 'assembly', 700, 'c-botanica', 'window', ?, ?, 'open', ?, ?)`,
    now + 86400000,
    now + 86400000 + 4 * 3600000,
    now,
    now,
  ).lastId;
  const stored = storeImage(config.uploadDir, processImage(demoPhoto()));
  run(db, "INSERT INTO media (owner_id, kind, task_id, path, mime, bytes, created_at) VALUES (1001, 'task', ?, ?, ?, ?, ?)", wardrobe, stored.abs, stored.mime, stored.bytes, now);
  run(
    db,
    `INSERT INTO tasks (author_id, title, description, category, budget_mdl, location_id, schedule_type, status, created_at, updated_at)
     VALUES (1001, 'Генеральная уборка', 'Двухкомнатная квартира после ремонта, нужен клининг.', 'cleaning', 500, 'c-centru', 'asap', 'open', ?, ?)`,
    now,
    now,
  );
  run(
    db,
    `INSERT INTO promo_codes (code, type, value, max_uses, max_uses_per_user, active, note, created_by, created_at)
     VALUES ('WEEKFREE', 'vip_days', 7, 100, 1, 1, 'demo', 1003, ?)`,
    now,
  );
}
