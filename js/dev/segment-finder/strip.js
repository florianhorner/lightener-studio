import { bright } from './optical.js';

// A folded 10 m strip. Only the optical target knows the installation direction.
export function drawStrip(canvas, count, reverse, step = null, view = 'full') {
  const ctx = canvas.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, '#243449');
  bg.addColorStop(1, '#101925');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const half = Math.ceil(count / 2);
  const pitch = 68;
  ctx.save();
  if (view === 'left') ctx.setTransform(1.6, 0, 0, 1.6, -25, -84);
  if (view === 'right') ctx.setTransform(1.6, 0, 0, 1.6, -370, -84);
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const id = reverse ? count - i : i + 1;
    const col = i < half ? i : 2 * half - i - 1;
    const x = 50 + col * pitch;
    const y = i < half ? 74 : 206;
    ctx.strokeStyle = step === null || bright(id, step) ? '#adfff2' : '#27655f';
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    if (col === half - 1) {
      ctx.arc(x - 18, 140, 66, i < half ? -Math.PI / 2 : 0.21, i < half ? -0.21 : Math.PI / 2);
    } else {
      ctx.moveTo(x - 20, y);
      ctx.lineTo(x + 20, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}
