import { isSafeAddress, type Mailbox } from "./address";
import { logProvider, type MailLogger, type MailProvider, resendProvider } from "./providers";

export * from "./address";
export * from "./message";
export * from "./inspect";
export * from "./providers";

export class MailConfigError extends Error {}

export type MailConfig = { provider: MailProvider; from: Mailbox; to: string[] };

const FROM_NAME = "Bloodline website";
const LOG_FROM = "website@bloodline.invalid";
const RESEND_URL = "https://api.resend.com";

// https anywhere; plain http only to this machine (a local test server).
function apiBase(raw: string | undefined): string {
  if (!raw) return RESEND_URL;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new MailConfigError("RESEND_BASE_URL is not a URL");
  }
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && loopback)) throw new MailConfigError("RESEND_BASE_URL must be https (or http on this machine)");
  if (u.username || u.password || u.search || u.hash) throw new MailConfigError("RESEND_BASE_URL must be a plain origin and path");
  return u.toString().replace(/\/$/, "");
}

// Recipients for a notification: the admin settings list first, CONTACT_TO only when that list is empty.
export function pickRecipients(settings: readonly string[] | null | undefined, fallback: readonly string[]): string[] {
  const own = (settings ?? []).map((a) => a.trim()).filter(Boolean);
  return own.length ? own : [...fallback];
}

// Provider from the environment (ruling R4): resend only when RESEND_API_KEY is set, otherwise the log provider.
export function mailFromEnv(env: NodeJS.ProcessEnv, logger: MailLogger, opts: { fetch?: typeof fetch } = {}): MailConfig {
  const to = (env.CONTACT_TO ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (to.some((a) => !isSafeAddress(a))) throw new MailConfigError("CONTACT_TO holds an address the header rule refuses");
  const fromAddress = env.MAIL_FROM?.trim() ?? "";
  if (fromAddress && !isSafeAddress(fromAddress)) throw new MailConfigError("MAIL_FROM must be a bare address, for example no-reply@example.com");
  const key = env.RESEND_API_KEY?.trim();
  if (key) {
    if (!fromAddress) throw new MailConfigError("RESEND_API_KEY is set but MAIL_FROM is not");
    const provider = resendProvider({ apiKey: key, baseUrl: apiBase(env.RESEND_BASE_URL?.trim()), fetch: opts.fetch }, logger);
    return { provider, from: { name: FROM_NAME, address: fromAddress }, to };
  }
  return { provider: logProvider(logger), from: { name: FROM_NAME, address: fromAddress || LOG_FROM }, to };
}
