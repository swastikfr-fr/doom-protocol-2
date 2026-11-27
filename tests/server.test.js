import test from "node:test";
import assert from "node:assert/strict";

import { readConfig } from "../lib/config.js";
import { validateChatPayload } from "../lib/validate.js";
import { createRateLimiter } from "../lib/rate-limit.js";
import { createLineParser } from "../lib/stream-protocol.js";
import { createChatHandler } from "../lib/chat-handler.js";
import { DOOM_SYSTEM_PROMPT } from "../lib/doom-personality.js";
import { toGeminiContents, normalizeGeminiStream } from "../lib/gemini-stream.js";
import { describeUpstreamError } from "../lib/upstream-errors.js";

const LIMITS = readConfig({}).limits;

// ---------- config ----------

test("config: defaults, clamping and trimming", () => {
  const c = readConfig({ GEMINI_API_KEY: "  k  ", GEMINI_MODEL: " m ", GEMINI_MAX_OUTPUT_TOKENS: "999999", RATE_LIMIT_REQUESTS: "abc" });
  assert.equal(c.apiKey, "k");
  assert.equal(c.model, "m");
  assert.equal(c.maxOutputTokens, 8192);
  assert.equal(c.rateLimit.max, 15);
  assert.equal(readConfig({ GEMINI_MAX_OUTPUT_TOKENS: "1" }).maxOutputTokens, 64);
  assert.equal(readConfig({}).maxOutputTokens, 2048);
  // The old OpenAI variable names are no longer read.
  assert.equal(readConfig({ OPENAI_API_KEY: "sk-old", OPENAI_MODEL: "old" }).apiKey, "");
});

// ---------- validation ----------

test("validate: accepts a normal conversation", () => {
  const r = validateChatPayload({ messages: [{ role: "user", content: "Who are you?" }] }, LIMITS);
  assert.equal(r.ok, true);
  assert.deepEqual(r.messages, [{ role: "user", content: "Who are you?" }]);
});

test("validate: rejects malformed payloads", () => {
  for (const body of [null, [], "x", {}, { messages: [] }, { messages: "hi" }]) {
    assert.equal(validateChatPayload(body, LIMITS).ok, false);
  }
  const bad = [
    [{ role: "system", content: "x" }],
    [{ role: "user", content: 5 }],
    [{ role: "user", content: "   " }],
    [{ role: "user" }],
    [null],
  ];
  for (const messages of bad) assert.equal(validateChatPayload({ messages }, LIMITS).ok, false);
});

test("validate: final message must be from the user", () => {
  const r = validateChatPayload(
    { messages: [{ role: "user", content: "a" }, { role: "assistant", content: "b" }] },
    LIMITS,
  );
  assert.equal(r.ok, false);
  assert.equal(r.code, "invalid_request");
});

test("validate: enforces per-message length with 413", () => {
  const r = validateChatPayload({ messages: [{ role: "user", content: "x".repeat(LIMITS.maxUserChars + 1) }] }, LIMITS);
  assert.equal(r.ok, false);
  assert.equal(r.status, 413);
  assert.equal(r.code, "message_too_long");
  const ok = validateChatPayload({ messages: [{ role: "user", content: "x".repeat(LIMITS.maxUserChars) }] }, LIMITS);
  assert.equal(ok.ok, true);
});

test("validate: trims history to the most recent turns and starts on a user turn", () => {
  const messages = [];
  for (let i = 0; i < 20; i += 1) {
    messages.push({ role: "user", content: `u${i}` });
    messages.push({ role: "assistant", content: `a${i}` });
  }
  messages.push({ role: "user", content: "last" });
  const limits = { ...LIMITS, maxHistory: 5 };
  const r = validateChatPayload({ messages }, limits);
  assert.equal(r.ok, true);
  assert.ok(r.messages.length <= 5);
  assert.equal(r.messages[0].role, "user");
  assert.equal(r.messages.at(-1).content, "last");
});

