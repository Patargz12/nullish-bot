export const PUNCHLINE_COUNT = 20;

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
- All ${PUNCHLINE_COUNT} lines carry equal weight — do not rank them or treat
  one as the headline. Every line should be strong enough to print on its own.

Return ONLY valid JSON in exactly this shape, no markdown, no commentary:
{
  "punchlines": ["array of exactly ${PUNCHLINE_COUNT} different punchline strings"]
}`;
}
