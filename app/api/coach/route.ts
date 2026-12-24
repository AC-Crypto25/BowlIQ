import { GoogleGenAI } from "@google/genai";
import { coachConfig, type CoachConfig } from "@/lib/coach/config";
import { handleCoach, type ModelRequest } from "@/lib/coach/handler";
import { type Limiter, memoryLimiter, upstashLimiter } from "@/lib/coach/limits";

export const maxDuration = 30;

let limiter: Limiter | null = null;

async function generate(request: ModelRequest, config: CoachConfig): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: config.apiKey });
  const response = await ai.models.generateContent({
    model: config.model,
    contents: [
      {
        role: "user",
        parts: [{ text: request.text }, ...request.images.map((inlineData) => ({ inlineData }))],
      },
    ],
    config: {
      systemInstruction: request.system,
      responseMimeType: "application/json",
      responseJsonSchema: request.schema,
      abortSignal: request.signal,
    },
  });
  return response.text ?? "";
}

export async function POST(request: Request) {
  const config = coachConfig(process.env);
  limiter ??= config?.upstash
    ? upstashLimiter(config.upstash.url, config.upstash.token, config.upstash.salt)
    : memoryLimiter();
  return handleCoach(request, { config, limiter, generate });
}
