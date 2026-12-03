import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Express } from "express";
import { signInitData } from "../src/server/auth";
import { createApp } from "../src/server/app";
import { ensureDirs, loadConfig, type Config } from "../src/server/config";
import { openDatabase, type DB } from "../src/server/db";
import { RecordingNotifier } from "../src/server/notify";

export function setup(overrides: Record<string, string> = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "profitum-"));
  const config = loadConfig({
    NODE_ENV: "test",
    BOT_TOKEN: "123456:TEST_TOKEN",
    ADMIN_TELEGRAM_IDS: "1003",
    DEV_MODE: "0",
    SEED_DEMO: "0",
    DATABASE_PATH: path.join(dir, "app.sqlite"),
    UPLOAD_DIR: path.join(dir, "uploads"),
    VIP_PRICE_MDL: "199",
    VIP_DAYS: "30",
    VIP_CARD_NUMBER: "4766 6427 6918 9767",
    VIP_CARD_HOLDER: "Denis Turcan",
    DEPOSIT_PAYMENT_DETAILS: "",
    AWAIT_SIDE_EFFECTS: "1",
    BROADCAST_INTERVAL_MS: "0",
    ...overrides,
  });
  ensureDirs(config);
  const db = openDatabase(config.databasePath);
  const notifier = new RecordingNotifier();
  const app = createApp({ db, config, getNotifier: () => notifier });
  return { app, db, config, notifier, dir };
}

export async function listen(app: Express): Promise<{ url: string; close: () => Promise<void> }> {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

export function authHeader(config: Config, id: number, extra: Record<string, string> = {}): Record<string, string> {
  const raw = signInitData(
    {
      auth_date: String(Math.floor(Date.now() / 1000)),
      user: JSON.stringify({ id, first_name: "User", username: `user${id}`, language_code: extra.language_code || "ru" }),
    },
    config.botToken,
  );
  return { "X-Telegram-Init-Data": raw };
}

export async function asUser(base: string, config: Config, id: number, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const auth = authHeader(config, id);
  headers.set("X-Telegram-Init-Data", auth["X-Telegram-Init-Data"]);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(base + path, { ...init, headers });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, text };
}

export type Wired = { app: Express; db: DB; config: Config; notifier: RecordingNotifier; base: string; close: () => Promise<void> };

export async function wired(overrides: Record<string, string> = {}): Promise<Wired> {
  const ctx = setup(overrides);
  const server = await listen(ctx.app);
  return { ...ctx, base: server.url, close: server.close };
}
