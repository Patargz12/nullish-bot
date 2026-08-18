# Nullish Punchline Bot — Build Guide

A Telegram bot that generates AI/prompting-humor punchlines for your t-shirt designs. Tap a button on your phone → get 1 main punchline + 20 alternatives → save the ones you like → on PC, dump all saved ones and clear.

---

## 1. Tech stack (and what you do NOT need)

| Need | Choice | Why |
|---|---|---|
| Language | **Node.js + TypeScript** | Matches your existing stack, type safety |
| Bot framework | **Telegraf** | Cleanest TS-friendly Telegram library |
| AI | **`@google/genai`** SDK + **Gemini Flash** | You already have keys; Flash is fastest for short copy |
| Hosting | **Vercel** (serverless, webhook mode) | Fast cold start (~sub-second), free tier |
| Storage | **Upstash Redis** | See note below |

**You do NOT need Express** — Vercel serverless functions handle the HTTP request directly, so an Express server is dead weight here.

**You do NOT need React** — Telegram *is* your UI. No frontend to build.

### Why an external store (the one trade-off from choosing Vercel)

Serverless functions have no persistent disk — a local JSON file would get wiped between requests. So the "saved list" needs a tiny external store. **Upstash Redis** is the lightest option: it's REST-based (perfect for serverless), has a generous free tier, and needs zero server management. This is the only added dependency the Vercel choice forces on us.

---

## 2. Accounts & keys to get first (all free, ~10 min)

1. **Telegram bot token** — open Telegram, message **@BotFather**, send `/newbot`, follow prompts, copy the token it gives you.
2. **Gemini API key** — you already have this. ✅
3. **Upstash Redis** — sign up at upstash.com (or add it via the Vercel Marketplace), create a free Redis database, copy the **REST URL** and **REST TOKEN**.
4. **Vercel account** — sign up at vercel.com (connect your GitHub).

---

## 3. Project setup (run these before any coding)

```bash
mkdir nullish-punchline-bot && cd nullish-punchline-bot
npm init -y
npm pkg set type="module"

# runtime deps
npm install telegraf @google/genai @upstash/redis

# dev deps
npm install -D typescript tsx @types/node @vercel/node
```

Create `tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "esModuleInterop": true,
    "strict": true,
    "skipLibCheck": true,
    "types": ["node"]
  }
}
```

Create `.env` (never commit this):

```env
BOT_TOKEN=your_telegram_bot_token
GEMINI_API_KEY=your_gemini_key
GEMINI_MODEL=gemini-3.6-flash
UPSTASH_REDIS_REST_URL=your_upstash_url
UPSTASH_REDIS_REST_TOKEN=your_upstash_token
WEBHOOK_URL=
```

> **On the model name:** Gemini renames models often. `gemini-3.6-flash` is the current stable GA Flash. A newer `gemini-3.7-flash` also exists (introductory pricing). There's a `gemini-flash-latest` alias too, but it points at *experimental* models with tighter rate limits — not ideal for production. Best practice: pin a stable model in `GEMINI_MODEL` and just bump the env var when a newer stable Flash ships. No code change needed.

Add scripts to `package.json`:

```json
"scripts": {
  "test:gemini": "tsx --env-file=.env scripts/test-gemini.ts",
  "set-webhook": "tsx --env-file=.env scripts/set-webhook.ts"
}
```

