import { folded } from './path.js';
import { render } from './draw.js';

// This is the emitter only. The recognizer gets pixels, never the positions.
export function simulator(canvas, count) {
  const ids = Array.from({ length: count }, (_, i) => 'light.demo_segment_' + (i + 1));
  const levels = Array(count + 1).fill(204);
  const updated = Array(count + 1).fill(0);
  const shape = folded(canvas.width, canvas.height);
  function paint() {
    render(
      canvas,
      shape,
      count,
      true,
      levels.map((v) => (v * 100) / 255)
    );
  }
  paint();
  return {
    ids,
    state(entity) {
      const index = ids.indexOf(entity) + 1;
      return {
        state: 'on',
        last_updated: updated[index],
        attributes: {
          brightness: levels[index],
          friendly_name: 'Segment ' + index,
        },
      };
    },
    async write(entity, value) {
      const index = ids.indexOf(entity) + 1;
      if (!index) throw new Error('unknown');
      levels[index] = value;
      updated[index]++;
      paint();
    },
    paint,
  };
}
