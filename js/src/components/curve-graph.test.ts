// @vitest-environment jsdom

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CurveGraph } from './curve-graph.js';
import { toSvgX, toSvgY, VB_H } from '../utils/graph-math.js';

beforeAll(async () => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
  await import('./curve-graph.js');
});

describe('curve-graph keyboard editing', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  function makeGraph() {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 50, target: 75 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
    ];
    graph.selectedCurveId = 'light.alpha';
    document.body.appendChild(graph);
    return graph;
  }

  it('moves a focused point with arrow keys and emits point-drop to close the undo step', async () => {
    const graph = makeGraph();
    await graph.updateComplete;

    const events: string[] = [];
    let moveDetail: Record<string, unknown> | null = null;

    graph.addEventListener('point-move', ((event: CustomEvent) => {
      events.push(event.type);
      moveDetail = event.detail;
    }) as EventListener);
    graph.addEventListener('point-drop', ((event: CustomEvent) => {
      events.push(event.type);
    }) as EventListener);

    const editablePoint = graph.shadowRoot!.querySelectorAll<SVGElement>('.hit-circle')[1];
    editablePoint.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    expect(events).toEqual(['point-move', 'point-drop']);
    expect(moveDetail).toMatchObject({
      curveIndex: 0,
      pointIndex: 1,
      lightener: 51,
      target: 75,
    });
  });

  it('adds and removes points from the keyboard', async () => {
    const graph = makeGraph();
    await graph.updateComplete;

    const added: Array<Record<string, unknown>> = [];
    const removed: Array<Record<string, unknown>> = [];

    graph.addEventListener('point-add', ((event: CustomEvent) => {
      added.push(event.detail);
    }) as EventListener);
    graph.addEventListener('point-remove', ((event: CustomEvent) => {
      removed.push(event.detail);
    }) as EventListener);

    const editablePoint = graph.shadowRoot!.querySelectorAll<SVGElement>('.hit-circle')[1];
    editablePoint.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    editablePoint.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

    expect(added[0]).toMatchObject({
      entityId: 'light.alpha',
      lightener: 75,
      target: 88,
    });
    expect(removed[0]).toMatchObject({
      curveIndex: 0,
      pointIndex: 1,
    });
  });

  it('pointercancel while pending clears the press without emitting point-drop', async () => {
    const graph = makeGraph();
    await graph.updateComplete;

    const svg = graph.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
    svg.setPointerCapture = vi.fn();
    Object.defineProperty(svg, 'getScreenCTM', {
      configurable: true,
      value: vi.fn(() => null),
    });
    const hit = graph.shadowRoot!.querySelectorAll<SVGCircleElement>('.hit-circle')[1];
    let dropped = false;

    hit.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, bubbles: true }));
    svg.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, bubbles: true }));

    expect((graph as unknown as { _dragCurveIdx: number })._dragCurveIdx).toBeGreaterThanOrEqual(0);

    graph.addEventListener('point-drop', () => {
      dropped = true;
    });
    svg.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true }));

    expect(dropped).toBe(false);
    expect((graph as unknown as { _dragCurveIdx: number })._dragCurveIdx).toBe(-1);
  });

  it.each(['pointerup', 'pointercancel', 'lostpointercapture'])(
    'ends a held long press exactly once on %s even when removal is rejected',
    async (termination) => {
      vi.useFakeTimers();
      const graph = makeGraph();
      graph.curves[0].controlPoints.splice(1, 1);
      graph.curves[0].controlPoints[1] = { lightener: 90, target: 100 };
      try {
        await graph.updateComplete;
        const svg = graph.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
        svg.setPointerCapture = vi.fn();
        const phases: string[] = [];
        graph.addEventListener('graph-interaction', ((event: CustomEvent) => {
          phases.push(event.detail.phase);
        }) as EventListener);
        const remove = vi.fn();
        graph.addEventListener('point-remove', remove);
        const drop = vi.fn();
        graph.addEventListener('point-drop', drop);
        const hit = graph.shadowRoot!.querySelectorAll<SVGCircleElement>('.hit-circle')[1];
        hit.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, bubbles: true }));
        vi.advanceTimersByTime(600);
        expect(remove).toHaveBeenCalledOnce();
        expect(graph.interactionActive).toBe(true);
        svg.dispatchEvent(new PointerEvent(termination, { pointerId: 1, bubbles: true }));
        svg.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 1, bubbles: true }));
        expect(graph.interactionActive).toBe(false);
        expect(phases).toEqual(['start', termination === 'pointerup' ? 'end' : 'cancel']);
        expect(drop).not.toHaveBeenCalled();
      } finally {
        graph.remove();
        vi.useRealTimers();
      }
    }
  );
});

