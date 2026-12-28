import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeSpzToSplatBuffer } from '@/lib/viewer/spz-decoder';

function writeInt24LE(buf: Uint8Array, offset: number, value: number) {
  const v = value & 0xffffff;
  buf[offset] = v & 0xff;
  buf[offset + 1] = (v >> 8) & 0xff;
  buf[offset + 2] = (v >> 16) & 0xff;
}

describe('SPZ v2 -> SPLAT decoder', () => {
  it('decodes gzipped SPZ v2 binary into 32-byte-per-splat buffer', async () => {
    const numPoints = 2;
    const fractionalBits = 12; // scale = 4096
    const raw = new Uint8Array(16 + numPoints * 19);
    const view = new DataView(raw.buffer);

    view.setUint32(0, 0x5053474e, true); // "NGSP"
    view.setUint32(4, 2, true); // version 2
    view.setUint32(8, numPoints, true);
    raw[12] = 0; // shDegree
    raw[13] = fractionalBits;
    raw[14] = 0;
    raw[15] = 0;

    // Positions (int24 LE)
    writeInt24LE(raw, 16, 1 * (1 << fractionalBits)); // x = 1.0
    writeInt24LE(raw, 19, 2 * (1 << fractionalBits)); // y = 2.0
    writeInt24LE(raw, 22, -1 * (1 << fractionalBits)); // z = -1.0

    writeInt24LE(raw, 25, 0);
    writeInt24LE(raw, 28, 0);
    writeInt24LE(raw, 31, 0);

    // Alphas
    raw[34] = 255;
    raw[35] = 128;

    // Colors
    raw[36] = 200;
    raw[37] = 128;
    raw[38] = 50;

    // Scales
    raw[42] = 160;
    raw[43] = 160;
    raw[44] = 160;

    // Rotations
    raw[48] = 128;
    raw[49] = 128;
    raw[50] = 128;

    const gzipped = gzipSync(raw);
    const splat = await decodeSpzToSplatBuffer(new Uint8Array(gzipped));

    expect(splat.byteLength).toBe(numPoints * 32);
    const outView = new DataView(splat.buffer, splat.byteOffset, splat.byteLength);
    expect(outView.getFloat32(0, true)).toBeCloseTo(1.0, 3);
    expect(outView.getFloat32(4, true)).toBeCloseTo(2.0, 3);
    expect(outView.getFloat32(8, true)).toBeCloseTo(-1.0, 3);
    expect(splat[27]).toBeGreaterThan(240); // high alpha
  });

  it('passes through valid raw .splat buffer unchanged', async () => {
    const rawSplat = new Uint8Array(64); // 2 * 32 bytes
    const out = await decodeSpzToSplatBuffer(rawSplat);
    expect(out.byteLength).toBe(64);
  });

  it('rejects empty or unrecognized binary payload', async () => {
    await expect(decodeSpzToSplatBuffer(new Uint8Array())).rejects.toThrow();
    await expect(decodeSpzToSplatBuffer(new Uint8Array(17))).rejects.toThrow();
  });

  it('rejects SPZ payloads exceeding safe bounds (fractionalBits > 24 or huge numPoints)', async () => {
    const hugeHeader = new Uint8Array(16);
    const hugeView = new DataView(hugeHeader.buffer);
    hugeView.setUint32(0, 0x5053474e, true);
    hugeView.setUint32(4, 2, true);
    hugeView.setUint32(8, 10_000_000, true); // exceeds 5M cap
    hugeHeader[12] = 0;
    hugeHeader[13] = 12;
    await expect(decodeSpzToSplatBuffer(hugeHeader)).rejects.toThrow(/point count/i);

    const badFrac = new Uint8Array(16);
    const badView = new DataView(badFrac.buffer);
    badView.setUint32(0, 0x5053474e, true);
    badView.setUint32(4, 2, true);
    badView.setUint32(8, 1, true);
    badFrac[12] = 0;
    badFrac[13] = 31; // > 24
    await expect(decodeSpzToSplatBuffer(badFrac)).rejects.toThrow(/fractionalBits/i);
  });
});
