import { readConfig } from "./config.js";
import { DOOM_SYSTEM_PROMPT } from "./doom-personality.js";
import { describeUpstreamError } from "./upstream-errors.js";
import { getSharedRateLimiter, clientKey } from "./rate-limit.js";
import { encodeEvent } from "./stream-protocol.js";
import { validateChatPayload } from "./validate.js";

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

function jsonError(status, code, message, extra = {}, headers = {}) {
  return new Response(JSON.stringify({ error: { code, message, ...extra } }), {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  });
}

/** Rejects cross-site browser requests; non-browser clients send no Origin and pass. */
function originAllowed(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * Builds the POST handler for /api/chat.
 * Dependencies are injected so the whole pipeline can be tested without
 * the network: the route file wires in the real Gemini client.
 */
export function createChatHandler({ createClient, getEnv = () => process.env, getLimiter = getSharedRateLimiter }) {
  return async function POST(request) {
    const config = readConfig(getEnv());

    if (!config.apiKey) {
      return jsonError(
        503,
        "not_configured",
        "The server has no Gemini API key. Create one in Google AI Studio, set GEMINI_API_KEY in .env.local (or in your Vercel project settings) and restart the server.",
      );
    }
    if (!config.model) {
      return jsonError(
        503,
        "not_configured",
        "The server has no model configured. Set GEMINI_MODEL (for example gemini-3.8-flash) in .env.local (or in your Vercel project settings) and restart the server.",
      );
    }

    if (!originAllowed(request)) {
      return jsonError(403, "forbidden_origin", "Requests from other sites are not accepted.");
    }

    const verdict = getLimiter().check(clientKey(request.headers), config.rateLimit);
    if (!verdict.ok) {
      return jsonError(
        429,
        "rate_limited",
        `Too many requests. Wait ${verdict.retryAfterSeconds} second${verdict.retryAfterSeconds === 1 ? "" : "s"} and try again.`,
        { retryAfter: verdict.retryAfterSeconds },
        { "Retry-After": String(verdict.retryAfterSeconds) },
      );
    }

    const declaredLength = Number.parseInt(request.headers.get("content-length") || "", 10);
    if (Number.isFinite(declaredLength) && declaredLength > config.limits.maxBodyBytes) {
      return jsonError(413, "payload_too_large", "The request is too large.");
    }

    let raw;
    try {
      raw = await request.text();
    } catch {
      return jsonError(400, "invalid_request", "The request body could not be read.");
    }
    if (raw.length > config.limits.maxBodyBytes) {
      return jsonError(413, "payload_too_large", "The request is too large.");
    }

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return jsonError(400, "invalid_request", "The request body is not valid JSON.");
    }

    const checked = validateChatPayload(body, config.limits);
    if (!checked.ok) return jsonError(checked.status, checked.code, checked.message);

    // Tie the upstream request to both the browser connection and our own cancel().
    const upstreamAbort = new AbortController();
    const onRequestAbort = () => upstreamAbort.abort();
    request.signal?.addEventListener("abort", onRequestAbort);
    const detach = () => request.signal?.removeEventListener("abort", onRequestAbort);

    let upstream;
    try {
      const client = createClient(config);
      upstream = await client.streamReply({
        system: DOOM_SYSTEM_PROMPT,
        messages: checked.messages,
        maxOutputTokens: config.maxOutputTokens,
        signal: upstreamAbort.signal,
      });
    } catch (err) {
      detach();
      const info = describeUpstreamError(err, config, { userAborted: upstreamAbort.signal.aborted });
      if (info.aborted) return new Response(null, { status: 499 });
      console.error("[doom] upstream request failed:", { status: err?.status, code: err?.code, name: err?.name });
      const { http, code, message, ...extra } = info;
      return jsonError(http, code, message, extra);
    }

    const encoder = new TextEncoder();

    const body$ = new ReadableStream({
      async start(controller) {
        let closed = false;
        const send = (event) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(encodeEvent(event)));
          } catch {
            closed = true;
          }
        };

        let terminal = false;
        try {
          for await (const event of upstream) {
            if (closed) break;
            if (event.type === "text") {
              if (typeof event.text === "string" && event.text.length > 0) send({ type: "delta", text: event.text });
            } else if (event.type === "finish") {
              send({ type: "done", reason: event.reason });
              terminal = true;
            } else if (event.type === "blocked") {
              console.error("[doom] gemini blocked the reply:", { reason: event.reason });
              send({
                type: "error",
                code: "content_blocked",
                message: "Gemini's safety filters stopped this reply. Rephrase your message and try again.",
              });
              terminal = true;
            }
            if (terminal) break;
          }
          if (!terminal && !closed) {
            send({ type: "error", code: "upstream_ended", message: "The response ended unexpectedly. Try again." });
          }
        } catch (err) {
          const info = describeUpstreamError(err, config, { userAborted: upstreamAbort.signal.aborted });
          if (!info.aborted && !closed) {
            console.error("[doom] upstream stream error:", { status: err?.status, code: err?.code, name: err?.name });
            send({ type: "error", code: info.code, message: info.message });
          }
        } finally {
          detach();
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              /* already closed by the client */
            }
          }
        }
      },
      cancel() {
        // The browser went away (Stop button, tab closed, network loss).
        upstreamAbort.abort();
        detach();
      },
    });

    return new Response(body$, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  };
}
