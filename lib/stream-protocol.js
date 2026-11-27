/**
 * Wire format between /api/chat and the browser: newline-delimited JSON.
 *
 *   {"type":"delta","text":"..."}                 a piece of Doom's reply
 *   {"type":"done","reason":"complete"|"length"}  the reply finished
 *   {"type":"error","code":"...","message":"..."} the stream failed part-way
 *
 * NDJSON (rather than raw text) lets a failure in the middle of a reply be
 * reported to the UI instead of silently truncating the message.
 */

export function encodeEvent(event) {
  return `${JSON.stringify(event)}\n`;
}

export function createLineParser(onEvent) {
  let buffer = "";

  function emit(line) {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      onEvent(JSON.parse(trimmed));
    } catch {
      // A malformed line is ignored; the stream's terminal event decides success.
    }
  }

  return {
    push(chunk) {
      buffer += chunk;
      let index = buffer.indexOf("\n");
      while (index >= 0) {
        emit(buffer.slice(0, index));
        buffer = buffer.slice(index + 1);
        index = buffer.indexOf("\n");
      }
    },
    flush() {
      const rest = buffer;
      buffer = "";
      emit(rest);
    },
  };
}
