/**
 * Pure helpers that translate between this app and the Gemini API.
 *
 * Nothing in here imports the SDK, so everything is unit-tested without the
 * network or an API key (see tests/server.test.js). The thin SDK wrapper lives
 * in lib/gemini.js.
 *
 * The rest of the server only ever sees these normalized stream events:
 *   { type: "text", text }                      a piece of Doom's reply
 *   { type: "finish", reason }                  "complete" | "length" | "incomplete"
 *   { type: "blocked", reason }                 Gemini's safety filters stopped the reply
 */

// Our roles -> Gemini roles. Gemini calls the assistant "model".
const ROLE_MAP = { user: "user", assistant: "model" };

/**
 * Converts validated chat messages ({role, content}) into Gemini `contents`.
 * Consecutive turns with the same role are merged into one, because some
 * Gemini models reject conversations that do not alternate user/model.
 */
export function toGeminiContents(messages) {
  const contents = [];
  for (const m of messages) {
    const role = ROLE_MAP[m.role];
    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts[0].text += `\n\n${m.content}`;
    } else {
      contents.push({ role, parts: [{ text: m.content }] });
    }
  }
  return contents;
}

// finishReason values that mean "a safety/policy filter stopped the reply".
const BLOCKED_FINISH = new Set([
  "SAFETY",
  "RECITATION",
  "BLOCKLIST",
  "PROHIBITED_CONTENT",
  "SPII",
  "LANGUAGE",
  "IMAGE_SAFETY",
  "IMAGE_PROHIBITED_CONTENT",
  "IMAGE_RECITATION",
]);

/**
 * Turns the SDK's chunk stream into normalized events.
 *
 * Gemini reports the finish reason on the final chunk, often alongside the last
 * piece of text, so text is always emitted before the finish event. The stream
 * ends after the first terminal event (`finish` or `blocked`). If the upstream
 * stream ends with neither, nothing terminal is emitted and the caller reports
 * it as an unexpected end rather than a silent truncation.
 */
export async function* normalizeGeminiStream(stream) {
  for await (const chunk of stream) {
    // The whole prompt was refused: no candidates, just promptFeedback.
    const blockReason = chunk?.promptFeedback?.blockReason;
    if (blockReason && blockReason !== "BLOCK_REASON_UNSPECIFIED") {
      yield { type: "blocked", reason: String(blockReason) };
      return;
    }

    const candidate = chunk?.candidates?.[0];
    const parts = candidate?.content?.parts;
    if (Array.isArray(parts)) {
      for (const part of parts) {
        // Skip "thought" summaries (only present if thinking output is enabled)
        // and non-text parts; only Doom's actual words are streamed to the UI.
        if (typeof part?.text === "string" && part.text.length > 0 && !part.thought) {
          yield { type: "text", text: part.text };
        }
      }
    }

    const finish = candidate?.finishReason;
    if (finish && finish !== "FINISH_REASON_UNSPECIFIED") {
      if (finish === "STOP") yield { type: "finish", reason: "complete" };
      else if (finish === "MAX_TOKENS") yield { type: "finish", reason: "length" };
      else if (BLOCKED_FINISH.has(finish)) yield { type: "blocked", reason: String(finish) };
      else yield { type: "finish", reason: "incomplete" };
      return;
    }
  }
}
