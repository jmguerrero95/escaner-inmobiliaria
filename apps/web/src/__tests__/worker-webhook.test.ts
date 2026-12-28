import { describe, expect, it } from 'vitest';
import { signWorkerPayload, verifyWorkerSignature } from '@/lib/worker/webhook-auth';

describe('worker callback HMAC-SHA256 verification', () => {
  const secret = 'super-secret-hmac-key';
  const rawBody = JSON.stringify({ job_id: '1', status: 'completed' });
  const nowMs = 1_700_000_000_000;
  const ts = String(Math.floor(nowMs / 1000));

  it('accepts a valid fresh signature', () => {
    const sig = signWorkerPayload(rawBody, secret, ts);
    expect(
      verifyWorkerSignature({
        rawBody,
        signatureHeader: sig,
        timestampHeader: ts,
        secret,
        nowMs,
      })
    ).toEqual({ valid: true });
  });

  it('rejects tampered payload', () => {
    const sig = signWorkerPayload(rawBody, secret, ts);
    const res = verifyWorkerSignature({
      rawBody: JSON.stringify({ job_id: '1', status: 'failed' }),
      signatureHeader: sig,
      timestampHeader: ts,
      secret,
      nowMs,
    });
    expect(res.valid).toBe(false);
    expect(res.reason).toBe('signature_mismatch');
  });

  it('rejects expired timestamp (> 5 minutes skew)', () => {
    const oldTs = String(Math.floor(nowMs / 1000) - 600);
    const sig = signWorkerPayload(rawBody, secret, oldTs);
    const res = verifyWorkerSignature({
      rawBody,
      signatureHeader: sig,
      timestampHeader: oldTs,
      secret,
      nowMs,
    });
    expect(res.valid).toBe(false);
    expect(res.reason).toBe('timestamp_expired');
  });

  it('rejects missing headers or secret', () => {
    expect(
      verifyWorkerSignature({
        rawBody,
        signatureHeader: null,
        timestampHeader: ts,
        secret,
        nowMs,
      }).reason
    ).toBe('missing_headers');

    expect(
      verifyWorkerSignature({
        rawBody,
        signatureHeader: 'sha256=abc',
        timestampHeader: ts,
        secret: '',
        nowMs,
      }).reason
    ).toBe('missing_secret');
  });
});
