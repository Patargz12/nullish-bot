import { bot } from "../src/bot.js";

// Local test mode: instead of Telegram pushing updates to a public URL,
// this process repeatedly asks Telegram for new messages (long polling).
// No Vercel, no webhook, no deploy required.
//
// WARNING: bot.launch() calls deleteWebhook() first — Telegram allows either
// a webhook or polling, never both. Once the bot is deployed for real,
// running this script UNREGISTERS the production webhook, and the live bot
// goes silent until you re-run `npm run set-webhook`.
if (process.env.WEBHOOK_URL) {
  console.warn(
    "\n⚠️  WEBHOOK_URL is set in .env — starting polling will unregister it.\n" +
      "    Your deployed bot will stop responding until you re-run: npm run set-webhook\n"
  );
}

bot.launch(() => {
  console.log(`Polling as @${bot.botInfo?.username} — message it in Telegram.`);
  console.log("Press Ctrl+C to stop (bot goes silent when this stops).");
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
