import { expect, it, vi } from 'vitest';
import { observe, scanStrip } from './automatic.js';

const image = (dim = -1) => ({
  width: 20,
  height: 1,
  data: Uint8Array.from({ length: 80 }, (_, i) => (Math.floor(i / 4) === dim ? 45 : 220)),
});
const delay = async () => {};
function rig(count) {
  let active = -1;
  const segments = Array.from({ length: count }, (_, i) => 'light.s' + i);
  const call = vi.fn(async (action, args) => {
    if (action === 'pulse') {
      active = args.segment - 1;
      return { number: args.segment };
    }
    active = -1;
    return { restored: true };
  });
  return {
    hardware: { segments, call },
    delay,
    still: image(),
    capture: () => image(active),
    say: vi.fn(),
    current: () => true,
  };
}
for (const count of [15, 16]) {
  it('schedules exactly one pulse and restore per segment for ' + count, async () => {
    const options = rig(count);
    const labels = await scanStrip(options);
    expect([...labels.slice(0, count)]).toEqual(Array.from({ length: count }, (_, i) => i + 1));
    expect(labels.slice(count).every((v) => v === 0)).toBe(true);
    expect(options.hardware.call).toHaveBeenCalledTimes(count * 2);
  });
}
it('stops after an unconfirmed restore', async () => {
  const options = rig(16);
  options.hardware.call
    .mockResolvedValueOnce({ number: 1 })
    .mockResolvedValueOnce({ restored: false });
  await expect(scanStrip(options)).rejects.toThrow('Restore');
  expect(options.hardware.call).toHaveBeenCalledTimes(2);
});
it('does not send another command after cancellation', async () => {
  const options = rig(15);
  options.current = () => options.hardware.call.mock.calls.length === 0;
  expect(await scanStrip(options)).toBeNull();
  expect(options.hardware.call).toHaveBeenCalledTimes(1);
});
it('rejects shared brightness, incomplete recovery and ambiguous pixels', () => {
  const labels = new Uint8Array(4);
  const normal = [200, 200, 200, 200];
  observe(labels, 1, normal, [45, 45, 200, 200], [200, 100, 200, 200]);
  expect([...labels]).toEqual([1, 0, 0, 0]);
  observe(labels, 2, normal, [45, 200, 200, 200], normal);
  expect(labels[0]).toBe(255);
  expect(() => observe(labels, 3, normal, [45, 45, 45, 45], normal)).toThrow('Too much');
});
it('stops at the first optically confirmed target, after restoring it', async () => {
  const rigged = rig(16);
  const frame = (dim = false) => ({
    width: 32,
    height: 24,
    data: Uint8Array.from({ length: 32 * 24 * 4 }, (_, i) =>
      dim && Math.floor(i / 4) % 32 < 12 ? 45 : 220
    ),
  });
  const labels = await scanStrip({
    ...rigged,
    still: frame(),
    target: { x: 6, y: 12 },
    capture: () => frame(rigged.hardware.call.mock.calls.length === 5),
  });
  expect(labels[12 * 32 + 6]).toBe(3);
  expect(rigged.hardware.call).toHaveBeenCalledTimes(6);
  expect(rigged.hardware.call.mock.lastCall[0]).toBe('finish');
});
it('rejects a view that drifts between pulses', () => {
  expect(() =>
    observe(new Uint8Array(4), 1, [100, 100, 100, 100], [50, 50, 50, 50], [100, 100, 150, 150])
  ).toThrow('View or lighting');
});