Final folder structure (you'll create these files across the prompts below):

```
nullish-punchline-bot/
├── api/
│   └── webhook.ts        # Vercel entry — Telegram calls this
├── src/
│   ├── bot.ts            # Telegraf bot + all handlers
│   ├── gemini.ts         # Gemini punchline service
│   ├── prompt.ts         # Punchline prompt template
│   └── store.ts          # Upstash Redis helpers
├── scripts/
│   ├── test-gemini.ts    # local test for Prompt 1
│   └── set-webhook.ts    # one-time webhook registration
├── .env
├── tsconfig.json
└── package.json
```

---

## Prompt 1 — Gemini punchline service

Build the AI part in isolation first, so you can confirm it works before touching Telegram.

**`src/prompt.ts`**

```ts
export function buildPunchlinePrompt(theme?: string): string {
  return `You are a merch copywriter for "Nullish", an Etsy print-on-demand brand
selling AI and prompting humor t-shirts.

Generate punchlines for a t-shirt design${theme ? ` around the theme: "${theme}"` : ""}.

Rules:
- Every line must make the AI / prompting niche obvious at a glance
  (use explicit words like prompt, AI, chatbot, model).
- Universally relatable to everyday AI users, NOT developer-only humor.
- Short, punchy, and merch-ready.
- Vary the angle: work life, laziness, dependence on AI, prompting
  struggles, AI taking credit, etc.

Return ONLY valid JSON in exactly this shape, no markdown, no commentary:
{
  "main": "the single strongest punchline",
  "alternatives": ["array of exactly 20 different punchline strings"]
}`;
}
```

**`src/gemini.ts`**

```ts
import { GoogleGenAI } from "@google/genai";
import { buildPunchlinePrompt } from "./prompt.js";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
const MODEL = process.env.GEMINI_MODEL ?? "gemini-3.6-flash";

export interface PunchlineResult {
  main: string;
  alternatives: string[];
}

export async function generatePunchlines(theme?: string): Promise<PunchlineResult> {
  const res = await ai.models.generateContent({
    model: MODEL,
    contents: buildPunchlinePrompt(theme),
    config: { responseMimeType: "application/json" }, // forces clean JSON
  });

  const raw = res.text?.trim() ?? "";
  return JSON.parse(raw) as PunchlineResult;
}
```

**`scripts/test-gemini.ts`**

```ts
import { generatePunchlines } from "../src/gemini.js";

const result = await generatePunchlines("AI taking credit for my work");
console.log("MAIN:", result.main);
console.log("ALTERNATIVES:", result.alternatives.length);
result.alternatives.forEach((a, i) => console.log(`${i + 1}. ${a}`));
```

### ✅ Test 1

```bash
npm run test:gemini
```

You should see one main punchline printed, then a numbered list of 20 alternatives. If you get a JSON parse error, the model returned extra text — re-run once; if it persists, the `responseMimeType` line is what keeps it clean, so confirm it's there.

---

## Prompt 2 — Bot skeleton + Vercel webhook + deploy

Now wire up Telegram and get it live, with just a `/start` reply to prove the pipe works end to end.

**`src/bot.ts`**

```ts
import { Telegraf } from "telegraf";

export const bot = new Telegraf(process.env.BOT_TOKEN!);

bot.start((ctx) =>
  ctx.reply("Nullish punchline bot is live. Tap /generate to start.")
);
```

**`api/webhook.ts`**

```ts
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { bot } from "../src/bot.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(200).send("ok");
  try {
    await bot.handleUpdate(req.body);
  } catch (err) {
    console.error(err);
  }
  res.status(200).send("ok"); // always 200 so Telegram doesn't retry-spam
}
```

**Deploy:**

1. Push the project to a GitHub repo.
2. In Vercel: **New Project → import the repo → Deploy**. (Zero config — Vercel auto-detects `api/*.ts` as functions.)
3. In Vercel **Project → Settings → Environment Variables**, add all the vars from your `.env` (except `WEBHOOK_URL`).
4. Copy your live URL, e.g. `https://nullish-punchline-bot.vercel.app`.

**`scripts/set-webhook.ts`** (registers your Vercel URL with Telegram — run once)

```ts
const token = process.env.BOT_TOKEN!;
const url = process.env.WEBHOOK_URL!; // e.g. https://your-app.vercel.app/api/webhook

const res = await fetch(
  `https://api.telegram.org/bot${token}/setWebhook?url=${url}`
);
console.log(await res.json());
```

Put your deployed webhook URL into `.env`:

```env
WEBHOOK_URL=https://nullish-punchline-bot.vercel.app/api/webhook
```

Then register it:

```bash
npm run set-webhook
```

You should see `{ "ok": true, "result": true, "description": "Webhook was set" }`.

### ✅ Test 2

Open your bot in Telegram and send `/start`. It should reply *"Nullish punchline bot is live…"*. If nothing happens, re-run `npm run set-webhook` and check the Vercel **Logs** tab for errors.

---

## Prompt 3 — `/generate` command with buttons

Wire Gemini into the bot and show the punchlines with a **Select** button under each.

Add to **`src/bot.ts`** (imports at top, handlers below `bot.start`):

```ts
import { Telegraf, Markup } from "telegraf";
import { generatePunchlines } from "./gemini.js";
import { saveBatch } from "./store.js";

// ...bot.start stays as is...

