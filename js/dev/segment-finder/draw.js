import { numberAt } from './path.js';

export function render(canvas, path, count, reverse, levels) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width,
    h = canvas.height;
  const unit = Math.min(w / 900, h / 430);
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  {
    const wall = ctx.createLinearGradient(0, 0, w, h);
    wall.addColorStop(0, '#1c2a37');
    wall.addColorStop(0.58, '#101d2a');
    wall.addColorStop(1, '#0e1722');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, w, h);
    ctx.beginPath();
    ctx.moveTo(-2, h * 0.85);
    ctx.bezierCurveTo(w * 0.043, h * 0.85, w * 0.037, h * 0.815, w * 0.095, h * 0.815);
    ctx.strokeStyle = '#060b10';
    ctx.lineWidth = 9 * unit;
    ctx.stroke();
    ctx.strokeStyle = '#495363';
    ctx.lineWidth = 4 * unit;
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(w * 0.056, h * 0.815 - 12 * unit, w * 0.049, 24 * unit, 5 * unit);
    ctx.fillStyle = '#98a6b0';
    ctx.fill();
  }
  const lines = Array.from({ length: count }, (_, slot) => {
    const segment = new Path2D();
    for (let i = 0; i <= 60; i++) segment.lineTo(...path.at((slot + i / 60) / count));
    return segment;
  });
  const stroke = (p, size, color) => {
    ctx.lineWidth = size * unit;
    ctx.strokeStyle = color;
    ctx.stroke(p);
  };
  for (const p of lines) stroke(p, 26, '#08101b');
  for (const [slot, p] of lines.entries()) {
    const n = numberAt(slot, count, reverse);
    const value = levels[n] / 100;
    const hue = (slot / (count - 1)) * 80 + 163;
    {
      const tint = 'hsl(' + hue + ' 100% 65%)';
      ctx.shadowColor = tint;
      ctx.globalAlpha = value * 0.85;
      ctx.shadowBlur = 65 * unit;
      stroke(p, 23, tint);
      ctx.shadowBlur = 19 * unit;
      stroke(p, 19, tint);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
      stroke(p, 19, 'hsl(' + hue + ' 55% ' + (16 + value * 53) + '%)');
      stroke(p, 13, 'hsl(' + hue + ' 100% ' + (12 + value * 90) + '%)');
      stroke(p, 6, 'hsl(' + hue + ' 100% ' + (13 + value * 97) + '%)');
    }
  }
  for (let i = 1; i < count; i++) {
    const [x, y] = path.at(i / count);
    const [x2, y2] = path.at(i / count + 0.001);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(y2 - y, x2 - x));
    ctx.fillStyle = '#102534c0';
    ctx.fillRect(-2 * unit, -11 * unit, 4 * unit, 22 * unit);
    ctx.restore();
  }
  ctx.restore();
}
