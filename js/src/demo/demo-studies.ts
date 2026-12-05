import { CURVE_COLORS, easeOutCubic, LEGEND_SHAPES } from '../utils/graph-math.js';
import { CURVE_PRESETS, type PresetDef } from '../utils/presets.js';
import { UI } from '../utils/strings.js';

type ShapeMarker = { readonly color: string; readonly index: number };
type Point = PresetDef['controlPoints'][number];

declare global {
  interface Window {
    __lightenerDemo?: { readonly heroSettled: Promise<void> };
  }
}

const NS = 'http://www.w3.org/2000/svg';
const LEFT = 16;
const RIGHT = 144;
const TOP = 20;
const BOTTOM = 80;
const MIDPOINT = 50;
const x = (room: number): number => LEFT + ((RIGHT - LEFT) * room) / 100;
const y = (brightness: number): number => BOTTOM - ((BOTTOM - TOP) * brightness) / 100;

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

function plot(mount: HTMLElement): { well: HTMLDivElement; graph: SVGSVGElement } {
  const well = document.createElement('div');
  well.className = 'study-plot';
  const graph = svg('svg', {
    viewBox: '0 0 160 100',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  });
  graph.append(svg('path', { class: 'study-axis', d: `M${LEFT} ${TOP}V${BOTTOM}H${RIGHT}` }));
  well.append(graph);
  mount.append(well);
  return { well, graph };
}

function pointList(shape: Point[]): string {
  return shape.map(({ lightener, target }) => `${x(lightener)},${y(target)}`).join(' ');
}

function line(shape: Point[], color: string): SVGPolylineElement {
  return svg('polyline', { class: 'study-line', points: pointList(shape), stroke: color });
}

function roomGuide(graph: SVGSVGElement, room: number): SVGLineElement {
  const guide = svg('line', {
    class: 'study-guide',
    x1: x(room),
    x2: x(room),
    y1: TOP,
    y2: BOTTOM,
  });
  graph.append(guide);
  return guide;
}

/**
 * A drawing placed in plot units that keeps its own proportions. The plot
 * stretches to the box width, so lamps get their own layer: its height and
 * position follow the plot, its width follows its height.
 */
function lampLayer(
  well: HTMLElement,
  box: { x: number; y: number; width: number; height: number },
  children: SVGElement[]
): void {
  const layer = svg('svg', {
    class: 'study-lamp',
    viewBox: `${box.x} ${box.y} ${box.width} ${box.height}`,
    'aria-hidden': 'true',
  });
  layer.style.left = `${((box.x + box.width / 2) / 160) * 100}%`;
  layer.style.top = `${box.y}%`;
  layer.style.height = `${box.height}%`;
  layer.style.aspectRatio = `${box.width} / ${box.height}`;
  layer.append(...children);
  well.append(layer);
}

function withoutShapes(mount: HTMLElement, equal: PresetDef): void {
  const { well, graph } = plot(mount);
  roomGuide(graph, MIDPOINT);
  graph.append(line(equal.controlPoints, '#94a3b8'));
  // Two lamps at the same setting, with different amounts of light in the room.
  const lamp = (d: string): SVGPathElement =>
    svg('path', { d, fill: '#0c121c', stroke: '#f7d497', 'stroke-width': 1 });
  lampLayer(well, { x: 26, y: 32, width: 34, height: 36 }, [
    svg('ellipse', { cx: 43, cy: 58, rx: 17, ry: 10, fill: '#f7d497', opacity: 0.3 }),
    lamp('M43 32v5m-8 9q1-9 8-9t8 9z'),
  ]);
  lampLayer(well, { x: 106, y: 57, width: 20, height: 17 }, [
    svg('ellipse', { cx: 116, cy: 67, rx: 9, ry: 5, fill: '#f7d497', opacity: 0.12 }),
    lamp('M112 58h8l3 6h-14z M116 64v9m-4 0h8'),
  ]);
}

/** Brightness on the drawn polyline, so a marker sits exactly on its line. */
function brightnessAt(shape: Point[], room: number): number {
  const after = shape.findIndex(({ lightener }) => lightener >= room);
  if (after === -1) return shape[shape.length - 1].target;
  if (after === 0) return shape[0].target;
  const a = shape[after - 1];
  const b = shape[after];
  return a.target + ((b.target - a.target) * (room - a.lightener)) / (b.lightener - a.lightener);
}

function shapeIcon(shape: string, color: string, className?: string): SVGSVGElement {
  const icon = svg('svg', { viewBox: '0 0 14 14', 'aria-hidden': 'true', 'data-shape': shape });
  if (className) icon.setAttribute('class', className);
  icon.style.setProperty('--marker-color', color);
  icon.append(svg('use', { href: `#marker-${shape}` }));
  return icon;
}

