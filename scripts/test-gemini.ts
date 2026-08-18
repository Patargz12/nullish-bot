import { generatePunchlines } from "../src/gemini.js";

const punchlines = await generatePunchlines("AI taking credit for my work");
console.log(`PUNCHLINES: ${punchlines.length}`);
punchlines.forEach((p, i) => console.log(`${i + 1}. ${p}`));
