import { createLineParser } from "./stream-protocol.js";

export class ChatError extends Error {
  constructor(code, message, { status, detail, retryAfter } = {}) {
    super(message);
    this.name = "ChatError";
    this.code = code;
    this.status = status;
    this.detail = detail;
    this.retryAfter = retryAfter;
  }
}

function isAbort(err) {
  return err?.name === "AbortError";
}

/**
 * Sends the conversation to /api/chat and reads Doom's reply as it streams.
 * `onDelta(text)` is called for every real chunk received from the server.
 * Resolves with `{ reason }` ("complete" | "length" | "incomplete") or throws:
 *   - the original AbortError if `signal` was aborted (Stop button),
 *   - a ChatError for every other failure, with a message fit for the UI.
 */
export async function streamChat({ messages, signal, onDelta, fetchImpl, endpoint = "/api/chat" }) {
  const doFetch = fetchImpl || ((...args) => fetch(...args));

  let res;
  try {
    res = await doFetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages }),
      signal,
    });
  } catch (err) {
    if (isAbort(err)) throw err;
    throw new ChatError("network", "Could not reach the server. Check your connection and try again.");
  }

  if (!res.ok) {
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      /* non-JSON error body (e.g. a platform error page) */
    }
    const e = payload?.error;
    const retryAfter = Number.parseInt(res.headers.get("Retry-After") || "", 10) || e?.retryAfter || undefined;
    throw new ChatError(e?.code || `http_${res.status}`, e?.message || `The server responded with status ${res.status}.`, {
      status: res.status,
      detail: e?.detail,
      retryAfter,
    });
  }

  if (!res.body) throw new ChatError("no_stream", "The server did not return a stream.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let reason = null;
  let failure = null;

  const parser = createLineParser((event) => {
    if (event.type === "delta" && typeof event.text === "string") onDelta(event.text);
    else if (event.type === "done") reason = event.reason || "complete";
    else if (event.type === "error") failure = event;
  });

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
      if (failure) {
        reader.cancel().catch(() => {});
        break;
      }
    }
    parser.push(decoder.decode());
    parser.flush();
  } catch (err) {
    if (isAbort(err)) throw err;
    throw new ChatError("network", "The connection was interrupted while Doom was speaking.");
  }

  if (failure) throw new ChatError(failure.code || "stream_error", failure.message || "The transmission failed.");
  if (!reason) throw new ChatError("interrupted", "The transmission ended before it was complete.");
  return { reason };
}
