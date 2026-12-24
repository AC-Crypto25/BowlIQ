// Prints the model codes your key can use. Run before setting GEMINI_MODEL:
//   GEMINI_API_KEY=... node scripts/list-models.mjs
import { GoogleGenAI } from "@google/genai";

if (!process.env.GEMINI_API_KEY) {
  console.error("Set GEMINI_API_KEY first.");
  process.exit(1);
}
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
for await (const model of await ai.models.list()) {
  if (model.supportedActions?.includes("generateContent")) console.log(model.name?.replace(/^models\//, ""));
}
