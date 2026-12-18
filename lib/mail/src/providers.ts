import { headerValues, type MailMessage, toRaw } from "./message";

// A send succeeds only with the provider's message id; a failure carries a short code, never a reply body.
export type SendResult = { ok: true; id: string } | { ok: false; code: string };

export type MailLogger = {
  info: (obj: object, msg: string) => void;
  warn: (obj: object, msg: string) => void;
  debug: (obj: object, msg: string) => void;
};

export interface MailProvider {
  readonly name: "log" | "resend";
  send(msg: MailMessage): Promise<SendResult>;
}

// Development default: writes the message to the log and sends nothing. The body (visitor data) only at debug level.
export function logProvider(logger: MailLogger): MailProvider {
  return {
    name: "log",
    async send(msg) {
      const h = headerValues(msg);
      logger.info({ provider: "log", to: h.to, subject: h.subject, messageId: msg.messageId }, "mail logged, not sent");
      logger.debug({ provider: "log", raw: toRaw(msg) }, "mail logged, raw message");
      return { ok: true, id: msg.messageId };
    },
  };
}

export type ResendOptions = {
  apiKey: string;
  baseUrl: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
};

const SAFE_ID = /^[A-Za-z0-9._-]{1,128}$/;
const MAX_REPLY = 64 * 1024;

// Resend's HTTP API (POST /emails). Success is read from the returned id, not from the status alone.
export function resendProvider(opts: ResendOptions, logger: MailLogger): MailProvider {
  const doFetch = opts.fetch ?? fetch;
  const url = `${opts.baseUrl.replace(/\/$/, "")}/emails`;
  return {
    name: "resend",
    async send(msg) {
      const h = headerValues(msg);
      const payload = { from: h.from, to: h.to, subject: h.subject, text: msg.text, reply_to: h.replyTo ?? undefined };
      let res: Response;
      try {
        res = await doFetch(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
          redirect: "error",
        });
      } catch (error) {
        const code = (error as Error).name === "TimeoutError" ? "timeout" : "network";
        logger.warn({ provider: "resend", code }, "mail send failed");
        return { ok: false, code };
      }
      if (res.status < 200 || res.status > 299) {
        await res.body?.cancel().catch(() => undefined);
        const code = `resend-${res.status}`;
        logger.warn({ provider: "resend", code }, "mail send failed");
        return { ok: false, code };
      }
      let id: unknown;
      try {
        const text = await res.text();
        id = text.length <= MAX_REPLY ? (JSON.parse(text) as { id?: unknown }).id : undefined;
      } catch {
        id = undefined;
      }
      if (typeof id !== "string" || !SAFE_ID.test(id)) {
        const code = `resend-${res.status}-rejected`;
        logger.warn({ provider: "resend", code }, "mail send failed");
        return { ok: false, code };
      }
      logger.info({ provider: "resend", to: h.to, subject: h.subject, messageId: id }, "mail sent");
      return { ok: true, id };
    },
  };
}
