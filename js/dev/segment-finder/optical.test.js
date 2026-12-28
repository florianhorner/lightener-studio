import { describe, expect, it } from 'vitest';
import {
  labelMap,
  bright,
  decode,
  identify,
  luminance,
  pattern,
  positions,
  steps,
} from './optical.js';

const signal = (id) => Array.from({ length: steps }, (_, i) => (bright(id, i) ? 176 + i : 60 - i));

describe('optical segment finder', () => {
  for (const count of [15, 16]) {
    it('round trips ' + count + ' segments with gain drift and one-bit error detection', () => {
      for (let id = 1; id <= count; id++) {
        const samples = signal(id);
        expect(decode(samples, count)).toBe(id);
        for (let i = 0; i < steps; i += 2) {
          const corrupted = samples.slice();
          [corrupted[i], corrupted[i + 1]] = [samples[i + 1], samples[i]];
          expect(decode(corrupted, count)).toBeNull();
          expect(pattern(count, i).includes(id)).not.toBe(pattern(count, i + 1).includes(id));
        }
      }
    });
  }
  it('rejects weak, incomplete, saturated and out-of-group signals', () => {
    for (const samples of [
      signal(16),
      signal(1).slice(1),
      Array(10).fill(255),
      signal(2).map((v) => v / 10),
      [NaN, ...signal(1).slice(1)],
    ]) {
      expect(decode(samples, 15)).toBeNull();
    }
  });
  it('reads pixel brightness independently of alpha', () => {
    expect([...luminance({ data: [0, 0, 0, 255, 255, 255, 255, 0] })]).toEqual([0, 255]);
  });
  it('does not assign a mixed patch or an absent segment', () => {
    const frames = signal(3).map((value, i) =>
      Uint8Array.from({ length: 64 * 32 }, (_, j) => (j % 64 < 32 ? value : signal(9)[i]))
    );
    expect(identify(labelMap(frames, 16), 64, 31, 16)).toBeNull();
    expect(identify(labelMap(frames, 16), 64, 0, 0)).toBe(3);
    expect(identify(labelMap(frames, 16), 64, 63, 31)).toBe(9);
    expect(positions(labelMap(frames, 16), 64).map((p) => p.id)).toEqual([3, 9]);
  });
});

it('retains a one-pixel strip but rejects isolated noise and nearby background', () => {
  const labels = new Uint8Array(100 * 60);
  for (let x = 15; x < 80; x++) labels[11 * 100 + x] = 9;
  for (let x = 20; x < 27; x++) labels[44 * 100 + x] = 3;
  expect(positions(labels, 100)).toEqual([{ id: 9, x: 47, y: 11 }]);
  expect(identify(labels, 100, 47, 11)).toBe(9);
  expect(identify(labels, 100, 47, 14)).toBeNull();
});