describe('curve-graph touch point adding', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  function makeGraph() {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
    ];
    graph.selectedCurveId = 'light.alpha';
    document.body.appendChild(graph);
    return graph;
  }

  async function prepareTouchGraph() {
    const graph = makeGraph();
    await graph.updateComplete;

    const svg = graph.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
    Object.defineProperty(svg, 'getScreenCTM', {
      configurable: true,
      value: vi.fn(() => ({
        inverse: () => ({ a: 1 }),
      })),
    });
    Object.defineProperty(svg, 'createSVGPoint', {
      configurable: true,
      value: vi.fn(() => {
        const point = {
          x: 0,
          y: 0,
          matrixTransform() {
            return { x: this.x, y: this.y };
          },
        };
        return point;
      }),
    });

    const hitArea = graph.shadowRoot!.querySelector<SVGRectElement>('.hit-area')!;
    (hitArea as unknown as { setPointerCapture: (pointerId: number) => void }).setPointerCapture =
      vi.fn();
    return { graph, svg, hitArea };
  }

  function touch(
    target: Element,
    type: 'pointerdown' | 'pointerup' | 'pointercancel',
    clientX: number,
    clientY: number,
    pointerId = 9
  ) {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        composed: true,
        pointerId,
        pointerType: 'touch',
        clientX,
        clientY,
      })
    );
  }

  it('adds one point after two touch taps on the graph hit area', async () => {
    vi.useFakeTimers();
    try {
      const { graph, hitArea } = await prepareTouchGraph();
      expect(hitArea.namespaceURI).toBe('http://www.w3.org/2000/svg');
      expect(Number(hitArea.getAttribute('width'))).toBeGreaterThan(0);
      expect(Number(hitArea.getAttribute('height'))).toBeGreaterThan(0);
      const added: Array<Record<string, unknown>> = [];
      graph.addEventListener('point-add', ((event: CustomEvent) => {
        added.push(event.detail);
      }) as EventListener);

      const clientX = toSvgX(40);
      const clientY = toSvgY(60);
      touch(hitArea, 'pointerdown', clientX, clientY);
      touch(hitArea, 'pointerup', clientX, clientY);
      expect(added).toHaveLength(0);

      vi.advanceTimersByTime(120);
      touch(hitArea, 'pointerdown', clientX, clientY);
      touch(hitArea, 'pointerup', clientX, clientY);

      expect(added).toHaveLength(1);
      expect(added[0]).toMatchObject({
        entityId: 'light.alpha',
        lightener: 40,
        target: 60,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not add a point from a single touch tap', async () => {
    vi.useFakeTimers();
    try {
      const { graph, hitArea } = await prepareTouchGraph();
      const added: Array<Record<string, unknown>> = [];
      graph.addEventListener('point-add', ((event: CustomEvent) => {
        added.push(event.detail);
      }) as EventListener);

      const clientX = toSvgX(40);
      const clientY = toSvgY(60);
      touch(hitArea, 'pointerdown', clientX, clientY);
      touch(hitArea, 'pointerup', clientX, clientY);
      vi.advanceTimersByTime(400);

      expect(added).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not treat a moved touch as the second tap', async () => {
    vi.useFakeTimers();
    try {
      const { graph, hitArea } = await prepareTouchGraph();
      const added: Array<Record<string, unknown>> = [];
      graph.addEventListener('point-add', ((event: CustomEvent) => {
        added.push(event.detail);
      }) as EventListener);

      const clientX = toSvgX(40);
      const clientY = toSvgY(60);
      touch(hitArea, 'pointerdown', clientX, clientY);
      touch(hitArea, 'pointerup', clientX, clientY);

      vi.advanceTimersByTime(120);
      touch(hitArea, 'pointerdown', clientX, clientY);
      touch(hitArea, 'pointerup', clientX + 24, clientY + 24);

      expect(added).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('suppresses a synthetic dblclick after touch double-tap adds a point', async () => {
    vi.useFakeTimers();
    try {
      const { graph, svg, hitArea } = await prepareTouchGraph();
      const added: Array<Record<string, unknown>> = [];
      graph.addEventListener('point-add', ((event: CustomEvent) => {
        added.push(event.detail);
      }) as EventListener);

      const clientX = toSvgX(40);
      const clientY = toSvgY(60);
      touch(hitArea, 'pointerdown', clientX, clientY);
      touch(hitArea, 'pointerup', clientX, clientY);
      vi.advanceTimersByTime(120);
      touch(hitArea, 'pointerdown', clientX, clientY);
      touch(hitArea, 'pointerup', clientX, clientY);

      svg.dispatchEvent(
        new MouseEvent('dblclick', {
          bubbles: true,
          composed: true,
          clientX,
          clientY,
        })
      );

      expect(added).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('curve-graph SVG def ID scoping', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  function makeGraph() {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
    ];
    // Fills (and their <linearGradient>) only render for the
    // selected curve. Set a selection so the per-instance gradient assertion
    // exercises a real def.
    graph.selectedCurveId = 'light.alpha';
    document.body.appendChild(graph);
    return graph;
  }

  it('generates unique SVG def IDs per instance so multi-card dashboards do not cross-wire', async () => {
    const a = makeGraph();
    const b = makeGraph();
    await Promise.all([a.updateComplete, b.updateComplete]);

    const aGrads = [...a.shadowRoot!.querySelectorAll('linearGradient')].map((el) => el.id);
    const bGrads = [...b.shadowRoot!.querySelectorAll('linearGradient')].map((el) => el.id);
    expect(aGrads.length).toBeGreaterThan(0);
    expect(bGrads.length).toBeGreaterThan(0);
    expect(aGrads).not.toEqual(bGrads);

    const aClip = a.shadowRoot!.querySelector('clipPath')!.id;
    const bClip = b.shadowRoot!.querySelector('clipPath')!.id;
    expect(aClip).not.toBe(bClip);
  });

  it('numbers the IDs instead of drawing them from Math.random', async () => {
    const random = vi.spyOn(Math, 'random');
    try {
      const graph = makeGraph();
      await graph.updateComplete;
      expect(graph.shadowRoot!.querySelector('clipPath')!.id).toMatch(/^graph-area-[0-9a-z]+$/);
      expect(random).not.toHaveBeenCalled();
    } finally {
      random.mockRestore();
    }
  });
});

describe('curve-graph preview curve', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('renders the scrubber marker with a static radius', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
    ];
    graph.previewCurve = {
      ...graph.curves[0],
      controlPoints: [
        { lightener: 0, target: 0 },
        { lightener: 100, target: 50 },
      ],
    };
    graph.scrubberPosition = 50;
    document.body.appendChild(graph);
    await graph.updateComplete;

    const marker = graph.shadowRoot!.querySelector<SVGCircleElement>('.preview-curve-point');
    expect(marker?.getAttribute('r')).toBe('3');
  });
});

describe('curve-graph example pointer', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  async function example(
    cue: NonNullable<CurveGraph['exampleCue']>,
    options: { input?: string; caption?: string | null; key?: string | null } = {}
  ) {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
    ];
    graph.exampleEntityId = 'light.alpha';
    graph.exampleInput = options.input ?? 'mouse';
    graph.exampleInstruction = options.caption === undefined ? 'Caption' : options.caption;
    graph.exampleKey = options.key ?? null;
    graph.exampleCue = cue;
    document.body.appendChild(graph);
    await graph.updateComplete;
    const find = (selector: string) => graph.shadowRoot!.querySelectorAll(selector);
    return { graph, find };
  }
  const at = { lightener: 50, target: 50, pressed: false };

  it('sends out one ring per press, so a double-click shows two', async () => {
    const { graph, find } = await example({ ...at, gesture: 'double-click', presses: 0 });
    expect(find('.example-cue-ripple')).toHaveLength(0);
    graph.exampleCue = { ...at, gesture: 'double-click', presses: 1, pressed: true };
    await graph.updateComplete;
    const first = find('.example-cue-ripple')[0];
    expect(find('.example-cue-ripple')).toHaveLength(1);
    graph.exampleCue = { ...at, gesture: 'double-click', presses: 2, pressed: true };
    await graph.updateComplete;
    expect(find('.example-cue-ripple')).toHaveLength(2);
    // The first ring keeps playing; the second press adds its own.
    expect(find('.example-cue-ripple')[0]).toBe(first);
  });

  it.each([
    ['double-click', 'M 6.5 0 H 6'],
    ['right-click', 'M 6.5 0 H 7'],
  ] as const)('marks the mouse button for a %s', async (gesture, start) => {
    const { find } = await example({ ...at, gesture });
    expect(find('.example-mouse')).toHaveLength(1);
    expect(find('.example-mouse-button')[0].getAttribute('d')).toContain(start);
  });

  it('draws no mouse for touch, and fills the ring as a hold goes on', async () => {
    const { graph, find } = await example({ ...at, gesture: 'hold', hold: 0 }, { input: 'touch' });
    expect(find('.example-mouse')).toHaveLength(0);
    expect(find('.example-pointer')).toHaveLength(0);
    expect(find('.example-cue-hold')).toHaveLength(0);
    graph.exampleCue = { ...at, gesture: 'hold', hold: 0.25, pressed: true };
    await graph.updateComplete;
    expect(find('.example-cue-hold')[0].getAttribute('stroke-dashoffset')).toBe('75');
  });

  it('draws the key cap only for a keyboard step', async () => {
    const { find } = await example({ ...at, gesture: 'key' }, { input: 'keyboard', key: 'Enter' });
    expect(find('.example-key text')[0].textContent).toBe('Enter');
    expect(
      (await example({ ...at, gesture: 'key' }, { input: 'keyboard' })).find('.example-key')
    ).toHaveLength(0);
  });

  it('keeps a travelling pointer without a caption, at its own opacity', async () => {
    const hidden = await example(at, { caption: null });
    expect(hidden.find('.example-instruction')).toHaveLength(0);
    const { find } = await example({ ...at, uncaptioned: true, opacity: 0.4 }, { caption: null });
    expect(find('.example-instruction')).toHaveLength(1);
    expect(find('.example-cue-label')).toHaveLength(0);
    expect(find('.example-instruction > g')[0].getAttribute('opacity')).toBe('0.4');
  });
});

describe('curve-graph render order', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  function makeMultiGraph(selectedId: string | null) {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.first',
        friendlyName: 'First',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 100 },
        ],
        color: '#ff0000',
      },
      {
        entityId: 'light.second',
        friendlyName: 'Second',
        controlPoints: [
          { lightener: 0, target: 50 },
          { lightener: 100, target: 50 },
        ],
        color: '#00ff00',
      },
      {
        entityId: 'light.third',
        friendlyName: 'Third',
        controlPoints: [
          { lightener: 0, target: 80 },
          { lightener: 100, target: 20 },
        ],
        color: '#0000ff',
      },
    ];
    graph.selectedCurveId = selectedId;
    document.body.appendChild(graph);
    return graph;
  }

  it('renders selected curve last (on top) when first curve (index 0) is selected', async () => {
    const graph = makeMultiGraph('light.first');
    await graph.updateComplete;
    const paths = [...graph.shadowRoot!.querySelectorAll<SVGPathElement>('.curve-line')];
    // Selected curve must be the last rendered path (SVG painters model: last = on top)
    expect(paths[paths.length - 1].getAttribute('stroke')).toBe('#ff0000');
  });

  it('renders selected curve last (on top) when a middle curve (index 1) is selected', async () => {
    const graph = makeMultiGraph('light.second');
    await graph.updateComplete;
    const paths = [...graph.shadowRoot!.querySelectorAll<SVGPathElement>('.curve-line')];
    expect(paths[paths.length - 1].getAttribute('stroke')).toBe('#00ff00');
  });

  it('renders in original order when no curve is selected', async () => {
    const graph = makeMultiGraph(null);
    await graph.updateComplete;
    const paths = [...graph.shadowRoot!.querySelectorAll<SVGPathElement>('.curve-line')];
    expect(paths.map((p) => p.getAttribute('stroke'))).toEqual(['#ff0000', '#00ff00', '#0000ff']);
  });

  it.each([0, 1, 2])(
    'keeps curve %i point nodes through selection and reselection',
    async (idx) => {
      const graph = makeMultiGraph(null);
      await graph.updateComplete;
      const selector = `.hit-circle[data-curve="${idx}"][data-point="1"]`;
      const original = graph.shadowRoot!.querySelector(selector)!;
      expect(original).not.toBeNull();

      for (const selectedId of [graph.curves[idx].entityId, null, graph.curves[idx].entityId]) {
        graph.selectedCurveId = selectedId;
        await graph.updateComplete;

        expect(original.isConnected).toBe(true);
        expect(graph.shadowRoot!.querySelector(selector)).toBe(original);
        expect(graph.shadowRoot!.querySelectorAll('.hit-circle')).toHaveLength(
          selectedId === null ? 6 : 2
        );
      }
    }
  );
});

