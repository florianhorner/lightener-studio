import { identify, luminance } from './optical.js';

// A candidate must dim during its own pulse and return to the same level.
// If two different pulses explain a pixel, keep it unknown.
export function observe(labels, id, before, during, after) {
  let changed = 0;
  let unstable = 0;
  for (let i = 0; i < labels.length; i++) {
    if (Math.abs(before[i] - after[i]) > 18) {
      unstable++;
      continue;
    }
    if (Math.min(before[i], after[i]) - during[i] < 32) continue;
    changed++;
    labels[i] = labels[i] ? 255 : id;
  }
  if (unstable > labels.length * 0.25)
    throw new Error('View or lighting changed. Check the strip and keep the camera fixed.');
  if (changed > labels.length * 0.45)
    throw new Error(
      'Too much of the image changed. Check for linked brightness or camera movement.'
    );
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function scanStrip({
  hardware,
  still,
  capture,
  current,
  say,
  delay = pause,
  single = false,
  target = null,
}) {
  const labels = new Uint8Array(still.width * still.height);
  const reference = luminance(still);
  const { segments } = hardware;
  const total = single ? 1 : segments.length;
  for (let i = 0; i < total; i++) {
    if (!current()) return null;
    const id = i + 1;
    say('Testing ' + id + ' of ' + total + ' · ' + segments[i]);
    const before = luminance(capture());
    const { number } = await hardware.call('pulse', { segment: id, expected: segments });
    if (!current()) return null;
    const start = performance.now();
    await delay(1450);
    if (!current()) return null;
    const during = luminance(capture());
    const late = performance.now() - start > 2500;
    const { restored } = await hardware.call('finish', { number });
    if (!restored)
      throw new Error('Restore not confirmed for ' + segments[i] + '. Check the strip.');
    if (late) throw new Error('Camera delayed. Keep the screen awake and try again.');
    if (!current()) return null;
    await delay(1250);
    if (!current()) return null;
    const after = luminance(capture());
    observe(labels, id, before, during, after);
    for (let n = 0; n < labels.length; n++) {
      if (labels[n] === id && Math.abs(reference[n] - before[n]) > 24) labels[n] = 255;
    }
    if (target && identify(labels, still.width, target.x, target.y) === id) break;
  }
  return labels.map((id) => (id === 255 ? 0 : id));
}
