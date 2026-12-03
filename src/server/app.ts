import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import type { File as UploadFile } from "multer";
import type { Config } from "./config";
import { isAdmin } from "./config";
import { readIdentity } from "./auth";
import { isAudience, listBroadcasts, sendBroadcastTest, startBroadcast } from "./broadcast";
import { getLocation, isCategory } from "../shared/catalog";
import { isLang } from "../shared/i18n";
import type { DB } from "./db";
import { all, get } from "./db";
import {
  addPortfolio,
  addResponse,
  addReview,
  adminStats,
  adminUsers,
  chooseResponse,
  createCustomPromo,
  createTask,
  createVipClaim,
  deletePortfolio,
  deleteTask,
  disablePromo,
  exportPromos,
  generateVipWeekBatch,
  getMedia,
  grantVip,
  listMasters,
  listPromos,
  listTasks,
  postMessage,
  publicProfile,
  quoteVip,
  redeemPromo,
  resolveVipClaim,
  saveProfile,
  setLanguage,
  setStatus,
  setVerified,
  taskDetail,
  toMe,
  upsertFromTelegram,
  usersCsv,
  type UserRow,
} from "./domain";
import { HttpError, bad } from "./errors";
import { assertInside, processImage, storeImage } from "./images";
import { listAudience } from "./domain";
import type { Notifier } from "./notify";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 8 } });

type AppOptions = { db: DB; config: Config; getNotifier: () => Notifier };

function filesOf(req: Request): UploadFile[] {
  const files = (req as Request & { files?: UploadFile[] }).files;
  return Array.isArray(files) ? files : [];
}

