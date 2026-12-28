import { read, pulse, pause } from './strip-device.js';
import { luminance, positions } from './optical.js';

export function observe(map, id, ref, before, during, after) {
  let moved = 0,
    changed = 0;
  for (let i = 0; i < map.length; i++) {
    if (Math.abs(before[i] - after[i]) > 22 || Math.abs(before[i] - ref[i]) > 32) {
      moved++;
      continue;
    }
    if (Math.min(before[i], after[i]) - during[i] < 32) continue;
    changed++;
    map[i] = map[i] ? 255 : id;
  }
  if (moved > map.length * 0.2 || changed > map.length * 0.45) throw new Error('motion');
}

export async function scan({ device, segments, snap, signal, report, delay = pause }) {
  const check = () => {
    if (signal.aborted) throw new Error('stopped');
  };
  check();
  for (const id of segments) if (read(device.state(id)) < 128) throw new Error('steady');
  const still = snap(),
    reference = luminance(still),
    map = new Uint8Array(reference.length);
  async function measure(n, labels) {
    check();
    const before = luminance(snap());
    const during = await pulse(device, segments[n - 1], () => luminance(snap()), signal, delay);
    check();
    await delay(1200);
    check();
    observe(labels, n, reference, before, during, luminance(snap()));
  }
  for (let n = 1; n <= segments.length; n++) {
    check();
    report(n, false);
    await measure(n, map);
  }
  const labels = map.map((v) => (v === 255 ? 0 : v));
  const matches = positions(labels, still.width);
  if (!matches.length) throw new Error('ambiguous');
  return { still, labels, matches };
}
