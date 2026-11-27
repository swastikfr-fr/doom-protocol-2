"use client";

import styles from "./Chat.module.css";
import DoomPortrait from "./DoomPortrait";
import { IconPlus, IconReplay, IconTrash } from "./Icons";

function metaFor(conv) {
  const n = conv.messages.length;
  if (n === 0) return "Empty";
  const exchanges = Math.ceil(n / 2);
  return `${exchanges} ${exchanges === 1 ? "exchange" : "exchanges"}`;
}

export default function Sidebar({
  conversations,
  activeId,
  presence,
  open,
  onNew,
  onSelect,
  onDelete,
  onReplay,
  inert,
}) {
  return (
    <aside
      className={`${styles.sidebar} ${open ? styles.sidebarOpen : ""}`}
      aria-label="Doom and your conversations"
      inert={inert ? true : undefined}
    >
      <DoomPortrait presence={presence} />

      <div className={styles.sideActions}>
        <button type="button" className={styles.newBtn} onClick={onNew}>
          <IconPlus size={18} />
          New conversation
        </button>
      </div>

      <nav aria-label="Conversations" style={{ display: "contents" }}>
        <ul className={styles.convList}>
          {conversations.map((c) => (
            <li key={c.id} className={styles.convItem}>
              <button
                type="button"
                className={styles.convBtn}
                aria-current={c.id === activeId ? "true" : undefined}
                onClick={() => onSelect(c.id)}
              >
                <span className={styles.convTitle}>{c.title}</span>
                <span className={styles.convMeta}>{metaFor(c)}</span>
              </button>
              <button
                type="button"
                className={styles.convDelete}
                aria-label={`Delete conversation: ${c.title}`}
                title="Delete conversation"
                onClick={() => onDelete(c.id)}
              >
                <IconTrash size={17} />
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className={styles.sideFoot}>
        <button type="button" className={styles.linkBtn} onClick={onReplay}>
          <IconReplay size={15} />
          Replay the introduction
        </button>
      </div>
    </aside>
  );
}