function withShapes(
  mount: HTMLElement,
  shapes: { preset: PresetDef; label: string; marker: ShapeMarker }[],
  motion: MediaQueryList
): void {
  const { well, graph } = plot(mount);
  const guide = roomGuide(graph, MIDPOINT);
  const key = document.createElement('ul');
  key.className = 'study-key';
  // The shape, not only the colour, links each line to its name: every line
  // carries its legend marker where it crosses Room.
  const crossings: { preset: PresetDef; icon: SVGSVGElement }[] = [];
  for (const { preset, label, marker } of shapes) {
    const { color } = marker;
    graph.append(line(preset.controlPoints, color));
    const item = document.createElement('li');
    const shape = LEGEND_SHAPES[marker.index % LEGEND_SHAPES.length];
    item.append(shapeIcon(shape, color));
    const icon = shapeIcon(shape, color, 'study-point');
    well.append(icon);
    crossings.push({ preset, icon });
    item.append(label);
    key.append(item);
  }
  mount.append(key);
  function placePoints(room: number): void {
    for (const { preset, icon } of crossings) {
      icon.style.left = `${(x(room) / 160) * 100}%`;
      icon.style.top = `${y(brightnessAt(preset.controlPoints, room))}%`;
    }
  }
  placePoints(MIDPOINT);
  mount.dataset.playback = 'static';
  if (motion.matches || typeof IntersectionObserver !== 'function') return;

  mount.dataset.playback = 'waiting';
  let heroDone = false;
  let halfVisible = false;
  let animation = 0;

  function setRoom(room: number): void {
    guide.setAttribute('x1', String(x(room)));
    guide.setAttribute('x2', String(x(room)));
    placePoints(room);
  }

  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      halfVisible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      maybePlay();
    },
    { threshold: 0.5 }
  );

  function stop(): void {
    observer.disconnect();
    cancelAnimationFrame(animation);
    motion.removeEventListener('change', motionChanged);
    document.removeEventListener('visibilitychange', visibilityChanged);
    mount.dataset.playback = 'complete';
  }

  function maybePlay(): void {
    if (
      !heroDone ||
      !halfVisible ||
      document.hidden ||
      motion.matches ||
      mount.dataset.playback !== 'waiting'
    )
      return;
    mount.dataset.playback = 'playing';
    observer.disconnect();
    const start = performance.now();
    function step(now: number): void {
      const progress = Math.min(1, (now - start) / 1600);
      setRoom(12 + 64 * easeOutCubic(progress));
      if (progress === 1) stop();
      else animation = requestAnimationFrame(step);
    }
    setRoom(12);
    animation = requestAnimationFrame(step);
  }

  function motionChanged(): void {
    if (!motion.matches) return;
    stop();
    setRoom(MIDPOINT);
    mount.dataset.playback = 'static';
  }

  function visibilityChanged(): void {
    if (document.hidden && mount.dataset.playback === 'playing') {
      stop();
      setRoom(76);
    } else {
      maybePlay();
    }
  }

  motion.addEventListener('change', motionChanged);
  document.addEventListener('visibilitychange', visibilityChanged);
  observer.observe(mount);
  void (window.__lightenerDemo?.heroSettled ?? Promise.resolve()).then(() => {
    heroDone = true;
    maybePlay();
  });
}

