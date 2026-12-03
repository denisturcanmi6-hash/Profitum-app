import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { signInitData, verifyInitData } from "../src/server/auth";
import { taskListState } from "../src/shared/text";
import { zonedLocalToUtcMs, formatInChisinau } from "../src/shared/time";
import { asUser, wired, type Wired } from "./helpers";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
let ctx: Wired | undefined;
afterEach(async () => { await ctx?.close(); ctx = undefined; });

async function profile(base: string, config: Wired["config"], id: number, role: "customer" | "master" | "both") {
  return asUser(base, config, id, "/api/me", {
    method: "PUT",
    body: JSON.stringify({
      role,
      displayName: role === "master" ? "Ion" : "Ana",
      contactTelegram: `user${id}`,
      cityId: role === "master" ? "c-centru" : "c-botanica",
      categories: role === "customer" ? [] : ["repair", "assembly"],
      experienceYears: 4,
      bio: "Работаю в Кишинёве каждый день.",
      showContacts: false,
      notificationsEnabled: true,
      newsOptIn: true,
      language: "ru",
    }),
  });
}

describe("marketplace", () => {
  it("rejects a bad initData signature and accepts a fresh one", () => {
    const token = "123456:TEST_TOKEN";
    const raw = signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 7, first_name: "A" }) }, token);
    expect(verifyInitData(raw, token).id).toBe(7);
    expect(() => verifyInitData(raw.replace("hash=", "hash=ab"), token)).toThrow();
    const old = signInitData({ auth_date: "100", user: JSON.stringify({ id: 7 }) }, token);
    expect(() => verifyInitData(old, token)).toThrow();
  });

  it("keeps deposit details empty and separate from the VIP card", async () => {
    ctx = await wired();
    const response = await fetch(ctx.base + "/api/public-config");
    const body = await response.json();
    expect(body.vip.cardNumber).toBe("4766 6427 6918 9767");
    expect(body.vip.cardHolder).toBe("Denis Turcan");
    expect(body.deposit.postponed).toBe(true);
    expect(body.deposit.details).toBe("");
    expect(JSON.stringify(body.deposit)).not.toContain("4766");
  });

  it("creates a task with a photo and lists it", async () => {
    ctx = await wired();
    const saved = await profile(ctx.base, ctx.config, 1001, "customer");
    expect(saved.status).toBe(200);
    const form = new FormData();
    form.set("title", "Собрать шкаф");
    form.set("description", "Нужно собрать шкаф в спальне, фурнитура уже есть.");
    form.set("category", "assembly");
    form.set("budgetMdl", "700");
    form.set("locationId", "c-botanica");
    form.set("scheduleType", "datetime");
    form.set("scheduleStart", "2026-12-20T15:00");
    form.append("photos", new Blob([PNG], { type: "image/png" }), "room.png");
    const created = await asUser(ctx.base, ctx.config, 1001, "/api/tasks", { method: "POST", body: form });
    expect(created.status).toBe(201);
    const listed = await asUser(ctx.base, ctx.config, 1001, "/api/tasks");
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0].title).toBe("Собрать шкаф");
    expect(listed.body[0].photoIds).toHaveLength(1);
    expect(listed.body[0].scheduleType).toBe("datetime");
    const detail = await asUser(ctx.base, ctx.config, 1001, `/api/tasks/${created.body.id}`);
    expect(detail.body.task.description).toContain("шкаф");
    expect(detail.body.author.contacts).toBeNull();
  });

  it("does not show an empty list when loading fails", () => {
    expect(taskListState(true, [])).toBe("error");
    expect(taskListState(false, [])).toBe("empty");
    expect(taskListState(false, null)).toBe("loading");
  });

  it("stores Chisinau wall time as the right UTC instant", () => {
    const summer = zonedLocalToUtcMs("2026-07-01T12:00");
    const winter = zonedLocalToUtcMs("2026-01-15T12:00");
    expect(summer).toBe(Date.parse("2026-07-01T09:00:00.000Z"));
    expect(winter).toBe(Date.parse("2026-01-15T10:00:00.000Z"));
    expect(formatInChisinau(summer!, "en")).toContain("12:00");
  });
});

