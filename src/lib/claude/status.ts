// What Admin shows about the Claude connection, and the Sign in to Claude button.
import "server-only";
import { type ChildProcess, spawn } from "node:child_process";
import { childEnv, findClaude, runClaudeCli, signInGoneSince, workDir } from "./cli";

type Env = Record<string, string | undefined>;

export type ClaudeStatus = {
  installed: boolean;
  version: string | null;
  loggedIn: boolean;
  // How Claude Code on this computer signed in, in plain words.
  method: string | null;
  plan: string | null;
  // Set when a real call failed because the sign-in had gone.
  signInGoneSince: string | null;
};

const STATUS_MS = 15_000;

function readOut(bin: string, args: string[], env: Env): Promise<string> {
  return new Promise((resolve) => {
    let out = "";
    const child = spawn(bin, args, { cwd: workDir(), env: childEnv(bin, env), stdio: ["ignore", "pipe", "ignore"], shell: false });
    const timer = setTimeout(() => child.kill(), STATUS_MS);
    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.on("error", () => resolve(""));
    child.on("close", () => {
      clearTimeout(timer);
      resolve(out);
    });
  });
}

const METHOD: Record<string, string> = {
  "claude.ai": "Claude account",
  console: "Anthropic Console account",
  api_key: "Anthropic API key",
  api_key_helper: "API key helper",
  oauth_token: "Saved token",
  third_party: "Cloud provider",
};

// Reads `claude auth status --json`. Sends no prompt, so it costs nothing on the plan.
export async function claudeStatus(env: Env = process.env): Promise<ClaudeStatus> {
  const bin = findClaude(env);
  if (!bin) return { installed: false, version: null, loggedIn: false, method: null, plan: null, signInGoneSince: null };
  const [version, raw] = await Promise.all([readOut(bin, ["--version"], env), readOut(bin, ["auth", "status", "--json"], env)]);
  let read: { loggedIn?: boolean; authMethod?: string; subscriptionType?: string | null } = {};
  try {
    read = JSON.parse(raw.slice(raw.indexOf("{")));
  } catch {
    // Unknown: shown as not signed in.
  }
  const plan = read.subscriptionType ? `Claude ${read.subscriptionType[0].toUpperCase()}${read.subscriptionType.slice(1)}` : null;
  return {
    installed: true,
    version: version.trim().split(" ")[0] || null,
    loggedIn: Boolean(read.loggedIn),
    method: read.authMethod ? (METHOD[read.authMethod] ?? read.authMethod) : null,
    plan,
    signInGoneSince: signInGoneSince(),
  };
}

// One short prompt: any answer means the login works. It uses a little of the plan.
export async function testClaude(env: Env = process.env): Promise<{ ok: boolean; problem: string | null; ms: number }> {
  const started = Date.now();
  try {
    const out = await runClaudeCli({ system: "", user: "Reply with the single word OK.", effort: "low", timeoutMs: 90_000 }, env);
    return { ok: out.text.length > 0, problem: null, ms: Date.now() - started };
  } catch (error) {
    return { ok: false, problem: (error as Error).message.slice(0, 300), ms: Date.now() - started };
  }
}

const GIVE_UP_MS = 10 * 60_000;
const SETTLE_MS = 1500;
const globalForSignIn = globalThis as unknown as { claudeSignIn?: ChildProcess | null };

// Starts `claude auth login`, which opens the Claude sign-in page in the browser itself and takes the
// answer back on this computer, so no terminal is needed. A second press starts it again.
export async function startClaudeSignIn(env: Env = process.env): Promise<{ started: boolean; reason?: string }> {
  const bin = findClaude(env);
  if (!bin) return { started: false, reason: "Claude Code is not installed on this computer." };
  const raw = await readOut(bin, ["auth", "status", "--json"], env);
  let method: string | undefined;
  let subscription: string | null | undefined;
  try {
    const read = JSON.parse(raw.slice(raw.indexOf("{"))) as { authMethod?: string; subscriptionType?: string | null };
    method = read.authMethod;
    subscription = read.subscriptionType;
  } catch {
    // Unknown: the subscription sign-in, the one most owners use.
  }
  if (method === "api_key" || method === "api_key_helper") {
    return { started: false, reason: "Claude Code on this computer uses an API key, so there is no account to sign in to." };
  }
  if (method === "third_party") {
    return { started: false, reason: "Claude Code on this computer goes through a cloud provider. Sign in to that provider instead." };
  }
  if (method === "oauth_token") {
    return { started: false, reason: "Claude Code on this computer uses a saved token. Make a new one in Terminal with: claude setup-token" };
  }
  const args = ["auth", "login", method === "claude.ai" && !subscription ? "--console" : "--claudeai"];

  globalForSignIn.claudeSignIn?.kill();
  const child = spawn(bin, args, { cwd: workDir(), env: childEnv(bin, env), stdio: ["ignore", "pipe", "pipe"], shell: false });
  globalForSignIn.claudeSignIn = child;
  const giveUp = setTimeout(() => child.kill(), GIVE_UP_MS);
  child.stdout.resume();
  child.stderr.resume();
  return new Promise((resolve) => {
    let answered = false;
    const answer = (out: { started: boolean; reason?: string }) => {
      if (!answered) {
        answered = true;
        resolve(out);
      }
    };
    setTimeout(() => answer({ started: true }), SETTLE_MS);
    child.on("error", (error) => {
      clearTimeout(giveUp);
      answer({ started: false, reason: error.message });
    });
    child.on("close", (code) => {
      clearTimeout(giveUp);
      if (globalForSignIn.claudeSignIn === child) globalForSignIn.claudeSignIn = null;
      answer(code === 0 ? { started: true } : { started: false, reason: "The sign-in did not finish. Press Sign in to Claude again." });
    });
  });
}