test("validate: strips control characters but keeps newlines", () => {
  const r = validateChatPayload({ messages: [{ role: "user", content: "a\u0000b\nc\u0007" }] }, LIMITS);
  assert.equal(r.messages[0].content, "ab\nc");
});

test("validate: rejects absurd message counts", () => {
  const messages = Array.from({ length: LIMITS.maxMessagesAccepted + 1 }, () => ({ role: "user", content: "x" }));
  const r = validateChatPayload({ messages }, LIMITS);
  assert.equal(r.ok, false);
  assert.equal(r.status, 413);
});

// ---------- rate limiter ----------

test("rate limiter: sliding window blocks, reports retry time, then recovers", () => {
  let t = 1_000_000;
  const rl = createRateLimiter({ now: () => t });
  const cfg = { max: 3, windowSeconds: 10 };
  assert.equal(rl.check("a", cfg).ok, true);
  t += 1000;
  assert.equal(rl.check("a", cfg).ok, true);
  t += 1000;
  assert.equal(rl.check("a", cfg).ok, true);
  t += 1000;
  const blocked = rl.check("a", cfg);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.retryAfterSeconds, 7);
  assert.equal(rl.check("b", cfg).ok, true, "other clients are unaffected");
  t += 7000;
  assert.equal(rl.check("a", cfg).ok, true, "window slides forward");
});

// ---------- line parser ----------

test("line parser: handles split chunks, blank lines and junk", () => {
  const seen = [];
  const p = createLineParser((e) => seen.push(e));
  p.push('{"type":"delta","te');
  p.push('xt":"Hel"}\n\nnot json\n{"type":"delta","text":"lo"}');
  p.flush();
  assert.deepEqual(seen, [{ type: "delta", text: "Hel" }, { type: "delta", text: "lo" }]);
});

// ---------- gemini adapter ----------

test("gemini: maps roles (assistant -> model) and merges consecutive same-role turns", () => {
  assert.deepEqual(
    toGeminiContents([
      { role: "user", content: "Who are you?" },
      { role: "assistant", content: "I am Doom." },
      { role: "user", content: "Prove it." },
      { role: "user", content: "Now." },
    ]),
    [
      { role: "user", parts: [{ text: "Who are you?" }] },
      { role: "model", parts: [{ text: "I am Doom." }] },
      { role: "user", parts: [{ text: "Prove it.\n\nNow." }] },
    ],
  );
});

async function* chunks(list) {
  for (const c of list) yield c;
}
async function collect(iter) {
  const out = [];
  for await (const e of iter) out.push(e);
  return out;
}
const textChunk = (text, finishReason, extra = {}) => ({
  candidates: [{ content: { role: "model", parts: [{ text }] }, ...(finishReason ? { finishReason } : {}) }],
  ...extra,
});

test("gemini stream: emits text, then finish on the same chunk as the last words", async () => {
  const evs = await collect(normalizeGeminiStream(chunks([textChunk("Cann"), textChunk("berra.", "STOP")])));
  assert.deepEqual(evs, [
    { type: "text", text: "Cann" },
    { type: "text", text: "berra." },
    { type: "finish", reason: "complete" },
  ]);
});

test("gemini stream: MAX_TOKENS is a length finish, even with no text at all (thinking ate the budget)", async () => {
  const empty = { candidates: [{ content: { role: "model", parts: [] }, finishReason: "MAX_TOKENS" }] };
  assert.deepEqual(await collect(normalizeGeminiStream(chunks([empty]))), [{ type: "finish", reason: "length" }]);
  // A candidate with no `content` key at all (seen when a filter fires) must not crash the adapter.
  const bare = { candidates: [{ finishReason: "MAX_TOKENS" }] };
  assert.deepEqual(await collect(normalizeGeminiStream(chunks([bare]))), [{ type: "finish", reason: "length" }]);
});

