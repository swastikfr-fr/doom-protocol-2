import { createChatHandler } from "../../../lib/chat-handler.js";
import { createGeminiClient } from "../../../lib/gemini.js";

// Node runtime: the official Google Gen AI SDK and streaming responses run
// here, and the API key stays on the server. Never switch this to the edge
// runtime without re-checking SDK support.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = createChatHandler({ createClient: createGeminiClient });
