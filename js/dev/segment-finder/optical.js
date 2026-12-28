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
  // At room distance the strip may be only one or two pixels wide.
  // Require a coherent run through the tap and no competing ID nearby.
  const centre = labels[y * width + x];
  if (centre && votes.size === 1 && votes.get(centre) >= 10) return centre;
  return null;
}

// Keep the strongest connected response per entity. A sparse sampling grid
// can miss a narrow strip completely. Isolated specks never create markers.
export function positions(labels, width) {
  const best = new Map();
  const visited = new Uint8Array(labels.length);
  const queue = new Uint32Array(labels.length);
  const height = labels.length / width;
  for (let root = 0; root < labels.length; root++) {
    const id = labels[root];
    if (!id || visited[root]) continue;
    let size = 1,
      sx = 0,
      sy = 0;
    queue[0] = root;
    visited[root] = 1;
    for (let i = 0; i < size; i++) {
      const index = queue[i],
        x = index % width,
        y = Math.floor(index / width);
      sx += x;
      sy += y;
      for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
          const next = row * width + col;
          if (!visited[next] && labels[next] === id) {
            visited[next] = 1;
            queue[size++] = next;
          }
        }
      }
    }
    if (size < 24 || size <= (best.get(id)?.size ?? 0)) continue;
    const cx = sx / size,
      cy = sy / size;
    let distance = Infinity,
      centre;
    for (let i = 0; i < size; i++) {
      const x = queue[i] % width,
        y = Math.floor(queue[i] / width);
      const d = (x - cx) ** 2 + (y - cy) ** 2;
      if (d < distance) {
        centre = { id, x, y };
        distance = d;
      }
    }
    if (identify(labels, width, centre.x, centre.y) === id) best.set(id, { size, centre });
  }
  return [...best.values()].map((item) => item.centre).sort((a, b) => a.id - b.id);
}