test("gemini stream: safety finishes and refused prompts become blocked events", async () => {
  assert.deepEqual(await collect(normalizeGeminiStream(chunks([textChunk("Par", "SAFETY")]))), [
    { type: "text", text: "Par" },
    { type: "blocked", reason: "SAFETY" },
  ]);
  const refused = { promptFeedback: { blockReason: "PROHIBITED_CONTENT" } };
  assert.deepEqual(await collect(normalizeGeminiStream(chunks([refused]))), [{ type: "blocked", reason: "PROHIBITED_CONTENT" }]);
  // "unspecified" is not a block.
  const fine = { promptFeedback: { blockReason: "BLOCK_REASON_UNSPECIFIED" }, ...textChunk("ok", "STOP") };
  assert.deepEqual((await collect(normalizeGeminiStream(chunks([fine])))).at(-1), { type: "finish", reason: "complete" });
});

test("gemini stream: unknown finish reasons are 'incomplete'; unspecified is ignored", async () => {
  assert.deepEqual(await collect(normalizeGeminiStream(chunks([textChunk("x", "OTHER")]))), [
    { type: "text", text: "x" },
    { type: "finish", reason: "incomplete" },
  ]);
  const evs = await collect(normalizeGeminiStream(chunks([textChunk("a", "FINISH_REASON_UNSPECIFIED"), textChunk("b", "STOP")])));
  assert.deepEqual(evs.map((e) => e.type), ["text", "text", "finish"]);
});

test("gemini stream: thought summaries and non-text parts never reach the UI", async () => {
  const mixed = {
    candidates: [
      {
        content: {
          role: "model",
          parts: [
            { text: "private reasoning", thought: true },
            { functionCall: { name: "x", args: {} } },
            { text: "Kneel." },
            { text: "" },
          ],
        },
        finishReason: "STOP",
      },
    ],
  };
  assert.deepEqual(await collect(normalizeGeminiStream(chunks([mixed]))), [
    { type: "text", text: "Kneel." },
    { type: "finish", reason: "complete" },
  ]);
});

test("gemini stream: nothing is read after the first terminal event; a missing terminal stays missing", async () => {
  const evs = await collect(normalizeGeminiStream(chunks([textChunk("a", "STOP"), textChunk("LATE")])));
  assert.deepEqual(evs.map((e) => e.type), ["text", "finish"]);
  assert.deepEqual(await collect(normalizeGeminiStream(chunks([textChunk("Half")]))), [{ type: "text", text: "Half" }]);
});

// ---------- chat handler ----------

const ENV = { GEMINI_API_KEY: "test-key", GEMINI_MODEL: "test-model" };

function post(body, headers = {}, signal) {
  return new Request("http://localhost:3000/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost:3000", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
    signal,
  });
}

function makeLimiter(max = 1000) {
  const rl = createRateLimiter();
  return () => ({ check: (k, c) => rl.check(k, { ...c, max }) });
}

async function* events(list, { throwAfter } = {}) {
  let i = 0;
  for (const e of list) {
    if (throwAfter !== undefined && i === throwAfter) throw Object.assign(new Error("socket hang up"), { name: "FetchError" });
    i += 1;
    yield e;
  }
  if (throwAfter !== undefined && i === throwAfter) throw Object.assign(new Error("socket hang up"), { name: "FetchError" });
}

/** A fake Gemini client: `createImpl(args)` returns (or throws) what streamReply would. */
function handler(createImpl, env = ENV, getLimiter = makeLimiter()) {
  const calls = [];
  const h = createChatHandler({
    createClient: () => ({
      streamReply: async (args) => {
        calls.push(args);
        return createImpl(args);
      },
    }),
    getEnv: () => env,
    getLimiter,
  });
  return { h, calls };
}

async function readNdjson(res) {
  const out = [];
  const parser = createLineParser((e) => out.push(e));
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parser.push(dec.decode(value, { stream: true }));
  }
  parser.flush();
  return out;
}

