import { afterEach, describe, expect, it } from "vitest";
import { createBot } from "../src/server/bot";
import { processImage } from "../src/server/images";
import { asUser, authHeader, wired, type Wired } from "./helpers";

let ctx: Wired | undefined;
afterEach(async () => { await ctx?.close(); ctx = undefined; });

async function person(ctx: Wired, id: number, role: "customer" | "master" | "both") {
  await asUser(ctx.base, ctx.config, id, "/api/me", {
    method: "PUT",
    body: JSON.stringify({
      role,
      displayName: `User ${id}`,
      contactTelegram: `user${id}`,
      cityId: "c-centru",
      categories: ["repair"],
      experienceYears: 3,
      bio: "Коротко о работе в городе.",
      notificationsEnabled: true,
      newsOptIn: true,
      language: "en",
    }),
  });
}

describe("promo batches", () => {
  it("generates 50 unique one-time VIP-week codes and redeems each only once", async () => {
    ctx = await wired();
    await person(ctx, 1003, "both");
    await person(ctx, 1001, "customer");
    await person(ctx, 1002, "customer");
    const created = await asUser(ctx.base, ctx.config, 1003, "/api/admin/promos/batch", {
      method: "POST",
      body: JSON.stringify({ quantity: 50 }),
    });
    expect(created.status).toBe(201);
    expect(created.body.codes).toHaveLength(50);
    expect(new Set(created.body.codes).size).toBe(50);
    expect(created.body.codes.every((code: string) => code.startsWith("VIP-"))).toBe(true);
    const denied = await asUser(ctx.base, ctx.config, 1001, "/api/admin/promos/batch", {
      method: "POST",
      body: JSON.stringify({ quantity: 10 }),
    });
    expect(denied.status).toBe(403);
    const code = created.body.codes[0] as string;
    const first = await asUser(ctx.base, ctx.config, 1001, "/api/promo/redeem", { method: "POST", body: JSON.stringify({ code }) });
    expect(first.body.effect).toBe("vip");
    expect(first.body.days).toBe(7);
    const same = await asUser(ctx.base, ctx.config, 1001, "/api/promo/redeem", { method: "POST", body: JSON.stringify({ code }) });
    expect(same.body.error).toBe("promo_user_limit");
    const other = await asUser(ctx.base, ctx.config, 1002, "/api/promo/redeem", { method: "POST", body: JSON.stringify({ code }) });
    expect(other.body.error).toBe("promo_used_once");
    const list = await asUser(ctx.base, ctx.config, 1003, `/api/admin/promos?batch=${created.body.batchId}`);
    const used = list.body.find((row: { code: string }) => row.code === code);
    expect(used.useCount).toBe(1);
    expect(used.usedById).toBe(1001);
    const second = created.body.codes[1] as string;
    const row = list.body.find((item: { code: string; id: number }) => item.code === second);
    await asUser(ctx.base, ctx.config, 1003, `/api/admin/promos/${row.id}/disable`, { method: "POST" });
    const disabled = await asUser(ctx.base, ctx.config, 1002, "/api/promo/redeem", { method: "POST", body: JSON.stringify({ code: second }) });
    expect(disabled.body.error).toBe("promo_disabled");
    const csv = await fetch(ctx.base + `/api/admin/promos.csv?batch=${created.body.batchId}`, { headers: authHeader(ctx.config, 1003) });
    const text = await csv.text();
    expect(text).toContain(code);
    expect(text.split("\n")[0]).toContain("code");
  });
});

describe("vip payment", () => {
  it("notifies only admins and does not claim an automatic check", async () => {
    ctx = await wired();
    await person(ctx, 1001, "master");
    const claim = await asUser(ctx.base, ctx.config, 1001, "/api/vip/paid", { method: "POST", body: new FormData() });
    expect(claim.status).toBe(201);
    expect(claim.body.notified).toBe(true);
    const note = ctx.notifier.sent.find((item) => item.meta?.kind === "vip");
    expect(note?.chatId).toBe(1003);
    expect(note?.text).toContain("1001");
    expect(note?.text).toContain("199");
    expect(note?.buttons?.map((button) => button.callbackData)).toEqual(["vg:" + claim.body.id, "vr:" + claim.body.id]);
    const stranger = await asUser(ctx.base, ctx.config, 1001, `/api/admin/claims/${claim.body.id}/grant`, { method: "POST" });
    expect(stranger.status).toBe(403);
    const granted = await asUser(ctx.base, ctx.config, 1003, `/api/admin/claims/${claim.body.id}/grant`, { method: "POST" });
    expect(granted.body.already).toBe(false);
    const me = await asUser(ctx.base, ctx.config, 1001, "/api/me");
    expect(me.body.vipUntil).toBeGreaterThan(Date.now());
  });
});