describe('curve-graph populated state', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  function makeGraph(selectedCurveId: string | null = null): CurveGraph {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
    ];
    graph.selectedCurveId = selectedCurveId;
    graph.entityId = 'light.lightener_a';
    document.body.appendChild(graph);
    return graph;
  }

  it('renders no persistent instruction text when curves are present and nothing is selected', async () => {
    const graph = makeGraph(null);
    await graph.updateComplete;

    expect(graph.shadowRoot!.querySelector('.hint-select')).toBeNull();
    expect(graph.shadowRoot!.querySelector('.editing-label')).toBeNull();
    expect((graph.shadowRoot!.textContent ?? '').toLowerCase()).not.toContain('double-click');
    expect((graph.shadowRoot!.textContent ?? '').toLowerCase()).not.toContain('select a light');
  });

  it('renders no persistent editing label while a curve is selected', async () => {
    const graph = makeGraph('light.alpha');
    await graph.updateComplete;

    expect(graph.shadowRoot!.querySelector('.hint-select')).toBeNull();
    expect(graph.shadowRoot!.querySelector('.editing-label')).toBeNull();
    expect(graph.shadowRoot!.textContent ?? '').not.toContain('Editing Alpha');
  });

  it('keeps the editing instructions in the focusable point aria-labels', async () => {
    const graph = makeGraph('light.alpha');
    graph.curves = graph.curves.map((curve) =>
      curve.entityId === 'light.alpha'
        ? {
            ...curve,
            controlPoints: [
              { lightener: 0, target: 0 },
              { lightener: 50, target: 50 },
              { lightener: 100, target: 100 },
            ],
          }
        : curve
    );
    await graph.updateComplete;

    const pointLabels = [...graph.shadowRoot!.querySelectorAll<SVGCircleElement>('.hit-circle')]
      .map((el) => el.getAttribute('aria-label') ?? '')
      .join(' ');
    expect(pointLabels).toContain('Arrow keys move');
    expect(pointLabels).toContain('Enter adds a nearby point');
    expect(pointLabels).toContain('Space removes');
  });
});

