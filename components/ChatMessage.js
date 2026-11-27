"use client";

import { memo, useEffect, useRef, useState } from "react";
import styles from "./Chat.module.css";
import { IconCheck, IconCopy, IconRetry } from "./Icons";
import { parseBlocks, parseInline, splitParagraphs } from "@/lib/render-text";

export async function copyToClipboard(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function Inline({ text }) {
  return parseInline(text).map((part, i) =>
    part.type === "code" ? <code key={i}>{part.text}</code> : <span key={i}>{part.text}</span>,
  );
}

function Prose({ content }) {
  const blocks = parseBlocks(content);
  return blocks.map((block, i) =>
    block.type === "code" ? (
      <pre key={i} className={styles.codeBlock} tabIndex={0} aria-label={block.lang ? `${block.lang} code` : "Code"}>
        <code>{block.code}</code>
      </pre>
    ) : (
      splitParagraphs(block.text).map((p, j) => (
        <p key={`${i}-${j}`}>
          <Inline text={p} />
        </p>
      ))
    ),
  );
}

function ChatMessage({ message, canRetry, onRetry }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (message.role === "user") {
    return (
      <article className={styles.userMsg}>
        <span className="sr-only">You said: </span>
        <p>{message.content}</p>
      </article>
    );
  }

  const streaming = message.status === "streaming";
  const hasText = message.content.trim().length > 0;
  const failed = message.status === "error";

  const onCopy = async () => {
    const ok = await copyToClipboard(message.content);
    if (ok) {
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <article className={styles.doomMsg}>
      <div className={styles.rail} data-state={failed ? "error" : "ok"} aria-hidden="true" />
      <div className={styles.doomBody}>
        <span className={styles.speaker}>
          <span className="sr-only">Doom said: </span>
          <span aria-hidden="true">Doom</span>
        </span>

        {streaming && !hasText && (
          <div className={styles.thinking}>
            <span className={styles.thinkingLine} aria-hidden="true" />
            <span>Considering your words</span>
          </div>
        )}

        {hasText && (
          <div className={styles.prose}>
            <Prose content={message.content} />
            {streaming && <span className={styles.caret} aria-hidden="true" />}
          </div>
        )}

        {message.status === "stopped" && (
          <p className={styles.note}>{hasText ? "You stopped Doom mid-sentence." : "You stopped Doom before he spoke."}</p>
        )}
        {message.truncated && message.status === "done" && (
          <p className={styles.note}>Doom was cut off by the reply length limit.</p>
        )}

        {failed && (
          <div className={styles.error} role="alert">
            <p className={styles.errorTitle}>The transmission failed.</p>
            <p className={styles.errorText}>{message.error?.message || "Something went wrong."}</p>
            {message.error?.detail && <p className={styles.errorDetail}>{message.error.detail}</p>}
          </div>
        )}

        {!streaming && (hasText || failed || message.status === "stopped") && (
          <div className={styles.actions}>
            {hasText && (
              <button type="button" className={styles.actionBtn} onClick={onCopy} aria-label="Copy Doom's reply">
                {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            )}
            {canRetry && (
              <button
                type="button"
                className={styles.actionBtn}
                onClick={onRetry}
                aria-label={failed ? "Try again" : "Ask Doom again"}
              >
                <IconRetry size={16} />
                <span>{failed ? "Try again" : "Retry"}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default memo(ChatMessage);
