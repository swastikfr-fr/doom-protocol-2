/**
 * Turns whatever the Gemini SDK throws into a safe, specific message for the UI.
 *
 * Raw upstream messages are never forwarded wholesale. Only a short, redacted
 * `detail` is included for 400/404, which carry actionable text such as an
 * unsupported parameter or a wrong model name.
 *
 * How Gemini differs from what you might expect (see Google's "API errors" page):
 *  - A bad API key is HTTP 400 (status INVALID_ARGUMENT, reason API_KEY_INVALID),
 *    NOT 401, so the message text has to be inspected.
 *  - 400 FAILED_PRECONDITION means the free tier is unavailable for the project
 *    or country until billing is enabled in Google AI Studio.
 *  - 402 means the prepaid credit balance is empty.
 *  - 429 RESOURCE_EXHAUSTED covers both per-minute rate limits and daily quota.
 * The SDK throws `ApiError` with a numeric `status`; its message usually embeds
 * the JSON error body, which is why the matching below is text-based.
 */

const KEY_PATTERN = /AIza[0-9A-Za-z_-]{20,}/g;

function typeName(err) {
  const n = err?.name;
  if (n && n !== "Error") return n;
  return err?.constructor?.name || "Error";
}

function rawMessage(err) {
  return typeof err?.message === "string" ? err.message : "";
}

/** The SDK embeds the JSON error body in its message; pull out the human part if present. */
function innerMessage(err) {
  const raw = rawMessage(err);
  const start = raw.indexOf("{");
  if (start >= 0) {
    try {
      const inner = JSON.parse(raw.slice(start))?.error?.message;
      if (typeof inner === "string" && inner) return inner;
    } catch {
      /* not JSON, use the raw text */
    }
  }
  return raw;
}

function statusOf(err) {
  if (Number.isInteger(err?.status)) return err.status;
  if (Number.isInteger(err?.code)) return err.code;
  return undefined;
}

function trimDetail(err, config) {
  let text = innerMessage(err).replace(/\s+/g, " ").replace(KEY_PATTERN, "[redacted]");
  if (config?.apiKey) text = text.split(config.apiKey).join("[redacted]");
  return text.slice(0, 240) || undefined;
}

/**
 * @param {unknown} err
 * @param {{model?: string, apiKey?: string}} config
 * @param {{userAborted?: boolean}} [opts] userAborted: our own AbortController fired
 *   (Stop button, closed tab), so whatever the SDK threw is a consequence of that.
 */
export function describeUpstreamError(err, config, { userAborted = false } = {}) {
  if (userAborted) return { aborted: true };

  const status = statusOf(err);
  const name = typeName(err);
  const text = rawMessage(err);

  // An abort we did not cause is the SDK's own request timeout.
  if (
    status === 504 ||
    name === "AbortError" ||
    name === "TimeoutError" ||
    (status === undefined && /timed? ?out|deadline exceeded|operation was aborted/i.test(text))
  ) {
    return { http: 504, code: "upstream_timeout", message: "Gemini took too long to respond. Try again in a moment." };
  }
  if (status === undefined && (err?.cause || /fetch failed|network|econn|enotfound|eai_again|socket/i.test(text))) {
    return { http: 502, code: "upstream_network", message: "The server could not reach Gemini. Try again in a moment." };
  }

  // Bad key: HTTP 400 + API_KEY_INVALID (or a plain 401 in other configurations).
  if (status === 401 || (status === 400 && /api key not valid|api_key_invalid|api key expired|api_key_expired/i.test(text))) {
    return {
      http: 502,
      code: "upstream_auth",
      message: "Gemini rejected the server's API key. Check GEMINI_API_KEY in your environment settings (create or copy a key in Google AI Studio).",
    };
  }
  if (status === 400 && /failed_precondition|free tier is not available|enable billing/i.test(text)) {
    return {
      http: 502,
      code: "upstream_billing",
      message: "Gemini says the free tier is not available for this project or region. Enable billing for the project in Google AI Studio.",
    };
  }
  if (status === 402) {
    return {
      http: 502,
      code: "upstream_quota",
      message: "The prepaid credit balance behind this Gemini key is empty. Add credits in Google AI Studio billing.",
    };
  }
  if (status === 403) {
    return {
      http: 502,
      code: "upstream_forbidden",
      message:
        "Gemini denied this API key access (wrong or leaked key, restricted project, or a billing issue). Check GEMINI_API_KEY and your project in Google AI Studio.",
    };
  }
  if (status === 404) {
    return {
      http: 502,
      code: "model_not_found",
      message: `The model "${config?.model}" was not found for this API key. Check GEMINI_MODEL against the model list in Google AI Studio.`,
      detail: trimDetail(err, config),
    };
  }
  if (status === 429) {
    // Gemini uses 429 for both limits. Daily-quota violations name "PerDay" in the body.
    if (/perday|per day|daily/i.test(text)) {
      return {
        http: 502,
        code: "upstream_quota",
        message: "The daily Gemini quota for this API key is used up. It resets daily, or you can raise limits by enabling billing in Google AI Studio.",
      };
    }
    return {
      http: 429,
      code: "upstream_rate_limit",
      message: "Gemini is rate-limiting this API key. Wait a minute and try again. Your current limits are shown in Google AI Studio.",
    };
  }
  if (status === 400 || status === 422) {
    return {
      http: 502,
      code: "upstream_bad_request",
      message: "Gemini rejected the request. This usually means GEMINI_MODEL or GEMINI_MAX_OUTPUT_TOKENS is set to something that model does not support.",
      detail: trimDetail(err, config),
    };
  }
  if (status === 499) {
    return { http: 502, code: "upstream_cancelled", message: "Gemini cancelled the request. Try again." };
  }
  if (status !== undefined && status >= 500) {
    return { http: 502, code: "upstream_unavailable", message: "Gemini is temporarily unavailable or overloaded. Try again shortly." };
  }
  return { http: 500, code: "internal_error", message: "Something failed on the server. Try again." };
}
