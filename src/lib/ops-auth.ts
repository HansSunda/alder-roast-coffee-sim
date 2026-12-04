import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";

export const OPS_COOKIE_NAME = "alder_ops_session";

function getSigningKey(): string {
  return process.env.OPS_API_SECRET || process.env.OPS_ADMIN_PASSCODE || "fallback-dev-key";
}

export function getExpectedPasscode(): string {
  return process.env.OPS_ADMIN_PASSCODE || "roast-ops-2026";
}

export function createOpsSessionToken(): string {
  const expiresAt = Date.now() + 1000 * 60 * 60 * 24 * 7; // 7 days
  const payload = `${expiresAt}.${crypto.randomBytes(12).toString("hex")}`;
  const sig = crypto.createHmac("sha256", getSigningKey()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function verifyOpsSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const payload = `${expStr}.${nonce}`;
  const expectedSig = crypto.createHmac("sha256", getSigningKey()).update(payload).digest("hex");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function isOpsAuthenticated(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(OPS_COOKIE_NAME)?.value;
  return verifyOpsSessionToken(token);
}
