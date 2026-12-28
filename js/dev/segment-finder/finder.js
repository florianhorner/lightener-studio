import { scanStrip } from './automatic.js';
import { labelMap, identify, luminance, pattern, positions, steps } from './optical.js';
import { drawStrip } from './strip.js';
import { renderViews } from './views.js';

export function mountFinder(root, { setupEditor, hardware }) {
  const views = [];
  let active = -1;
  const lifecycle = new AbortController();
  const portion = () => byId('portion').value;

  const byId = (id) => root.getElementById(id);
  const canvas = byId('image');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const video = root.querySelector('video');
  const count = () => hardware?.segments.length ?? Number(byId('count').value);
  const reversed = () => byId('reverse').checked;
  const say = (text) => {
    byId('message').textContent = text;
  };
  const frames = [];
  let reference;
  let selection;
  let selectRow;
  let session = 0;
  let point;

  function controls(...buttons) {
    for (const button of root.querySelectorAll('main > .tools button')) {
      button.hidden = !buttons.includes(button.id);
    }
    byId('settings').hidden = !buttons.includes('demo');
  }

  function stopVideo() {
    const stream = video.srcObject;
    video.srcObject = null;
    stream?.getTracks().forEach((track) => track.stop());
    video.hidden = true;
    canvas.hidden = false;
  }

  function reset(keep = false) {
    if (!keep) views.length = 0;
    active = -1;
    renderViews(root, views, active, count(), openView);
    byId('count').disabled = !!views.length || !!selectRow;
    byId('reverse').disabled = !!views.length;
    session++;
    byId('editor').inert = false;
    stopVideo();
    reference = null;
    selection = null;
    frames.length = 0;
    point = null;
    byId('markers').replaceChildren();
    byId('spot').hidden = true;
    if (hardware) {
      controls('camera');
      byId('demo').hidden = true;
    } else if (views.length) controls(views[0].source === 'demo' ? 'demo' : 'camera', 'reset');
    else controls('demo', 'camera');
    byId('settings').hidden = !!hardware || views[0]?.source === 'camera';
    byId('atlas').hidden = true;
    byId('target').href = './target.html?count=' + count() + (reversed() ? '&reverse' : '');
    drawStrip(canvas, count(), reversed(), null, portion());
    if (hardware || views[0]?.source === 'camera') {
      ctx.clearRect(0, 0, width, height);
      canvas.hidden = true;
      say(
        hardware
          ? 'Ready for ' + count() + ' segments · ' + hardware.group
          : 'Frame the next section of the same strip.'
      );
      return;
    }
    say('Tap the strip to pick a spot, then scan the demo. You can also tap after scanning.');
  }

  function locate(x, y) {
    point = { x: Math.max(0, Math.min(width - 1, x)), y: Math.max(0, Math.min(height - 1, y)) };
    const spot = byId('spot');
    spot.style.left = (100 * point.x) / width + '%';
    spot.style.top = (100 * point.y) / height + '%';
    spot.hidden = false;
    if (active < 0) return;
    selection = identify(views[active].labels, width, point.x, point.y);
    [...byId('segments').children].forEach((el, i) =>
      el.setAttribute('aria-pressed', String(i + 1 === selection))
    );
    byId('edit').hidden = !selection;
    say(
      selection
        ? 'Segment ' + selection + ' · Edit its shape or tap another spot.'
        : 'No clear match. Tap closer to the middle of a lit segment or scan again.'
    );
  }

  canvas.onclick = video.onclick = (event) => {
    if (event.currentTarget === video && (!hardware || byId('capture').hidden)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    locate(
      Math.floor(((event.clientX - rect.left) * width) / rect.width),
      Math.floor(((event.clientY - rect.top) * height) / rect.height)
    );
    if (event.currentTarget === video) {
      byId('find').hidden = false;
      say('Find this spot stops after a match. Scan all to check every segment.');
    }
  };
  canvas.onkeydown = (event) => {
    const directions = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      Enter: [0, 0],
      ' ': [0, 0],
    };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const { x, y } = point ?? { x: 50, y: 74 };
    locate(x + direction[0] * 4, y + direction[1] * 4);
  };

  function snapshot() {
    return ctx.getImageData(0, 0, width, height);
  }

  function finish(source, labels = labelMap(frames, count())) {
    stopVideo();
    frames.length = 0;
    const matches = positions(labels, width);
    views.push({ source, labels, matches, still: reference });
    reference = null;
    openView(views.length - 1, point);
  }

  function openView(index, focus) {
    active = index;
    canvas.hidden = false;
    point = null;
    selection = null;
    byId('spot').hidden = true;
    byId('markers').replaceChildren();
    const { still, matches } = views[index];
    ctx.putImageData(still, 0, 0);
    controls('reset', ...(views.length < 6 ? ['add'] : []));
    renderViews(root, views, active, count(), openView);
    for (const { id, x, y } of matches) {
      const marker = document.createElement('button');
      marker.textContent = id;
      marker.setAttribute('aria-label', 'Segment ' + id);
      marker.style.left = (100 * x) / width + '%';
      marker.style.top = (100 * y) / height + '%';
      marker.onclick = () => locate(x, y);
      byId('markers').append(marker);
    }
    say(
      matches.length + ' of ' + count() + ' segments marked. Tap a number or a spot on the strip.'
    );
    if (focus) locate(focus.x, focus.y);
    canvas.focus({ preventScroll: true });
  }

  byId('demo').onclick = () => {
    if (hardware) return;
    reference = snapshot();
    // Draw off the paint cycle; the demo never flashes the user's display.
    for (let step = 0; step < steps; step++) {
      drawStrip(canvas, count(), reversed(), step, portion());
      frames.push(luminance(snapshot()));
    }
    finish('demo');
  };

  function cancel() {
    reset(true);
    if (views.length) openView(views.length - 1);
  }

  byId('add').onclick = () => {
    const source = views[0].source;
    if (source === 'demo') {
      byId('portion').value = portion() === 'left' ? 'right' : 'left';
      reset(true);
      byId('cancel').hidden = false;
    } else byId('camera').click();
  };

  byId('camera').onclick = async () => {
    reset(true);
    const current = session;
    controls('cancel');
    say('Waiting for camera access…');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      if (session !== current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const track = stream.getVideoTracks()[0];
      track.onended = () => {
        if (video.srcObject !== stream) return;
        cancel();
        say('Camera disconnected. Capture cancelled.');
      };
      video.srcObject = stream;
      canvas.hidden = true;
      video.hidden = false;
      await video.play();
      if (session !== current) return;
      if (hardware) {
        byId('capture').textContent = 'Dim and scan ' + count() + ' segments';
        controls('probe', 'capture', 'cancel');
        say(
          'Tap a spot or scan the strip. Each segment dims for about 3 seconds. Keep the camera fixed.'
        );
        return;
      }
      byId('capture').textContent = 'Freeze view';
      controls('capture', 'cancel');
      say('Keep the camera fixed. Frame the strip with all segments lit, then freeze the view.');
    } catch {
      if (session !== current) return;
      cancel();
      say('Camera unavailable. Check permission and use HTTPS or localhost, or try the demo.');
    }
  };

  function capture() {
    if (video.readyState < 2 || !video.videoWidth) throw new Error('Camera not ready. Try again.');
    // Match object-fit: cover so taps refer to the displayed crop.
    const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
    const w = video.videoWidth * scale;
    const h = video.videoHeight * scale;
    ctx.drawImage(video, (width - w) / 2, (height - h) / 2, w, h);
    return snapshot();
  }

  async function startAutomatic(single, target = null) {
    if (byId('capture').hidden) return;
    if (single) {
      point = null;
      byId('spot').hidden = true;
    }
    const current = session;
    const editor = byId('editor');
    controls('cancel');
    editor.inert = true;
    try {
      reference = capture();
      const labels = await scanStrip({
        hardware,
        still: reference,
        capture,
        current: () => current === session,
        say,
        single,
        target,
      });
      if (labels && current === session) finish('camera', labels);
    } catch (error) {
      if (current !== session) return;
      cancel();
      say(error.message || 'Scan stopped. Check the strip.');
    } finally {
      if (current === session) editor.inert = false;
    }
  }

  byId('find').onclick = () => {
    if (hardware && point) startAutomatic(false, point);
  };
  byId('probe').onclick = () => {
    if (hardware) startAutomatic(true);
  };
  byId('capture').onclick = () => {
    if (hardware) return startAutomatic(false);
    if (video.readyState < 2) return say('Waiting for a camera frame. Try again.');
    const image = capture();
    if (!reference) reference = image;
    else frames.push(luminance(image));
    if (frames.length === steps) return finish('camera');
    const step = frames.length;
    byId('capture').textContent = 'Capture ' + (step + 1) + ' of ' + steps;
    say(
      'Show pattern ' +
        (step + 1) +
        '. Bright segments only: ' +
        pattern(count(), step).join(', ') +
        '.'
    );
  };

  byId('edit').onclick = () => {
    if (!selection) return;
    byId('editor').hidden = false;
    if (!selectRow) {
      selectRow = setupEditor(root.querySelector('lightener-curve-card'), count());
      byId('count').disabled = true;
    }
    // Let the card finish its first group load before trying the native row.
    const id = selection;
    const current = session;
    let attempts = 0;
    function select() {
      if (session !== current || selection !== id) return;
      if (selectRow(id)) {
        byId('editing').textContent = hardware ? hardware.segments[id - 1] : 'Segment ' + id;
        byId('editor').scrollIntoView({ block: 'start' });
        return;
      }
      if (++attempts < 60) requestAnimationFrame(select);
      else say('Could not open this segment. Check the demo group below.');
    }
    requestAnimationFrame(select);
  };

  byId('count').onchange = byId('reverse').onchange = () => reset();
  byId('portion').onchange = () => {
    reset(true);
    byId('cancel').hidden = !views.length;
  };
  byId('reset').onclick = () => reset();
  byId('cancel').onclick = () => {
    cancel();
    if (hardware) say('Stopped. The current pulse finishes in Home Assistant. Check the strip.');
  };
  window.addEventListener('pagehide', () => reset(), { signal: lifecycle.signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden && !byId('cancel').hidden) cancel();
    },
    { signal: lifecycle.signal }
  );
  reset();
  return () => {
    lifecycle.abort();
    reset();
  };
}
