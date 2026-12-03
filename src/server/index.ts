import path from "node:path";
import { fileURLToPath } from "node:url";
import { webhookCallback } from "grammy";
import { createApp } from "./app";
import { createBot, GrammyNotifier, publishBotCommands } from "./bot";
import { ensureDirs, loadConfig } from "./config";
import { openDatabase } from "./db";
import { seedDemo } from "./seed";
import type { Notifier } from "./notify";

class SilentNotifier implements Notifier {
  async send(): Promise<{ messageId?: number }> {
    return { messageId: 1 };
  }
}

export async function main(): Promise<void> {
  const config = loadConfig();
  ensureDirs(config);
  const db = openDatabase(config.databasePath);
  if (config.seedDemo) seedDemo(db, config);
  const deps = { db, config, notifier: new SilentNotifier() as Notifier };
  const app = createApp({ db, config, getNotifier: () => deps.notifier });
  if (config.botToken) {
    const bot = createBot(config.botToken, deps);
    deps.notifier = new GrammyNotifier(bot, db);
    try {
      await publishBotCommands(bot, config);
    } catch (error) {
      console.error("bot setup failed", error);
    }
    if (config.webhookUrl) {
      app.post("/telegram/webhook", webhookCallback(bot, "express", config.webhookSecret ? { secretToken: config.webhookSecret } : undefined));
      try {
        await bot.api.setWebhook(config.webhookUrl, config.webhookSecret ? { secret_token: config.webhookSecret } : {});
        console.log("Profitum webhook set");
      } catch (error) {
        console.error("webhook failed", error);
      }
    } else {
      bot.start({
        onStart: () => console.log("Profitum bot polling"),
      }).catch((error) => console.error("bot stopped", error));
    }
  } else {
    console.log("Profitum bot is off until BOT_TOKEN is set");
  }
  app.listen(config.port, "0.0.0.0", () => {
    console.log(`Profitum API on http://127.0.0.1:${config.port}`);
  });
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (entry && entry === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
