// Claude through the owner's own Claude Code login (`claude -p`), with no API key.
//
// Taken from Bato's CLI path. Claude Code is started with no shell, in an empty folder of its own,
// with every tool, hook, MCP server, slash command, CLAUDE.md file and memory turned off, and our own
// system prompt in place of its default. It can only read the prompt and write text back, so words
// inside an uploaded file or a source page cannot make it read, run or change anything here.
//
// This bills the machine owner's Claude plan. It is for running Drush Hour on this computer only:
// a site that serves other people must use an Anthropic API key instead (see ./index.ts).
import "server-only";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

type Env = Record<string, string | undefined>;

export const CLI_DEFAULT_MODEL = "opus";
const DEFAULT_TIMEOUT_MS = 240_000;
const MAX_OUTPUT = 200_000;

// Words in an error that mean the Claude sign-in has gone. `claude auth status` can still say
// loggedIn with an expired token, so a real call failing like this is the honest signal.
const SIGN_IN_GONE =
  /\b401\b|failed to authenticate|re-?authenticate|oauth (?:access )?token|not (?:logged|signed) in|please (?:run )?\/?login|invalid api key|authentication (?:failed|error|required)|unauthori[sz]ed|(?:login|session|sign-?in) (?:has )?expired/i;

export function isSignInProblem(message: string): boolean {
  return SIGN_IN_GONE.test(message);
}

export class ClaudeMissing extends Error {
  constructor() {
    super("Claude Code is not installed on this computer. Install it with: curl -fsSL https://claude.ai/install.sh | bash");
    this.name = "ClaudeMissing";
  }
}

export class ClaudeSignInGone extends Error {
  constructor(options?: { cause?: unknown }) {
    super("The Claude sign-in on this computer has expired. Open Admin, then Claude, and press Sign in to Claude.", options);
    this.name = "ClaudeSignInGone";
  }
}

// The last sign-in failure, kept until a call goes through again. Admin shows it as a banner.
const globalForClaude = globalThis as unknown as { claudeSignInGoneSince?: string | null };
export function signInGoneSince(): string | null {
  return globalForClaude.claudeSignInGoneSince ?? null;
}
function markSignInGone() {
  globalForClaude.claudeSignInGoneSince ??= new Date().toISOString();
}
function markSignInOk() {
  globalForClaude.claudeSignInGoneSince = null;
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

// Where `claude` is: CLAUDE_BIN, then PATH, then the usual install folders (a server started from
// a GUI gets a short PATH).
export function findClaude(env: Env = process.env): string | null {
  const override = env.CLAUDE_BIN?.trim();
  if (override) return isFile(override) ? override : null;
  for (const dir of (env.PATH ?? "").split(path.delimiter).filter(Boolean)) {
    const p = path.join(dir, "claude");
    if (isFile(p)) return p;
  }
  const home = env.HOME?.trim() || os.homedir();
  for (const p of [
    `${home}/.local/bin/claude`,
    `${home}/.claude/local/claude`,
    `${home}/.npm-global/bin/claude`,
    `${home}/.bun/bin/claude`,
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
  ]) {
    if (isFile(p)) return p;
  }
  return null;
}

// Our own empty folder, so Claude Code finds no project settings or files.
export function workDir(): string {
  const dir = path.join(os.tmpdir(), "drush-hour-claude", "work");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// The child's environment: the program's folder on PATH, and nothing that would switch Claude Code
// off the owner's login or load the owner's own instructions into our calls.
export function childEnv(bin: string, env: Env = process.env): NodeJS.ProcessEnv {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) continue;
    // An API key in .env.local would make Claude Code bill the API instead of the owner's plan.
    if (k === "ANTHROPIC_API_KEY" || k === "ANTHROPIC_AUTH_TOKEN") continue;
    out[k] = v;
  }
  out.PATH = [path.dirname(bin), "/opt/homebrew/bin", "/usr/local/bin", env.PATH ?? ""].filter(Boolean).join(":");
  out.CLAUDE_CODE_DISABLE_AUTO_MEMORY = "1";
  out.CLAUDE_CODE_DISABLE_CLAUDE_MDS = "1";
  return out as NodeJS.ProcessEnv;
}

export type CliCall = {
  system: string;
  user: string;
  model?: string;
  effort?: "low" | "medium" | "high";
  // A JSON Schema: the answer must be JSON matching it.
  jsonSchema?: object;
  systemFile?: string;
};

