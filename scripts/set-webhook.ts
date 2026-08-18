const token = process.env.BOT_TOKEN;
const url = process.env.WEBHOOK_URL;

if (!token || token.startsWith("your_")) {
  throw new Error("BOT_TOKEN is missing or still the placeholder — get one from @BotFather");
}
if (!url) {
  throw new Error("WEBHOOK_URL is empty — deploy to Vercel first, then set it in .env");
}
if (!url.startsWith("https://")) {
  throw new Error(`WEBHOOK_URL must be https — got: ${url}`);
}
if (!url.endsWith("/api/webhook")) {
  console.warn(`Heads up: WEBHOOK_URL usually ends in /api/webhook — got: ${url}`);
}

const res = await fetch(
  `https://api.telegram.org/bot${token}/setWebhook?url=${encodeURIComponent(url)}`
);
const body = await res.json();
console.log(body);

if (!(body as { ok?: boolean }).ok) process.exit(1);

export {}; // makes this a module so top-level await typechecks
