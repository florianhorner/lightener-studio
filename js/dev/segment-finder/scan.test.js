import { it, expect } from 'vitest';
import { scan } from './scan.js';
import { identify } from './optical.js';
import { discover } from './groups.js';
import { strips, pulse } from './strip-device.js';

const delay = async () => {};
const ids = Array.from({ length: 16 }, (_, i) => 'light.actual_' + (90 - i));
const rows = ids
  .map((entity_id, i) => ({
    entity_id,
    platform: 'mqtt',
    device_id: 'govee',
    unique_id: 'gv2mqtt-example-' + i,
  }))
  .reverse();

it('uses bridge indices regardless of registry, name or curve ordering', async () => {
  expect(strips(rows.slice(1))).toEqual([ids.slice(0, 15)]);
  expect(strips(rows.slice(0, 15))).toEqual([]);
  const groups = await discover({
    sendMessagePromise: async ({ type }) => {
      if (type === 'config/entity_registry/list') return rows;
      if (type === 'lightener/list_entities')
        return { entities: [{ entity_id: 'light.strip', name: 'Strip' }] };
      return { entities: Object.fromEntries(ids.toReversed().map((id) => [id, {}])) };
    },
  });
  expect(groups).toEqual([{ ids, group: 'light.strip', name: 'Strip', strip: true }]);
});

function setup() {
  const values = new Map(ids.map((id) => [id, 200]));
  const writes = [];
  const device = {
    state: (id) => ({
      state: 'on',
      attributes: { brightness: values.get(id) },
      last_updated: writes.length,
    }),
    write: async (id, level) => {
      values.set(id, level);
      writes.push([id, level]);
    },
  };
  return { device, writes, values };
}

for (const n of [15, 16]) {
  it('finds all ' + n + ' lights in a scrambled image, with no geometry supplied', async () => {
    const { device, writes, values } = setup();
    const segments = ids.slice(0, n);
    const width = 32 * n;
    const snap = () => {
      const data = new Uint8Array(width * 32 * 4);
      for (let i = 0; i < n; i++) {
        const col = (i * 7) % n;
        for (let y = 0; y < 32; y++)
          data.fill(
            values.get(segments[i]),
            (y * width + col * 32) * 4,
            (y * width + col * 32 + 24) * 4
          );
      }
      return { data, width, height: 32 };
    };
    const result = await scan({
      device,
      segments,
      snap,
      report() {},
      delay,
      signal: new AbortController().signal,
    });
    expect(result.matches).toHaveLength(n);
    for (let i = 0; i < n; i++) {
      expect(identify(result.labels, width, ((i * 7) % n) * 32 + 12, 16)).toBe(i + 1);
      expect(writes.slice(2 * i, 2 * i + 2)).toEqual([
        [segments[i], 48],
        [segments[i], 200],
      ]);
    }
  });
}

it('restores a cancelled pulse and respects later manual changes', async () => {
  const { device, writes } = setup();
  const controller = new AbortController();
  await expect(
    pulse(
      device,
      ids[0],
      () => 0,
      controller.signal,
      async () => controller.abort()
    )
  ).rejects.toThrow('stopped');
  await expect(
    pulse(
      device,
      ids[0],
      () => 0,
      new AbortController().signal,
      async () => device.write(ids[0], 154)
    )
  ).rejects.toThrow('changed');
  expect(writes.map(([, level]) => level)).toEqual([48, 200, 48, 154]);
});

it('does not assign a number to a light that never reacts', async () => {
  const { device } = setup();
  await expect(
    scan({
      device,
      segments: ids,
      snap: () => ({ width: 20, height: 20, data: new Uint8Array(1600) }),
      signal: new AbortController().signal,
      report() {},
      delay,
    })
  ).rejects.toThrow('ambiguous');
});
