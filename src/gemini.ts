import { GoogleGenAI } from "@google/genai";
import { buildPunchlinePrompt, PUNCHLINE_COUNT } from "./prompt.js";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
const MODEL = process.env.GEMINI_MODEL ?? "gemini-3.6-flash";

const MAX_ATTEMPTS = 4;
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Returns up to PUNCHLINE_COUNT punchlines, all of equal standing. */
export async function generatePunchlines(theme?: string): Promise<string[]> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await ai.models.generateContent({
        model: MODEL,
        contents: buildPunchlinePrompt(theme),
        config: { responseMimeType: "application/json" }, // forces clean JSON
      });

      const raw = res.text?.trim() ?? "";
      if (!raw) throw new Error("Gemini returned an empty response");

      let parsed: { punchlines?: unknown };
      try {
        parsed = JSON.parse(raw) as { punchlines?: unknown };
      } catch {
        throw new Error(`Gemini returned non-JSON: ${raw.slice(0, 120)}`);
      }

      if (!Array.isArray(parsed.punchlines)) {
        throw new Error("Gemini response missing a 'punchlines' array");
      }

      const punchlines = parsed.punchlines
        .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
        .map((p) => p.trim())
        .slice(0, PUNCHLINE_COUNT); // guard against an over-eager model

      if (!punchlines.length) {
        throw new Error("Gemini returned no usable punchlines");
      }

      return punchlines;
    } catch (err: unknown) {
      lastError = err;

      const status = (err as { status?: number })?.status;
      const isLast = attempt === MAX_ATTEMPTS;
      if (!status || !RETRYABLE.has(status) || isLast) throw err;

      const backoff = 500 * 2 ** (attempt - 1); // 500ms, 1s, 2s
      console.warn(`Gemini ${status} — retrying in ${backoff}ms (attempt ${attempt}/${MAX_ATTEMPTS})`);
      await sleep(backoff);
    }
  }

  throw lastError;
}
