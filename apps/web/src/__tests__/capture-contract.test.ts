import { readFileSync } from 'node:fs';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../..');
const schemaPath = path.join(repoRoot, 'apps/android-capture/capture-contract.schema.json');
const posesExamplePath = path.join(repoRoot, 'apps/android-capture/examples/poses.example.json');
const sensorsExamplePath = path.join(
  repoRoot,
  'apps/android-capture/examples/sensors.example.json'
);

const schema = JSON.parse(readFileSync(schemaPath, 'utf-8'));
const posesExample = JSON.parse(readFileSync(posesExamplePath, 'utf-8'));
const sensorsExample = JSON.parse(readFileSync(sensorsExamplePath, 'utf-8'));

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const validate = ajv.compile(schema);

describe('android capture-contract.schema.json', () => {
  it('validates poses.example.json and sensors.example.json', () => {
    expect(validate(posesExample)).toBe(true);
    expect(validate(sensorsExample)).toBe(true);
  });

  it('rejects invalid arcore_capture_level outside {1, 2}', () => {
    const invalid = { ...posesExample, arcore_capture_level: 3 };
    expect(validate(invalid)).toBe(false);
  });

  it('rejects absolute URL in frame image_file', () => {
    const invalid = {
      ...posesExample,
      frames: [
        {
          ...posesExample.frames[0],
          image_file: 'https://storage.example.com/frame_000000.jpg',
        },
      ],
    };
    expect(validate(invalid)).toBe(false);
  });

  it('rejects sensors document missing ultrasound_self_test', () => {
    const invalid = { ...sensorsExample };
    delete (invalid as Record<string, unknown>).ultrasound_self_test;
    expect(validate(invalid)).toBe(false);
  });
});
