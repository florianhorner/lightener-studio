import { identify, luminance, pattern, positions, steps } from './optical.js';
import { drawStrip } from './strip.js';
import { setupEditor } from './editor.js';

const byId = (id) => document.getElementById(id);
const canvas = byId('image');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const { width, height } = canvas;
const video = document.querySelector('video');
const count = () => Number(byId('count').value);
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
  for (const button of document.querySelectorAll('main > .tools button')) {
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

function reset() {
  session++;
  stopVideo();
  reference = null;
  selection = null;
  frames.length = 0;
  point = null;
  byId('markers').replaceChildren();
  byId('spot').hidden = true;
  controls('demo', 'camera');
  byId('target').href = './target.html?count=' + count() + (reversed() ? '&reverse' : '');
  drawStrip(canvas, count(), reversed());
  say('Tap the strip to pick a spot, then scan the demo. You can also tap after scanning.');
}

function locate(x, y) {
  point = { x: Math.max(0, Math.min(width - 1, x)), y: Math.max(0, Math.min(height - 1, y)) };
  const spot = byId('spot');
  spot.style.left = (100 * point.x) / width + '%';
  spot.style.top = (100 * point.y) / height + '%';
  spot.hidden = false;
  if (frames.length !== steps) return;
  selection = identify(frames, width, point.x, point.y, count());
  byId('edit').hidden = !selection;
  say(
    selection
      ? 'Segment ' + selection + ' · Edit its shape or tap another spot.'
      : 'No clear match. Tap closer to the middle of a lit segment or scan again.'
  );
}

canvas.onclick = (event) => {
  const rect = canvas.getBoundingClientRect();
  locate(
    Math.floor(((event.clientX - rect.left) * width) / rect.width),
    Math.floor(((event.clientY - rect.top) * height) / rect.height)
  );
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

function finish() {
  stopVideo();
  ctx.putImageData(reference, 0, 0);
  reference = null;
  controls('reset');
  const matches = positions(frames, width, count());
  for (const { id, x, y } of matches) {
    const marker = document.createElement('button');
    marker.textContent = id;
    marker.setAttribute('aria-label', 'Segment ' + id);
    marker.style.left = (100 * x) / width + '%';
    marker.style.top = (100 * y) / height + '%';
    marker.onclick = () => locate(x, y);
    byId('markers').append(marker);
  }
  say(matches.length + ' of ' + count() + ' segments marked. Tap a number or a spot on the strip.');
  if (point) locate(point.x, point.y);
  canvas.focus({ preventScroll: true });
}

byId('demo').onclick = () => {
  reference = snapshot();
  // Draw off the paint cycle; the demo never flashes the user's display.
  for (let step = 0; step < steps; step++) {
    drawStrip(canvas, count(), reversed(), step);
    frames.push(luminance(snapshot()));
  }
  finish();
};

byId('camera').onclick = async () => {
  reset();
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
      reset();
      say('Camera disconnected. Scan cleared.');
    };
    video.srcObject = stream;
    canvas.hidden = true;
    video.hidden = false;
    await video.play();
    if (session !== current) return;
    byId('capture').textContent = 'Freeze view';
    controls('capture', 'cancel');
    say('Keep the camera fixed. Frame the strip with all segments lit, then freeze the view.');
  } catch {
    if (session !== current) return;
    reset();
    say('Camera unavailable. Check permission and use HTTPS or localhost, or try the demo.');
  }
};

byId('capture').onclick = () => {
  if (video.readyState < 2) {
    say('Waiting for a camera frame. Try again.');
    return;
  }
  // Match object-fit: cover so taps refer to the displayed crop.
  const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
  const w = video.videoWidth * scale;
  const h = video.videoHeight * scale;
  ctx.drawImage(video, (width - w) / 2, (height - h) / 2, w, h);
  if (!reference) reference = snapshot();
  else frames.push(luminance(snapshot()));
  if (frames.length === steps) return finish();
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
    selectRow = setupEditor(document.querySelector('lightener-curve-card'), count());
    byId('count').disabled = true;
  }
  // Let the card finish its first group load before trying the native row.
  const id = selection;
  const current = session;
  let attempts = 0;
  function select() {
    if (session !== current || selection !== id) return;
    if (selectRow(id)) {
      byId('editing').textContent = 'Segment ' + id;
      byId('editor').scrollIntoView({ block: 'start' });
      return;
    }
    if (++attempts < 60) requestAnimationFrame(select);
    else say('Could not open this segment. Check the demo group below.');
  }
  requestAnimationFrame(select);
};

byId('count').onchange = byId('reverse').onchange = reset;
byId('reset').onclick = byId('cancel').onclick = reset;
window.addEventListener('pagehide', reset);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !byId('cancel').hidden) reset();
});
reset();