export function createApp(options: AppOptions): express.Express {
  const { db, config, getNotifier } = options;
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'");
    next();
  });
  app.use((req, res, next) => {
    const origin = req.header("origin");
    if (origin && config.devMode && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Telegram-Init-Data, X-Dev-User-Id");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
    }
    if (req.method === "OPTIONS") {
      res.end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: "1mb" }));

  const userFrom = (req: Request, started = false): UserRow => {
    const identity = readIdentity(req, config);
    if (!identity) throw bad("unauthorized", 401);
    return upsertFromTelegram(db, identity, started);
  };
  const maybeUser = (req: Request): UserRow | null => {
    if (!req.header("x-telegram-init-data") && !(config.devMode && req.header("x-dev-user-id"))) return null;
    return userFrom(req);
  };
  const adminFrom = (req: Request): UserRow => {
    const user = userFrom(req);
    if (!isAdmin(config, user.telegram_id)) throw bad("forbidden", 403);
    return user;
  };

  const wrap = (fn: (req: Request, res: Response) => Promise<unknown> | unknown) => (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, devMode: config.devMode, botConfigured: Boolean(config.botToken) });
  });

  app.get("/api/public-config", (_req, res) => {
    res.json({
      brand: "Profitum",
      vip: {
        priceMdl: config.vipPriceMdl,
        days: config.vipDays,
        cardNumber: config.vipCardNumber,
        cardHolder: config.vipCardHolder,
      },
      deposit: {
        postponed: true,
        details: config.depositPaymentDetails,
      },
    });
  });

  app.get("/api/me", wrap((req, res) => {
    res.json(toMe(db, userFrom(req), config));
  }));

  app.put("/api/me", wrap((req, res) => {
    const user = saveProfile(db, userFrom(req), req.body ?? {});
    res.json(toMe(db, user, config));
  }));

  app.post("/api/me/language", wrap((req, res) => {
    const user = userFrom(req);
    if (!isLang(req.body?.language)) throw bad("validation");
    setLanguage(db, user.telegram_id, req.body.language);
    const updated = get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", user.telegram_id);
    if (!updated) throw bad("not_found", 404);
    res.json(toMe(db, updated, config));
  }));

  app.post("/api/me/portfolio", upload.single("photo"), wrap((req, res) => {
    const file = (req as Request & { file?: UploadFile }).file;
    if (!file) throw bad("validation");
    res.json(addPortfolio(db, config, userFrom(req), file.buffer));
  }));

  app.delete("/api/me/portfolio/:id", wrap((req, res) => {
    deletePortfolio(db, userFrom(req), Number(req.params.id));
    res.json({ ok: true });
  }));

  app.get("/api/users/:id", wrap((req, res) => {
    res.json(publicProfile(db, Number(req.params.id), maybeUser(req)));
  }));

  app.get("/api/masters", wrap((req, res) => {
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const location = typeof req.query.location === "string" ? req.query.location : undefined;
    if (category && category !== "all" && !isCategory(category)) throw bad("validation");
    if (location && location !== "all" && !getLocation(location)) throw bad("validation");
    res.json(listMasters(db, {
      q: typeof req.query.q === "string" ? req.query.q : undefined,
      category,
      location,
    }));
  }));

  app.get("/api/tasks", wrap((req, res) => {
    res.json(listTasks(db, {
      q: typeof req.query.q === "string" ? req.query.q : undefined,
      category: typeof req.query.category === "string" ? req.query.category : undefined,
      location: typeof req.query.location === "string" ? req.query.location : undefined,
      status: typeof req.query.status === "string" ? req.query.status : undefined,
    }));
  }));

  app.post("/api/tasks", upload.array("photos", 4), wrap(async (req, res) => {
    const created = await createTask(db, config, userFrom(req), req.body ?? {}, filesOf(req).map((file) => file.buffer), getNotifier());
    res.status(201).json(created);
  }));

  app.get("/api/tasks/:id", wrap((req, res) => {
    res.json(taskDetail(db, Number(req.params.id), maybeUser(req), config));
  }));

  app.post("/api/tasks/:id/responses", wrap(async (req, res) => {
    res.status(201).json(await addResponse(db, config, userFrom(req), Number(req.params.id), req.body ?? {}, getNotifier()));
  }));

  app.post("/api/tasks/:id/choose", wrap((req, res) => {
    chooseResponse(db, userFrom(req), Number(req.params.id), Number(req.body?.responseId));
    res.json({ ok: true });
  }));

  app.post("/api/tasks/:id/status", wrap((req, res) => {
    setStatus(db, config, userFrom(req), Number(req.params.id), String(req.body?.status || ""), getNotifier());
    res.json({ ok: true });
  }));

  app.post("/api/tasks/:id/review", wrap((req, res) => {
    addReview(db, userFrom(req), Number(req.params.id), req.body ?? {});
    res.json({ ok: true });
  }));

  app.post("/api/tasks/:id/messages", wrap(async (req, res) => {
    await postMessage(db, config, userFrom(req), Number(req.params.id), Number(req.body?.masterId), req.body?.text, getNotifier());
    res.json({ ok: true });
  }));

  app.post("/api/promo/redeem", wrap((req, res) => {
    res.json(redeemPromo(db, userFrom(req), req.body?.code));
  }));

  app.get("/api/vip", wrap((req, res) => {
    res.json(quoteVip(userFrom(req), config));
  }));

  app.post("/api/vip/paid", upload.single("screenshot"), wrap(async (req, res) => {
    const file = (req as Request & { file?: UploadFile }).file;
    let photo: { abs: string; mime: string; bytes: number } | undefined;
    if (file) photo = storeImage(config.uploadDir, processImage(file.buffer));
    const claim = await createVipClaim(db, config, userFrom(req), getNotifier(), photo);
    res.status(201).json(claim);
  }));

  app.get("/api/media/:id", wrap((req, res) => {
    const media = getMedia(db, Number(req.params.id), maybeUser(req), config);
    const abs = assertInside(config.uploadDir, media.path);
    res.setHeader("Content-Type", media.mime);
    res.setHeader("Content-Disposition", "inline");
    res.sendFile(abs);
  }));

  app.get("/api/admin/stats", wrap((_req, res) => {
    adminFrom(_req);
    res.json(adminStats(db));
  }));

  app.get("/api/admin/users", wrap((req, res) => {
    adminFrom(req);
    res.json(adminUsers(db));
  }));

  app.get("/api/admin/users.csv", wrap((req, res) => {
    adminFrom(req);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=\"profitum-users.csv\"");
    res.send(usersCsv(db));
  }));

  app.post("/api/admin/users/:id/vip", wrap((req, res) => {
    const admin = adminFrom(req);
    grantVip(db, config, admin.telegram_id, Number(req.params.id), Number(req.body?.days ?? config.vipDays));
    res.json({ ok: true });
  }));

  app.post("/api/admin/users/:id/verified", wrap((req, res) => {
    const admin = adminFrom(req);
    setVerified(db, config, admin.telegram_id, Number(req.params.id), Boolean(req.body?.verified));
    res.json({ ok: true });
  }));

  app.delete("/api/admin/tasks/:id", wrap((req, res) => {
    const admin = adminFrom(req);
    deleteTask(db, config, admin.telegram_id, Number(req.params.id));
    res.json({ ok: true });
  }));

  app.get("/api/admin/promos", wrap((req, res) => {
    const admin = adminFrom(req);
    const batch = typeof req.query.batch === "string" ? req.query.batch : undefined;
    res.json(listPromos(db, config, admin.telegram_id, batch));
  }));

  app.post("/api/admin/promos/batch", wrap((req, res) => {
    const admin = adminFrom(req);
    const result = generateVipWeekBatch(db, config, admin.telegram_id, req.body?.quantity ?? 50, req.body?.expiresOn);
    res.status(201).json(result);
  }));

  app.post("/api/admin/promos", wrap((req, res) => {
    const admin = adminFrom(req);
    res.status(201).json(createCustomPromo(db, config, admin.telegram_id, req.body ?? {}));
  }));

  app.post("/api/admin/promos/:id/disable", wrap((req, res) => {
    const admin = adminFrom(req);
    disablePromo(db, config, admin.telegram_id, Number(req.params.id));
    res.json({ ok: true });
  }));

  app.get("/api/admin/promos.csv", wrap((req, res) => {
    const admin = adminFrom(req);
    const batch = typeof req.query.batch === "string" ? req.query.batch : undefined;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=\"profitum-promos.csv\"");
    res.send(exportPromos(db, config, admin.telegram_id, "csv", batch));
  }));

  app.get("/api/admin/promos.txt", wrap((req, res) => {
    const admin = adminFrom(req);
    const batch = typeof req.query.batch === "string" ? req.query.batch : undefined;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=\"profitum-promos.txt\"");
    res.send(exportPromos(db, config, admin.telegram_id, "txt", batch));
  }));

  app.get("/api/admin/claims", wrap((req, res) => {
    adminFrom(req);
    res.json(getClaims(db));
  }));

  app.post("/api/admin/claims/:id/grant", wrap(async (req, res) => {
    const admin = adminFrom(req);
    res.json(await resolveVipClaim(db, config, admin.telegram_id, Number(req.params.id), "grant", getNotifier()));
  }));

  app.post("/api/admin/claims/:id/reject", wrap(async (req, res) => {
    const admin = adminFrom(req);
    res.json(await resolveVipClaim(db, config, admin.telegram_id, Number(req.params.id), "reject", getNotifier()));
  }));

  app.get("/api/admin/broadcast/preview", wrap((req, res) => {
    adminFrom(req);
    if (!isAudience(req.query.audience)) throw bad("validation");
    res.json({ count: listAudience(db, req.query.audience).length });
  }));

  app.post("/api/admin/broadcast/test", upload.single("photo"), wrap(async (req, res) => {
    const admin = adminFrom(req);
    const file = (req as Request & { file?: UploadFile }).file;
    let photo: string | undefined;
    if (file) photo = storeImage(config.uploadDir, processImage(file.buffer)).abs;
    try {
      await sendBroadcastTest(db, config, admin.telegram_id, req.body?.text, photo, getNotifier());
      res.json({ ok: true });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw bad("broadcast_test_failed");
    }
  }));

  app.post("/api/admin/broadcast", upload.single("photo"), wrap((req, res) => {
    const admin = adminFrom(req);
    if (!isAudience(req.body?.audience)) throw bad("validation");
    const file = (req as Request & { file?: UploadFile }).file;
    let photo: string | undefined;
    if (file) photo = storeImage(config.uploadDir, processImage(file.buffer)).abs;
    const created = startBroadcast(db, config, admin.telegram_id, req.body.audience, req.body?.text, photo, getNotifier());
    res.status(202).json(created);
  }));

  app.get("/api/admin/broadcasts", wrap((req, res) => {
    adminFrom(req);
    res.json(listBroadcasts(db));
  }));

  app.get("/api/admin/broadcasts/:id", wrap((req, res) => {
    adminFrom(req);
    const row = listBroadcasts(db).find((item) => item.id === Number(req.params.id));
    if (!row) throw bad("not_found", 404);
    res.json(row);
  }));

  const dist = path.resolve("dist");
  if (fs.existsSync(path.join(dist, "index.html"))) {
    app.use(express.static(dist));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api/") || req.path.startsWith("/telegram/")) {
        next();
        return;
      }
      res.sendFile(path.join(dist, "index.html"));
    });
  }

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const multerCode = (error as { code?: string }).code;
    if (multerCode === "LIMIT_FILE_SIZE") {
      res.status(400).json({ error: "file_size" });
      return;
    }
    if (multerCode === "LIMIT_FILE_COUNT" || multerCode === "LIMIT_UNEXPECTED_FILE") {
      res.status(400).json({ error: "too_many" });
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.code });
      return;
    }
    console.error(error);
    res.status(500).json({ error: "generic" });
  });

  return app;
}

function getClaims(db: DB) {
  return all<{
    id: number;
    telegram_id: number;
    amount_mdl: number;
    plan_days: number;
    status: string;
    created_at: number;
    display_name: string | null;
    username: string | null;
  }>(
    db,
    `SELECT c.id, c.telegram_id, c.amount_mdl, c.plan_days, c.status, c.created_at, u.display_name, u.username
     FROM vip_claims c JOIN users u ON u.telegram_id = c.telegram_id
     ORDER BY c.id DESC LIMIT 50`,
  ).map((row) => ({
    id: row.id,
    telegramId: row.telegram_id,
    amountMdl: row.amount_mdl,
    days: row.plan_days,
    status: row.status,
    createdAt: row.created_at,
    name: row.display_name,
    username: row.username,
  }));
}
