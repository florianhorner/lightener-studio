import { scan } from './scan.js';
import { identify } from './optical.js';
import { simulator } from './simulator.js';
import { connect, endpoint, bounded, pause } from './strip-device.js';

const $ = (id) => document.getElementById(id);
const feed = $('feed'),
  screen = $('freeze'),
  ctx = screen.getContext('2d', { willReadFrequently: true });
let de = true,
  phase = 'idle',
  demo = false,
  device,
  model,
  group,
  session = 0,
  controller,
  result,
  selected,
  editing,
  pending = false;
const t = (a, b) => (de ? a : b);
const message = (text) => {
  $('liveMessage').textContent = text;
};
const currentDevice = () => (demo ? model : device);
const entity = (id) => group.ids[id - 1];
function explain(error) {
  const messages = {
    address: t(
      'Gib die HTTPS-Adresse deines Home Assistant ein.',
      'Enter the HTTPS address of your Home Assistant.'
    ),
    missing: t(
      'Keine unterstützte Gruppe gefunden. Prüfe, ob Govee2MQTT 15 oder 16 Segmente als Licht bereitstellt oder ob du eine Lichtgruppe in Lightener Studio hast.',
      'No supported lights found. Check for 15 or 16 Govee2MQTT segment lights or a Lightener Studio group.'
    ),
    admin: t(
      'Für den Scan brauchst du ein Home-Assistant-Administratorkonto.',
      'Sign in as a Home Assistant administrator.'
    ),
    steady: t(
      'Schalte alle ausgewählten Lichter ohne Effekt auf mindestens 51 % und starte erneut.',
      'Set all selected lights to at least 51% with effects off, then retry.'
    ),
    motion: t(
      'Das Bild hat sich zu stark verändert. Halte das Handy ruhig und prüfe, ob sich die Segmente einzeln dimmen lassen.',
      'Too much of the image changed. Keep the phone still and check independent dimming.'
    ),
    ambiguous: t(
      'Kein eindeutiges Lichtsignal. Geh näher heran und prüfe die ausgewählte Gruppe.',
      'No clear light signal. Move closer and check the selected lights.'
    ),
    restore: t(
      'Rückstellung unbestätigt. Prüfe die Helligkeit direkt in Home Assistant.',
      'Restore unconfirmed. Check brightness in Home Assistant.'
    ),
    changed: t(
      'Helligkeit extern verändert. Scan gestoppt.',
      'Brightness changed elsewhere. Scan stopped.'
    ),
    stopped: t('Scan beendet.', 'Scan stopped.'),
    camera: t(
      'Kein Kamerabild. Erlaube den Kamerazugriff im Browser und versuche es erneut.',
      'Camera unavailable. Allow camera access and retry.'
    ),
    timeout: t(
      'Zeitüberschreitung. Prüfe die Lampen und die Verbindung.',
      'Timed out. Check lights and connection.'
    ),
  };
  return (
    messages[error?.message] ||
    t(
      'Verbindung fehlgeschlagen. Prüfe die HTTPS-Adresse und die Erreichbarkeit von Home Assistant.',
      'Connection failed. Check your HTTPS address and Home Assistant connection.'
    )
  );
}
function paint() {
  const idle = phase === 'idle',
    ready = phase === 'ready',
    busy = phase === 'busy',
    done = phase === 'done';
  document.documentElement.lang = de ? 'de' : 'en';
  $('lang').textContent = t('English', 'Deutsch');
  $('liveTitle').textContent = busy
    ? t('Lichtsignale erkennen', 'Reading light signals')
    : done
      ? t('Tippe auf ein Licht', 'Tap a light')
      : ready
        ? t('Richte die Kamera aus', 'Aim your camera')
        : t('Welches Segment ist das?', 'Which segment is it?');
  $('liveIntro').textContent = busy
    ? t(
        'Jedes Licht wird kurz dunkler. Die Kamera erkennt, wo es sich befindet.',
        'Each light dims briefly. The camera detects where it is.'
      )
    : done
      ? t(
          'Die Nummern zeigen, wo die Kamera ein Signal erkannt hat. Tippe auf die Stelle, die du ändern möchtest.',
          'Numbers mark detected signals. Tap the spot you want to adjust.'
        )
      : ready
        ? t(
            'Halte das Handy ruhig. Der Schlauch oder die Lampen müssen im Bild sein.',
            'Hold still with the strip or lights in view.'
          )
        : t(
            'Lightener Studio dimmt jedes Licht kurz und findet es so im Kamerabild. Danach kannst du es direkt einstellen.',
            'Lightener Studio briefly dims each light to locate it in the camera image. Then tap it to adjust it.'
          );
  $('source').hidden = done;
  $('source').textContent = idle
    ? t('Beispiel · 10 m LED-Band', 'Example · 10 m strip')
    : demo
      ? t('Demo · simulierte Kamera', 'Demo · simulated camera')
      : t('Deine Kamera', 'Your camera');
  $('startCam').hidden = !idle;
  $('startCam').textContent = t('Kamera öffnen', 'Open camera');
  $('demo').hidden = !idle;
  $('demo').textContent = t('Demo starten', 'Start demo');
  $('runScan').hidden = !(ready && device);
  $('runScan').textContent = t('Lichter dimmen und erkennen', 'Dim and identify lights');
  $('stopCam').hidden = idle;
  $('stopCam').textContent = busy
    ? t('Scan stoppen', 'Stop scan')
    : done
      ? t('Neuer Scan', 'New scan')
      : t('Abbrechen', 'Cancel');
  $('progress').hidden = !busy;
  $('login').hidden = !(ready && !device);
  $('connected').hidden = !device || demo || busy || done;
  $('hostLabel').textContent = t('Mit Home Assistant verbinden', 'Connect Home Assistant');
  $('connect').textContent = t('Anmelden', 'Sign in');
  $('authHelp').textContent = t(
    'Gib deine Home-Assistant-Adresse ein. Du meldest dich dort an. Danach öffnet sich die Kamera erneut.',
    'Enter your Home Assistant address. Sign in there to return to the camera.'
  );
  $('groupLabel').textContent = t('Zu scannende Lichter', 'Lights to scan');
  $('safety').textContent = t(
    'Alle Lichter auf mindestens 51 %, Effekte und Vorschau aus. Bleib während des Scans auf dieser Seite. Bei Verbindungsabbruch kann ein Licht gedimmt bleiben.',
    'Use at least 51% brightness, with effects and preview off. Stay on this page. A lost connection can leave a light dimmed.'
  );
  $('disconnect').textContent = t('Verbindung trennen', 'Disconnect');
  $('privacy').textContent = demo
    ? t(
        'Nur die Demo reagiert. Deine Lampen bleiben unverändert.',
        'Only the demo changes. Your lights stay as they are.'
      )
    : t(
        'Die Bilder bleiben im Browser. Für echte Lichtsignale brauchst du Home Assistant mit einzeln dimmbaren Lichtern.',
        'Images stay in your browser. Real signals require Home Assistant with individually dimmable lights.'
      );
  $('demoOptions').hidden = !idle;
  $('sizeLabel').textContent = t('Segmente im Beispiel', 'Example segment count');
  $('chosen').hidden = !selected;
  $('lens').style.maxWidth = done
    ? Math.min(660, Math.max(270, (520 * screen.width) / screen.height)) + 'px'
    : '';
  $('apply').hidden = demo;
  $('apply').textContent = t('Helligkeit übernehmen', 'Apply brightness');
  $('levelLabel').textContent = t('Helligkeit', 'Brightness');
  $('curve').hidden = !demo && !group?.group;
  $('curve').textContent = $('editor').hidden
    ? t('Helligkeitskurve bearbeiten', 'Edit brightness curve')
    : t('Kurve schließen', 'Close curve');
  $('scanner').classList.toggle('busy', busy);
}
function stopMedia() {
  feed.srcObject?.getTracks().forEach((track) => track.stop());
  feed.srcObject = null;
  feed.hidden = true;
  screen.hidden = false;
}
function reset() {
  session++;
  stopMedia();
  phase = 'idle';
  demo = false;
  result = null;
  selected = 0;
  editing = null;
  $('editor').replaceChildren();
  $('editor').hidden = true;
  $('results').replaceChildren();
  $('overlay').replaceChildren();
  screen.width = 800;
  screen.height = 460;
  model = simulator(screen, +$('size').value);
  message('');
  paint();
}
async function camera() {
  reset();
  const epoch = session;
  phase = 'opening';
  paint();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    if (session !== epoch) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    feed.srcObject = stream;
    feed.hidden = false;
    screen.hidden = true;
    stream.getVideoTracks()[0].onended = () => {
      if (feed.srcObject === stream) cancel();
    };
    await feed.play();
    if (session !== epoch) return;
    phase = 'ready';
    paint();
  } catch {
    if (session === epoch) {
      reset();
      message(explain(new Error('camera')));
    }
  }
}
function snap() {
  if (!demo) {
    if (feed.readyState < 2 || !feed.videoWidth) throw new Error('camera');
    ctx.drawImage(feed, 0, 0, screen.width, screen.height);
  }
  return ctx.getImageData(0, 0, screen.width, screen.height);
}
function choose(id) {
  if (phase !== 'done' || !result.matches.some((m) => m.id === id) || pending) return;
  selected = id;
  const name = entity(id),
    state = currentDevice().state(name);
  $('name').textContent = group.strip ? 'Segment ' + id : state.attributes.friendly_name || name;
  $('entity').textContent = name;
  $('level').value = Math.round((state.attributes.brightness * 100) / 255);
  $('percent').textContent = $('level').value + '%';
  for (const node of document.querySelectorAll('[data-segment]'))
    node.setAttribute('aria-pressed', String(+node.dataset.segment === id));
  message('');
  paint();
  $('chosen').scrollIntoView?.({ block: 'nearest' });
  if (!$('editor').hidden) edit();
}
function markers() {
  for (const { id, x, y } of result.matches) {
    const pin = document.createElement('button');
    pin.style.left = (x / screen.width) * 100 + '%';
    pin.style.top = (y / screen.height) * 100 + '%';
    pin.dataset.segment = id;
    pin.textContent = id;
    pin.setAttribute('aria-label', entity(id));
    pin.onclick = () => choose(id);
    $('overlay').append(pin);
  }
}
function cancel() {
  if (phase === 'busy') {
    controller.abort();
    stopMedia();
    message(t('Stoppe Scan und prüfe die Rückstellung…', 'Stopping and checking brightness…'));
  } else if (!pending) reset();
}
async function start(simulated) {
  if (pending || phase !== (simulated ? 'idle' : 'ready')) return;
  demo = simulated;
  group = demo ? { ids: model.ids, strip: true } : device.groups[+$('group').value];
  if (!group) return;
  phase = 'busy';
  controller = new AbortController();
  const total = group.ids.length;
  $('progress').max = total;
  $('progress').value = 0;
  paint();
  if (!demo) {
    const scale = 800 / Math.max(feed.videoWidth, feed.videoHeight);
    screen.width = Math.round(feed.videoWidth * scale);
    screen.height = Math.round(feed.videoHeight * scale);
  }
  try {
    result = await scan({
      device: currentDevice(),
      segments: group.ids,
      snap,
      signal: controller.signal,
      delay: demo ? (ms) => pause(ms === 1450 ? 235 : 110) : pause,
      report: (n) => {
        $('progress').value = n;
        message(t('Licht ' + n + ' von ' + total, 'Light ' + n + ' of ' + total));
      },
    });
    if (controller.signal.aborted) throw new Error('stopped');
    stopMedia();
    ctx.putImageData(result.still, 0, 0);
    phase = 'done';
    paint();
    markers();
    message(
      t(
        result.matches.length + ' von ' + total + ' erkannt',
        result.matches.length + ' of ' + total + ' found'
      )
    );
  } catch (error) {
    reset();
    message(explain(error));
  }
}
screen.onclick = (e) => {
  if (phase !== 'done') return;
  const r = screen.getBoundingClientRect();
  const id = identify(
    result.labels,
    screen.width,
    Math.floor(((e.clientX - r.left) * screen.width) / r.width),
    Math.floor(((e.clientY - r.top) * screen.height) / r.height)
  );
  if (!id || !result.matches.some((m) => m.id === id))
    message(
      t(
        'Kein eindeutiges Signal an dieser Stelle. Tippe auf eine Nummer.',
        'No clear signal here. Tap a number.'
      )
    );
  else choose(id);
};
$('level').oninput = () => {
  const level = +$('level').value;
  $('percent').textContent = level + '%';
  if (demo) model.write(entity(selected), Math.round(level * 2.55));
};
$('apply').onclick = async () => {
  if (pending || demo || !selected) return;
  pending = true;
  $('apply').disabled = true;
  try {
    await bounded(
      device.write(entity(selected), Math.max(3, Math.round(+$('level').value * 2.55)))
    );
    message(t('Helligkeit an Home Assistant gesendet.', 'Brightness sent to Home Assistant.'));
  } catch (error) {
    message(explain(error));
  } finally {
    pending = false;
    $('apply').disabled = false;
  }
};
async function edit() {
  const epoch = session,
    id = selected;
  try {
    const { setupEditor, chooseRow } = await import('./editor.js');
    if (epoch !== session || selected !== id) return;
    const container = $('editor');
    if (!editing) {
      const card = document.createElement('lightener-curve-card');
      container.replaceChildren(card);
      if (demo) editing = setupEditor(card, group.ids.length);
      else {
        card.setConfig({
          type: 'custom:lightener-curve-card',
          entity: group.group,
        });
        card.hass = device.hass;
        editing = (n) => chooseRow(card, entity(n));
      }
    }
    container.hidden = false;
    paint();
    for (let i = 0; i < 60; i++) {
      await pause(80);
      if (epoch !== session || selected !== id || container.hidden) return;
      if (editing(id)) {
        container.scrollIntoView({ block: 'start' });
        return;
      }
    }
    throw new Error();
  } catch {
    message(
      t(
        'Kurve nicht verfügbar. Die Helligkeit kannst du oben einstellen.',
        'Curve unavailable. Adjust brightness above.'
      )
    );
  }
}
$('curve').onclick = () => {
  if ($('editor').hidden) edit();
  else {
    $('editor').hidden = true;
    paint();
  }
};
$('size').onchange = reset;
$('startCam').onclick = camera;
$('demo').onclick = () => start(true);
$('runScan').onclick = () => start(false);
$('stopCam').onclick = cancel;
$('lang').onclick = () => {
  de = !de;
  paint();
};
$('disconnect').onclick = () => {
  device?.close();
  device = null;
  $('group').replaceChildren();
  reset();
};
const key = 'lightener.ha.origin';
async function login(resume) {
  try {
    const url = endpoint(resume ? sessionStorage.getItem(key) : $('host').value);
    stopMedia();
    if (!resume) sessionStorage.setItem(key, url);
    else sessionStorage.removeItem(key);
    phase = 'opening';
    paint();
    message(t('Verbinde mit Home Assistant…', 'Connecting to Home Assistant…'));
    device = await connect(url);
    $('group').replaceChildren();
    device.groups.forEach((g, i) => {
      const label = g.name || device.state(g.ids[0])?.attributes?.friendly_name || g.ids[0];
      $('group').add(new Option(label + ' · ' + g.ids.length, i));
    });
    await camera();
  } catch (error) {
    if (resume) history.replaceState(null, '', location.pathname);
    if (phase !== 'ready') reset();
    message(explain(error));
  }
}
$('login').onsubmit = (e) => {
  e.preventDefault();
  login(false);
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ['busy', 'ready'].includes(phase)) cancel();
});
window.addEventListener('pagehide', cancel);
reset();
if (new URLSearchParams(location.search).has('auth_callback')) login(true);
