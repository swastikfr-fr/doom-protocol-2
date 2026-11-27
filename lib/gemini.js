import { GoogleGenAI } from "@google/genai";
import { toGeminiContents, normalizeGeminiStream } from "./gemini-stream.js";

/**
 * Creates a Gemini client (Google AI Studio API key) behind one small method.
 * Server-only: the key comes from the environment and this module is imported
 * only by the API route.
 *
 * This uses the stateless `generateContentStream` call: every request carries
 * the conversation so far and nothing is stored server-side by this app, which
 * matches the README's promise that chats live only in the browser.
 *
 * @returns {{ streamReply(args: {system: string, messages: {role: string, content: string}[],
 *   maxOutputTokens: number, signal?: AbortSignal}): Promise<AsyncIterable<object>> }}
 */
export function createGeminiClient(config) {
  const ai = new GoogleGenAI({
    apiKey: config.apiKey,
    httpOptions: { timeout: 60_000 },
  });

  return {
    async streamReply({ system, messages, maxOutputTokens, signal }) {
      const stream = await ai.models.generateContentStream({
        model: config.model,
        contents: toGeminiContents(messages),
        config: {
          systemInstruction: system,
          maxOutputTokens,
          abortSignal: signal,
        },
      });
      return normalizeGeminiStream(stream);
    },
  };
}
