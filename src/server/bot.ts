import { Bot, InlineKeyboard, InputFile } from "grammy";
import type { Lang } from "../shared/i18n";
import { isLang, t } from "../shared/i18n";
import { errorText } from "../shared/labels";
import type { Config } from "./config";
import { isAdmin } from "./config";
import type { DB } from "./db";
import { get } from "./db";
import {
  findReplyThread,
  postMessage,
  redeemPromo,
  rememberBotMessage,
  resolveVipClaim,
  setLanguage,
  setNews,
  setNotify,
  upsertFromTelegram,
  userLang,
  type UserRow,
} from "./domain";
import { HttpError } from "./errors";
import type { Notifier, Outgoing } from "./notify";

type Deps = {
  db: DB;
  config: Config;
  notifier: Notifier;
};

function appButton(lang: Lang, url: string): InlineKeyboard | undefined {
  if (!url) return undefined;
  const keyboard = new InlineKeyboard();
  if (url.startsWith("https://")) keyboard.webApp(t(lang, "bot.openApp"), url);
  else keyboard.url(t(lang, "bot.openApp"), url);
  return keyboard;
}

export function startText(lang: Lang, url: string): { text: string; reply_markup?: InlineKeyboard } {
  if (!url) return { text: t(lang, "bot.startNoUrl") };
  return { text: t(lang, "bot.start"), reply_markup: appButton(lang, url) };
}

export function createBot(token: string, deps: Deps): Bot {
  const bot = new Bot(token);
  const load = (from: { id: number; username?: string; first_name?: string; last_name?: string; language_code?: string } | undefined) => {
    if (!from) return null;
    return upsertFromTelegram(deps.db, { id: from.id, username: from.username, firstName: from.first_name, lastName: from.last_name, languageCode: from.language_code }, true);
  };

  bot.command("start", async (ctx) => {
    const user = load(ctx.from);
    const lang = userLang(user);
    const payload = startText(lang, deps.config.miniAppUrl);
    await ctx.reply(payload.text, payload.reply_markup ? { reply_markup: payload.reply_markup } : undefined);
  });

  bot.command("help", async (ctx) => {
    const user = load(ctx.from);
    await ctx.reply(t(userLang(user), "bot.help"));
  });

  bot.command("app", async (ctx) => {
    const user = load(ctx.from);
    const lang = userLang(user);
    const markup = appButton(lang, deps.config.miniAppUrl);
    await ctx.reply(deps.config.miniAppUrl ? t(lang, "bot.openApp") : t(lang, "bot.startNoUrl"), markup ? { reply_markup: markup } : undefined);
  });

  bot.command("id", async (ctx) => {
    const user = load(ctx.from);
    if (!user || !ctx.from) return;
    await ctx.reply(t(userLang(user), "bot.id", { id: ctx.from.id }));
  });

  bot.command("promo", async (ctx) => {
    const user = load(ctx.from);
    if (!user) return;
    const lang = userLang(user);
    const code = typeof ctx.match === "string" ? ctx.match.trim() : "";
    if (!code) {
      await ctx.reply(t(lang, "bot.promoUsage"));
      return;
    }
    try {
      const result = redeemPromo(deps.db, fresh(deps.db, user.telegram_id), code);
      if (result.effect === "vip") await ctx.reply(t(lang, "promo.okVip", { days: result.days ?? 7 }));
      else if (result.effect === "percent") await ctx.reply(t(lang, "promo.okPercent", { value: result.value ?? 0 }));
      else await ctx.reply(t(lang, "promo.okFixed", { value: result.value ?? 0 }));
    } catch (error) {
      const codeName = error instanceof HttpError ? error.code : "generic";
      await ctx.reply(errorText(lang, codeName));
    }
  });

  bot.command("notify", async (ctx) => {
    const user = load(ctx.from);
    if (!user) return;
    const arg = String(ctx.match || "").trim().toLowerCase();
    const on = arg !== "off";
    setNotify(deps.db, user.telegram_id, on);
    await ctx.reply(t(userLang(user), on ? "bot.notifyOn" : "bot.notifyOff"));
  });

  bot.command("news", async (ctx) => {
    const user = load(ctx.from);
    if (!user) return;
    const arg = String(ctx.match || "").trim().toLowerCase();
    const on = arg !== "off";
    setNews(deps.db, user.telegram_id, on);
    await ctx.reply(t(userLang(user), on ? "bot.newsOn" : "bot.newsOff"));
  });

  bot.command("lang", async (ctx) => {
    const user = load(ctx.from);
    if (!user) return;
    const arg = String(ctx.match || "").trim().toLowerCase();
    if (isLang(arg)) {
      setLanguage(deps.db, user.telegram_id, arg);
      await ctx.reply(t(arg, "bot.langSet"));
      return;
    }
    const keyboard = new InlineKeyboard().text("RU", "lang:ru").text("RO", "lang:ro").text("EN", "lang:en").text("IT", "lang:it");
    await ctx.reply(t(userLang(user), "bot.langPick"), { reply_markup: keyboard });
  });

  bot.callbackQuery(/^lang:(ru|ro|en|it)$/, async (ctx) => {
    const user = load(ctx.from);
    const lang = (ctx.match?.[1] || "ru") as Lang;
    if (user) setLanguage(deps.db, user.telegram_id, lang);
    await ctx.answerCallbackQuery({ text: t(lang, "bot.langSet") });
  });

  bot.callbackQuery("news:off", async (ctx) => {
    const user = load(ctx.from);
    if (user) setNews(deps.db, user.telegram_id, false);
    const lang = userLang(user);
    await ctx.answerCallbackQuery({ text: t(lang, "broadcast.unsubscribed") });
  });

  bot.callbackQuery(/^v([gr]):(\d+)$/, async (ctx) => {
    const user = load(ctx.from);
    const lang = userLang(user);
    if (!ctx.from || !isAdmin(deps.config, ctx.from.id)) {
      await ctx.answerCallbackQuery({ text: t(lang, "bot.notAdmin"), show_alert: true });
      return;
    }
    const action = ctx.match?.[1] === "g" ? "grant" : "reject";
    const claimId = Number(ctx.match?.[2]);
    try {
      const result = await resolveVipClaim(deps.db, deps.config, ctx.from.id, claimId, action, deps.notifier);
      await ctx.answerCallbackQuery({ text: result.already ? t(lang, "bot.vipAlready") : "OK" });
      if (!result.already && ctx.callbackQuery.message && "text" in ctx.callbackQuery.message) {
        await ctx.editMessageText(`${ctx.callbackQuery.message.text}\n\n${result.already ? t(lang, "bot.vipAlready") : "OK"}`);
      }
    } catch (error) {
      const code = error instanceof HttpError ? error.code : "generic";
      await ctx.answerCallbackQuery({ text: errorText(lang, code), show_alert: true });
    }
  });

  bot.on("message:text", async (ctx) => {
    const user = load(ctx.from);
    if (!user) return;
    const replyId = ctx.message.reply_to_message?.message_id;
    if (replyId && ctx.chat) {
      const thread = findReplyThread(deps.db, ctx.chat.id, replyId);
      if (thread) {
        try {
          await postMessage(deps.db, deps.config, fresh(deps.db, user.telegram_id), thread.taskId, thread.masterId, ctx.message.text, deps.notifier);
        } catch (error) {
          const code = error instanceof HttpError ? error.code : "generic";
          await ctx.reply(errorText(userLang(user), code));
        }
        return;
      }
    }
    if (ctx.message.text.startsWith("/")) return;
    await ctx.reply(t(userLang(user), "bot.unknown"));
  });

  return bot;
}