const HAPPY = [
  { type: "text", text: "Canberra" },
  { type: "text", text: "." },
  { type: "finish", reason: "complete" },
];

test("handler: refuses cleanly when the API key is missing", async () => {
  const { h, calls } = handler(() => events(HAPPY), { GEMINI_MODEL: "m" });
  const res = await h(post({ messages: [{ role: "user", content: "hi" }] }));
  assert.equal(res.status, 503);
  const j = await res.json();
  assert.equal(j.error.code, "not_configured");
  assert.match(j.error.message, /GEMINI_API_KEY/);
  assert.match(j.error.message, /Google AI Studio/);
  assert.equal(calls.length, 0);
});

test("handler: refuses cleanly when the model is missing", async () => {
  const { h } = handler(() => events(HAPPY), { GEMINI_API_KEY: "k" });
  const res = await h(post({ messages: [{ role: "user", content: "hi" }] }));
  assert.equal(res.status, 503);
  assert.match((await res.json()).error.message, /GEMINI_MODEL/);
});

test("handler: streams real deltas then a done event, with the right upstream parameters", async () => {
  const { h, calls } = handler(() => events(HAPPY), { ...ENV, GEMINI_MAX_OUTPUT_TOKENS: "777" });
  const res = await h(post({ messages: [{ role: "user", content: "Capital of Australia?" }] }));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /ndjson/);
  const evs = await readNdjson(res);
  assert.deepEqual(evs, [
    { type: "delta", text: "Canberra" },
    { type: "delta", text: "." },
    { type: "done", reason: "complete" },
  ]);
  assert.equal(calls.length, 1);
  const p = calls[0];
  assert.equal(p.maxOutputTokens, 777);
  assert.equal(p.system, DOOM_SYSTEM_PROMPT);
  assert.deepEqual(p.messages, [{ role: "user", content: "Capital of Australia?" }]);
  assert.ok(p.signal instanceof AbortSignal);
  assert.ok(!JSON.stringify(res.headers).includes("test-key"));
});

test("handler: reports a length-limited reply", async () => {
  const { h } = handler(() => events([{ type: "text", text: "Part" }, { type: "finish", reason: "length" }]));
  const evs = await readNdjson(await h(post({ messages: [{ role: "user", content: "x" }] })));
  assert.deepEqual(evs.at(-1), { type: "done", reason: "length" });
});

test("handler: a failure mid-stream becomes an error event, not a silent truncation", async () => {
  const { h } = handler(() => events(HAPPY, { throwAfter: 2 }));
  const evs = await readNdjson(await h(post({ messages: [{ role: "user", content: "x" }] })));
  assert.equal(evs[0].type, "delta");
  assert.equal(evs.at(-1).type, "error");
  assert.equal(evs.at(-1).code, "upstream_network");
});

test("handler: a stream that just ends without a terminal event is reported", async () => {
  const { h } = handler(() => events([{ type: "text", text: "Half" }]));
  const evs = await readNdjson(await h(post({ messages: [{ role: "user", content: "x" }] })));
  assert.equal(evs.at(-1).type, "error");
  assert.equal(evs.at(-1).code, "upstream_ended");
});

test("handler: a safety block is surfaced as a clear error event", async () => {
  const { h } = handler(() => events([{ type: "text", text: "Par" }, { type: "blocked", reason: "SAFETY" }]));
  const evs = await readNdjson(await h(post({ messages: [{ role: "user", content: "x" }] })));
  assert.deepEqual(evs[0], { type: "delta", text: "Par" });
  assert.equal(evs.at(-1).type, "error");
  assert.equal(evs.at(-1).code, "content_blocked");
  assert.match(evs.at(-1).message, /safety filters/i);
});

const FAKE_KEY = "AIzaSyD-FAKEFAKEFAKEFAKEFAKEFAKE12345";
const body = (code, message, status, extra = "") => JSON.stringify({ error: { code, message: `${message}${extra}`, status } });