function editShape(
  mount: HTMLElement,
  equal: PresetDef,
  motion: MediaQueryList,
  countDrag: () => void
): void {
  const { well, graph } = plot(mount);
  roomGuide(graph, MIDPOINT);
  const response = line(equal.controlPoints, '#94d3ff');
  graph.append(response);

  const handle = document.createElement('div');
  handle.className = 'study-handle';
  handle.tabIndex = 0;
  handle.setAttribute('role', 'slider');
  handle.setAttribute('aria-label', 'Light brightness at 50% room brightness');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-valuemin', '1');
  handle.setAttribute('aria-valuemax', '100');
  const cue = document.createElement('span');
  cue.className = 'study-cue';
  cue.textContent = 'Drag this circle';
  cue.setAttribute('aria-hidden', 'true');
  well.append(handle, cue);

  const replay = document.createElement('button');
  replay.type = 'button';
  replay.className = 'study-action';
  replay.textContent = 'Replay';
  mount.append(replay);

  let value = MIDPOINT;
  let moved = false;
  let animation = 0;
  let drag: { id: number; startY: number; startValue: number } | undefined;

  function stopAnimation(): void {
    cancelAnimationFrame(animation);
    animation = 0;
  }

  function render(next: number): void {
    value = Math.min(100, Math.max(1, Math.round(next)));
    handle.setAttribute('aria-valuenow', String(value));
    handle.setAttribute('aria-valuetext', `${value}%`);
    handle.style.setProperty('--handle-y', `${y(value)}%`);
    response.setAttribute(
      'points',
      pointList(
        equal.controlPoints.map((point) =>
          point.lightener === MIDPOINT ? { ...point, target: value } : point
        )
      )
    );
  }

  function visitorMove(next: number): void {
    const previous = value;
    render(next);
    if (previous === value) return;
    moved = true;
    replay.textContent = 'Reset example';
    cue.hidden = true;
    countDrag();
  }

  handle.addEventListener('pointerdown', (event) => {
    if (drag || event.button !== 0) return;
    // A press during Replay starts from the example's resting point, so a
    // press without a move never leaves the line frozen mid-animation.
    if (animation) reset();
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, startY: event.clientY, startValue: value };
  });
  handle.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    const plotHeight = (graph.getBoundingClientRect().height * (BOTTOM - TOP)) / 100;
    visitorMove(drag.startValue + ((drag.startY - event.clientY) / plotHeight) * 100);
  });
  handle.addEventListener('lostpointercapture', (event) => {
    if (drag?.id === event.pointerId) drag = undefined;
  });
  handle.addEventListener('keydown', (event) => {
    // A held handle owns the value until it is released.
    if (drag) return;
    let next;
    switch (event.key) {
      case 'ArrowUp':
      case 'ArrowRight':
        next = value + 5;
        break;
      case 'ArrowDown':
      case 'ArrowLeft':
        next = value - 5;
        break;
      case 'Home':
        next = 1;
        break;
      case 'End':
        next = 100;
        break;
      default:
        return;
    }
    event.preventDefault();
    stopAnimation();
    visitorMove(next);
  });

  function reset(): void {
    stopAnimation();
    moved = false;
    replay.textContent = 'Replay';
    cue.hidden = false;
    render(MIDPOINT);
  }

  replay.addEventListener('click', () => {
    // A held handle owns the value until it is released.
    if (drag) return;
    stopAnimation();
    if (motion.matches) {
      reset();
      return;
    }
    const from = value;
    const resetting = moved;
    const start = performance.now();
    function step(now: number): void {
      const progress = Math.min(1, (now - start) / (resetting ? 250 : 850));
      render(
        resetting
          ? from + (MIDPOINT - from) * easeOutCubic(progress)
          : MIDPOINT - 26 * Math.sin(Math.PI * progress)
      );
      if (progress === 1) reset();
      else animation = requestAnimationFrame(step);
    }
    animation = requestAnimationFrame(step);
  });
  motion.addEventListener('change', () => {
    if (!motion.matches || !animation) return;
    reset();
  });
  render(MIDPOINT);
}

export function mountDemoStudies(
  markers: ReadonlyMap<string, ShapeMarker>,
  count: (event: 'demo-shape-drag') => void
): void {
  const equal = CURVE_PRESETS.find(({ id }) => id === 'linear');
  const dim = CURVE_PRESETS.find(({ id }) => id === 'dim_accent');
  const late = CURVE_PRESETS.find(({ id }) => id === 'late_starter');
  const before = document.querySelector<HTMLElement>('[data-study="without-shapes"]');
  const after = document.querySelector<HTMLElement>('[data-study="with-shapes"]');
  const edit = document.querySelector<HTMLElement>('[data-study="edit-shape"]');
  // The page hides the box 3 instruction when this throws.
  if (!equal || !dim || !late || !before || !after || !edit)
    throw new Error('demo examples: a mount point or starting shape is missing');

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const labels = UI.presets.chipLabels;
  // Without a live card, each line keeps the colour and marker its light has
  // in the demo group's default order.
  const marker = (entityId: string, index: number): ShapeMarker =>
    markers.get(entityId) ?? { color: CURVE_COLORS[index], index };
  withoutShapes(before, equal);
  withShapes(
    after,
    [
      {
        preset: equal,
        label: labels.linear,
        marker: marker('light.floor_lamp', 2),
      },
      {
        preset: dim,
        label: labels.dim_accent,
        marker: marker('light.led_strip', 3),
      },
      {
        preset: late,
        label: labels.late_starter,
        marker: marker('light.ceiling_light', 0),
      },
    ],
    motion
  );
  editShape(edit, equal, motion, () => count('demo-shape-drag'));
}
