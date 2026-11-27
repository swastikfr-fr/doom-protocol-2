"use client";

import { useEffect, useRef } from "react";
import styles from "./Chat.module.css";

/**
 * Accessible confirmation dialog: focus moves in, Tab stays inside, Escape and
 * the backdrop cancel, and focus returns to whatever opened it.
 */
export default function ConfirmDialog({ title, body, confirmLabel, onConfirm, onCancel }) {
  const cancelRef = useRef(null);
  const confirmRef = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    cancelRef.current?.focus();
    return () => {
      if (previous && typeof previous.focus === "function") previous.focus();
    };
  }, []);

  const onKeyDown = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onCancel();
    } else if (e.key === "Tab") {
      const order = [cancelRef.current, confirmRef.current];
      const index = order.indexOf(document.activeElement);
      e.preventDefault();
      const next = e.shiftKey ? (index <= 0 ? order.length - 1 : index - 1) : (index + 1) % order.length;
      order[next]?.focus();
    }
  };

  return (
    <div
      className={styles.scrim}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className={styles.dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        onKeyDown={onKeyDown}
      >
        <h2 id="confirm-title" className={styles.dialogTitle}>
          {title}
        </h2>
        <p id="confirm-body" className={styles.dialogBody}>
          {body}
        </p>
        <div className={styles.dialogActions}>
          <button ref={cancelRef} type="button" className={styles.btn} onClick={onCancel}>
            Cancel
          </button>
          <button ref={confirmRef} type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
