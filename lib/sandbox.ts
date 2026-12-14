/**
 * Vercel Sandbox helpers for the ADMIN agent only.
 *
 * Nothing in the storefront agent imports this module. Commands run inside
 * the Sandbox microVM, never in the Next.js server process, and no project
 * environment variable is passed to the sandbox (no `env` option is set on
 * create or on runCommand). The SDK authenticates with Vercel OIDC
 * (VERCEL_OIDC_TOKEN locally via `vercel env pull`; automatic on Vercel).
 *
 * Persistence pattern (simplest in the guide): ONE named, persistent sandbox.
 * When it stops, the SDK snapshots its filesystem; the next `Sandbox.get`
 * (or any command) resumes from that snapshot. Chat turns and conversations
 * therefore share /vercel/sandbox, including memories.md.
 */
import { Sandbox } from "@vercel/sandbox";

export const SANDBOX_NAME = "admin-agent-sandbox";
export const MEMORY_FILE = "memories.md";

// Limits (see DECISIONS.md, "Sandbox e memória").
export const MAX_COMMAND_CHARS = 8_000;
export const COMMAND_TIMEOUT_MS = 30_000;
export const MAX_OUTPUT_CHARS = 10_000; // per stream
export const MAX_MEMORY_FILE_CHARS = 20_000;
export const MAX_MEMORY_ENTRY_CHARS = 300;
const MEMORY_PROMPT_CHARS = 8_000;

export async function createOrGetSandbox(name: string = SANDBOX_NAME): Promise<Sandbox> {
  try {
    return await Sandbox.get({ name });
  } catch {
    try {
      return await Sandbox.create({
        name,
        snapshotExpiration: 7 * 24 * 60 * 60 * 1000, // 7 days
        timeout: 45 * 60 * 1000, // 45 minutes per session
      });
    } catch {
      // Lost a create race with a concurrent request: the sandbox exists now.
      return await Sandbox.get({ name });
    }
  }
}

function truncate(text: string, max: number) {
  return text.length > max
    ? { text: text.slice(0, max), truncated: true }
    : { text, truncated: false };
}

export type BashResult = {
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  truncated: boolean;
  timedOut: boolean;
  error?: string;
};

/** Runs one command in the sandbox. Never throws; details are logged server-side only. */
export async function runInSandbox(command: string): Promise<BashResult> {
  const base = { command, stdout: "", stderr: "", exitCode: null, truncated: false, timedOut: false };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), COMMAND_TIMEOUT_MS + 5_000);
  try {
    const sandbox = await createOrGetSandbox();
    const started = Date.now();
    const result = await sandbox.runCommand("bash", ["-c", command], {
      signal: controller.signal,
      timeoutMs: COMMAND_TIMEOUT_MS,
    });
    const [out, err] = await Promise.all([result.stdout(), result.stderr()]);
    const o = truncate(out, MAX_OUTPUT_CHARS);
    const e = truncate(err, MAX_OUTPUT_CHARS);
    // SIGKILL on timeout surfaces as exit code 137 (or the elapsed time reaching the limit).
    const timedOut = result.exitCode === 137 && Date.now() - started >= COMMAND_TIMEOUT_MS - 500;
    return {
      ...base,
      stdout: o.text,
      stderr: e.text,
      exitCode: result.exitCode,
      truncated: o.truncated || e.truncated,
      timedOut,
    };
  } catch (err) {
    console.error("[admin-sandbox] bash failed", err);
    return { ...base, error: "The sandbox could not run the command. Try again later." };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reads memories.md. Runs as a durable step so the workflow can call it at the
 * top of every run. Returns null when there is no file yet or the sandbox is
 * unavailable (the chat must keep working without memory).
 */
export async function readMemories(): Promise<string | null> {
  "use step";
  try {
    const sandbox = await createOrGetSandbox();
    const buffer = await sandbox.readFileToBuffer({ path: MEMORY_FILE });
    if (!buffer) return null;
    const text = new TextDecoder().decode(buffer).trim();
    if (!text) return null;
    // Keep the most recent entries when the file outgrows the prompt budget.
    return text.length > MEMORY_PROMPT_CHARS ? text.slice(-MEMORY_PROMPT_CHARS) : text;
  } catch (err) {
    console.error("[admin-sandbox] readMemories failed", err);
    return null;
  }
}

// Refuses text that looks like a credential, a key or personal data.
const SENSITIVE: RegExp[] = [
  /pass(word|wd)?\b|senha|secret|segredo|token|api[_\s-]?key|chave|bearer|credential|credencial/i,
  /\b(vck_|sk-|ghp_|xox[abp]-|AKIA)[A-Za-z0-9_-]*/,
  /-----BEGIN [A-Z ]+-----/,
  /[A-Za-z0-9_+/=-]{32,}/, // long opaque strings
  /[\w.+-]+@[\w-]+\.[\w.-]+/, // e-mail addresses
  /\+?\d[\d\s().-]{8,}\d/, // phone-like numbers
];

export type SaveMemoryResult = { saved: boolean; reason?: string };

export async function appendMemory(entry: string): Promise<SaveMemoryResult> {
  const clean = entry.replace(/\s+/g, " ").trim();
  if (!clean) return { saved: false, reason: "Empty memory." };
  if (clean.length > MAX_MEMORY_ENTRY_CHARS) {
    return { saved: false, reason: `Memory is too long (max ${MAX_MEMORY_ENTRY_CHARS} characters).` };
  }
  if (SENSITIVE.some((re) => re.test(clean))) {
    return {
      saved: false,
      reason: "Refused: memories must not contain passwords, keys, secrets or personal data.",
    };
  }
  try {
    const sandbox = await createOrGetSandbox();
    const current = (await sandbox.readFileToBuffer({ path: MEMORY_FILE })) ?? Buffer.alloc(0);
    const existing = new TextDecoder().decode(current);
    const line = `- ${new Date().toISOString().slice(0, 10)}: ${clean}\n`;
    if (existing.length + line.length > MAX_MEMORY_FILE_CHARS) {
      return { saved: false, reason: "The memory file is full. Ask the admin which entries to drop." };
    }
    await sandbox.writeFiles([{ path: MEMORY_FILE, content: existing + line }]);
    return { saved: true };
  } catch (err) {
    console.error("[admin-sandbox] appendMemory failed", err);
    return { saved: false, reason: "The memory could not be saved right now." };
  }
}
