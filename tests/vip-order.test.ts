import { afterEach, describe, expect, it } from "vitest";
import { asUser, wired, type Wired } from "./helpers";

let ctx: Wired | undefined;
afterEach(async () => { await ctx?.close(); ctx = undefined; });

async function person(id: number, role: "customer" | "master", name: string) {
  if (!ctx) throw new Error("no ctx");
  const saved = await asUser(ctx.base, ctx.config, id, "/api/me", {
    method: "PUT",
    body: JSON.stringify({
      role,
      displayName: name,
      contactTelegram: `user${id}`,
      cityId: "c-centru",
      categories: role === "master" ? ["repair"] : [],
      experienceYears: 3,
      bio: "Работаю в Кишинёве каждый день.",
      notificationsEnabled: false,
      newsOptIn: false,
      language: "ru",
    }),
  });
  expect(saved.status).toBe(200);
}

async function task(authorId: number, title: string) {
  if (!ctx) throw new Error("no ctx");
  const form = new FormData();
  form.set("title", title);
  form.set("description", "Нужна помощь по дому, подробности в чате.");
  form.set("category", "repair");
  form.set("budgetMdl", "300");
  form.set("locationId", "c-centru");
  form.set("scheduleType", "asap");
  const created = await asUser(ctx.base, ctx.config, authorId, "/api/tasks", { method: "POST", body: form });
  expect(created.status).toBe(201);
  return created.body.id as number;
}

describe("VIP order", () => {
  it("puts VIP customer tasks and VIP master responses and masters first", async () => {
    ctx = await wired();
    await person(1001, "customer", "Ana");
    await person(1005, "customer", "Vip Customer");
    await person(1002, "master", "Ordinary");
    await person(1006, "master", "Vip Master");
    ctx.db.prepare("UPDATE users SET vip_until = ? WHERE telegram_id IN (1005, 1006)").run(Date.now() + 7 * 86400000);
    const olderVip = await task(1005, "VIP задача раньше");
    const newerPlain = await task(1001, "Обычная задача позже");
    const listed = await asUser(ctx.base, ctx.config, 1001, "/api/tasks");
    const titles = listed.body.map((row: { title: string }) => row.title);
    expect(titles.indexOf("VIP задача раньше")).toBeLessThan(titles.indexOf("Обычная задача позже"));
    expect(listed.body[0].authorVip).toBe(true);

    await asUser(ctx.base, ctx.config, 1002, `/api/tasks/${olderVip}/responses`, {
      method: "POST",
      body: JSON.stringify({ priceMdl: 200, message: "Обычный мастер был первым" }),
    });
    await asUser(ctx.base, ctx.config, 1006, `/api/tasks/${olderVip}/responses`, {
      method: "POST",
      body: JSON.stringify({ priceMdl: 250, message: "VIP мастер откликнулся позже" }),
    });
    const detail = await asUser(ctx.base, ctx.config, 1005, `/api/tasks/${olderVip}`);
    expect(detail.body.responses.map((row: { masterId: number; master: { vip: boolean } }) => row.masterId)).toEqual([1006, 1002]);
    expect(detail.body.responses[0].master.vip).toBe(true);
    expect(detail.body.responses[1].master.vip).toBe(false);

    const masters = await asUser(ctx.base, ctx.config, 1001, "/api/masters?category=repair");
    expect(masters.body.map((row: { telegramId: number }) => row.telegramId)).toEqual([1006, 1002]);
    expect(masters.body[0].vip).toBe(true);

    ctx.db.prepare("UPDATE users SET vip_until = ? WHERE telegram_id = 1006").run(Date.now() - 1000);
    const afterExpiry = await asUser(ctx.base, ctx.config, 1005, `/api/tasks/${olderVip}`);
    expect(afterExpiry.body.responses.map((row: { masterId: number }) => row.masterId)).toEqual([1002, 1006]);
    void newerPlain;
  });
});