function fresh(db: DB, id: number): UserRow {
  return get<UserRow>(db, "SELECT * FROM users WHERE telegram_id = ?", id)!;
}

export class GrammyNotifier implements Notifier {
  constructor(
    private bot: Bot,
    private db: DB,
  ) {}

  async send(message: Outgoing): Promise<{ messageId?: number }> {
    const keyboard = new InlineKeyboard();
    for (const button of message.buttons ?? []) keyboard.text(button.text, button.callbackData);
    const extra = message.buttons?.length ? { reply_markup: keyboard } : {};
    let sent;
    if (message.photoPath) {
      const caption = message.text.slice(0, 1000);
      sent = await this.bot.api.sendPhoto(message.chatId, new InputFile(message.photoPath), { caption, ...extra });
      if (message.text.length > 1000) {
        sent = await this.bot.api.sendMessage(message.chatId, message.text, extra);
      }
    } else {
      sent = await this.bot.api.sendMessage(message.chatId, message.text, extra);
    }
    if (message.meta) rememberBotMessage(this.db, message.chatId, sent.message_id, message.meta);
    return { messageId: sent.message_id };
  }
}

export async function publishBotCommands(bot: Bot, config: Config): Promise<void> {
  const langs: Lang[] = ["ru", "ro", "en", "it"];
  for (const lang of langs) {
    await bot.api.setMyCommands(
      [
        { command: "start", description: t(lang, "bot.cmdStart") },
        { command: "app", description: t(lang, "bot.cmdApp") },
        { command: "promo", description: t(lang, "bot.cmdPromo") },
        { command: "notify", description: t(lang, "bot.cmdNotify") },
        { command: "news", description: t(lang, "bot.cmdNews") },
        { command: "lang", description: t(lang, "bot.cmdLang") },
        { command: "id", description: t(lang, "bot.cmdId") },
        { command: "help", description: t(lang, "bot.cmdHelp") },
      ],
      { language_code: lang },
    );
  }
  if (config.miniAppUrl.startsWith("https://")) {
    await bot.api.setChatMenuButton({
      menu_button: { type: "web_app", text: "Profitum", web_app: { url: config.miniAppUrl } },
    });
  }
}