describe('curve-graph line rendering', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('renders multi-point curves with cubic smoothing', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 50, target: 100 },
          { lightener: 100, target: 0 },
        ],
        color: '#2563eb',
      },
    ];
    document.body.appendChild(graph);
    await graph.updateComplete;

    const path = graph.shadowRoot!.querySelector<SVGPathElement>('.curve-line')!;
    expect(path.getAttribute('d')).toContain(' C');
  });
});

describe('curve-graph scrubber overlay', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  function makeGraph(): CurveGraph {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
    ];
    graph.entityId = 'light.lightener_a';
    document.body.appendChild(graph);
    return graph;
  }

  it('renders the scrubber dim overlay using the --graph-bg token (themeable)', async () => {
    const graph = makeGraph();
    graph.scrubberPosition = 50;
    await graph.updateComplete;

    const overlay = graph.shadowRoot!.querySelector<SVGRectElement>('rect[fill-opacity="0.8"]');
    expect(overlay).not.toBeNull();
    const fill = overlay!.getAttribute('fill') ?? '';
    expect(fill.startsWith('var(--graph-bg')).toBe(true);
    expect(fill).toContain('--ha-card-background');
  });

  it.each([null, 0, 1, 50, 99, 100])(
    'keeps both axes above Room dimming at %s without intercepting editing',
    async (position) => {
      const graph = makeGraph();
      graph.scrubberPosition = position;
      await graph.updateComplete;
      const root = graph.shadowRoot!;
      const axes = root.querySelector('.graph-axes')!;
      expect(root.querySelectorAll('.axis-line')).toHaveLength(2);
      expect(axes.getAttribute('pointer-events')).toBe('none');
      const overlay = root.querySelector('.scrubber-dim');
      if (position !== null && position < 100) {
        expect(overlay).not.toBeNull();
        expect(
          overlay!.compareDocumentPosition(axes) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
      } else {
        expect(overlay).toBeNull();
      }
      const frame = root.querySelector('.plot-frame')!;
      const curve = root.querySelector('.curve-line')!;
      const handle = root.querySelector('.hit-circle')!;
      expect(frame.compareDocumentPosition(curve) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(axes.compareDocumentPosition(handle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  );

  it.each([0, 50])('covers stroke edges beyond the plot at %s%%', async (position) => {
    const graph = makeGraph();
    graph.scrubberPosition = position;
    await graph.updateComplete;

    const overlay = graph.shadowRoot!.querySelector<SVGRectElement>('rect[fill-opacity="0.8"]')!;
    const x = Number(overlay.getAttribute('x'));
    const y = Number(overlay.getAttribute('y'));
    expect(x).toBe(position === 0 ? 42 : 194);
    expect(y).toBe(10);
    expect(x + Number(overlay.getAttribute('width'))).toBe(346);
    expect(y + Number(overlay.getAttribute('height'))).toBe(214);
    expect(overlay.getAttribute('pointer-events')).toBe('none');
    const path = graph.shadowRoot!.querySelector('.curve-line')!;
    const dot = graph.shadowRoot!.querySelector('.scrubber-dot')!;
    expect(path.compareDocumentPosition(overlay) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(overlay.compareDocumentPosition(dot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('omits only the dim rectangle at 100%, retaining the indicator and intersections', async () => {
    const graph = makeGraph();
    graph.scrubberPosition = 100;
    await graph.updateComplete;

    expect(graph.shadowRoot!.querySelector('rect[fill-opacity="0.8"]')).toBeNull();
    expect(graph.shadowRoot!.querySelector('.scrubber-line')?.getAttribute('x1')).toBe('344');
    expect(graph.shadowRoot!.querySelector('.scrubber-dot')?.getAttribute('cx')).toBe('344');
  });

  it('dims 80% past the Room edge and warms the edge only while Watch is on', async () => {
    const graph = makeGraph();
    graph.scrubberPosition = 40;
    await graph.updateComplete;
    expect(graph.shadowRoot!.querySelector('.scrubber-dim')?.getAttribute('fill-opacity')).toBe(
      '0.8'
    );
    const edge = () => graph.shadowRoot!.querySelector('.scrubber-line')!;
    expect(edge().classList.contains('watching')).toBe(false);
    graph.watching = true;
    await graph.updateComplete;
    expect(edge().classList.contains('watching')).toBe(true);
  });

  it('leaves the unset scrubber without dimming or indicators', async () => {
    const graph = makeGraph();
    graph.scrubberPosition = null;
    await graph.updateComplete;

    expect(graph.shadowRoot!.querySelector('rect[fill-opacity="0.8"]')).toBeNull();
    expect(graph.shadowRoot!.querySelector('.scrubber-line')).toBeNull();
    expect(graph.shadowRoot!.querySelector('.scrubber-dot')).toBeNull();
  });
});

describe('curve-graph lifecycle and media query', () => {
  let addListenerSpy: ReturnType<typeof vi.fn>;
  let removeListenerSpy: ReturnType<typeof vi.fn>;
  let mqlMatches: boolean;

  beforeEach(() => {
    document.body.replaceChildren();
    mqlMatches = false;
    addListenerSpy = vi.fn();
    removeListenerSpy = vi.fn();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: () => ({
        get matches() {
          return mqlMatches;
        },
        addEventListener: addListenerSpy,
        removeEventListener: removeListenerSpy,
      }),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function makeGraph() {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
    ];
    document.body.appendChild(graph);
    return graph;
  }

  it('registers a matchMedia change listener on connect', async () => {
    const graph = makeGraph();
    await graph.updateComplete;

    expect(addListenerSpy).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('reads matchMedia.matches on connect to initialise mobile state', async () => {
    mqlMatches = true;
    const graph = makeGraph();
    await graph.updateComplete;

    // When mobile, the hint text is centered (compact form) — verify the graph reflects it.
    expect((graph as unknown as { _isMobile: boolean })._isMobile).toBe(true);
  });

  it('removes the matchMedia listener and nulls mql on disconnect', async () => {
    const graph = makeGraph();
    await graph.updateComplete;

    document.body.removeChild(graph);
    // Lit fires disconnectedCallback synchronously on removal from DOM.
    expect(removeListenerSpy).toHaveBeenCalledWith('change', expect.any(Function));
    expect((graph as unknown as { _mql: unknown })._mql).toBeNull();
  });

  it('updates _isMobile when the media query fires a change event', async () => {
    const graph = makeGraph();
    await graph.updateComplete;

    // Grab the listener that was registered.
    const [[, listener]] = addListenerSpy.mock.calls as [
      [string, (e: MediaQueryListEvent) => void],
    ];

    expect((graph as unknown as { _isMobile: boolean })._isMobile).toBe(false);

    listener({ matches: true } as MediaQueryListEvent);

    expect((graph as unknown as { _isMobile: boolean })._isMobile).toBe(true);
  });
});

describe('curve-graph SVG accessibility description', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    });
  });

  it('shows "No curves displayed" when there are no curves', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [];
    document.body.appendChild(graph);
    await graph.updateComplete;

    const desc = graph.shadowRoot!.querySelector('desc');
    expect(desc?.textContent).toBe('No curves displayed');
  });

  it('lists curves with point count and max brightness in the desc', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 50, target: 100 },
          { lightener: 100, target: 75 },
        ],
        color: '#2563eb',
      },
    ];
    document.body.appendChild(graph);
    await graph.updateComplete;

    const desc = graph.shadowRoot!.querySelector('desc');
    expect(desc?.textContent).toContain('1 curve');
    expect(desc?.textContent).toContain('Alpha');
    expect(desc?.textContent).toContain('3 points');
    expect(desc?.textContent).toContain('max 100%');
  });

  it('reports the highest target for non-monotonic curves', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 50, target: 90 },
          { lightener: 100, target: 40 },
        ],
        color: '#2563eb',
      },
    ];
    document.body.appendChild(graph);
    await graph.updateComplete;

    const desc = graph.shadowRoot!.querySelector('desc');
    expect(desc?.textContent).toContain('max 90%');
  });

  it('reports the highest target without an explicit 100 endpoint', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 50, target: 90 },
        ],
        color: '#2563eb',
      },
    ];
    document.body.appendChild(graph);
    await graph.updateComplete;

    const desc = graph.shadowRoot!.querySelector('desc');
    expect(desc?.textContent).toContain('max 90%');
  });

  it('reports the highest target for dim-floor curves', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 30 },
          { lightener: 50, target: 80 },
        ],
        color: '#2563eb',
      },
    ];
    document.body.appendChild(graph);
    await graph.updateComplete;

    const desc = graph.shadowRoot!.querySelector('desc');
    expect(desc?.textContent).toContain('max 80%');
  });

  it('ignores non-finite targets when reporting max brightness', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 50, target: NaN },
          { lightener: 100, target: 70 },
        ],
        color: '#2563eb',
      },
    ];
    document.body.appendChild(graph);
    await graph.updateComplete;

    const desc = graph.shadowRoot!.querySelector('desc');
    expect(desc?.textContent).toContain('max 70%');
    expect(desc?.textContent).not.toContain('NaN');
  });

  it('uses plural "curves" when there is more than one', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.a',
        friendlyName: 'A',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 80 },
        ],
        color: '#ff0000',
      },
      {
        entityId: 'light.b',
        friendlyName: 'B',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 60 },
        ],
        color: '#00ff00',
      },
    ];
    document.body.appendChild(graph);
    await graph.updateComplete;

    const desc = graph.shadowRoot!.querySelector('desc');
    expect(desc?.textContent).toContain('2 curves');
  });
});

