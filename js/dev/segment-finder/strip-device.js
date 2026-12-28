// Device discovery uses the bridge's stable segment indices, never display order.
export function strips(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (row.platform !== 'mqtt' || !row.device_id || !row.entity_id.startsWith('light.')) continue;
    const match = /^(gv2mqtt-.+)-(0|[1-9][0-9]?)$/.exec(row.unique_id);
    if (!match) continue;
    const key = row.device_id + '|' + match[1];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...row, index: Number(match[2]) });
  }
  return [...groups.values()]
    .map((list) => list.sort((a, b) => a.index - b.index))
    .filter(
      (list) =>
        [15, 16].includes(list.length) && list.every((v, i) => v.index === i && !v.disabled_by)
    )
    .map((list) => list.map((v) => v.entity_id));
}

export function endpoint(value) {
  const u = new URL(value.trim());
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash)
    throw new Error('address');
  return u.origin;
}

export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export function bounded(promise, ms = 8000) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export function read(state) {
  if (
    !state ||
    state.state !== 'on' ||
    state.attributes.effect ||
    !Number.isInteger(state.attributes.brightness)
  )
    throw new Error('steady');
  return state.attributes.brightness;
}

async function until(test, delay) {
  for (let n = 0; n < 40; n++) {
    if (test()) return;
    await delay(100);
  }
  throw new Error('timeout');
}

// The active pulse owns restoration even if the user cancels the rest of the scan.
export async function pulse(device, entity, sample, signal, delay = pause) {
  const state = () => device.state(entity);
  const old = read(state());
  if (old < 128) throw new Error('steady');
  const dim = 48;
  const near = (level) => Math.abs(read(state()) - level) <= 2;
  let observed;
  if (signal.aborted) throw new Error('stopped');
  try {
    await bounded(device.write(entity, dim));
    await until(() => near(dim), delay);
    observed = state().last_updated;
    if (!signal.aborted) await delay(1450);
    if (signal.aborted) throw new Error('stopped');
    if (!near(dim) || state().last_updated !== observed) throw new Error('changed');
    return sample();
  } finally {
    try {
      if (near(dim) && (!observed || state().last_updated === observed)) {
        await bounded(device.write(entity, old));
        await until(() => near(old), delay);
      } else if (!near(old)) throw new Error('changed');
    } catch (error) {
      if (error.message === 'changed') throw error;
      throw new Error('restore');
    }
  }
}

export async function connect(home) {
  const { getAuth, createConnection, getEntityStatesStore, callService } =
    await import('./ha-client.js');
  const auth = await getAuth({
    hassUrl: endpoint(home),
    limitHassInstance: true,
    redirectUrl: location.origin + location.pathname,
  });
  history.replaceState(null, '', location.pathname);
  const conn = await bounded(createConnection({ auth }), 15000);
  try {
    const { discover } = await import('./groups.js');
    const groups = await discover(conn);
    if (!groups.length) throw new Error('missing');
    const store = getEntityStatesStore(conn);
    const unsub = store.subscribe(() => {});
    await until(() => store.ready, pause);
    const allowed = new Set(groups.flatMap((g) => g.ids));
    const user = await bounded(conn.sendMessagePromise({ type: 'auth/current_user' }));
    if (!user.is_admin) throw new Error('admin');
    const hass = {
      user,
      connection: conn,
      language: navigator.language.split('-')[0],
      get states() {
        return Object.fromEntries(store.states);
      },
      get connected() {
        return conn.connected;
      },
      callWS: (message) => conn.sendMessagePromise(message),
      callService: (...args) => callService(conn, ...args),
      themes: { default_theme: 'default' },
    };

    return {
      groups,
      hass,
      state: (id) => store.states.get(id),
      write(id, value) {
        if (
          !conn.connected ||
          !allowed.has(id) ||
          !Number.isInteger(value) ||
          value < 1 ||
          value > 255
        )
          throw new Error('connection');
        return callService(conn, 'light', 'turn_on', { brightness: value }, { entity_id: id });
      },
      close() {
        unsub();
        conn.close();
        return auth.revoke().catch(() => {});
      },
    };
  } catch (error) {
    conn.close();
    auth.revoke().catch(() => {});
    throw error;
  }
}
