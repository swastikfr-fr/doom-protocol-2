/**
 * A deliberately small, safe formatter for Doom's replies.
 * It understands exactly three things: fenced code blocks, inline `code`,
 * and paragraphs. Everything else is rendered as plain text by React, so
 * there is no HTML injection surface.
 *
 * parseBlocks(text) -> [{ type: "code", lang, code } | { type: "text", text }]
 * An unterminated fence (a reply still streaming) is treated as an open code block.
 */
export function parseBlocks(text) {
  const blocks = [];
  const lines = text.split("\n");
  let buffer = [];
  let inCode = false;
  let lang = "";
  let code = [];

  const flushText = () => {
    const joined = buffer.join("\n").replace(/^\n+|\n+$/g, "");
    if (joined.trim()) blocks.push({ type: "text", text: joined });
    buffer = [];
  };

  for (const line of lines) {
    const fence = /^\s*```\s*([\w+#.-]*)\s*$/.exec(line);
    if (!inCode && fence) {
      flushText();
      inCode = true;
      lang = fence[1] || "";
      code = [];
    } else if (inCode && /^\s*```\s*$/.test(line)) {
      blocks.push({ type: "code", lang, code: code.join("\n") });
      inCode = false;
    } else if (inCode) {
      code.push(line);
    } else {
      buffer.push(line);
    }
  }
  if (inCode) blocks.push({ type: "code", lang, code: code.join("\n"), open: true });
  else flushText();
  return blocks;
}

/** Splits a line of text into plain and `inline code` runs. */
export function parseInline(text) {
  const parts = [];
  const re = /`([^`\n]+)`/g;
  let last = 0;
  let m = re.exec(text);
  while (m) {
    if (m.index > last) parts.push({ type: "text", text: text.slice(last, m.index) });
    parts.push({ type: "code", text: m[1] });
    last = m.index + m[0].length;
    m = re.exec(text);
  }
  if (last < text.length) parts.push({ type: "text", text: text.slice(last) });
  return parts;
}

/** Paragraphs are separated by blank lines; single newlines stay as line breaks. */
export function splitParagraphs(text) {
  return text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
}