// ── Readout chip, scrubber, and axis labels ─────────────────────────
// Readouts show labeled percentages and clear on cancellation; the graph leaves
// the group-brightness label to the scrubber to avoid duplicate labels.

describe('readout chip + scrubber/axis label', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  function makeFocusableGraph(opts?: {
    points?: Array<{ lightener: number; target: number }>;
  }): CurveGraph {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: opts?.points ?? [
          { lightener: 0, target: 0 },
          { lightener: 51, target: 0 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
    ];
    graph.selectedCurveId = 'light.alpha';
    document.body.appendChild(graph);
    return graph;
  }

  function tooltipText(graph: CurveGraph): string | null {
    const text = graph.shadowRoot!.querySelector('text.tooltip-text');
    return text ? (text.textContent ?? '').trim() : null;
  }

  it('shows the readout chip with labeled group and light percentages on hover', async () => {
    const graph = makeFocusableGraph();
    await graph.updateComplete;

    // Hover the (51, 0) interior point — index 1.
    const hit = graph.shadowRoot!.querySelectorAll<SVGCircleElement>('.hit-circle')[1];
    hit.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await graph.updateComplete;

    const text = tooltipText(graph);
    expect(text, 'tooltip text must exist while hovering').not.toBeNull();
    const match = text?.match(/^(\d+)% → (\d+)%$/);
    expect(match).not.toBeNull();
    expect([Number(match![1]), Number(match![2])]).toEqual([51, 0]);
  });

  it('readout chip clears on pointercancel', async () => {
    const graph = makeFocusableGraph();
    await graph.updateComplete;

    const hit = graph.shadowRoot!.querySelectorAll<SVGCircleElement>('.hit-circle')[1];
    hit.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await graph.updateComplete;
    expect(tooltipText(graph)).not.toBeNull();

    // The iOS regression: pointerleave doesn't always fire on touch cancel.
    // Source must wire pointercancel as a fallback dismissal path.
    hit.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, composed: true }));
    await graph.updateComplete;

    expect(
      tooltipText(graph),
      'pointercancel must dismiss the readout chip (iOS fallback)'
    ).toBeNull();
  });

  it('pointercancel also clears focused state (not just hover)', async () => {
    const graph = makeFocusableGraph();
    await graph.updateComplete;

    const hit = graph.shadowRoot!.querySelectorAll<SVGCircleElement>('.hit-circle')[1];
    hit.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));
    hit.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await graph.updateComplete;
    expect(
      tooltipText(graph),
      'tooltip must show when point is both focused and hovered'
    ).not.toBeNull();

    // iOS edge case: gesture cancels mid-interaction while a11y focus persists.
    // pointercancel must clear both, otherwise the readout stays stuck.
    hit.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, composed: true }));
    await graph.updateComplete;

    expect(
      tooltipText(graph),
      'pointercancel must dismiss the readout even when focus state was set'
    ).toBeNull();
  });

  it('readout chip uses integer format (no .0 suffix) for integer control points', async () => {
    const graph = makeFocusableGraph({
      points: [
        { lightener: 0, target: 0 },
        { lightener: 75, target: 50 },
        { lightener: 100, target: 100 },
      ],
    });
    await graph.updateComplete;

    const hit = graph.shadowRoot!.querySelectorAll<SVGCircleElement>('.hit-circle')[1];
    hit.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await graph.updateComplete;

    const text = tooltipText(graph) ?? '';
    expect(text, 'integer points must not render with decimals').not.toMatch(/\.\d/);
  });

  it('renders a themeable plot frame aligned to the graph bounds', async () => {
    const graph = makeFocusableGraph();
    await graph.updateComplete;

    const frame = graph.shadowRoot!.querySelector<SVGRectElement>('rect.plot-frame');
    expect(frame).not.toBeNull();
    expect(frame!.getAttribute('x')).toBe('44');
    expect(frame!.getAttribute('y')).toBe('12');
    expect(frame!.getAttribute('width')).toBe('300');
    expect(frame!.getAttribute('height')).toBe('200');
  });

  it('graph does not render its own "Group brightness" x-axis label', async () => {
    // The scrubber below the graph carries the label. Duplicating it inside the
    // SVG creates label collisions with tick numbers.
    const graph = makeFocusableGraph();
    await graph.updateComplete;

    const labels = Array.from(graph.shadowRoot!.querySelectorAll('text.axis-label'));
    const hasGroupBrightness = labels.some((el) =>
      ((el as SVGTextElement).textContent ?? '').trim().toLowerCase().includes('group brightness')
    );
    expect(
      hasGroupBrightness,
      'graph must not include an x-axis "Group brightness" label — the slider already labels it'
    ).toBe(false);
  });

  it('y-axis is labeled "Per-light brightness"', async () => {
    // Y-axis still carries an inline label since no other surface labels it.
    // Copy sourced from UI.graph.yAxisLabel ("Lead with the light": brightness,
    // not "output").
    const graph = makeFocusableGraph();
    await graph.updateComplete;
    const axisLabels = Array.from(graph.shadowRoot!.querySelectorAll('text.axis-label')).map((n) =>
      n.textContent?.trim()
    );
    expect(axisLabels).toContain('Per-light brightness');
  });
});

