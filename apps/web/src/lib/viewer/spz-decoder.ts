const SPZ_MAGIC = 0x5053474e; // "NGSP" little-endian
const SH_C0 = 0.28209479177387814;
const SPLAT_STRIDE_BYTES = 32;

function isGzipBuffer(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

async function gunzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream gzip is not supported in this runtime');
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function readSignedInt24LE(bytes: Uint8Array, offset: number): number {
  let val = bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
  if (val & 0x800000) {
    val |= ~0xffffff;
  }
  return val;
}

function clampByte(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(255, Math.round(v)));
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

function shToRgbByte(raw: number): number {
  // SPZ stores quantized SH DC coefficients mapped around 128
  const shDc = (raw - 128) / 255.0;
  const color = 0.5 + SH_C0 * shDc;
  return clampByte(color * 255);
}

/**
 * Decodes a Niantic SPZ v2/v3 (optionally gzipped) Gaussian Splat buffer into
 * the standard uncompressed 32-byte-per-splat `.splat` binary format consumed
 * natively by `@react-three/drei` `<Splat />`:
 * - [0..11]  Float32 LE: x, y, z
 * - [12..23] Float32 LE: scaleX, scaleY, scaleZ
 * - [24..27] Uint8: r, g, b, a
 * - [28..31] Uint8: qw, qx, qy, qz (mapped from [-1, 1] -> [0, 255])
 *
 * If the input is already a raw `.splat` buffer (multiple of 32 bytes without
 * NGSP magic), it is returned as-is.
 */
export async function decodeSpzToSplatBuffer(
  input: ArrayBuffer | Uint8Array
): Promise<Uint8Array> {
  const inputBytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (inputBytes.byteLength === 0) {
    throw new Error('Invalid SPZ/SPLAT binary format: empty buffer');
  }

  const bytes = isGzipBuffer(inputBytes) ? await gunzipBytes(inputBytes) : inputBytes;
  if (bytes.byteLength < 16) {
    throw new Error('Invalid SPZ/SPLAT binary format: buffer too short');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);

  // Passthrough when the asset is already an uncompressed `.splat` buffer
  if (magic !== SPZ_MAGIC) {
    if (bytes.byteLength >= SPLAT_STRIDE_BYTES && bytes.byteLength % SPLAT_STRIDE_BYTES === 0) {
      return bytes;
    }
    throw new Error('Invalid SPZ/SPLAT binary format: unrecognized header magic');
  }

  const version = view.getUint32(4, true);
  if (version !== 2 && version !== 3) {
    throw new Error(`Unsupported SPZ version: ${version}`);
  }

  const numPoints = view.getUint32(8, true);
  const shDegree = bytes[12];
  const fractionalBits = bytes[13];
  // bytes[14] = flags, bytes[15] = reserved

  if (numPoints === 0 || numPoints > 5_000_000) {
    throw new Error(`Invalid SPZ point count: ${numPoints} (allowed: 1..5000000)`);
  }
  if (shDegree > 3) {
    throw new Error(`Unsupported SPZ shDegree: ${shDegree} (allowed: 0..3)`);
  }
  if (fractionalBits > 24) {
    throw new Error(`Invalid SPZ fractionalBits: ${fractionalBits} (allowed: 0..24)`);
  }

  const positionsOffset = 16;
  const positionsSize = numPoints * 9; // 3 * int24 (3 bytes)
  const alphasOffset = positionsOffset + positionsSize;
  const alphasSize = numPoints;
  const colorsOffset = alphasOffset + alphasSize;
  const colorsSize = numPoints * 3;
  const scalesOffset = colorsOffset + colorsSize;
  const scalesSize = numPoints * 3;
  const rotationsOffset = scalesOffset + scalesSize;
  const rotationsSize = numPoints * 3;

  const minRequiredBytes = rotationsOffset + rotationsSize;
  if (bytes.byteLength < minRequiredBytes) {
    throw new Error(
      `Truncated SPZ payload: expected at least ${minRequiredBytes} bytes for ${numPoints} points, got ${bytes.byteLength} (shDegree=${shDegree})`
    );
  }

  const posScale = 1 / Math.pow(2, fractionalBits);
  const out = new Uint8Array(numPoints * SPLAT_STRIDE_BYTES);
  const outView = new DataView(out.buffer, out.byteOffset, out.byteLength);

  for (let i = 0; i < numPoints; i++) {
    const outOff = i * SPLAT_STRIDE_BYTES;

    // 1. Positions (int24 LE / 2^fractionalBits)
    const pOff = positionsOffset + i * 9;
    const x = readSignedInt24LE(bytes, pOff) * posScale;
    const y = readSignedInt24LE(bytes, pOff + 3) * posScale;
    const z = readSignedInt24LE(bytes, pOff + 6) * posScale;
    outView.setFloat32(outOff, x, true);
    outView.setFloat32(outOff + 4, y, true);
    outView.setFloat32(outOff + 8, z, true);

    // 2. Scales (log-quantized uint8 -> exp(u8 / 16 - 10))
    const sOff = scalesOffset + i * 3;
    const sx = Math.exp(bytes[sOff] / 16.0 - 10.0);
    const sy = Math.exp(bytes[sOff + 1] / 16.0 - 10.0);
    const sz = Math.exp(bytes[sOff + 2] / 16.0 - 10.0);
    outView.setFloat32(outOff + 12, sx, true);
    outView.setFloat32(outOff + 16, sy, true);
    outView.setFloat32(outOff + 20, sz, true);

    // 3. Colors (uint8 SH DC -> RGB) + Alpha (uint8 logit -> sigmoid)
    const cOff = colorsOffset + i * 3;
    out[outOff + 24] = shToRgbByte(bytes[cOff]);
    out[outOff + 25] = shToRgbByte(bytes[cOff + 1]);
    out[outOff + 26] = shToRgbByte(bytes[cOff + 2]);
    const alphaLogit = (bytes[alphasOffset + i] - 127.5) / 32.0;
    out[outOff + 27] = clampByte(sigmoid(alphaLogit) * 255);

    // 4. Rotation quaternion (compact xyz uint8 -> reconstruct positive w)
    const rOff = rotationsOffset + i * 3;
    const qx = bytes[rOff] / 127.5 - 1.0;
    const qy = bytes[rOff + 1] / 127.5 - 1.0;
    const qz = bytes[rOff + 2] / 127.5 - 1.0;
    const lenSq = qx * qx + qy * qy + qz * qz;
    const qw = Math.sqrt(Math.max(0, 1.0 - lenSq));

    out[outOff + 28] = clampByte(qw * 128 + 128);
    out[outOff + 29] = clampByte(qx * 128 + 128);
    out[outOff + 30] = clampByte(qy * 128 + 128);
    out[outOff + 31] = clampByte(qz * 128 + 128);
  }

  return out;
}
