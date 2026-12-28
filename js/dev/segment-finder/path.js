export function line(points) {
  const edges = [];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1],
      dx = points[i][0] - x,
      dy = points[i][1] - y;
    const size = Math.hypot(dx, dy);
    if (!size) continue;
    edges.push({ x, y, dx, dy, size, start: length });
    length += size;
  }
  function at(t) {
    const d = Math.min(length, Math.max(0, t * length));
    const s = edges.find((e) => e.start + e.size >= d) ?? edges.at(-1);
    const f = (d - s.start) / s.size;
    return [s.x + s.dx * f, s.y + s.dy * f];
  }
  return { at };
}

export function folded(w, h) {
  const x = w * 0.16,
    right = w - x,
    y = h * 0.185,
    r = (h / 2 - y) / 2;
  const points = [
    [w * 0.095, h - y],
    [right, h - y],
  ];
  for (let i = 0; i <= 64; i++) {
    const angle = Math.PI * (0.5 - i / 64);
    points.push([right + r * Math.cos(angle), h - y - r + r * Math.sin(angle)]);
  }
  for (let i = 0; i <= 64; i++) {
    const angle = Math.PI * (0.5 + i / 64);
    points.push([x + r * Math.cos(angle), y + r + r * Math.sin(angle)]);
  }
  points.push([w * 0.905, y]);
  return line(points);
}
export const numberAt = (slot, count, reverse) => (reverse ? count - slot : slot + 1);