function makeAllShapesGraph(): CurveGraph {
  const graph = document.createElement('curve-graph') as CurveGraph;
  graph.curves = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((name, i) => ({
    entityId: `light.${name}`,
    friendlyName: name,
    controlPoints: [
      { lightener: 0, target: 0 },
      { lightener: 100, target: 100 - i * 10 },
    ],
    color: '#2563eb',
  }));
  // No selection, so every curve renders its own markers and all five
  // LEGEND_SHAPES appear at once.
  graph.selectedCurveId = null;
  document.body.appendChild(graph);
  return graph;
}

describe('curve-graph accessibility and encoding', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('exposes the SVG as role=group with focusable control-point buttons inside', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
    ];
    graph.selectedCurveId = 'light.alpha';
    document.body.appendChild(graph);
    await graph.updateComplete;

    const svg = graph.shadowRoot!.querySelector('svg')!;
    expect(svg.getAttribute('role')).toBe('group');
    expect(svg.getAttribute('aria-label')).toBe('Brightness curve editor graph');
    expect(graph.shadowRoot!.querySelectorAll('.hit-circle[role="button"]').length).toBeGreaterThan(
      0
    );
  });

  it('renders a hint-band backing element for the empty-state plot hint', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [];
    graph.entityId = 'light.group_a';
    document.body.appendChild(graph);
    await graph.updateComplete;

    expect(graph.shadowRoot!.querySelector('.hint-band')).not.toBeNull();
    expect(graph.shadowRoot!.querySelector('.hint-select')).not.toBeNull();
    expect(graph.shadowRoot!.querySelector('.hint-band')!.getAttribute('pointer-events')).toBe(
      'none'
    );
  });

  it('renders non-circle control-point markers for the second and later curves', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.alpha',
        friendlyName: 'Alpha',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
      {
        entityId: 'light.beta',
        friendlyName: 'Beta',
        controlPoints: [
          { lightener: 0, target: 0 },
          { lightener: 100, target: 80 },
        ],
        color: '#ef5350',
      },
    ];
    graph.selectedCurveId = null;
    document.body.appendChild(graph);
    await graph.updateComplete;

    const nonCircleMarkers = graph.shadowRoot!.querySelectorAll(
      'rect.control-point, polygon.control-point'
    );
    expect(nonCircleMarkers.length).toBeGreaterThan(0);
  });

  // Marker growth on hover/focus/drag used to be driven by the SVG `r`
  // geometry property, which only exists on <circle>, so four of the five
  // LEGEND_SHAPES never grew and those curves had no interaction feedback at
  // all. A transform scale drives it now. These two guards pin the wiring that
  // makes that transform reachable; the growth itself is measured in
  // js/playwright/control-point-growth.spec.ts, which has real layout.
  it('tags every control-point marker with its shape so the transform can be scoped', async () => {
    const graph = makeAllShapesGraph();
    await graph.updateComplete;

    const markers = [
      ...graph.shadowRoot!.querySelectorAll(
        'circle.control-point, rect.control-point, polygon.control-point'
      ),
    ];
    expect(markers.length).toBeGreaterThan(0);
    const shapes = new Set(
      markers.flatMap((m) =>
        [...m.classList].filter((c) => c.startsWith('shape-')).map((c) => c.slice('shape-'.length))
      )
    );
    // Every marker carries exactly one shape- token...
    for (const m of markers) {
      expect([...m.classList].filter((c) => c.startsWith('shape-'))).toHaveLength(1);
    }
    // ...and all five legend shapes are represented by this five-curve fixture.
    expect([...shapes].sort()).toEqual(['bar', 'circle', 'diamond', 'square', 'triangle']);
  });

  it('leaves no transform attribute on a marker that would override the CSS transform', async () => {
    const graph = makeAllShapesGraph();
    await graph.updateComplete;

    const markers = [
      ...graph.shadowRoot!.querySelectorAll(
        'circle.control-point, rect.control-point, polygon.control-point'
      ),
    ];
    // The diamond used to carry transform="rotate(45 cx cy)". A CSS transform
    // replaces a presentation attribute outright, so the rotation had to move
    // into the stylesheet (--cp-rotate); re-adding an attribute here would
    // silently kill the scale again.
    const withTransform = markers.filter((m) => m.hasAttribute('transform'));
    expect(withTransform.map((m) => m.getAttribute('class'))).toEqual([]);
  });
});