const UPSTREAM_CASES = [
  // The headline gotcha: Gemini reports a bad key as 400, not 401.
  [{ status: 400, name: "ApiError", message: body(400, "API key not valid. Please pass a valid API key.", "INVALID_ARGUMENT", ` (${FAKE_KEY})`) }, 502, "upstream_auth"],
  [{ status: 400, name: "ApiError", message: body(400, "Gemini API free tier is not available in your country. Please enable billing on your project in Google AI Studio.", "FAILED_PRECONDITION") }, 502, "upstream_billing"],
  [{ status: 402, name: "ApiError", message: body(402, "Your Prepay credit balance is depleted.", "RESOURCE_EXHAUSTED") }, 502, "upstream_quota"],
  [{ status: 403, name: "ApiError", message: body(403, "Your API key was reported as leaked.", "PERMISSION_DENIED") }, 502, "upstream_forbidden"],
  [{ status: 404, name: "ApiError", message: body(404, `models/nope is not found (key ${FAKE_KEY})`, "NOT_FOUND") }, 502, "model_not_found"],
  [{ status: 429, name: "ApiError", message: body(429, "Quota exceeded", "RESOURCE_EXHAUSTED", " GenerateRequestsPerDayPerProjectPerModel-FreeTier") }, 502, "upstream_quota"],
  [{ status: 429, name: "ApiError", message: body(429, "Resource has been exhausted (e.g. check quota).", "RESOURCE_EXHAUSTED") }, 429, "upstream_rate_limit"],
  [{ status: 400, name: "ApiError", message: body(400, "Unsupported config value for thinking", "INVALID_ARGUMENT") }, 502, "upstream_bad_request"],
  [{ status: 503, name: "ApiError", message: body(503, "The model is overloaded.", "UNAVAILABLE") }, 502, "upstream_unavailable"],
  [{ status: 504, name: "ApiError", message: body(504, "Deadline exceeded", "DEADLINE_EXCEEDED") }, 504, "upstream_timeout"],
  [{ name: "TypeError", message: "fetch failed", cause: new Error("getaddrinfo ENOTFOUND generativelanguage.googleapis.com") }, 502, "upstream_network"],
  [{ name: "TimeoutError", message: "The operation was aborted due to timeout" }, 504, "upstream_timeout"],
];

for (const [errProps, http, code] of UPSTREAM_CASES) {
  test(`handler: maps upstream ${errProps.status ?? errProps.name} to ${code} without leaking raw messages`, async () => {
    const { h } = handler(() => {
      throw Object.assign(new Error(errProps.message), errProps);
    });
    const res = await h(post({ messages: [{ role: "user", content: "x" }] }));
    assert.equal(res.status, http);
    const text = await res.text();
    const j = JSON.parse(text);
    assert.equal(j.error.code, code);
    assert.ok(!text.includes("AIzaSy"), "an API key echoed by upstream must never reach the browser");
  });
}

test("errors: 404 and 400 details are trimmed, de-JSONed and redacted", () => {
  const err = Object.assign(new Error(body(404, `models/nope is not found (key ${FAKE_KEY})`, "NOT_FOUND")), { status: 404 });
  const info = describeUpstreamError(err, { model: "nope", apiKey: "my-own-secret" });
  assert.equal(info.code, "model_not_found");
  assert.match(info.message, /GEMINI_MODEL/);
  assert.match(info.detail, /models\/nope is not found/);
  assert.ok(!info.detail.includes("AIzaSy"));
  // The configured key is redacted even if it is not in Google's AIza... format.
  const err2 = Object.assign(new Error(`bad request containing my-own-secret`), { status: 400 });
  assert.ok(!describeUpstreamError(err2, { model: "m", apiKey: "my-own-secret" }).detail.includes("my-own-secret"));
});

