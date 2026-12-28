import { strips, bounded } from './strip-device.js';

export async function discover(conn) {
  const send = (message) => bounded(conn.sendMessagePromise(message));
  const rows = await send({ type: 'config/entity_registry/list' });
  const devices = strips(rows);
  const groups = devices.map((ids) => ({ ids, strip: true }));
  // A Lightener Studio group is optional. Standalone Govee2MQTT segments
  // can be dimmed directly even without a saved brightness curve.
  const list = await send({ type: 'lightener/list_entities' }).catch(() => ({
    entities: [],
  }));
  for (const entry of list.entities) {
    const data = await send({
      type: 'lightener/get_curves',
      entity_id: entry.entity_id,
    }).catch(() => null);
    if (!data?.entities) continue;
    const ids = Object.keys(data.entities);
    if (!ids.length || ids.length > 32 || ids.some((id) => !/^light\.[a-z0-9_]+$/.test(id)))
      continue;
    const same = groups.find(
      (g) => g.strip && g.ids.length === ids.length && ids.every((id) => g.ids.includes(id))
    );
    if (same) {
      same.group = entry.entity_id;
      same.name = entry.name;
    } else if (
      !ids.some((id) =>
        rows.some((row) => row.entity_id === id && /^gv2mqtt-.*-\d+$/.test(row.unique_id))
      )
    ) {
      groups.push({
        ids,
        group: entry.entity_id,
        name: entry.name,
        strip: false,
      });
    }
  }
  return groups;
}