describe('curve-graph list hover and line weights', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  function makeGraph(selected: string | null = null) {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = ['alpha', 'beta', 'gamma'].map((name, index) => ({
      entityId: `light.${name}`,
      friendlyName: name,
      controlPoints: [
        { lightener: 0, target: 0 },
        { lightener: 50, target: 30 + index * 10 },
        { lightener: 100, target: 100 },
      ],
      color: ['#2563eb', '#d97706', '#dc2626'][index],
    }));
    graph.selectedCurveId = selected;
    document.body.appendChild(graph);
    return graph;
  }

  const line = (graph: CurveGraph, color: string) =>
    graph.shadowRoot!.querySelector<SVGPathElement>(`path.curve-line[stroke="${color}"]`)!;

  /** Each filled area, by the color of its light, with its opacity. */
  const fills = (graph: CurveGraph) =>
    [...graph.shadowRoot!.querySelectorAll<SVGPathElement>('path.curve-fill')].map((path) => {
      const id = path.getAttribute('fill')!.slice('url(#'.length, -1);
      const stop = graph.shadowRoot!.getElementById(id)!.querySelector('stop')!;
      return { color: stop.getAttribute('stop-color'), opacity: path.style.opacity };
    });

  it('draws fine background curves, a heavier selected curve and a quieter grid', () => {
    const css = CurveGraph.styles.cssText;
    expect(css).toMatch(/\.curve-line\s*{[^}]*stroke-width:\s*1\.5/);
    expect(css).toMatch(/\.curve-line\.selected\s*{[^}]*stroke-width:\s*2\.5/);
    expect(css).toMatch(/\.curve-line\.hovered\s*{[^}]*stroke-width:\s*3/);
    expect(css).toMatch(/\.grid-line\s*{[^}]*opacity:\s*0\.075/);
  });

  it('isolates a hovered light without changing the selected curve', async () => {
    const graph = makeGraph('light.alpha');
    await graph.updateComplete;
    expect(line(graph, '#2563eb').classList.contains('selected')).toBe(true);
    expect(line(graph, '#d97706').style.opacity).toBe('0.35');

    graph.hoveredCurveId = 'light.beta';
    await graph.updateComplete;
    const hovered = line(graph, '#d97706');
    const selected = line(graph, '#2563eb');
    expect(hovered.classList.contains('hovered')).toBe(true);
    expect(hovered.style.opacity).toBe('1');
    expect(selected.style.opacity).toBe('0.14');
    // Selection still owns the edit target and its weight.
    expect(graph.selectedCurveId).toBe('light.alpha');
    expect(selected.classList.contains('selected')).toBe(true);
    // The hovered light shows its area; the selected light keeps only a trace of its own.
    expect(fills(graph)).toHaveLength(2);
    expect(fills(graph)).toEqual(
      expect.arrayContaining([
        { color: '#d97706', opacity: '1' },
        { color: '#2563eb', opacity: '0.06' },
      ])
    );
    graph.hoveredCurveId = null;
    await graph.updateComplete;
    expect(fills(graph)).toEqual([{ color: '#2563eb', opacity: '1' }]);
  });

  it('fills the area of a hovered light when nothing is selected, and only that one', async () => {
    const graph = makeGraph();
    await graph.updateComplete;
    expect(fills(graph)).toEqual([]);
    graph.hoveredCurveId = 'light.beta';
    await graph.updateComplete;
    expect(fills(graph)).toEqual([{ color: '#d97706', opacity: '1' }]);
    graph.hoveredCurveId = null;
    await graph.updateComplete;
    expect(fills(graph)).toEqual([]);
  });

  it('keeps the full area of the selected light while it is the one hovered', async () => {
    const graph = makeGraph('light.alpha');
    await graph.updateComplete;
    graph.hoveredCurveId = 'light.alpha';
    await graph.updateComplete;
    expect(fills(graph)).toEqual([{ color: '#2563eb', opacity: '1' }]);
  });

  it('fades a filled area in as it appears', () => {
    const css = CurveGraph.styles.cssText;
    expect(css).toMatch(/\.curve-fill\s*{[^}]*transition:\s*opacity 0\.3s ease/);
    expect(css).toMatch(/\.curve-fill\s*{[^}]*animation:\s*curve-fill-in 0\.3s ease backwards/);
    expect(css).toMatch(/@keyframes curve-fill-in\s*{\s*from\s*{\s*opacity:\s*0;?\s*}/);
  });

  it('quiets other handles while a light is hovered', async () => {
    const graph = makeGraph();
    await graph.updateComplete;
    graph.hoveredCurveId = 'light.alpha';
    await graph.updateComplete;
    const markers = Array.from(
      graph.shadowRoot!.querySelectorAll<SVGElement>('.control-point:not(.origin)')
    );
    const alpha = markers.filter((m) => m.getAttribute('stroke') === '#2563eb');
    const beta = markers.filter((m) => m.getAttribute('stroke') === '#d97706');
    expect(alpha.length).toBeGreaterThan(0);
    expect(beta.length).toBeGreaterThan(0);
    for (const marker of alpha) expect(marker.getAttribute('style')).toContain('opacity: 1');
    for (const marker of beta) expect(marker.getAttribute('style')).toContain('opacity: 0.16');
  });

  it('ignores a hovered light that is not in the graph', async () => {
    const graph = makeGraph();
    await graph.updateComplete;
    graph.hoveredCurveId = 'light.missing';
    await graph.updateComplete;
    expect(graph.shadowRoot!.querySelectorAll('.curve-line.hovered')).toHaveLength(0);
    expect(line(graph, '#2563eb').style.opacity).toBe('1');
    expect(line(graph, '#d97706').style.opacity).toBe('1');
  });
});