// No tools, no hooks, no MCP, no skills, nothing saved, our prompt only, streamed. The prompt goes on stdin.
export function cliArgs(call: CliCall): string[] {
  return [
    "-p",
    "--output-format",
    "stream-json",
    "--include-partial-messages",
    "--verbose",
    "--model",
    call.model || CLI_DEFAULT_MODEL,
    ...(call.effort ? ["--effort", call.effort] : []),
    "--tools",
    "",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--no-session-persistence",
    "--settings",
    JSON.stringify({ disableAllHooks: true }),
    ...(call.jsonSchema ? ["--json-schema", JSON.stringify(call.jsonSchema)] : []),
    ...(call.systemFile ? ["--system-prompt-file", call.systemFile] : call.system ? ["--system-prompt", call.system] : []),
  ];
}

type ClaudeEvent = {
  type?: string;
  subtype?: string;
  is_error?: boolean;
  result?: string;
  structured_output?: unknown;
  event?: { type?: string; delta?: { type?: string; text?: string } };
};

type CliLine = { delta: string } | { result: string; structured?: unknown } | { error: string } | null;

// One line of `claude -p --output-format stream-json`.
export function readLine(line: string): CliLine {
  let e: ClaudeEvent;
  try {
    e = JSON.parse(line) as ClaudeEvent;
  } catch {
    return null;
  }
  if (e.type === "stream_event" && e.event?.type === "content_block_delta" && e.event.delta?.type === "text_delta" && e.event.delta.text) {
    return { delta: e.event.delta.text };
  }
  if (e.type === "result") {
    return e.is_error || e.subtype !== "success"
      ? { error: e.result || `Claude Code stopped (${e.subtype})` }
      : { result: e.result ?? "", structured: e.structured_output };
  }
  return null;
}

export type RunInput = {
  system: string;
  user: string;
  model?: string;
  effort?: "low" | "medium" | "high";
  jsonSchema?: object;
  signal?: AbortSignal;
  timeoutMs?: number;
  onDelta?: (text: string) => void;
};

export type RunOutput = { text: string; structured?: unknown };

// One call through the owner's Claude Code. A sign-in failure is kept and said plainly; a success clears it.
export async function runClaudeCli(input: RunInput, env: Env = process.env): Promise<RunOutput> {
  const bin = findClaude(env);
  if (!bin) throw new ClaudeMissing();
  // The system prompt goes in a file: a long one would pass the command-line limit.
  const dir = input.system ? fs.mkdtempSync(path.join(os.tmpdir(), "drush-hour-claude-sys-")) : null;
  const systemFile = dir ? path.join(dir, "system.txt") : undefined;
  if (dir && systemFile) fs.writeFileSync(systemFile, input.system);
  try {
    const out = await spawnAndRead(
      bin,
      cliArgs({
        system: input.system,
        user: input.user,
        model: input.model || env.CLAUDE_CLI_MODEL?.trim() || CLI_DEFAULT_MODEL,
        effort: input.effort,
        jsonSchema: input.jsonSchema,
        systemFile,
      }),
      childEnv(bin, env),
      input,
    );
    markSignInOk();
    return out;
  } catch (error) {
    const message = (error as Error)?.message ?? "";
    if (isSignInProblem(message)) {
      markSignInGone();
      throw new ClaudeSignInGone({ cause: error });
    }
    throw error;
  } finally {
    if (dir) fs.rmSync(dir, { force: true, recursive: true });
  }
}

function spawnAndRead(bin: string, args: string[], env: NodeJS.ProcessEnv, input: RunInput): Promise<RunOutput> {
  const { signal, onDelta } = input;
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return new Promise<RunOutput>((resolve, reject) => {
    const child = spawn(bin, args, { cwd: workDir(), env, shell: false, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    child.stdin.on("error", () => undefined);
    child.stdin.end(input.user);

    let buffer = "";
    let written = "";
    let result: string | null = null;
    let structured: unknown;
    let failure: string | null = null;
    let err = "";
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      fn();
    };
    const onAbort = () => {
      child.kill("SIGTERM");
      finish(() => reject(new Error("The answer was stopped.")));
    };
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      finish(() => reject(new Error(`Claude did not answer within ${Math.round(timeoutMs / 1000)} seconds.`)));
    }, timeoutMs);
    const take = (line: string) => {
      const read = readLine(line);
      if (!read) return;
      if ("delta" in read) {
        if (written.length < MAX_OUTPUT) {
          written += read.delta;
          onDelta?.(read.delta);
        }
      } else if ("result" in read) {
        result = read.result;
        structured = read.structured;
      } else {
        failure = read.error;
      }
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) take(line);
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      if (err.length < 20_000) err += chunk;
    });
    child.on("error", (error) => finish(() => reject(error)));
    child.on("close", (code) => {
      if (buffer) take(buffer);
      const text = (result || written).trim();
      finish(() => {
        if (failure) reject(new Error(failure));
        else if (code === 0 && (text || structured !== undefined)) resolve({ text, structured });
        else reject(new Error(`Claude Code exited ${code}.${err ? ` ${err.trim().split("\n").slice(-2).join(" ")}` : ""}`));
      });
    });
  });
}