describe("broadcast", () => {
  it("reaches only this bot's opted-in users and records blocked sends", async () => {
    ctx = await wired();
    await person(ctx, 1003, "both");
    await person(ctx, 1001, "master");
    await person(ctx, 1002, "customer");
    await asUser(ctx.base, ctx.config, 1002, "/api/me", {
      method: "PUT",
      body: JSON.stringify({
        role: "customer", displayName: "Ana", contactTelegram: "user1002", cityId: "c-centru",
        notificationsEnabled: true, newsOptIn: false, language: "ru",
      }),
    });
    ctx.db.prepare("UPDATE users SET started_bot = 1").run();
    ctx.db.prepare("UPDATE users SET started_bot = 0 WHERE telegram_id = 1001").run();
    ctx.notifier.blockIds.add(1003);
    const preview = await asUser(ctx.base, ctx.config, 1003, "/api/admin/broadcast/preview?audience=all");
    expect(preview.body.count).toBe(1);
    const injected = await asUser(ctx.base, ctx.config, 1003, "/api/admin/broadcast", {
      method: "POST",
      body: JSON.stringify({ audience: "all", text: "Hello giveaway", chatId: 999999 }),
    });
    expect(injected.status).toBe(202);
    for (let i = 0; i < 20; i += 1) {
      const row = await asUser(ctx.base, ctx.config, 1003, `/api/admin/broadcasts/${injected.body.id}`);
      if (row.body.status === "done") break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const done = await asUser(ctx.base, ctx.config, 1003, `/api/admin/broadcasts/${injected.body.id}`);
    expect(done.body.sent + done.body.blocked + done.body.failed).toBe(1);
    expect(done.body.blocked).toBe(1);
    expect(ctx.notifier.sent.some((item) => item.chatId === 999999)).toBe(false);
    expect(ctx.notifier.sent.some((item) => item.chatId === 1001 || item.chatId === 1002)).toBe(false);
  });
});

describe("photos", () => {
  it("strips a PNG text chunk", () => {
    const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    const extra = Buffer.from("SecretGPS");
    const type = Buffer.from("tEXt");
    const data = Buffer.concat([Buffer.from("Comment\0"), extra]);
    const chunk = Buffer.alloc(12 + data.length);
    chunk.writeUInt32BE(data.length, 0);
    type.copy(chunk, 4);
    data.copy(chunk, 8);
    const base = PNG;
    const iend = base.lastIndexOf(Buffer.from("IEND")) - 4;
    const dirty = Buffer.concat([base.subarray(0, iend), chunk, base.subarray(iend)]);
    const clean = processImage(dirty);
    expect(clean.buffer.includes(extra)).toBe(false);
    expect(clean.buffer.includes(Buffer.from("IHDR"))).toBe(true);
  });
});

describe("/start", () => {
  it("replies with a Profitum welcome and a button that opens the Mini App", async () => {
    const calls: { method: string; payload: Record<string, unknown> }[] = [];
    ctx = await wired();
    const bot = createBot("123456:TEST_TOKEN", { db: ctx.db, config: { ...ctx.config, miniAppUrl: "https://profitum.example/app" }, notifier: ctx.notifier });
    bot.api.config.use((async (_prev: unknown, method: string, payload: { text?: string }) => {
      calls.push({ method, payload: payload as Record<string, unknown> });
      if (method === "getMe") {
        return { ok: true, result: { id: 50, is_bot: true, first_name: "Profitum", username: "Profitum_MD_bot", can_join_groups: false, can_read_all_group_messages: false, supports_inline_queries: false } };
      }
      return { ok: true, result: { message_id: calls.length, date: 0, chat: { id: 1, type: "private", first_name: "Ana" }, text: String(payload.text ?? "") } };
    }) as never);
    await bot.init();
    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        date: Math.floor(Date.now() / 1000),
        chat: { id: 42, type: "private", first_name: "Ana" },
        from: { id: 42, is_bot: false, first_name: "Ana", language_code: "it" },
        text: "/start",
        entities: [{ type: "bot_command", offset: 0, length: 6 }],
      },
    });
    const sent = calls.find((call) => call.method === "sendMessage");
    expect(String(sent?.payload.text)).toContain("Profitum");
    expect(String(sent?.payload.text)).not.toContain("ProfitumMD");
    const markup = sent?.payload.reply_markup as { inline_keyboard: { text: string; web_app?: { url: string } }[][] };
    expect(markup.inline_keyboard[0][0].web_app?.url).toBe("https://profitum.example/app");
  });
});