describe('curve-graph Tab stops', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  function makeGraph(count: number) {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = Array.from({ length: count }, (_, i) => ({
      entityId: `light.l${i}`,
      friendlyName: `Light ${i}`,
      controlPoints: [
        { lightener: 1, target: 1 },
        { lightener: 50, target: 50 },
        { lightener: 100, target: 100 },
      ],
      color: '#2563eb',
    }));
    document.body.appendChild(graph);
    return graph;
  }

  const tabbable = (graph: CurveGraph) =>
    [...graph.shadowRoot!.querySelectorAll<SVGElement>('.hit-circle')]
      .filter((el) => el.getAttribute('tabindex') === '0')
      .map((el) => Number(el.dataset.curve));

  it('puts one light of a large group in the Tab order: the first, the selected or the example', async () => {
    const graph = makeGraph(20);
    await graph.updateComplete;
    expect(graph.shadowRoot!.querySelectorAll('.hit-circle')).toHaveLength(60);
    expect(tabbable(graph)).toEqual([0, 0, 0]);

    graph.selectedCurveId = 'light.l7';
    await graph.updateComplete;
    expect(tabbable(graph)).toEqual([7, 7, 7]);

    // The example plays on an unselected light: its points take the stops.
    graph.selectedCurveId = null;
    graph.exampleEntityId = 'light.l3';
    await graph.updateComplete;
    expect(tabbable(graph)).toEqual([3, 3, 3]);
  });
});

describe('curve-graph x-axis title', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('keeps its native place, moves down only by the ticks growth, and never leaves the viewBox', async () => {
    const graph = document.createElement('curve-graph') as CurveGraph;
    graph.curves = [
      {
        entityId: 'light.a',
        friendlyName: 'A',
        controlPoints: [
          { lightener: 1, target: 1 },
          { lightener: 100, target: 100 },
        ],
        color: '#2563eb',
      },
    ];
    graph.showXAxisLabel = true;
    document.body.appendChild(graph);
    await graph.updateComplete;
    const titleY = () =>
      Number(graph.shadowRoot!.querySelector('.x-axis-label')!.getAttribute('y'));
    const native = titleY();
    expect(native).toBe(toSvgY(0) + 32);

    const state = graph as unknown as { _textScale: number; _labelScale: number };
    state._textScale = 1.1;
    graph.requestUpdate();
    await graph.updateComplete;
    expect(titleY()).toBeGreaterThan(native);
    expect(titleY()).toBeLessThanOrEqual(VB_H);

    state._textScale = 4;
    graph.requestUpdate();
    await graph.updateComplete;
    expect(titleY()).toBeLessThan(VB_H);
  });
});
