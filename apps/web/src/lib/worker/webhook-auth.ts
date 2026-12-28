import { createHmac, timingSafeEqual } from 'node:crypto';

export const WORKER_SIGNATURE_HEADER = 'x-inmo3d-signature';
export const WORKER_TIMESTAMP_HEADER = 'x-inmo3d-timestamp';

export function signWorkerPayload(
  rawBody: string,
  secret: string,
  timestampSec: string
): string {
  const mac = createHmac('sha256', secret);
  mac.update(`${timestampSec}.${rawBody}`);
  return `sha256=${mac.digest('hex')}`;
}

export interface VerifyWorkerSignatureResult {
  valid: boolean;
  reason?:
    | 'missing_secret'
    | 'missing_headers'
    | 'invalid_timestamp'
    | 'timestamp_expired'
    | 'signature_mismatch';
}

export function verifyWorkerSignature({
  rawBody,
  signatureHeader,
  timestampHeader,
  secret,
  maxSkewSeconds = 300,
  nowMs = Date.now(),
}: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  timestampHeader: string | null | undefined;
  secret: string | null | undefined;
  maxSkewSeconds?: number;
  nowMs?: number;
}): VerifyWorkerSignatureResult {
  if (!secret) {
    return { valid: false, reason: 'missing_secret' };
  }
  if (!signatureHeader || !timestampHeader) {
    return { valid: false, reason: 'missing_headers' };
  }

  const tsNum = Number(timestampHeader);
  if (!Number.isFinite(tsNum) || tsNum <= 0) {
    return { valid: false, reason: 'invalid_timestamp' };
  }

  const nowSec = nowMs / 1000;
  if (Math.abs(nowSec - tsNum) > maxSkewSeconds) {
    return { valid: false, reason: 'timestamp_expired' };
  }

  const expected = signWorkerPayload(rawBody, secret, timestampHeader.trim());
  const provided = signatureHeader.trim();

  const expectedBuf = Buffer.from(expected, 'utf-8');
  const providedBuf = Buffer.from(provided, 'utf-8');

  if (expectedBuf.byteLength !== providedBuf.byteLength) {
    return { valid: false, reason: 'signature_mismatch' };
  }

  if (!timingSafeEqual(expectedBuf, providedBuf)) {
    return { valid: false, reason: 'signature_mismatch' };
  }

  return { valid: true };
}
