/**
 * Request validation for POST /api/chat.
 * Pure functions: no I/O, so they are easy to test.
 */

const ROLES = new Set(["user", "assistant"]);

function fail(code, message, status = 400) {
  return { ok: false, status, code, message };
}

// Strip NULs and other control characters that have no business in chat text.
// Tabs, newlines and carriage returns are kept.
function clean(text) {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

export function validateChatPayload(body, limits) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return fail("invalid_request", "The request body must be a JSON object.");
  }
  const { messages } = body;
  if (!Array.isArray(messages) || messages.length === 0) {
    return fail("invalid_request", "The request must include a non-empty messages array.");
  }
  if (messages.length > limits.maxMessagesAccepted) {
    return fail("too_many_messages", "This conversation is too long to process. Start a new conversation.", 413);
  }

  const out = [];
  let total = 0;

  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    if (m === null || typeof m !== "object") {
      return fail("invalid_request", `Message ${i + 1} is not an object.`);
    }
    if (!ROLES.has(m.role)) {
      return fail("invalid_request", `Message ${i + 1} has an invalid role.`);
    }
    if (typeof m.content !== "string") {
      return fail("invalid_request", `Message ${i + 1} must have text content.`);
    }
    const content = clean(m.content);
    if (content.trim().length === 0) {
      return fail("invalid_request", `Message ${i + 1} is empty.`);
    }
    const cap = m.role === "user" ? limits.maxUserChars : limits.maxAssistantChars;
    if (content.length > cap) {
      return fail(
        "message_too_long",
        m.role === "user"
          ? `Your message is too long. The limit is ${limits.maxUserChars.toLocaleString("en-US")} characters.`
          : "A previous reply in this conversation is too long to process. Start a new conversation.",
        413,
      );
    }
    total += content.length;
    out.push({ role: m.role, content });
  }

  if (out[out.length - 1].role !== "user") {
    return fail("invalid_request", "The final message must come from the user.");
  }

  // Keep only the most recent turns. Older context beyond the limit is dropped
  // rather than rejected, so long conversations keep working.
  let trimmed = out.length > limits.maxHistory ? out.slice(out.length - limits.maxHistory) : out;
  while (trimmed.length > 1 && trimmed[0].role !== "user") trimmed = trimmed.slice(1);

  total = trimmed.reduce((sum, m) => sum + m.content.length, 0);
  if (total > limits.maxTotalChars) {
    return fail("conversation_too_large", "This conversation has grown too large. Start a new conversation.", 413);
  }

  return { ok: true, messages: trimmed };
}