bot.command("generate", async (ctx) => {
  await ctx.reply("Generating punchlines…");

  const { main, alternatives } = await generatePunchlines();
  await saveBatch(ctx.from.id, alternatives);

  const list = alternatives.map((a, i) => `${i + 1}. ${a}`).join("\n");

  // one "Select N" button per alternative, laid out 4 per row
  const buttons = alternatives.map((_, i) =>
    Markup.button.callback(`Select ${i + 1}`, `sel_${i}`)
  );
  const rows = [];
  for (let i = 0; i < buttons.length; i += 4) rows.push(buttons.slice(i, i + 4));

  await ctx.reply(
    `⭐ MAIN\n${main}\n\n📝 ALTERNATIVES\n${list}`,
    Markup.inlineKeyboard(rows)
  );
});
```

You'll create `store.ts` in the next prompt — but define `saveBatch` now so this compiles. Skip ahead to Prompt 4's `store.ts`, then come back and test.

### ✅ Test 3

Send `/generate`. After a couple seconds you should get the main punchline, 20 numbered alternatives, and a grid of **Select 1…20** buttons. Tapping them won't do anything yet — that's Prompt 4.

---

## Prompt 4 — Save selections (Upstash Redis)

**`src/store.ts`**

```ts
import { Redis } from "@upstash/redis";

const redis = Redis.fromEnv(); // reads UPSTASH_REDIS_REST_URL + _TOKEN

const batchKey = (userId: number) => `nullish:batch:${userId}`;
const selectedKey = (userId: number) => `nullish:selected:${userId}`;

// current generated batch (so a Select tap can look up the text by index)
export async function saveBatch(userId: number, alternatives: string[]) {
  await redis.set(batchKey(userId), alternatives, { ex: 3600 }); // expires in 1h
}
export async function getBatch(userId: number): Promise<string[]> {
  return (await redis.get<string[]>(batchKey(userId))) ?? [];
}

// the saved list
export async function addSelected(userId: number, line: string) {
  await redis.rpush(selectedKey(userId), line);
}
export async function getSelected(userId: number): Promise<string[]> {
  return (await redis.lrange<string>(selectedKey(userId), 0, -1)) ?? [];
}
export async function clearSelected(userId: number) {
  await redis.del(selectedKey(userId));
}
```

Add the **Select** handler to **`src/bot.ts`**:

```ts
import { getBatch, addSelected, getSelected } from "./store.js";

bot.action(/^sel_(\d+)$/, async (ctx) => {
  const i = Number(ctx.match[1]);
  const batch = await getBatch(ctx.from!.id);
  const line = batch[i];

  if (!line) return ctx.answerCbQuery("Batch expired — run /generate again");

  await addSelected(ctx.from!.id, line);
  const count = (await getSelected(ctx.from!.id)).length;
  await ctx.answerCbQuery(`Added ✅ (${count} saved)`);
});
```

Commit, push (Vercel auto-redeploys). No need to re-run `set-webhook` — the URL is unchanged.

### ✅ Test 4

Run `/generate`, tap a few **Select** buttons. Each tap should pop a small toast: *"Added ✅ (1 saved)", "(2 saved)"*, etc. If you see *"Batch expired"*, you tapped a button from an old message more than an hour old — just `/generate` again.

---

## Prompt 5 — Show all & clear (your PC step)

Add to **`src/bot.ts`**:

```ts
import { clearSelected } from "./store.js";

bot.command("list", async (ctx) => {
  const selected = await getSelected(ctx.from.id);
  if (!selected.length) return ctx.reply("Nothing saved yet.");
  await ctx.reply(selected.map((s, i) => `${i + 1}. ${s}`).join("\n\n"));
});

bot.command("clear", async (ctx) => {
  await clearSelected(ctx.from.id);
  await ctx.reply("Cleared 🗑");
});
```

Push to deploy.

### ✅ Test 5

1. On your **PC**, open Telegram Desktop/Web (same account — your saves are already synced).
2. Send `/list` → it dumps every punchline you selected on your phone, ready to copy into your image-gen prompt.
3. Send `/clear` → replies *"Cleared 🗑"*. Run `/list` again to confirm it's empty.

---

## Daily flow (all taps, no code)

- **Phone:** `/generate` → tap **Select** on the ones you like.
- Repeat `/generate` as many times as you want; selections stack up.
- **PC:** `/generate`… no — just `/list` → copy → build your t-shirt image.
- `/clear` → fresh slate for the next batch.

---

## Cost recap

- Telegram: free, forever.
- Vercel Hobby: free (note: Hobby tier is technically for non-commercial use — Pro is $20/mo if that ever matters to you).
- Upstash Redis: free tier is far more than enough.
- Gemini Flash: pennies per generation — realistically under $1/month at this volume.

## Speed recap

Expect **~2–5 seconds** per `/generate`. Almost all of that is Gemini writing 21 lines of text, not infrastructure — Vercel's cold start adds well under a second, and nothing after that. Gemini **Flash** (not Pro) is the right pick for keeping it fast.