describe("offers, chat and reviews", () => {
  it("lets the customer choose one master, then review only that job", async () => {
    ctx = await wired();
    await profile(ctx.base, ctx.config, 1001, "customer");
    await profile(ctx.base, ctx.config, 1002, "master");
    const form = new FormData();
    form.set("title", "Починить дверь");
    form.set("description", "Дверь не закрывается, нужен мастер на сегодня.");
    form.set("category", "repair");
    form.set("budgetMdl", "400");
    form.set("locationId", "c-centru");
    form.set("scheduleType", "asap");
    ctx.db.prepare("UPDATE users SET started_bot = 1 WHERE telegram_id = 1002").run();
    const created = await asUser(ctx.base, ctx.config, 1001, "/api/tasks", { method: "POST", body: form });
    const id = created.body.id;
    expect(ctx.notifier.sent.some((item) => item.chatId === 1002)).toBe(true);
    const offer = await asUser(ctx.base, ctx.config, 1002, `/api/tasks/${id}/responses`, {
      method: "POST",
      body: JSON.stringify({ priceMdl: 350, message: "Могу сегодня вечером" }),
    });
    expect(offer.status).toBe(201);
    const stranger = await asUser(ctx.base, ctx.config, 1002, `/api/tasks/${id}/messages`, {
      method: "POST",
      body: JSON.stringify({ masterId: 1002, text: "Уточню размер двери" }),
    });
    expect(stranger.status).toBe(200);
    const hidden = await asUser(ctx.base, ctx.config, 1002, `/api/tasks/${id}`);
    expect(hidden.body.author.contacts).toBeNull();
    const chosen = await asUser(ctx.base, ctx.config, 1001, `/api/tasks/${id}/choose`, {
      method: "POST",
      body: JSON.stringify({ responseId: offer.body.id }),
    });
    expect(chosen.status).toBe(200);
    const open = await asUser(ctx.base, ctx.config, 1002, `/api/tasks/${id}`);
    expect(open.body.task.status).toBe("in_progress");
    expect(open.body.author.contacts.telegram).toBe("user1001");
    const early = await asUser(ctx.base, ctx.config, 1001, `/api/tasks/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ stars: 5, text: "Рано" }),
    });
    expect(early.status).toBe(400);
    await asUser(ctx.base, ctx.config, 1001, `/api/tasks/${id}/status`, { method: "POST", body: JSON.stringify({ status: "completed" }) });
    const review = await asUser(ctx.base, ctx.config, 1001, `/api/tasks/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ stars: 5, text: "Аккуратно и вовремя" }),
    });
    expect(review.status).toBe(200);
    const again = await asUser(ctx.base, ctx.config, 1001, `/api/tasks/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ stars: 4, text: "Ещё раз" }),
    });
    expect(again.body.error).toBe("already_reviewed");
    const other = await asUser(ctx.base, ctx.config, 1002, `/api/tasks/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ stars: 5, text: "Сам себе" }),
    });
    expect(other.status).toBe(403);
    const card = await asUser(ctx.base, ctx.config, 1001, "/api/users/1002");
    expect(card.body.ratingCount).toBe(1);
    expect(card.body.contacts.telegram).toBe("user1002");
    await profile(ctx.base, ctx.config, 1004, "customer");
    const outsider = await asUser(ctx.base, ctx.config, 1004, "/api/users/1002");
    expect(outsider.body.contacts).toBeNull();
  });
});

describe("readme", () => {
  it("names Profitum and @Profitum_MD_bot, not the old username", () => {
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
    expect(readme).toContain("Profitum");
    expect(readme).toContain("@Profitum_MD_bot");
    expect(readme).not.toContain("ProfitumMD_bot");
  });
});
