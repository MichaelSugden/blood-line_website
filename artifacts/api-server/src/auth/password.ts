import { randomBytes, scrypt as scryptCb, type ScryptOptions, timingSafeEqual } from "node:crypto";
import { PASSWORD_MAX, PASSWORD_MIN } from "@workspace/api-zod";
import { COMMON_PASSWORDS } from "./common-passwords";

// Password storage (auth-and-roles.md section 3): scrypt N=2^17, r=8, p=1, 16 byte salt, 64 byte key, stored as
// scrypt$<N>$<r>$<p>$<salt b64>$<hash b64> so the parameters can be raised later.

export const SCRYPT = { N: 2 ** 17, r: 8, p: 1, keyLen: 64, saltLen: 16 } as const;
// 128 * N * r bytes for N=2^17, r=8 is 128 MiB; the limit leaves room for the call's own buffers.
const MAXMEM = 256 * 1024 * 1024;

const scrypt = (password: string, salt: Buffer, keyLen: number, opts: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) => scryptCb(password.normalize("NFC"), salt, keyLen, opts, (err, key) => (err ? reject(err) : resolve(key))));

export async function hashPassword(password: string, params: { N: number; r: number; p: number } = SCRYPT): Promise<string> {
  const salt = randomBytes(SCRYPT.saltLen);
  const key = await scrypt(password, salt, SCRYPT.keyLen, { N: params.N, r: params.r, p: params.p, maxmem: MAXMEM });
  return `scrypt$${params.N}$${params.r}$${params.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export type VerifyResult = { ok: boolean; needsRehash: boolean };

export async function verifyPassword(password: string, stored: string): Promise<VerifyResult> {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(stored);
  if (!m) return { ok: false, needsRehash: false };
  const [N, r, p] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const salt = Buffer.from(m[4]!, "base64");
  const want = Buffer.from(m[5]!, "base64");
  if (N > 2 ** 20 || r > 32 || p > 16 || want.length < 16) return { ok: false, needsRehash: false };
  const got = await scrypt(password, salt, want.length, { N, r, p, maxmem: MAXMEM });
  const ok = got.length === want.length && timingSafeEqual(got, want);
  return { ok, needsRehash: ok && (N !== SCRYPT.N || r !== SCRYPT.r || p !== SCRYPT.p || want.length !== SCRYPT.keyLen) };
}

// A fixed hash to compare against for unknown emails, so both paths cost one scrypt call.
let dummy: Promise<string> | undefined;
export const dummyHash = () => (dummy ??= hashPassword(randomBytes(24).toString("base64")));

export type PasswordProblem = "too_short" | "too_long" | "same_as_email" | "too_common";

// 12 to 128 characters, any characters; not the email and not on the common list (section 3).
export function passwordProblem(password: string, email?: string): PasswordProblem | null {
  const length = [...password].length;
  if (length < PASSWORD_MIN) return "too_short";
  if (length > PASSWORD_MAX) return "too_long";
  const lower = password.trim().toLowerCase();
  if (email && lower === email.trim().toLowerCase()) return "same_as_email";
  if (COMMON_PASSWORDS.has(lower)) return "too_common";
  return null;
}
