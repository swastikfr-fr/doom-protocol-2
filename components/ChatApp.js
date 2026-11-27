"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import styles from "./Chat.module.css";
import AudioControls from "./AudioControls";
import ChatMessage from "./ChatMessage";
import Composer from "./Composer";
import ConfirmDialog from "./ConfirmDialog";
import Sidebar from "./Sidebar";
import { IconArrowDown, IconClear, IconClose, IconMenu, IconPlus } from "./Icons";
import { audio } from "@/lib/audio-engine";
import { ChatError, streamChat } from "@/lib/chat-client";
import { DEFAULT_TITLE, loadState, makeId, reducer, saveState, toApiMessages } from "@/lib/conversations";

function useMediaQuery(query) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export default function ChatApp({ onReplayIntro }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);
  const [streaming, setStreaming] = useState(null); // { convId, msgId, receiving }
  const [confirm, setConfirm] = useState(null); // { kind: 'clear'|'delete', id }
  const [drawer, setDrawer] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [announce, setAnnounce] = useState("");
  const isMobile = useMediaQuery("(max-width: 899px)");

  const abortRef = useRef(null);
  const stickRef = useRef(true);
  const logRef = useRef(null);
  const composerRef = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const active = useMemo(
    () => state.conversations.find((c) => c.id === state.activeId) || state.conversations[0],
    [state.conversations, state.activeId],
  );

  // ───────── persistence (browser session only) ─────────
  useEffect(() => {
    const id = window.setTimeout(() => saveState(state), 250);
    return () => window.clearTimeout(id);
  }, [state]);

  useEffect(() => {
    const flush = () => saveState(stateRef.current);
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  // ───────── audio ─────────
  useEffect(() => {
    audio.hydrate();
    audio.unlock();
    // If the chat opens on a reload (no gesture yet), start audio on first interaction.
    const unlock = () => audio.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      audio.stopAll();
    };
  }, []);

  // Stop any in-flight request if the chat unmounts (e.g. replaying the intro).
  useEffect(() => () => abortRef.current?.abort(), []);

  // ───────── scrolling ─────────
  const scrollToBottom = useCallback((smooth = false) => {
    const el = logRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  const onScroll = useCallback(() => {
    const el = logRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
    stickRef.current = near;
    setAtBottom(near);
  }, []);

  useEffect(() => {
    if (stickRef.current) scrollToBottom();
  }, [active?.messages, scrollToBottom]);

  useEffect(() => {
    stickRef.current = true;
    setAtBottom(true);
    scrollToBottom();
  }, [state.activeId, scrollToBottom]);

  // ───────── streaming ─────────
  const runStream = useCallback(async (convId, msgId, history) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming({ convId, msgId, receiving: false });
    setAnnounce("Doom is considering your message.");

    let first = true;
    let pending = "";
    let frame = 0;
    const flush = () => {
      frame = 0;
      if (pending) {
        const text = pending;
        pending = "";
        dispatch({ type: "delta", convId, msgId, text });
      }
    };
    const settle = () => {
      if (frame) cancelAnimationFrame(frame);
      flush();
    };

    try {
      const { reason } = await streamChat({
        messages: history,
        signal: controller.signal,
        onDelta: (text) => {
          if (first) {
            first = false;
            setStreaming((s) => (s ? { ...s, receiving: true } : s));
            audio.sfx("receive");
          }
          pending += text;
          if (!frame) frame = requestAnimationFrame(flush);
        },
      });
      settle();
      if (first) {
        // The stream finished without a single word, almost always a token limit used up by reasoning.
        throw new ChatError(
          reason === "length" ? "empty_length" : "empty_reply",
          reason === "length"
            ? "The reply limit was reached before Doom could speak. Raise GEMINI_MAX_OUTPUT_TOKENS (Gemini thinking models spend part of it on hidden reasoning, so 2000 or more is safest) and try again."
            : "Doom returned no words. Try again.",
        );
      }
      dispatch({ type: "finish", convId, msgId, status: "done", truncated: reason !== "complete", now: Date.now() });
      setAnnounce("Doom has finished responding.");
      audio.sfx("done");
    } catch (err) {
      settle();
      if (err?.name === "AbortError") {
        dispatch({ type: "finish", convId, msgId, status: "stopped", now: Date.now() });
        setAnnounce("Generation stopped.");
      } else {
        const e =
          err instanceof ChatError
            ? { code: err.code, message: err.message, detail: err.detail }
            : { code: "unknown", message: "An unexpected error interrupted the reply." };
        dispatch({ type: "finish", convId, msgId, status: "error", error: e, now: Date.now() });
        setAnnounce(`The reply failed. ${e.message}`);
        audio.sfx("error");
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setStreaming(null);
    }
  }, []);

  const send = useCallback(
    (text) => {
      if (abortRef.current || !active) return;
      const now = Date.now();
      const userMessage = { id: makeId(), role: "user", content: text, createdAt: now };
      const assistantMessage = { id: makeId(), role: "assistant", content: "", status: "streaming", createdAt: now };
      const history = [...toApiMessages(active.messages), { role: "user", content: text }];
      stickRef.current = true;
      dispatch({ type: "send", convId: active.id, userMessage, assistantMessage, now });
      audio.unlock();
      audio.sfx("send");
      runStream(active.id, assistantMessage.id, history);
    },
    [active, runStream],
  );

  const retry = useCallback(
    (assistantId) => {
      if (abortRef.current || !active) return;
      const index = active.messages.findIndex((m) => m.id === assistantId);
      if (index < 1 || index !== active.messages.length - 1) return; // only the latest reply can be retried
      const history = toApiMessages(active.messages.slice(0, index));
      if (history.length === 0 || history[history.length - 1].role !== "user") return;
      const now = Date.now();
      const assistantMessage = { id: makeId(), role: "assistant", content: "", status: "streaming", createdAt: now };
      stickRef.current = true;
      dispatch({ type: "restart", convId: active.id, oldId: assistantId, assistantMessage, now });
      audio.unlock();
      audio.sfx("click");
      runStream(active.id, assistantMessage.id, history);
    },
    [active, runStream],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  // ───────── conversation management ─────────
  const newConversation = useCallback(() => {
    audio.sfx("click");
    dispatch({ type: "create", now: Date.now() });
    setDrawer(false);
    window.setTimeout(() => composerRef.current?.focus(), 50);
  }, []);

  const selectConversation = useCallback((id) => {
    audio.sfx("click");
    dispatch({ type: "select", id });
    setDrawer(false);
  }, []);

  const confirmAction = useCallback(() => {
    if (!confirm) return;
    if (streaming && streaming.convId === confirm.id) abortRef.current?.abort();
    if (confirm.kind === "clear") dispatch({ type: "clear", id: confirm.id, now: Date.now() });
    else dispatch({ type: "delete", id: confirm.id, now: Date.now() });
    setConfirm(null);
    window.setTimeout(() => composerRef.current?.focus(), 50);
  }, [confirm, streaming]);

  // Close the drawer with Escape on mobile.
  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  // ───────── derived UI state ─────────
  const streamingHere = !!streaming && streaming.convId === active?.id;
  const streamingElsewhere = !!streaming && streaming.convId !== active?.id;
  const blockedReason = streamingElsewhere
    ? `Doom is still answering in “${state.conversations.find((c) => c.id === streaming.convId)?.title || "another conversation"}”.`
    : "";

  let presence = "idle";
  if (streaming) presence = streaming.receiving ? "speaking" : "considering";
  else {
    const last = active?.messages[active.messages.length - 1];
    if (last?.role === "assistant" && last.status === "error") presence = "error";
  }

  const messages = active?.messages || [];
  const lastIndex = messages.length - 1;
  const confirmConv = confirm && state.conversations.find((c) => c.id === confirm.id);

  return (
    <div className={styles.app}>
      <Sidebar
        conversations={state.conversations}
        activeId={state.activeId}
        presence={presence}
        open={drawer}
        inert={isMobile && !drawer}
        onNew={newConversation}
        onSelect={selectConversation}
        onDelete={(id) => setConfirm({ kind: "delete", id })}
        onReplay={onReplayIntro}
      />
      {drawer && <div className={styles.backdropMobile} onClick={() => setDrawer(false)} aria-hidden="true" />}

      <main className={styles.main} aria-label="Conversation with Doom">
        <div className={styles.backdrop} aria-hidden="true" />

        <header className={styles.header}>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.mobileOnly}`}
            aria-label={drawer ? "Close conversations" : "Open conversations"}
            aria-expanded={drawer}
            onClick={() => setDrawer((v) => !v)}
          >
            {drawer ? <IconClose /> : <IconMenu />}
          </button>
          <h1 className={styles.headerTitle}>{active?.title || DEFAULT_TITLE}</h1>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.mobileOnly}`}
            aria-label="New conversation"
            title="New conversation"
            onClick={newConversation}
          >
            <IconPlus />
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label="Clear this conversation"
            title="Clear this conversation"
            disabled={messages.length === 0}
            onClick={() => active && setConfirm({ kind: "clear", id: active.id })}
          >
            <IconClear />
          </button>
          <AudioControls />
        </header>

        <div className={styles.logWrap}>
          <div className={styles.log} ref={logRef} onScroll={onScroll} role="log" aria-label="Messages" aria-live="off" tabIndex={-1}>
            {messages.length === 0 ? (
              <div className={styles.empty}>
                <p className={styles.emptyLead}>Speak.</p>
                <p className={styles.emptySub}>But choose your words wisely.</p>
              </div>
            ) : (
              <div className={styles.thread}>
                {messages.map((m, i) => (
                  <ChatMessage
                    key={m.id}
                    message={m}
                    canRetry={m.role === "assistant" && i === lastIndex && i > 0 && !streaming}
                    onRetry={() => retry(m.id)}
                  />
                ))}
              </div>
            )}
          </div>
          {!atBottom && messages.length > 0 && (
            <button type="button" className={styles.jump} onClick={() => scrollToBottom(true)}>
              <IconArrowDown size={16} />
              Latest
            </button>
          )}
        </div>

        <Composer
          ref={composerRef}
          streaming={streamingHere}
          blockedReason={blockedReason}
          onSend={send}
          onStop={stop}
        />

        <div className="sr-only" role="status" aria-live="polite">
          {announce}
        </div>
      </main>

      {confirm && confirmConv && (
        <ConfirmDialog
          title={confirm.kind === "clear" ? "Clear this conversation?" : "Delete this conversation?"}
          body={
            confirm.kind === "clear"
              ? "Every message in this conversation will be removed. This cannot be undone."
              : `“${confirmConv.title}” and all of its messages will be removed. This cannot be undone.`
          }
          confirmLabel={confirm.kind === "clear" ? "Clear" : "Delete"}
          onConfirm={confirmAction}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
