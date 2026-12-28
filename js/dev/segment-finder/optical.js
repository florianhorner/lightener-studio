// Four data bits plus even parity. Each bit is read twice with opposite
// brightness, so a dark wall or a steady light has no valid signature.
export const steps = 10;

export function bright(id, step) {
  const value = id - 1;
  const bit = step >> 1;
  const data = bit < 4 ? value >> bit : value ^ (value >> 1) ^ (value >> 2) ^ (value >> 3);
  return Boolean((data ^ step) & 1);
}

export function pattern(count, step) {
  return Array.from({ length: count }, (_, i) => i + 1).filter((id) => bright(id, step));
}

export function decode(samples, count) {
  if (samples.length !== steps || !samples.every(Number.isFinite)) return null;
  let value = 0;
  let parity = 0;
  for (let i = 0; i < steps; i += 2) {
    const delta = samples[i] - samples[i + 1];
    if (Math.abs(delta) < 24) return null;
    if (delta > 0) {
      parity ^= 1;
      if (i < 8) value |= 1 << (i / 2);
    }
  }
  return !parity && value < count ? value + 1 : null;
}

export function luminance({ data }) {
  const pixels = new Uint8Array(data.length / 4);
  for (let i = 0; i < pixels.length; i++) {
    pixels[i] = (54 * data[4 * i] + 183 * data[4 * i + 1] + 19 * data[4 * i + 2]) >> 8;
  }
  return pixels;
}

// Keep only one byte per pixel after capture. Zero means no reliable match.
export function labelMap(frames, count) {
  if (frames.length !== steps) throw new Error('Incomplete scan');
  const labels = new Uint8Array(frames[0].length);
  const samples = new Array(steps);
  for (let i = 0; i < labels.length; i++) {
    for (let n = 0; n < steps; n++) samples[n] = frames[n][i];
    labels[i] = decode(samples, count) ?? 0;
  }
  return labels;
}

// Vote on individual pixels. Averaging the whole patch first can turn two
// neighbouring signatures into a third, unrelated segment.
export function identify(labels, width, x, y) {
  if (!labels) return null;
  const votes = new Map();
  let total = 0;
  for (let row = y - 5; row <= y + 5; row++) {
    for (let col = x - 5; col <= x + 5; col++) {
      if (col < 0 || col >= width || row < 0 || row >= labels.length / width) continue;
      total++;
      const id = labels[row * width + col];
      if (id) votes.set(id, (votes.get(id) ?? 0) + 1);
    }
  }
  for (const [id, n] of votes) {
    if (total && n >= total * 0.75) return id;
  }
  return null;
}

// Sample a coarse grid on the frozen view. Put each badge on a measured
// point near the centre, never in the empty space inside a bend.
export function positions(labels, width) {
  const groups = new Map();
  for (let y = 6; y < labels.length / width - 5; y += 8) {
    for (let x = 6; x < width - 5; x += 8) {
      const id = labels[y * width + x];
      if (!id) continue;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push({ x, y });
    }
  }
  const matches = [];
  for (const [id, points] of groups) {
    if (points.length < 4) continue;
    const cx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const cy = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    const distance = (p) => (p.x - cx) ** 2 + (p.y - cy) ** 2;
    const centre = points
      .sort((a, b) => distance(a) - distance(b))
      .find((p) => identify(labels, width, p.x, p.y) === id);
    if (centre) matches.push({ id, ...centre });
  }
  return matches.sort((a, b) => a.id - b.id);
}
