/**
 * Conversation state and browser-session persistence.
 *
 * Conversations live in sessionStorage: they survive a page reload within the
 * browser session, and disappear when the tab/session ends. There is no
 * server-side storage and no memory across sessions, by design.
 * To keep them across sessions instead, change `getStorage()` to return
 * window.localStorage.
 */

export const STORAGE_KEY = "doom-protocol.conversations.v1";
export const DEFAULT_TITLE = "New conversation";

export function makeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function newConversation(now = Date.now()) {
  return { id: makeId(), title: DEFAULT_TITLE, createdAt: now, updatedAt: now, messages: [] };
}

export function titleFrom(text) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= 42) return flat || DEFAULT_TITLE;
  return `${flat.slice(0, 40).trimEnd()}…`;
}

function getStorage() {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null; // storage can throw when blocked by browser settings
  }
}

export function loadState() {
  const storage = getStorage();
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.conversations) && parsed.conversations.length > 0) {
        const conversations = parsed.conversations.map(sanitizeConversation).filter(Boolean);
        if (conversations.length > 0) {
          const activeId = conversations.some((c) => c.id === parsed.activeId) ? parsed.activeId : conversations[0].id;
          return { conversations, activeId };
        }
      }
    }
  } catch {
    /* corrupt or unavailable storage: start fresh */
  }
  const first = newConversation();
  return { conversations: [first], activeId: first.id };
}

function sanitizeConversation(c) {
  if (!c || typeof c.id !== "string" || !Array.isArray(c.messages)) return null;
  const messages = c.messages
    .filter((m) => m && typeof m.id === "string" && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => {
      // A reply that was mid-stream when the page unloaded can never finish.
      if (m.role === "assistant" && m.status === "streaming") {
        return m.content.trim()
          ? { ...m, status: "stopped" }
          : { ...m, status: "error", error: { code: "interrupted", message: "The page was reloaded while Doom was speaking." } };
      }
      return m;
    });
  return {
    id: c.id,
    title: typeof c.title === "string" && c.title ? c.title : DEFAULT_TITLE,
    createdAt: Number(c.createdAt) || Date.now(),
    updatedAt: Number(c.updatedAt) || Date.now(),
    messages,
  };
}

export function saveState(state) {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* quota exceeded or blocked: the in-memory state still works */
  }
}

function mapConversation(state, id, fn) {
  return { ...state, conversations: state.conversations.map((c) => (c.id === id ? fn(c) : c)) };
}

function mapMessage(conv, msgId, fn) {
  return { ...conv, messages: conv.messages.map((m) => (m.id === msgId ? fn(m) : m)) };
}

export function reducer(state, action) {
  switch (action.type) {
    case "create": {
      const active = state.conversations.find((c) => c.id === state.activeId);
      // Never stack up empty conversations.
      if (active && active.messages.length === 0) return state;
      const conv = newConversation(action.now);
      return { conversations: [conv, ...state.conversations], activeId: conv.id };
    }
    case "select":
      return state.conversations.some((c) => c.id === action.id) ? { ...state, activeId: action.id } : state;
    case "delete": {
      const remaining = state.conversations.filter((c) => c.id !== action.id);
      if (remaining.length === 0) {
        const fresh = newConversation(action.now);
        return { conversations: [fresh], activeId: fresh.id };
      }
      const activeId = state.activeId === action.id ? remaining[0].id : state.activeId;
      return { conversations: remaining, activeId };
    }
    case "clear":
      return mapConversation(state, action.id, (c) => ({ ...c, title: DEFAULT_TITLE, messages: [], updatedAt: action.now }));
    case "send": {
      // Adds the user's message and an empty assistant message that will stream in.
      return mapConversation(state, action.convId, (c) => ({
        ...c,
        title: c.messages.length === 0 ? titleFrom(action.userMessage.content) : c.title,
        updatedAt: action.now,
        messages: [...c.messages, action.userMessage, action.assistantMessage],
      }));
    }
    case "restart": {
      // Retry: swap the failed/finished assistant message for a fresh streaming one.
      return mapConversation(state, action.convId, (c) => ({
        ...c,
        updatedAt: action.now,
        messages: c.messages.map((m) => (m.id === action.oldId ? action.assistantMessage : m)),
      }));
    }
    case "delta":
      return mapConversation(state, action.convId, (c) =>
        mapMessage(c, action.msgId, (m) => ({ ...m, content: m.content + action.text })),
      );
    case "finish":
      return mapConversation(state, action.convId, (c) => ({
        ...mapMessage(c, action.msgId, (m) => {
          const { error: _drop, ...rest } = m;
          const { truncated: _t, ...clean } = rest;
          return {
            ...clean,
            status: action.status,
            ...(action.error ? { error: action.error } : {}),
            ...(action.truncated ? { truncated: true } : {}),
          };
        }),
        updatedAt: action.now,
      }));
    default:
      return state;
  }
}

/** The messages that should be sent to the model for a given conversation. */
export function toApiMessages(messages) {
  return messages
    .filter((m) => m.content.trim().length > 0)
    .filter((m) => m.role === "user" || m.status === "done" || m.status === "stopped")
    .map((m) => ({ role: m.role, content: m.content }));
}
