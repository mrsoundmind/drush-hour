// One way into Claude for the whole app.
//
// "cli": the owner's own Claude Code login on this computer (./cli.ts). The default in development.
// "api": an Anthropic API key (ANTHROPIC_API_KEY). Needed for any site that serves other people.
// "off": neither, so features fall back to what they can do without a model.
//
// CLAUDE_VIA=cli|api|off overrides the choice. A production build never uses the owner's login
// unless CLAUDE_VIA=cli says so, because a plan bought for one person must not serve a public site.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { findClaude, runClaudeCli } from "./cli";

export type ClaudeVia = "cli" | "api" | "off";

export function claudeVia(env: Record<string, string | undefined> = process.env): ClaudeVia {
  const asked = env.CLAUDE_VIA?.trim();
  if (asked === "off") return "off";
  if (asked === "api") return env.ANTHROPIC_API_KEY ? "api" : "off";
  if (asked === "cli") return findClaude(env) ? "cli" : "off";
  if (env.NODE_ENV !== "production" && findClaude(env)) return "cli";
  return env.ANTHROPIC_API_KEY ? "api" : "off";
}

export type AskInput = {
  system: string;
  user: string;
  effort?: "low" | "medium" | "high";
  // The answer must be JSON matching this schema.
  jsonSchema?: object;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export class ClaudeOff extends Error {
  constructor() {
    super("Claude is not connected. Open Admin, then Claude, to connect it.");
    this.name = "ClaudeOff";
  }
}

// Asks Claude once and returns the text, or the parsed JSON when a schema is given.
export async function askClaude(input: AskInput): Promise<{ text: string; json?: unknown; via: ClaudeVia }> {
  const via = claudeVia();
  if (via === "off") throw new ClaudeOff();
  if (via === "cli") {
    const out = await runClaudeCli({
      system: input.system,
      user: input.user,
      effort: input.effort,
      jsonSchema: input.jsonSchema,
      signal: input.signal,
      timeoutMs: input.timeoutMs,
    });
    if (!input.jsonSchema) return { text: out.text, via };
    return { text: out.text, json: out.structured ?? parseJson(out.text), via };
  }
  const client = new Anthropic();
  const message = await client.messages.create(
    {
      model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
      max_tokens: 8000,
      system: input.jsonSchema
        ? `${input.system}\n\nReply with JSON only, no prose and no code fence, matching this JSON Schema:\n${JSON.stringify(input.jsonSchema)}`
        : input.system,
      messages: [{ role: "user", content: input.user }],
    },
    { signal: input.signal, timeout: input.timeoutMs },
  );
  const text = message.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("\n")
    .trim();
  return input.jsonSchema ? { text, json: parseJson(text), via } : { text, via };
}

// JSON from a reply that may carry a code fence or a line of prose around it.
export function parseJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1] ?? text;
  const start = fenced.search(/[[{]/);
  if (start < 0) throw new Error("Claude did not reply with JSON.");
  const open = fenced[start];
  const end = fenced.lastIndexOf(open === "{" ? "}" : "]");
  return JSON.parse(fenced.slice(start, end + 1));
}