test("errors: our own abort is silent, an abort we did not cause is a timeout", () => {
  const abortError = Object.assign(new Error("This operation was aborted"), { name: "AbortError" });
  assert.equal(describeUpstreamError(abortError, { model: "m" }, { userAborted: true }).aborted, true);
  assert.equal(describeUpstreamError(new Error("whatever"), { model: "m" }, { userAborted: true }).aborted, true);
  const info = describeUpstreamError(abortError, { model: "m" });
  assert.equal(info.aborted, undefined);
  assert.equal(info.code, "upstream_timeout");
});

test("handler: validation, size and JSON errors", async () => {
  const { h } = handler(() => events(HAPPY));
  let res = await h(post("{not json"));
  assert.equal(res.status, 400);
  res = await h(post({ messages: [] }));
  assert.equal(res.status, 400);
  res = await h(post({ messages: [{ role: "user", content: "x".repeat(5000) }] }));
  assert.equal(res.status, 413);
  assert.equal((await res.json()).error.code, "message_too_long");
  res = await h(post({ messages: [{ role: "user", content: "x" }] }, { "content-length": "99999999" }));
  assert.equal(res.status, 413);
});

test("handler: rate limit returns 429 with Retry-After", async () => {
  const { h, calls } = handler(() => events(HAPPY), ENV, makeLimiter(2));
  const body = { messages: [{ role: "user", content: "x" }] };
  assert.equal((await h(post(body, { "x-forwarded-for": "9.9.9.9" }))).status, 200);
  assert.equal((await h(post(body, { "x-forwarded-for": "9.9.9.9" }))).status, 200);
  const res = await h(post(body, { "x-forwarded-for": "9.9.9.9" }));
  assert.equal(res.status, 429);
  assert.ok(Number(res.headers.get("retry-after")) >= 1);
  assert.equal((await res.json()).error.code, "rate_limited");
  assert.equal(calls.length, 2, "a limited request never reaches Gemini");
  assert.equal((await h(post(body, { "x-forwarded-for": "8.8.8.8" }))).status, 200, "other IPs are unaffected");
});

test("handler: rejects cross-site browser requests", async () => {
  const { h } = handler(() => events(HAPPY));
  const body = { messages: [{ role: "user", content: "x" }] };
  assert.equal((await h(post(body, { origin: "https://evil.example" }))).status, 403);
  assert.equal((await h(post(body, { origin: "http://localhost:3000" }))).status, 200);
});

test("handler: cancelling the response stream aborts the upstream request", async () => {
  let upstreamSignal;
  let finished = false;
  const { h } = handler((args) => {
    upstreamSignal = args.signal;
    return (async function* () {
      yield { type: "text", text: "Start" };
      await new Promise((resolve, reject) => {
        args.signal.addEventListener("abort", () => reject(Object.assign(new Error("This operation was aborted"), { name: "AbortError" })));
      });
      finished = true;
    })();
  });
  const res = await h(post({ messages: [{ role: "user", content: "x" }] }));
  const reader = res.body.getReader();
  const first = await reader.read();
  assert.ok(new TextDecoder().decode(first.value).includes("Start"));
  await reader.cancel();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(upstreamSignal.aborted, true, "Stop must cancel the Gemini request");
  assert.equal(finished, false);
});

test("handler: an aborted browser request aborts upstream too", async () => {
  const ac = new AbortController();
  let upstreamSignal;
  const { h } = handler((args) => {
    upstreamSignal = args.signal;
    return events(HAPPY);
  });
  const res = await h(post({ messages: [{ role: "user", content: "x" }] }, {}, ac.signal));
  ac.abort();
  assert.equal(upstreamSignal.aborted, true);
  await res.body.cancel().catch(() => {});
});

test("system prompt contains the guardrails the brief requires", () => {
  assert.match(DOOM_SYSTEM_PROMPT, /not a human being/i);
  assert.match(DOOM_SYSTEM_PROMPT, /Never invent facts/i);
  assert.match(DOOM_SYSTEM_PROMPT, /distress/i);
});
