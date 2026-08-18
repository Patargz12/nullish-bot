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
