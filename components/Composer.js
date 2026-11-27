"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import styles from "./Chat.module.css";
import { IconSend, IconStop } from "./Icons";

export const MAX_CHARS = 4000;

const Composer = forwardRef(function Composer({ streaming, blockedReason, onSend, onStop }, ref) {
  const [text, setText] = useState("");
  const areaRef = useRef(null);

  useImperativeHandle(ref, () => ({ focus: () => areaRef.current?.focus() }), []);

  // Auto-size the textarea up to its CSS max-height.
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  useEffect(() => {
    areaRef.current?.focus();
  }, []);

  const trimmed = text.trim();
  const over = text.length > MAX_CHARS;
  const canSend = !streaming && !blockedReason && trimmed.length > 0 && !over;

  const submit = useCallback(() => {
    if (!canSend) return;
    onSend(trimmed);
    setText("");
  }, [canSend, onSend, trimmed]);

  const onKeyDown = (e) => {
    // Enter sends, Shift+Enter inserts a newline. Never send mid-IME-composition.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const remaining = MAX_CHARS - text.length;
  const showCount = text.length > MAX_CHARS * 0.8;

  return (
    <div className={styles.composerWrap}>
      <div className={styles.composer}>
        <textarea
          ref={areaRef}
          className={styles.textarea}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Address Doom…"
          aria-label="Message to Doom"
          aria-describedby="composer-meta"
          disabled={!!blockedReason && !streaming}
          autoComplete="off"
          spellCheck
        />
        {streaming ? (
          <button type="button" className={styles.sendBtn} data-mode="stop" onClick={onStop} aria-label="Stop generating">
            <IconStop size={16} />
            <span className={styles.sendLabel}>Stop</span>
          </button>
        ) : (
          <button type="button" className={styles.sendBtn} onClick={submit} disabled={!canSend} aria-label="Send message">
            <IconSend size={18} />
            <span className={styles.sendLabel}>Send</span>
          </button>
        )}
      </div>
      <div className={styles.composerMeta} id="composer-meta">
        <span>{blockedReason || "Enter sends. Shift+Enter adds a line."}</span>
        {showCount && (
          <span data-over={over} aria-live="polite">
            {over ? `${(-remaining).toLocaleString("en-US")} over the ${MAX_CHARS.toLocaleString("en-US")} character limit` : `${remaining.toLocaleString("en-US")} left`}
          </span>
        )}
      </div>
    </div>
  );
});

export default Composer;
