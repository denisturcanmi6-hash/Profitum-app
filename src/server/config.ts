import fs from "node:fs";
import path from "node:path";

export type Config = {
  botToken: string;
  adminIds: number[];
  miniAppUrl: string;
  port: number;
  databasePath: string;
  uploadDir: string;
  devMode: boolean;
  seedDemo: boolean;
  vipPriceMdl: number;
  vipDays: number;
  vipCardNumber: string;
  vipCardHolder: string;
  /** Separate from the VIP card. Empty until the owner decides. Deposit is postponed. */
  depositPaymentDetails: string;
  webhookUrl: string;
  webhookSecret: string;
  broadcastIntervalMs: number;
  awaitSideEffects: boolean;
};

function int(value: string | undefined, fallback: number): number {
  if (value == null || value.trim() === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function textOrDefault(value: string | undefined, fallback: string): string {
  if (value === undefined) return fallback;
  return value.trim();
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === "production";
  const adminIds = (env.ADMIN_TELEGRAM_IDS || "")
    .split(/[,\s]+/)
    .map((part) => Number(part.trim()))
    .filter((id) => Number.isInteger(id) && id > 0);
  return {
    botToken: (env.BOT_TOKEN || "").trim(),
    adminIds,
    miniAppUrl: (env.MINI_APP_URL || "").trim(),
    port: int(env.PORT, 4317),
    databasePath: env.DATABASE_PATH || "./data/profitum.sqlite",
    uploadDir: env.UPLOAD_DIR || "./data/uploads",
    devMode: production ? false : env.DEV_MODE === "1",
    seedDemo: env.SEED_DEMO === "1",
    vipPriceMdl: Math.max(1, int(env.VIP_PRICE_MDL, 199)),
    vipDays: Math.max(1, int(env.VIP_DAYS, 30)),
    vipCardNumber: textOrDefault(env.VIP_CARD_NUMBER, "4766 6427 6918 9767"),
    vipCardHolder: textOrDefault(env.VIP_CARD_HOLDER, "Denis Turcan"),
    depositPaymentDetails: (env.DEPOSIT_PAYMENT_DETAILS ?? "").trim(),
    webhookUrl: (env.WEBHOOK_URL || "").trim(),
    webhookSecret: (env.WEBHOOK_SECRET || "").trim(),
    broadcastIntervalMs: Math.max(0, int(env.BROADCAST_INTERVAL_MS, 50)),
    awaitSideEffects: env.AWAIT_SIDE_EFFECTS === "1",
  };
}

export function ensureDirs(config: Config): void {
  fs.mkdirSync(path.dirname(path.resolve(config.databasePath)), { recursive: true });
  fs.mkdirSync(path.resolve(config.uploadDir), { recursive: true });
}

export function isAdmin(config: Config, telegramId: number): boolean {
  return config.adminIds.includes(telegramId);
}
