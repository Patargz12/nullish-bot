import { Telegraf, Markup } from "telegraf";
import { generatePunchlines } from "./gemini.js";
import {
  saveBatch,
  getBatch,
  addSelected,
  getSelected,
  clearSelected,
} from "./store.js";

export const bot = new Telegraf(process.env.BOT_TOKEN!);

// Telegram rejects any message over 4096 chars; stay clear of the edge.
const MAX_MESSAGE = 3800;

function chunkText(text: string, limit = MAX_MESSAGE): string[] {
  if (text.length <= limit) return [text];

  const chunks: string[] = [];
  let current = "";
  for (const line of text.split("\n")) {
    if (current && current.length + line.length + 1 > limit) {
      chunks.push(current);
      current = "";
    }
    current += (current ? "\n" : "") + line;
  }
  if (current) chunks.push(current);
  return chunks;
}

bot.start((ctx) =>
  ctx.reply("Nullish punchline bot is live. Tap /generate to start.")
);

bot.command("generate", async (ctx) => {
  await ctx.reply("Generating punchlines…");

  let punchlines: string[];
  try {
    punchlines = await generatePunchlines();
  } catch (err) {
    console.error("generate failed:", err);
    await ctx.reply("Generation failed — try /generate again in a moment.");
    return;
  }

  await saveBatch(ctx.from.id, punchlines);

  const list = punchlines.map((p, i) => `${i + 1}. ${p}`).join("\n");

  // one "Select N" button per punchline, laid out 4 per row — button numbers
  // come from the same array as the list, so they always line up
  const buttons = punchlines.map((_, i) =>
    Markup.button.callback(`Select ${i + 1}`, `sel_${i}`)
  );
  const rows: (typeof buttons)[] = [];
  for (let i = 0; i < buttons.length; i += 4) rows.push(buttons.slice(i, i + 4));

  // Send as one message where it fits, otherwise split — the keyboard rides
  // on the final chunk so the buttons sit directly under the full list.
  const parts = chunkText(list);
  for (let i = 0; i < parts.length; i++) {
    const isLast = i === parts.length - 1;
    await ctx.reply(parts[i]!, isLast ? Markup.inlineKeyboard(rows) : undefined);
  }
});

bot.action(/^sel_(\d+)$/, async (ctx) => {
  const i = Number(ctx.match[1]);
  const batch = await getBatch(ctx.from!.id);
  const line = batch[i];

  if (!line) return ctx.answerCbQuery("Batch expired — run /generate again");

  await addSelected(ctx.from!.id, line);
  const count = (await getSelected(ctx.from!.id)).length;
  await ctx.answerCbQuery(`Added ✅ (${count} saved)`);
});

bot.command("list", async (ctx) => {
  const selected = await getSelected(ctx.from.id);
  if (!selected.length) return ctx.reply("Nothing saved yet.");

  // Saved picks never expire and stack up across batches, so this dump is the
  // one message most likely to blow past Telegram's 4096-char cap.
  const text = selected.map((s, i) => `${i + 1}. ${s}`).join("\n\n");
  for (const part of chunkText(text)) await ctx.reply(part);
});

bot.command("clear", async (ctx) => {
  await clearSelected(ctx.from.id);
  await ctx.reply("Cleared 🗑");
});
