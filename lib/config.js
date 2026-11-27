/**
 * Server configuration, read from environment variables at request time.
 * Reading per request (rather than at import) keeps tests simple and means a
 * restarted dev server always picks up changes to .env.local.
 */

function intFromEnv(value, fallback, { min, max }) {
  const n = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function readConfig(env) {
  return {
    apiKey: (env.GEMINI_API_KEY || "").trim(),
    model: (env.GEMINI_MODEL || "").trim(),
    // Gemini "thinking" models spend part of this budget on hidden reasoning, so the default is generous.
    maxOutputTokens: intFromEnv(env.GEMINI_MAX_OUTPUT_TOKENS, 2048, { min: 64, max: 8192 }),
    rateLimit: {
      max: intFromEnv(env.RATE_LIMIT_REQUESTS, 15, { min: 1, max: 1000 }),
      windowSeconds: intFromEnv(env.RATE_LIMIT_WINDOW_SECONDS, 60, { min: 1, max: 3600 }),
    },
    limits: {
      maxUserChars: intFromEnv(env.MAX_MESSAGE_CHARS, 4000, { min: 100, max: 32000 }),
      maxHistory: intFromEnv(env.MAX_HISTORY_MESSAGES, 30, { min: 2, max: 200 }),
      // Assistant turns come back from the client, so they are bounded generously
      // but still bounded: a reply can legitimately be long.
      maxAssistantChars: 40000,
      maxTotalChars: 120000,
      maxMessagesAccepted: 400,
      maxBodyBytes: 600000,
    },
  };
}
