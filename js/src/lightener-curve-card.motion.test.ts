import { previewSessions, PreviewSessionRegistry } from './utils/preview-session.js';
import { testBackend, testLightService } from './test-guarded-backend.js';
// @vitest-environment jsdom

/**
 * The card's side of the "joy" moments: the `joy:` config key is read
 * into per-moment flags and handed to the graph, and the card runs the ripple
 * that draws a shape change point by point. For draw-in, the card names the
 * lights an Add or remove lights update added and ends the effect on a press or key
 * press, reduced motion starting or its 1200ms timer; shape trials wait for it.
 * Ripple and draw-in frames come from Vitest's fake requestAnimationFrame and
 * performance.now.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CurveFooter } from './components/curve-footer.js';
import type { LightenerCurveCard } from './lightener-curve-card.js';
import type { CurveGraph } from './components/curve-graph.js';
import type { ControlPoint, CurvePiece, DrawIn, DrawOut, Hass, LightCurve } from './utils/types.js';
import {
  DRAW_IN_CLEAR_MS,
  DRAW_IN_DELAY_MS,
  DRAW_IN_REVEAL_MS,
  DRAW_OUT_MS,
  drawInClearMs,
  JOY_DEFAULTS,
  REDUCED_MOTION_QUERY,
  blendPieces,
  drawnShape,
  resetAnimationsForTest,
  setAnimationsOff,
} from './utils/motion.js';
import {
  easeOutCubic,
  piecesHeightAt,
  sampleRenderedCurveAt,
  toSvgX,
  toSvgY,
} from './utils/graph-math.js';
import { CURVE_PRESETS } from './utils/presets.js';

let reducedMotion = false;

let testUser = '';
beforeEach(() => {
  testUser = crypto.randomUUID();
  Object.assign(previewSessions, new PreviewSessionRegistry());
});
beforeAll(async () => {
  (window as unknown as { matchMedia: (q: string) => MediaQueryList }).matchMedia = (
    query: string
  ) =>
    ({
      matches: query === REDUCED_MOTION_QUERY && reducedMotion,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
  await import('./lightener-curve-card.js');
});

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  localStorage.clear();
  resetAnimationsForTest();
  vi.restoreAllMocks();
  reducedMotion = false;
});

type Entities = Record<string, { brightness: Record<string, string> }>;

function makeHass(entities: Entities = { 'light.a': { brightness: { '100': '100' } } }): Hass {
  const hass = {
    user: { is_admin: true, id: testUser },
    callWS: vi.fn(testBackend(entities)),
    callApi: vi.fn().mockResolvedValue(undefined),
    callService: vi.fn().mockResolvedValue(undefined),
    states: {
      'light.lightener': { state: 'on', attributes: { friendly_name: 'Lightener' } },
      'light.a': { state: 'on', attributes: { friendly_name: 'Alpha' } },
      'light.b': { state: 'on', attributes: { friendly_name: 'Bravo' } },
    },
  } as unknown as Hass;
  vi.mocked(hass.callService).mockImplementation(testLightService(hass.states));
  return hass;
}

async function mountCard(
  config: Record<string, unknown>,
  entities?: Entities,
  names: Record<string, string> = {}
): Promise<LightenerCurveCard> {
  const card = document.createElement('lightener-curve-card') as LightenerCurveCard;
  card.setConfig({ entity: 'light.lightener', ...config });
  const hass = makeHass(entities);
  for (const [id, name] of Object.entries(names))
    hass.states[id] = { state: 'on', attributes: { friendly_name: name } };
  card.hass = hass;
  document.body.appendChild(card);
  await card.updateComplete;
  await Promise.resolve();
  await card.updateComplete;
  return card;
}

async function graphOf(card: LightenerCurveCard): Promise<CurveGraph> {
  const graph = card.shadowRoot!.querySelector('curve-graph') as CurveGraph;
  expect(graph).not.toBeNull();
  await graph.updateComplete;
  return graph;
}

/** Opens ⋮ when it is closed and returns the Animations item. */
async function animationsItem(card: LightenerCurveCard): Promise<HTMLButtonElement> {
  const item = () =>
    card.renderRoot.querySelector<HTMLButtonElement>('.more-menu .animations-toggle');
  if (!item()) {
    card.renderRoot.querySelector<HTMLButtonElement>('.more-button')!.click();
    await card.updateComplete;
  }
  return item()!;
}

async function chooseAnimations(card: LightenerCurveCard): Promise<void> {
  (await animationsItem(card)).click();
  await card.updateComplete;
}

type MotionListener = (event: MediaQueryListEvent) => void;

/** The shared matchMedia stub drops listeners; keep the reduced-motion ones to fire them. */
function captureReducedMotion(): Set<MotionListener> {
  const listeners = new Set<MotionListener>();
  const stub = window.matchMedia;
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) =>
    query === REDUCED_MOTION_QUERY
      ? ({
          ...stub(query),
          addEventListener: (_type: string, listener: MotionListener) => listeners.add(listener),
          removeEventListener: (_type: string, listener: MotionListener) =>
            listeners.delete(listener),
        } as unknown as MediaQueryList)
      : stub(query)
  );
  return listeners;
}

/** A connected card always listens once itself, to end running effects. */
const CARD_MOTION_LISTENERS = 1;

function startReducedMotion(listeners: Set<MotionListener>): void {
  reducedMotion = true;
  for (const listener of [...listeners]) listener({ matches: true } as MediaQueryListEvent);
}

describe('joy.grip_hint from older dashboard YAML', () => {
  it.each([true, false])(
    'still loads the card with grip_hint: %s and ignores it',
    async (value) => {
      const graph = await graphOf(await mountCard({ joy: { grip_hint: value } }));
      expect(graph.joy).toEqual(JOY_DEFAULTS);
      expect(Object.keys(graph.joy)).not.toContain('grip_hint');
    }
  );
});

describe('canvas tutorial state stays presentation-only', () => {
  type TutorialCard = {
    _scrubberPosition: number | null;
    _selectedCurveId: string | null;
    _shownRoomPosition: number;
    _effectiveScrubberPosition: number;
    _curves: LightCurve[];
    _undoStack: unknown[];
    _hass: Hass;
    _invitation: import('./utils/first-use-invitation.js').FirstUseInvitation;
    _toggleCanvasHelp(replay?: boolean): void;
    _dismissInvitation(): void;
  } & Omit<LightenerCurveCard, never>;

  it.each([null, 0, 37, 100])('projects Room without changing stored state at %s', async (room) => {
    const card = (await mountCard({ joy: { draw_in: false } })) as unknown as TutorialCard;
    card._selectedCurveId = null;
    card._scrubberPosition = room;
    await card.updateComplete;
    const original = JSON.stringify(card._curves);
    const history = JSON.stringify(card._undoStack);
    const stored = JSON.stringify(sessionStorage);
    card._toggleCanvasHelp();
    expect(card._invitation.curve).not.toBeNull();
    card._invitation.freeze();
    card._invitation.roomPosition = 42;
    card.requestUpdate();
    await card.updateComplete;
    const graph = await graphOf(card as unknown as LightenerCurveCard);
    const scrubber = card.shadowRoot!.querySelector('curve-scrubber')!;
    const legend = card.shadowRoot!.querySelector('curve-legend')!;
    expect(graph.scrubberPosition).toBe(42);
    expect(scrubber.position).toBe(42);
    expect(legend.scrubberPosition).toBe(42);
    expect(card._effectiveScrubberPosition).toBe(room ?? 100);
    expect(card._scrubberPosition).toBe(room);
    card._dismissInvitation();
    await card.updateComplete;
    expect(card._selectedCurveId).toBeNull();
    expect(card._shownRoomPosition).toBe(room ?? 100);
    expect(JSON.stringify(card._curves)).toBe(original);
    expect(JSON.stringify(card._undoStack)).toBe(history);
    expect(JSON.stringify(sessionStorage)).toBe(stored);
    expect(card.dirty).toBe(false);
    expect(card._hass.callService).not.toHaveBeenCalled();
    expect(
      vi
        .mocked(card._hass.callWS)
        .mock.calls.some(([call]) => (call as { type: string }).type.includes('save_curves'))
    ).toBe(false);
  });
});

describe('suggested shapes are a still drawing', () => {
  type SuggestionCard = {
    _scrubberPosition: number | null;
    _effectiveScrubberPosition: number;
    _suggested: LightCurve[] | null;
    _curves: LightCurve[];
    _ripple: unknown;
    _morphLine: unknown;
    _drawIn: unknown;
    _drawOut: unknown;
    _cancelAnimating: boolean;
    _undoStack: unknown[];
    _previewController: { _host: { getScrubberPosition(): number | null } };
    _hass: Hass;
  } & Omit<LightenerCurveCard, never>;

  /** A sidebar first open of an untouched group whose names give a suggestion; every joy moment is on. */
  async function mountSuggestion(): Promise<{ card: SuggestionCard; group: string }> {
    const group = `light.room_${crypto.randomUUID()}`;
    const names = { 'light.a': 'Ceiling Light', 'light.b': 'Sofa Lamp', 'light.c': 'LED Strip' };
    const hass = makeHass(
      Object.fromEntries(
        Object.keys(names).map((id) => [id, { brightness: { '1': '1', '50': '50', '100': '100' } }])
      )
    );
    hass.states = Object.fromEntries(
      Object.entries(names).map(([id, name]) => [
        id,
        { state: 'on', attributes: { friendly_name: name } },
      ])
    );
    // A fresh user per card: an adopted draft of one must not be offered to the next.
    hass.user = { is_admin: true, id: crypto.randomUUID() };
    const card = document.createElement('lightener-curve-card') as LightenerCurveCard;
    card.draftSurface = 'sidebar';
    card.suggestOnFirstOpen = true;
    card.setConfig({ entity: group });
    card.hass = hass;
    document.body.appendChild(card);
    for (let turn = 0; turn < 4; turn++) {
      await card.updateComplete;
      await Promise.resolve();
    }
    return { card: card as unknown as SuggestionCard, group };
  }
  const still = async (card: SuggestionCard) => {
    await card.updateComplete;
    const graph = await graphOf(card as unknown as LightenerCurveCard);
    expect(card._ripple).toBeNull();
    expect(card._morphLine).toBeNull();
    expect(card._drawIn).toBeNull();
    expect(card._drawOut).toBeNull();
    expect(card._cancelAnimating).toBe(false);
    expect(graph.curveFrame).toBeNull();
    expect(graph.drawIn).toBeNull();
  };
  const button = (card: SuggestionCard, name: string) =>
    card.shadowRoot!.querySelector<HTMLButtonElement>(`.suggestion-${name}`)!;

  afterEach(() => localStorage.clear());

  it('draws Room at 30 for a suggestion without storing it', async () => {
    const { card, group } = await mountSuggestion();
    expect(card._suggested).not.toBeNull();
    const graph = await graphOf(card as unknown as LightenerCurveCard);
    expect(graph.scrubberPosition).toBe(30);
    expect(card.shadowRoot!.querySelector('curve-scrubber')!.position).toBe(30);
    expect(card.shadowRoot!.querySelector('curve-legend')!.scrubberPosition).toBe(30);
    // A drawing input only: the editor's own position is still unset, nothing is
    // stored, and Preview on lights would not read 30.
    expect(card._scrubberPosition).toBeNull();
    expect(card._effectiveScrubberPosition).toBe(100);
    expect(card._previewController._host.getScrubberPosition()).toBe(100);
    expect(sessionStorage.getItem(`lightener:curve-card:v1:${group}`)).toBeNull();
    expect(JSON.stringify(sessionStorage)).not.toContain('scrubberPosition');
    expect(card._hass.callService).not.toHaveBeenCalled();
  });

  it('choosing Animations in ⋮ leaves a showing suggestion as it is', async () => {
    const { card } = await mountSuggestion();
    const suggested = structuredClone(card._suggested);
    expect(suggested).not.toBeNull();
    const stored = Object.keys(localStorage);
    await chooseAnimations(card as unknown as LightenerCurveCard);
    expect(card.motionOff).toBe(true);
    expect(card._suggested).toEqual(suggested);
    expect(card.editMode).toBe(false);
    expect(card.dirty).toBe(false);
    expect(card._undoStack).toEqual([]);
    expect(card._hass.callService).not.toHaveBeenCalled();
    // The only new record is the Animations choice: no suggestion answer, no tip.
    expect(Object.keys(localStorage).filter((key) => !stored.includes(key))).toEqual([
      `lightener:animations:v1:${card._hass.user!.id}`,
    ]);
    await still(card);
  });

  it('showing, adopting and declining start no ripple, morph or draw-in', async () => {
    const adopted = await mountSuggestion();
    expect(adopted.card._suggested).not.toBeNull();
    await still(adopted.card);
    (adopted.card as unknown as LightenerCurveCard).enterEditMode();
    expect(adopted.card.dirty).toBe(true);
    await still(adopted.card);
    (adopted.card as unknown as LightenerCurveCard).remove();

    const declined = await mountSuggestion();
    button(declined.card, 'keep').click();
    await still(declined.card);
    expect(declined.card._suggested).toBeNull();
    expect(declined.card.dirty).toBe(false);
  });
});

describe('canvas help names the next step for the input in use', () => {
  type HelpCard = {
    _invitation: import('./utils/first-use-invitation.js').FirstUseInvitation;
    _invitationInput: string;
    _selectedCurveId: string | null;
    _toggleCanvasHelp(replay?: boolean): void;
    _dismissInvitation(): void;
    _invitationGuidance: string;
    _invitationCaption: string | null;
    _invitationKey: string | null;
  } & Omit<LightenerCurveCard, never>;

  const lights: Entities = {
    'light.a': { brightness: { '100': '100' } },
    'light.b': { brightness: { '100': '100' } },
  };

  async function helpCard(): Promise<HelpCard> {
    const card = (await mountCard({ joy: { draw_in: false } }, lights)) as unknown as HelpCard;
    await card.updateComplete;
    card._toggleCanvasHelp();
    card._invitation.freeze();
    card._invitation.frozen = false;
    return card;
  }

  it.each([
    ['preset', 'mouse', /^1\/4 · Start with /],
    ['point', 'mouse', /^2\/4 · Move one point up and down$/],
    ['point', 'keyboard', /^2\/4 · Arrow keys move a point$/],
    ['room', 'mouse', /^3\/4 · Sweep Room brightness$/],
    ['add', 'mouse', /^4\/4 · Double-click to add a point$/],
    ['add', 'touch', /^4\/4 · Double-tap to add a point$/],
    ['add', 'pen', /^4\/4 · Double-tap to add a point$/],
    ['add', 'keyboard', /^4\/4 · Enter adds a point beside the focused point$/],
    ['remove', 'mouse', /^Right-click the point to remove it$/],
    ['remove', 'touch', /^Hold the point to remove it$/],
    ['remove', 'pen', /^Hold the point to remove it$/],
    ['remove', 'keyboard', /^Delete removes the focused point$/],
    ['complete', 'mouse', /^Your shapes are back\. Replay or try it yourself\.$/],
  ] as const)('%s with %s input reads %s', async (phase, input, expected) => {
    const card = await helpCard();
    card._invitation.phase = phase;
    card._invitationInput = input;
    expect(card._invitationGuidance).toMatch(expected);
    card.requestUpdate();
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector('.canvas-guidance-text')!.textContent).toMatch(expected);
  });

  it('says it is paused once the example is frozen, whatever the phase and input', async () => {
    const card = await helpCard();
    card._invitation.phase = 'add';
    card._invitationInput = 'touch';
    card._invitation.frozen = true;
    expect(card._invitationGuidance).toBe('Paused. Edit a point, Replay or Done.');
    expect(card._invitationCaption).toBeNull();
  });

  it.each([
    ['point', 'lightDimmer', 'Dim this light'],
    ['point', 'lightBrighter', 'Make this light brighter'],
    ['room', 'roomBrighter', 'Adjust room brightness'],
    ['add', 'add', 'Double-click to add a point'],
    ['remove', 'remove', 'Right-click to remove it'],
    ['remove', 'restore', null],
    ['complete', 'complete', null],
  ] as const)('captions %s / %s as %s', async (phase, message, caption) => {
    const card = await helpCard();
    card._invitation.phase = phase;
    card._invitation.message = message;
    expect(card._invitationCaption).toBe(caption);
  });

  it.each([
    ['mouse', 'add', 'Double-click to add a point', null],
    ['mouse', 'remove', 'Right-click to remove it', null],
    ['touch', 'add', 'Double-tap to add a point', null],
    ['touch', 'remove', 'Hold to remove it', null],
    ['pen', 'remove', 'Hold to remove it', null],
    ['keyboard', 'add', 'Enter adds a point', 'Enter'],
    ['keyboard', 'remove', 'Tab, then Delete removes it', 'Delete'],
  ] as const)(
    'names the %s gesture for %s beside the pointer: %s',
    async (input, message, caption, key) => {
      const card = await helpCard();
      card._invitationInput = input;
      card._invitation.phase = message;
      card._invitation.message = message;
      expect(card._invitationCaption).toBe(caption);
      expect(card._invitationKey).toBe(key);
      card._invitation.frozen = true;
      expect(card._invitationKey).toBeNull();
    }
  );

  it.each(['light.b', null])(
    'puts the selection (%s) back when the example is dismissed',
    async (before) => {
      const card = (await mountCard({ joy: { draw_in: false } }, lights)) as unknown as HelpCard;
      card._selectedCurveId = before;
      await card.updateComplete;
      card._toggleCanvasHelp();
      expect(card._invitation.curve).not.toBeNull();
      // The example takes its own light while it plays…
      expect(card._selectedCurveId).toBe(card._invitation.curve!.entityId);
      card._invitation.freeze();
      card._dismissInvitation();
      await card.updateComplete;
      // …and the person's own pick, or "All lights", returns when it is done.
      expect(card._selectedCurveId).toBe(before);
    }
  );
});

describe('the joy config key reaches the graph', () => {
  it('enables every moment by default without a joy key', async () => {
    const graph = await graphOf(await mountCard({}));
    expect(graph.joy).toEqual(JOY_DEFAULTS);
    expect(graph.joy).toEqual({
      settle: true,
      diagonal: true,
      ripple: true,
      draw_in: true,
      watch: true,
    });
  });

  it('turns settle on with joy: { settle: true }', async () => {
    const graph = await graphOf(await mountCard({ joy: { settle: true } }));
    expect(graph.joy.settle).toBe(true);
  });

  it('keeps diagonal on independently of an explicitly disabled settle', async () => {
    const graph = await graphOf(await mountCard({ joy: { diagonal: true, settle: false } }));
    expect(graph.joy).toEqual({ ...JOY_DEFAULTS, diagonal: true, settle: false });
  });

  it.each([[{ settle: 'yes' }], [true], [['settle']], [null]])(
    'keeps the enabled defaults for unsupported joy: %j',
    async (joy) => {
      const graph = await graphOf(await mountCard({ joy }));
      expect(graph.joy).toEqual(JOY_DEFAULTS);
    }
  );

  it('follows a config change without reloading the light', async () => {
    const card = await mountCard({ joy: { settle: true } });
    const callWS = (card as unknown as { _hass: { callWS: ReturnType<typeof vi.fn> } })._hass
      .callWS;
    const loadsBefore = callWS.mock.calls.length;
    card.setConfig({ entity: 'light.lightener', joy: { settle: false } });
    await card.updateComplete;
    const graph = await graphOf(card);
    expect(graph.joy).toEqual({ ...JOY_DEFAULTS, settle: false });
    expect(callWS.mock.calls.length).toBe(loadsBefore);
  });
});

describe('ripple: a shape change ripples in', () => {
  type CardInternals = {
    _curves: LightCurve[];
    _undoStack: LightCurve[][];
    _selectedCurveId: string | null;
    _cancelRippleLoop: (() => void) | null;
    _ripple: unknown;
    _morphLine: unknown;
    _undo: () => void;
    _onCancel: () => void;
    _onPreviewToggle: () => void;
    _onSave: () => Promise<boolean>;
    _onMembershipApplied: (event: CustomEvent) => void;
    _drawIn: DrawIn | null;
    _drawInTimer: ReturnType<typeof setTimeout> | null;
    _drawInWaitingForVisible: boolean;
    _drawOut: DrawOut | null;
    _drawOutTimer: ReturnType<typeof setTimeout> | null;
    _originalCurves: LightCurve[];
    _isDirty: boolean;
    _dirtyVersion: number;
    _cancelAnimating: boolean;
    _cancelAnimFrame: number | null;
    _curveAnimationGeneration: number;
    _hass: Hass;
    _stopDrawIn: () => void;
    _coach: { stopShimmer: () => void };
  };
  const internals = (card: LightenerCurveCard) => card as unknown as CardInternals;
  const preset = (id: string) => CURVE_PRESETS.find((p) => p.id === id)!.controlPoints;
  const LINEAR = preset('linear');
  const SAVED_LINEAR = [
    { lightener: 0, target: 0 },
    { lightener: 1, target: 1 },
    { lightener: 100, target: 100 },
  ];
  const LATE = preset('late_starter');
  const DIM = preset('dim_accent');
  const LINEAR_LIGHT: Entities = { 'light.a': { brightness: { '1': '1', '100': '100' } } };
  const TWO_LIGHTS: Entities = {
    ...LINEAR_LIGHT,
    'light.b': { brightness: { '1': '1', '100': '100' } },
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Largest vertical gap, in SVG units (100% = 200 units), between drawn pieces and a shape. */
  function gapSvg(
    pieces: readonly CurvePiece[],
    other: readonly CurvePiece[] | readonly ControlPoint[]
  ): number {
    const height = (x: number) =>
      'x0' in (other[0] ?? {})
        ? piecesHeightAt(other as CurvePiece[], x)
        : sampleRenderedCurveAt([...(other as ControlPoint[])], x);
    let worst = 0;
    for (let x = 0; x <= 100; x += 0.5) {
      worst = Math.max(worst, Math.abs(piecesHeightAt(pieces, x) - height(x)));
    }
    return worst * 2;
  }

  function fireLegend(card: LightenerCurveCard, type: string, entityId: string): void {
    card
      .shadowRoot!.querySelector('curve-legend')!
      .dispatchEvent(
        new CustomEvent(type, { detail: { entityId }, bubbles: true, composed: true })
      );
  }

  async function settle(card: LightenerCurveCard): Promise<CurveGraph> {
    await card.updateComplete;
    const graph = await graphOf(card);
    await graph.updateComplete;
    return graph;
  }

  async function select(card: LightenerCurveCard, entityId: string): Promise<void> {
    if (internals(card)._selectedCurveId !== entityId) fireLegend(card, 'select-curve', entityId);
    // A selection restored from an earlier card stays in View; chips need Edit.
    card.enterEditMode();
    await settle(card);
    expect(internals(card)._selectedCurveId, `${entityId} is selected`).toBe(entityId);
  }

  /** A card with light.a selected, so the shape chips show. */
  async function rippleCard(
    joy: Record<string, unknown> = { ripple: true },
    entities: Entities = LINEAR_LIGHT,
    names?: Record<string, string>
  ): Promise<{ card: LightenerCurveCard; graph: CurveGraph }> {
    const card = await mountCard({ joy }, entities, names);
    await select(card, 'light.a');
    return { card, graph: await settle(card) };
  }

  async function choose(card: LightenerCurveCard, presetId: string): Promise<CurveGraph> {
    card
      .shadowRoot!.querySelector<HTMLButtonElement>(`.preset-option[data-preset="${presetId}"]`)!
      .click();
    return settle(card);
  }

  async function play(card: LightenerCurveCard, ms: number): Promise<CurveGraph> {
    vi.advanceTimersByTime(ms);
    return settle(card);
  }

  const pointsOf = (card: LightenerCurveCard, entityId = 'light.a') =>
    internals(card)._curves.find((c) => c.entityId === entityId)!.controlPoints;

  /** Lets the graph map pointer positions 1:1 to SVG units, as jsdom has no layout. */
  function stubSvg(graph: CurveGraph): SVGSVGElement {
    const svg = graph.shadowRoot!.querySelector('svg')!;
    Object.defineProperty(svg, 'getScreenCTM', {
      configurable: true,
      value: () => ({ inverse: () => ({ a: 1 }) }),
    });
    Object.defineProperty(svg, 'createSVGPoint', {
      configurable: true,
      value: () => ({
        x: 0,
        y: 0,
        matrixTransform() {
          return { x: this.x, y: this.y };
        },
      }),
    });
    (svg as unknown as { setPointerCapture: () => void }).setPointerCapture = vi.fn();
    return svg;
  }

  const pointer = (type: string, init: PointerEventInit = {}) =>
    new PointerEvent(type, {
      bubbles: true,
      composed: true,
      button: 0,
      pointerId: 1,
      pointerType: 'mouse',
      ...init,
    });

  const hitCircle = (graph: CurveGraph, ci: number, pi: number) =>
    graph.shadowRoot!.querySelector(`.hit-circle[data-curve="${ci}"][data-point="${pi}"]`)!;

  it('turns ripple on with joy: { ripple: true }', async () => {
    const { graph } = await rippleCard();
    expect(graph.joy).toEqual({ ...JOY_DEFAULTS, ripple: true });
  });

  it('commits the exact shape at the click and draws the change from the old shape', async () => {
    const { card } = await rippleCard();
    const graph = await choose(card, 'late_starter');
    expect(pointsOf(card)).toEqual(LATE);
    expect(internals(card)._undoStack).toHaveLength(1);
    expect(card.dirty).toBe(true);
    const frame = graph.curveFrame!;
    expect(frame.entityId).toBe('light.a');
    expect(gapSvg(frame.pieces, LINEAR), 'the first frame is the old shape').toBeLessThan(1e-6);
    expect(frame.knots!.map((k) => k.lightener)).toEqual(LATE.map((p) => p.lightener));
    expect(frame.knots![3].target).toBeCloseTo(sampleRenderedCurveAt(LINEAR, 55), 6);
  });

  it('keeps the quiet chosen target through ripple, pointer leave, replacement and completion', async () => {
    const { card } = await rippleCard();
    const chip = card.shadowRoot!.querySelector('.preset-option[data-preset="dim_accent"]')!;
    chip.dispatchEvent(pointer('pointerenter'));
    await settle(card);
    expect((await graphOf(card)).previewCurve?.controlPoints).toEqual(DIM);
    let graph = await choose(card, 'dim_accent');
    chip.dispatchEvent(pointer('pointerleave'));
    graph = await play(card, 160);
    expect(graph.previewCurve?.controlPoints).toEqual(DIM);
    expect(gapSvg(graph.curveFrame!.pieces, DIM)).toBeGreaterThan(1);
    graph = await choose(card, 'late_starter');
    expect(graph.previewCurve?.controlPoints).toEqual(LATE);
    const history = internals(card)._undoStack.length;
    await choose(card, 'late_starter');
    expect(internals(card)._undoStack).toHaveLength(history);
    expect((await play(card, 350)).previewCurve?.controlPoints).toEqual(LATE);
    graph = await play(card, 100);
    expect(graph.curveFrame).toBeNull();
    expect(graph.previewCurve).toBeNull();
  });

  it('keeps labels and chips with the chosen target until a waiting hover can resume', async () => {
    const { card } = await rippleCard();
    await choose(card, 'dim_accent');
    const late = card.shadowRoot!.querySelector('.preset-option[data-preset="late_starter"]')!;
    late.dispatchEvent(pointer('pointerenter'));
    const moving = await play(card, 160);
    expect(moving.previewCurve?.controlPoints).toEqual(DIM);
    expect(card.shadowRoot!.textContent).not.toContain('Trying Late starter');
    expect(late.getAttribute('aria-current')).not.toBe('true');
    const settled = await play(card, 300);
    expect(settled.previewCurve?.controlPoints).toEqual(LATE);
    expect(card.shadowRoot!.textContent).toContain('Trying Late starter');
    expect(late.getAttribute('aria-current')).toBe('true');
    expect(internals(card)._undoStack).toHaveLength(1);
  });

  it('ripples from the left, ends on the new shape, then draws the data', async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    const mid = (await play(card, 112)).curveFrame!;
    const progress = (k: number) => {
      const from = sampleRenderedCurveAt(LINEAR, LATE[k].lightener);
      return (mid.knots![k].target - from) / (LATE[k].target - from);
    };
    expect(progress(2)).toBeGreaterThan(progress(3));
    expect(progress(3)).toBeGreaterThan(0);
    expect(progress(2)).toBeLessThan(1);
    for (const k of mid.knots!.slice(1)) {
      expect(piecesHeightAt(mid.pieces, k.lightener)).toBeCloseTo(k.target, 6);
    }

    const last = (await play(card, 256)).curveFrame!;
    expect(gapSvg(last.pieces, LATE), 'the last frame is the new shape').toBeLessThan(0.5);
    const done = await play(card, 80);
    expect(done.curveFrame).toBeNull();
    expect(internals(card)._cancelRippleLoop).toBeNull();
    expect(done.curves[0].controlPoints).toEqual(LATE);
  });

  it('leaves the data, undo, dirty state and live lights exactly as with the flag off', async () => {
    const run = async (joy: Record<string, unknown>) => {
      const { card } = await rippleCard(joy);
      internals(card)._onPreviewToggle();
      await play(card, 16);
      const callService = (card as unknown as { _hass: { callService: ReturnType<typeof vi.fn> } })
        ._hass.callService;
      callService.mockClear();
      await choose(card, 'dim_accent');
      await play(card, 16);
      return { card, calls: callService.mock.calls };
    };
    const on = await run({ ripple: true });
    const preview = (
      on.card as unknown as {
        _previewController: import('./utils/preview-controller.js').PreviewController;
      }
    )._previewController;
    preview.disconnect(false);
    // The two visual settings are independent test sessions, not competing owners.
    on.card.discardNavigationDraft();
    const off = await run({ ripple: false });
    expect(on.calls.length, 'the lights get the new shape').toBeGreaterThan(0);
    expect(on.calls).toEqual(off.calls);
    expect(internals(on.card)._curves).toEqual(internals(off.card)._curves);
    expect(internals(on.card)._undoStack).toEqual(internals(off.card)._undoStack);
    expect(on.card.dirty).toBe(off.card.dirty);
    expect((await graphOf(off.card)).curveFrame).toBeNull();
  });

  it('a drag mid-ripple lands under the pointer, ends the ripple, and undoes in two steps', async () => {
    const { card } = await rippleCard();
    let graph = await choose(card, 'late_starter');
    graph = await play(card, 64);
    expect(pointsOf(card), 'no in-between value in the data').toEqual(LATE);
    graph.dispatchEvent(
      new CustomEvent('point-move', {
        detail: { curveIndex: 0, pointIndex: 3, lightener: 70, target: 60 },
        bubbles: true,
        composed: true,
      })
    );
    graph.dispatchEvent(
      new CustomEvent('point-drop', {
        detail: { curveIndex: 0, pointIndex: 3 },
        bubbles: true,
        composed: true,
      })
    );
    graph = await settle(card);
    expect(pointsOf(card)).toEqual(
      LATE.map((p, i) => (i === 3 ? { lightener: 70, target: 60 } : p))
    );
    expect(graph.curveFrame).toBeNull();

    internals(card)._undo();
    await play(card, 320);
    expect(pointsOf(card)).toEqual(LATE);
    internals(card)._undo();
    await play(card, 320);
    expect(pointsOf(card)).toEqual(SAVED_LINEAR);
  });

  it('a new shape mid-ripple continues from the frame on screen and keeps going', async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    const onScreen = (await play(card, 144)).curveFrame!.pieces;
    let graph = await choose(card, 'dim_accent');
    expect(gapSvg(graph.curveFrame!.pieces, onScreen)).toBeLessThan(1e-9);
    expect(pointsOf(card)).toEqual(DIM);
    expect(internals(card)._undoStack).toHaveLength(2);

    graph = await play(card, 32);
    const f = graph.curveFrame!;
    for (const k of f.knots!.slice(1)) {
      expect(piecesHeightAt(f.pieces, k.lightener)).toBeCloseTo(k.target, 6);
    }
    expect(gapSvg(f.pieces, onScreen), 'moving on from there').toBeGreaterThan(0);
    expect(gapSvg(f.pieces, DIM), 'not there yet').toBeGreaterThan(0.5);
    graph = await play(card, 448);
    expect(graph.curveFrame).toBeNull();
    expect(graph.curves[0].controlPoints).toEqual(DIM);
  });

  it('goes back from the shape on screen when Equal is chosen again mid-ripple', async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    const onScreen = (await play(card, 304)).curveFrame!.pieces;
    let graph = await choose(card, 'linear');
    expect(gapSvg(graph.curveFrame!.pieces, onScreen)).toBeLessThan(1e-9);
    expect(gapSvg(onScreen, LINEAR), 'there is a way back to ripple').toBeGreaterThan(5);
    graph = await play(card, 448);
    expect(graph.curveFrame).toBeNull();
    expect(pointsOf(card)).toEqual(LINEAR);
  });

  it('a click on the shape already applied lets the ripple finish', async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    const before = (await play(card, 96)).curveFrame!.pieces;
    let graph = await choose(card, 'late_starter');
    expect(graph.curveFrame!.pieces).toEqual(before);
    graph = await play(card, 48);
    expect(gapSvg(graph.curveFrame!.pieces, before)).toBeGreaterThan(0);
    expect(internals(card)._undoStack).toHaveLength(1);
  });

  it.each<[string, (card: LightenerCurveCard) => void]>([
    ['undo', (card) => internals(card)._undo()],
    ['cancel', (card) => internals(card)._onCancel()],
  ])(
    '%s mid-ripple draws on steadily from the frame on screen and lands on the old shape',
    async (_name, act) => {
      const { card } = await rippleCard();
      await choose(card, 'late_starter');
      const onScreen = (await play(card, 144)).curveFrame!.pieces;
      act(card);
      let graph = await settle(card);
      expect(gapSvg(graph.curveFrame!.pieces, onScreen)).toBeLessThan(1e-9);
      expect(graph.readOnly).toBe(true);
      const gaps = [gapSvg(graph.curveFrame!.pieces, LINEAR)];
      for (let i = 0; i < 18; i++) {
        graph = await play(card, 16);
        if (!graph.curveFrame) break;
        gaps.push(gapSvg(graph.curveFrame.pieces, LINEAR));
      }
      for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThanOrEqual(gaps[i - 1] + 1e-9);
      expect(gaps[1], 'it moves from the first frame on').toBeLessThan(gaps[0]);
      expect(gaps[1], 'and eases out instead of jumping').toBeGreaterThan(gaps[0] * 0.3);
      graph = await play(card, 64);
      expect(graph.curveFrame).toBeNull();
      expect(pointsOf(card)).toEqual(SAVED_LINEAR);
    }
  );

  it('an undo frame stamped before the undo still starts from the frame on screen', async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    const onScreen = (await play(card, 144)).curveFrame!.pieces;
    let firstTick = null as FrameRequestCallback | null;
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementationOnce((cb) => {
      firstTick = cb;
      return 0;
    });
    internals(card)._undo();
    raf.mockRestore();
    // Browsers stamp a frame with its start time, which can precede the click.
    firstTick!(performance.now() - 8);
    let graph = await settle(card);
    expect(gapSvg(graph.curveFrame!.pieces, onScreen)).toBeLessThan(1e-9);
    graph = await play(card, 320);
    expect(graph.curveFrame).toBeNull();
    expect(pointsOf(card)).toEqual(SAVED_LINEAR);
  });

  describe('rapid Undo intent', () => {
    async function edited(hosted = false) {
      const { card } = await rippleCard();
      if (hosted) {
        const toolbar = document.createElement('div');
        document.body.append(toolbar);
        card.toolbarHost = toolbar;
      } else {
        (card as unknown as { _narrowLayout: boolean })._narrowLayout = true;
      }
      for (const id of [
        'dim_accent',
        'late_starter',
        'early_starter',
        'dim_accent',
        'late_starter',
      ]) {
        await choose(card, id);
      }
      await settle(card);
      return card;
    }

    async function footer(card: LightenerCurveCard) {
      // Undo stays under Room in the card; Cancel and Save follow the toolbar.
      const foot = card.renderRoot.querySelector<CurveFooter>('curve-footer[variant="undo"]')!;
      await foot.updateComplete;
      return foot;
    }

    function currentFocus(): Element | null {
      let focused = document.activeElement;
      while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
      return focused;
    }

    /** `control` picks the group: ⋮ offers Suggest shapes only where the names give two shapes. */
    async function cleanWithOlderHistory(hosted: boolean, control = '') {
      // A newly created group already has the midpoint; reapplying Equal can
      // therefore return to its exact original geometry and clean state.
      const straight = { brightness: { '1': '1', '50': '50', '100': '100' } };
      const suggestible = control.endsWith('.suggest-shapes');
      const { card } = await rippleCard(
        { ripple: true },
        suggestible ? { 'light.a': straight, 'light.b': straight } : { 'light.a': straight },
        suggestible ? { 'light.a': 'Ceiling Light', 'light.b': 'Sofa Lamp' } : undefined
      );
      if (hosted) {
        const toolbar = document.createElement('div');
        document.body.append(toolbar);
        card.toolbarHost = toolbar;
      } else (card as unknown as { _narrowLayout: boolean })._narrowLayout = true;
      for (const id of ['dim_accent', 'linear', 'late_starter']) await choose(card, id);
      const foot = await footer(card);
      foot.renderRoot.querySelector<HTMLButtonElement>('.btn-undo')!.click();
      await play(card, 400);
      const legend = card.renderRoot.querySelector('curve-legend')!;
      await legend.updateComplete;
      expect(internals(card)._isDirty).toBe(false);
      expect(internals(card)._curves).toEqual(internals(card)._originalCurves);
      expect(internals(card)._undoStack).toHaveLength(2);
      vi.mocked(internals(card)._hass.callWS).mockClear();
      return { card, legend };
    }

    const inMenu = (control: string) => control.startsWith('.more-item');

    /** Opens ⋮ and, for the confirmation buttons, starts Delete group; returns the control. */
    async function revealManagement(
      card: LightenerCurveCard,
      legend: { renderRoot: HTMLElement | DocumentFragment; updateComplete: Promise<boolean> },
      control: string
    ): Promise<HTMLButtonElement> {
      const toolbar = card.toolbarHost ?? card.renderRoot;
      toolbar.querySelector<HTMLButtonElement>('.more-button')!.click();
      await card.updateComplete;
      if (!inMenu(control)) {
        toolbar.querySelector<HTMLButtonElement>('.more-item.delete-group-btn')!.click();
        await card.updateComplete;
        await legend.updateComplete;
      }
      return (inMenu(control) ? toolbar : legend.renderRoot).querySelector<HTMLButtonElement>(
        control
      )!;
    }

    function pressUndo(target = currentFocus()!): void {
      target.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'z',
          ctrlKey: true,
          bubbles: true,
          composed: true,
          cancelable: true,
        })
      );
    }

    for (const hosted of [false, true]) {
      for (const origin of ['row', 'preset', 'lookalike']) {
        it(`preserves surviving ${origin} focus through repeated Undo (hosted=${hosted})`, async () => {
          const { card, legend } = await cleanWithOlderHistory(hosted);
          const lookalike = document.createElement('button');
          lookalike.className = 'more-item add-light-btn';
          card.renderRoot.append(lookalike);
          const target =
            origin === 'row'
              ? legend.renderRoot.querySelector<HTMLButtonElement>('.row-select-btn')!
              : origin === 'preset'
                ? card.renderRoot.querySelector<HTMLButtonElement>('.preset-option')!
                : lookalike;
          target.focus();
          pressUndo();
          await play(card, 150);
          expect(currentFocus()).toBe(target);
          pressUndo();
          await play(card, 400);
          expect(currentFocus()).toBe(target);
          expect(internals(card)._undoStack).toEqual([]);
          expect(internals(card)._curves).toEqual(internals(card)._originalCurves);
          expect(internals(card)._hass.callWS).not.toHaveBeenCalled();
          expect(internals(card)._hass.callApi).not.toHaveBeenCalled();
          expect(internals(card)._hass.callService).not.toHaveBeenCalled();
          card.toolbarHost?.remove();
        });
      }
      for (const control of [
        '.more-item.suggest-shapes',
        '.more-item.add-light-btn',
        '.more-item.delete-group-btn',
        '.delete-group-btn.cancel',
        '.delete-group-btn.danger',
      ]) {
        for (const timing of ['earlier listener', 'after dispatch']) {
          it(`preserves external focus moved ${timing} from ${control} (hosted=${hosted})`, async () => {
            const { card, legend } = await cleanWithOlderHistory(hosted, control);
            const button = await revealManagement(card, legend, control);
            const outside = document.createElement('input');
            document.body.append(outside);
            button.focus();
            if (timing === 'earlier listener')
              button.addEventListener('keydown', () => outside.focus(), { once: true });
            pressUndo();
            if (timing === 'after dispatch') outside.focus();
            await play(card, 150);
            // ⋮ items stay in place, disabled; the delete confirmation leaves.
            if (inMenu(control)) expect(button.disabled).toBe(true);
            else expect(button.isConnected).toBe(false);
            expect(currentFocus()).toBe(outside);
            pressUndo();
            await play(card, 400);
            expect(currentFocus()).toBe(outside);
            expect(internals(card)._undoStack).toHaveLength(1);
            expect(pointsOf(card)).toEqual(DIM);
            expect(internals(card)._isDirty).toBe(true);
            expect(internals(card)._hass.callWS).not.toHaveBeenCalled();
            expect(internals(card)._hass.callApi).not.toHaveBeenCalled();
            expect(internals(card)._hass.callService).not.toHaveBeenCalled();
            outside.remove();
            card.toolbarHost?.remove();
          });
        }
      }
    }

    for (const hosted of [false, true]) {
      for (const control of [
        '.more-item.suggest-shapes',
        '.more-item.add-light-btn',
        '.more-item.delete-group-btn',
        '.delete-group-btn.cancel',
        '.delete-group-btn.danger',
      ]) {
        it(`keeps repeated Undo owned when ${control} disappears (hosted=${hosted})`, async () => {
          const { card, legend } = await cleanWithOlderHistory(hosted, control);
          const button = await revealManagement(card, legend, control);
          expect(button).not.toBeNull();
          // An item that is already disabled could not take focus.
          expect(button.disabled).toBe(false);
          button.focus();
          expect(currentFocus()).toBe(button);
          pressUndo();
          await play(card, 150);
          // ⋮ items stay in place, disabled; the confirmation leaves.
          if (inMenu(control)) expect(button.disabled).toBe(true);
          else expect(button.isConnected).toBe(false);
          expect(internals(card)._undoStack).toHaveLength(1);
          pressUndo();
          await play(card, 400);
          expect(internals(card)._undoStack).toEqual([]);
          expect(internals(card)._curves).toEqual(internals(card)._originalCurves);
          expect(internals(card)._isDirty).toBe(false);
          // Focus stays with the toolbar for ⋮ items and returns to the card otherwise.
          expect(currentFocus()).toBe(
            inMenu(control)
              ? (card.toolbarHost ?? card.renderRoot).querySelector('.editor-toolbar')
              : card.renderRoot.querySelector('.card')
          );
          expect(internals(card)._hass.callWS).not.toHaveBeenCalled();
          expect(internals(card)._hass.callApi).not.toHaveBeenCalled();
          expect(internals(card)._hass.callService).not.toHaveBeenCalled();
          card.toolbarHost?.remove();
        });
      }
    }

    for (const hosted of [false, true]) {
      it.each([0, 150])(
        `consumes five real Undo clicks at %ims (hosted=${hosted})`,
        async (spacing) => {
          const card = await edited(hosted);
          const baseline = structuredClone(internals(card)._originalCurves);
          expect(internals(card)._undoStack).toHaveLength(5);
          for (let i = 0; i < 5; i++) {
            const foot = await footer(card);
            const button = foot.renderRoot.querySelector<HTMLButtonElement>('.btn-undo')!;
            expect(button.disabled).toBe(false);
            button.click();
            await settle(card);
            if (spacing) await play(card, spacing);
          }
          expect(internals(card)._undoStack).toHaveLength(0);
          await play(card, 400);
          expect(internals(card)._curves).toEqual(baseline);
          expect(internals(card)._isDirty).toBe(false);
          expect(internals(card)._hass.callService).not.toHaveBeenCalled();
          card.toolbarHost?.remove();
        }
      );
    }

    it.each([0, 150])(
      'consumes five graph-origin shortcuts at %ims without losing local focus',
      async (spacing) => {
        const card = await edited();
        const graph = await graphOf(card);
        const hit = graph.renderRoot.querySelector<SVGElement>('.hit-circle')!;
        hit.focus();
        for (let i = 0; i < 5; i++) {
          let focus = document.activeElement;
          while (focus?.shadowRoot?.activeElement) focus = focus.shadowRoot.activeElement;
          expect(focus === hit || card.renderRoot.contains(focus)).toBe(true);
          focus!.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'z',
              ctrlKey: true,
              bubbles: true,
              composed: true,
              cancelable: true,
            })
          );
          await settle(card);
          if (spacing) await play(card, spacing);
        }
        expect(internals(card)._undoStack).toHaveLength(0);
        await play(card, 400);
        expect(internals(card)._curves).toEqual(internals(card)._originalCurves);
      }
    );

    for (const hosted of [false, true]) {
      for (const action of ['Undo', 'Cancel'] as const) {
        it.each(['ctrlKey', 'metaKey'] as const)(
          `owns %s+S during real ${action} animation (hosted=${hosted})`,
          async (modifier) => {
            const card = await edited(hosted);
            const sibling = await edited(!hosted);
            const beforeSibling = structuredClone(internals(sibling)._curves);
            const siblingSave = vi.spyOn(internals(sibling), '_onSave');
            const save = vi.spyOn(internals(card), '_onSave');
            const calls = vi.mocked(internals(card)._hass.callWS);
            calls.mockClear();
            vi.mocked(internals(card)._hass.callApi).mockClear();
            if (action === 'Undo') internals(card)._undo();
            else internals(card)._onCancel();
            await play(card, 80);
            expect(internals(card)._cancelAnimating).toBe(true);
            const shown = structuredClone(internals(card)._curves);
            const generation = internals(card)._curveAnimationGeneration;
            const target = (
              hosted ? card.toolbarHost! : card.renderRoot
            ).querySelector<HTMLElement>(hosted ? '.editor-toolbar' : '.card')!;
            target.focus();
            const pressSave = () => {
              const event = new KeyboardEvent('keydown', {
                key: 's',
                [modifier]: true,
                bubbles: true,
                composed: true,
                cancelable: true,
              });
              target.dispatchEvent(event);
              expect(event.defaultPrevented).toBe(true);
            };
            pressSave();
            expect(internals(card)._curves).toEqual(shown);
            expect(internals(card)._curveAnimationGeneration).toBe(generation);
            if (action === 'Undo') {
              internals(card)._undo();
              await play(card, 80);
              expect(internals(card)._cancelAnimating).toBe(true);
              pressSave();
            }
            expect(save).not.toHaveBeenCalled();
            expect(siblingSave).not.toHaveBeenCalled();
            expect(internals(sibling)._curves).toEqual(beforeSibling);
            expect(calls).not.toHaveBeenCalled();
            expect(internals(card)._hass.callApi).not.toHaveBeenCalled();
            expect(internals(card)._hass.callService).not.toHaveBeenCalled();
            await play(card, 400);
            expect(internals(card)._cancelAnimating).toBe(false);
            card.toolbarHost?.remove();
            sibling.toolbarHost?.remove();
          }
        );
      }
    }

    it('consumes five synchronous intents without recording interpolated frames', async () => {
      const card = await edited();
      const baseline = structuredClone(internals(card)._originalCurves);
      for (let i = 0; i < 5; i++) internals(card)._undo();
      expect(internals(card)._undoStack).toEqual([]);
      await play(card, 400);
      expect(internals(card)._curves).toEqual(baseline);
    });

    it('empty-history requests leave the winning fractional unequal-point animation running', async () => {
      const card = await edited();
      const snapshot = structuredClone(internals(card)._originalCurves);
      snapshot[0].controlPoints = [
        { lightener: 0, target: 0.75 },
        { lightener: 28.125, target: 18.375 },
        { lightener: 100, target: 73.625 },
      ];
      internals(card)._undoStack = [snapshot];
      internals(card)._undo();
      await play(card, 80);
      const generation = internals(card)._curveAnimationGeneration;
      const frame = internals(card)._cancelAnimFrame;
      for (let i = 0; i < 5; i++) internals(card)._undo();
      expect(internals(card)._curveAnimationGeneration).toBe(generation);
      expect(internals(card)._cancelAnimFrame).toBe(frame);
      await play(card, 400);
      expect(pointsOf(card)).toEqual(snapshot[0].controlPoints);
    });

    it('becomes dirty again when undoing away from saved geometry with older history remaining', async () => {
      const card = await edited();
      const baseline = structuredClone(internals(card)._originalCurves);
      const older = structuredClone(baseline);
      older[0].controlPoints[1].target = 19.25;
      internals(card)._undoStack = [older, baseline];
      internals(card)._undo();
      await play(card, 400);
      expect(internals(card)._isDirty).toBe(false);
      expect(internals(card)._undoStack).toHaveLength(1);
      internals(card)._undo();
      expect(internals(card)._isDirty).toBe(true);
      await play(card, 400);
      expect(internals(card)._curves).toEqual(older);
      expect(internals(card)._isDirty).toBe(true);
    });

    it('retargets a running morph from its currently displayed pieces', async () => {
      const card = await edited();
      await play(card, 96);
      internals(card)._undo();
      let graph = await play(card, 96);
      const shown = graph.curveFrame!.pieces;
      internals(card)._undo();
      graph = await settle(card);
      expect(gapSvg(graph.curveFrame!.pieces, shown)).toBeLessThan(1e-9);
      await play(card, 400);
      expect(pointsOf(card)).toEqual(preset('early_starter'));
    });

    it('only the winning completion refreshes synthetic preview to the final Undo response', async () => {
      vi.useFakeTimers({
        toFake: [
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'performance',
          'Date',
          'setTimeout',
          'clearTimeout',
        ],
      });
      const card = await edited();
      card.renderRoot
        .querySelector('curve-scrubber')!
        .dispatchEvent(new CustomEvent('scrubber-move', { detail: { position: 50 } }));
      internals(card)._onPreviewToggle();
      await play(card, 1000);
      const refresh = vi.spyOn(
        card as unknown as { _refreshActivePreview: (force: boolean) => void },
        '_refreshActivePreview'
      );
      const services = vi.mocked(internals(card)._hass.callService);
      services.mockClear();
      for (let i = 0; i < 5; i++) {
        internals(card)._undo();
        await play(card, 80);
      }
      expect(refresh).not.toHaveBeenCalled();
      await play(card, 1000);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalledWith(true);
      expect(internals(card)._curves).toEqual(internals(card)._originalCurves);
      expect(services.mock.calls.at(-1)).toEqual([
        'light',
        'turn_on',
        {
          entity_id: 'light.a',
          brightness: 128,
          transition: 0.25,
        },
        undefined,
        false,
      ]);
      const count = services.mock.calls.length;
      await play(card, 1000);
      expect(services).toHaveBeenCalledTimes(count);
    });

    it.each(['retarget', 'disconnect', 'group replacement'])(
      'invalidates stale animation callbacks on %s',
      async (action) => {
        const card = await edited();
        let stale: FrameRequestCallback | undefined;
        const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementationOnce((callback) => {
          stale = callback;
          return 0;
        });
        internals(card)._undo();
        raf.mockRestore();
        expect(stale).toBeDefined();
        if (action === 'retarget') internals(card)._undo();
        else if (action === 'disconnect') card.remove();
        else card.setConfig({ entity: 'light.other' });
        const before = structuredClone(internals(card)._curves);
        const refresh = vi.spyOn(
          card as unknown as { _refreshActivePreview: (force: boolean) => void },
          '_refreshActivePreview'
        );
        stale!(performance.now() + 1000);
        expect(internals(card)._curves).toEqual(before);
        expect(refresh).not.toHaveBeenCalled();
        if (action === 'retarget') {
          await play(card, 400);
          expect(pointsOf(card)).toEqual(preset('early_starter'));
        } else {
          expect(internals(card)._cancelAnimFrame).toBeNull();
          expect(internals(card)._cancelAnimating).toBe(false);
        }
      }
    );

    it('preserves focus on the active preview button that remains enabled', async () => {
      const focusedDeep = () => {
        let focused = document.activeElement;
        while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
        return focused;
      };
      const card = await edited(true);
      internals(card)._onPreviewToggle();
      await settle(card);
      // The panel toolbar and the Room meaning line each hold a copy; below a
      // 1100px shell the header copy is hidden, so Watch is the one under Room.
      expect(card.toolbarHost!.querySelectorAll('.preview-toggle-btn')).toHaveLength(1);
      const button = card.renderRoot.querySelector<HTMLButtonElement>(
        '.watch-under-room .preview-toggle-btn'
      )!;
      button.focus();
      expect(focusedDeep()).toBe(button);
      internals(card)._undo();
      await play(card, 400);
      expect(focusedDeep()).toBe(button);
      expect(button.disabled).toBe(false);
      card.toolbarHost!.remove();
    });

    it('Space removes a non-origin graph point when more than two points exist', async () => {
      const { card } = await rippleCard();
      const graph = await choose(card, 'dim_accent');
      await play(card, 500);
      const count = pointsOf(card).length;
      const history = internals(card)._undoStack.length;
      const hit = graph.renderRoot.querySelector<SVGElement>('.hit-circle[data-point="2"]')!;
      expect(hit).not.toBeNull();
      const key = new KeyboardEvent('keydown', {
        key: ' ',
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      hit.dispatchEvent(key);
      await settle(card);
      expect(key.defaultPrevented).toBe(true);
      expect(pointsOf(card)).toHaveLength(count - 1);
      expect(internals(card)._undoStack).toHaveLength(history + 1);
    });

    it.each(['row', 'external before', 'external after'])(
      'does not steal surviving %s focus',
      async (origin) => {
        const card = await edited();
        const graph = await graphOf(card);
        const hit = graph.renderRoot.querySelector<SVGElement>('.hit-circle')!;
        const legend = card.renderRoot.querySelector('curve-legend')!;
        await legend.updateComplete;
        const row = legend.renderRoot.querySelector<HTMLButtonElement>('.row-select-btn')!;
        const outside = document.createElement('input');
        document.body.append(outside);
        const target = origin === 'row' ? row : hit;
        target.focus();
        if (origin === 'external before')
          target.addEventListener('keydown', () => outside.focus(), { once: true });
        target.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'z',
            ctrlKey: true,
            bubbles: true,
            composed: true,
            cancelable: true,
          })
        );
        if (origin === 'external after') outside.focus();
        await play(card, 400);
        let focused = document.activeElement;
        while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
        expect(focused).toBe(origin === 'row' ? row : outside);
        outside.remove();
      }
    );
  });

  it('undo with no ripple running starts from the data, as before', async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    await play(card, 448);
    internals(card)._undo();
    let graph = await settle(card);
    expect(graph.curveFrame).toBeNull();
    graph = await play(card, 160);
    expect(graph.curveFrame).toBeNull();
    await play(card, 160);
    expect(pointsOf(card)).toEqual(SAVED_LINEAR);
  });

  it('removing the card mid-undo leaves no frame behind', async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    await play(card, 144);
    internals(card)._undo();
    await play(card, 32);
    card.remove();
    expect(internals(card)._morphLine).toBeNull();
    expect((card as unknown as { _curveFrame: unknown })._curveFrame).toBeNull();
  });

  it('ripples the light that is selected, not only the first one', async () => {
    const { card } = await rippleCard(
      { ripple: true },
      { ...TWO_LIGHTS, 'light.a': { brightness: { '1': '1', '50': '20', '100': '45' } } }
    );
    await select(card, 'light.b');
    const aBefore = pointsOf(card, 'light.a');
    let graph = await choose(card, 'late_starter');
    expect(graph.curveFrame?.entityId).toBe('light.b');
    expect(gapSvg(graph.curveFrame!.pieces, LINEAR)).toBeLessThan(1e-6);
    expect(pointsOf(card, 'light.b')).toEqual(LATE);
    expect(pointsOf(card, 'light.a'), 'light.a is left alone').toBe(aBefore);
    graph = await play(card, 112);
    expect(gapSvg(graph.curveFrame!.pieces, LATE)).toBeGreaterThan(0.5);
    internals(card)._undo();
    graph = await settle(card);
    expect(graph.curveFrame?.entityId).toBe('light.b');
    graph = await play(card, 288);
    expect(
      gapSvg(graph.curveFrame!.pieces, LINEAR),
      "heading for light.b's own shape"
    ).toBeLessThan(1);
    await play(card, 112);
    expect(pointsOf(card, 'light.b')).toEqual(SAVED_LINEAR);
  });

  it("a shape for another light mid-ripple starts from that light's own curve", async () => {
    const { card } = await rippleCard({ ripple: true }, TWO_LIGHTS);
    await choose(card, 'late_starter');
    await play(card, 64);
    await select(card, 'light.b');
    const graph = await choose(card, 'dim_accent');
    expect(graph.curveFrame?.entityId).toBe('light.b');
    expect(gapSvg(graph.curveFrame!.pieces, LINEAR)).toBeLessThan(1e-6);
    expect(graph.curves[0].controlPoints, 'light.a lands on its new shape').toEqual(LATE);
  });

  it('keeps rippling when another light is selected', async () => {
    const { card } = await rippleCard({ ripple: true }, TWO_LIGHTS);
    await choose(card, 'late_starter');
    await play(card, 48);
    await select(card, 'light.b');
    const graph = await play(card, 48);
    expect(graph.curveFrame?.entityId).toBe('light.a');
  });

  it.each<[string, (card: LightenerCurveCard, graph: CurveGraph) => void]>([
    [
      'an added point',
      (_card, graph) =>
        graph.dispatchEvent(
          new CustomEvent('point-add', {
            detail: { lightener: 30, target: 30, entityId: 'light.a' },
            bubbles: true,
            composed: true,
          })
        ),
    ],
    [
      'a removed point',
      (_card, graph) =>
        graph.dispatchEvent(
          new CustomEvent('point-remove', {
            detail: { curveIndex: 0, pointIndex: 2 },
            bubbles: true,
            composed: true,
          })
        ),
    ],
    [
      'new lights from the membership editor',
      (card) =>
        internals(card)._onMembershipApplied(
          new CustomEvent('membership-applied', {
            detail: { entities: LINEAR_LIGHT, added_entity_ids: [] },
          })
        ),
    ],
  ])('ends at once on %s for that light', async (_name, act) => {
    const { card } = await rippleCard();
    const graph = await choose(card, 'late_starter');
    act(card, graph);
    expect((await settle(card)).curveFrame).toBeNull();
    await play(card, 16);
    expect(internals(card)._cancelRippleLoop).toBeNull();
  });

  it('keeps rippling when the same config is sent again with the flag on', async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    await play(card, 64);
    card.setConfig({ entity: 'light.lightener', joy: { ripple: true }, title: 'Renamed' });
    expect(internals(card)._cancelRippleLoop).not.toBeNull();
    expect((await play(card, 48)).curveFrame?.entityId).toBe('light.a');
  });

  it("a press on one of the light's points ends it, so the drag starts from the real point", async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    let graph = await play(card, 64);
    stubSvg(graph);
    hitCircle(graph, 0, 3).dispatchEvent(pointer('pointerdown'));
    graph = await settle(card);
    expect(graph.curveFrame).toBeNull();
    expect(internals(card)._cancelRippleLoop).toBeNull();
    expect(pointsOf(card), 'a press alone changes no data').toEqual(LATE);
  });

  it('a right-click on one of its points lets it run, as it starts no drag', async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    let graph = await play(card, 64);
    stubSvg(graph);
    hitCircle(graph, 0, 3).dispatchEvent(pointer('pointerdown', { button: 2 }));
    graph = await play(card, 32);
    expect(graph.curveFrame?.entityId).toBe('light.a');
    expect(internals(card)._cancelRippleLoop).not.toBeNull();
  });

  it("a press on another light's point lets it run", async () => {
    const { card } = await rippleCard({ ripple: true }, TWO_LIGHTS);
    await choose(card, 'late_starter');
    fireLegend(card, 'select-curve', 'light.a');
    let graph = await play(card, 64);
    expect(internals(card)._selectedCurveId, 'no light selected, so every point shows').toBeNull();
    stubSvg(graph);
    hitCircle(graph, 1, 1).dispatchEvent(pointer('pointerdown'));
    graph = await play(card, 32);
    expect(graph.curveFrame?.entityId).toBe('light.a');
  });

  it('a press elsewhere in the graph lets it run', async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    let graph = await play(card, 64);
    const svg = stubSvg(graph);
    svg.dispatchEvent(pointer('pointerdown'));
    graph = await play(card, 32);
    expect(graph.curveFrame?.entityId).toBe('light.a');
  });

  it('a drag that ends a ripple settles on release, like any drag', async () => {
    const { card } = await rippleCard({ ripple: true, settle: true });
    await choose(card, 'late_starter');
    let graph = await play(card, 64);
    const svg = stubSvg(graph);
    hitCircle(graph, 0, 3).dispatchEvent(pointer('pointerdown'));
    svg.dispatchEvent(pointer('pointermove', { clientX: toSvgX(55), clientY: toSvgY(60) }));
    await settle(card);
    svg.dispatchEvent(pointer('pointerup'));
    graph = await settle(card);
    expect(pointsOf(card)[3]).toEqual({ lightener: 55, target: 60 });
    expect(graph.curveFrame).toBeNull();
    await play(card, 32);
    const settleState = (graph as unknown as { _settle: { point: number; dy: number } | null })
      ._settle;
    expect(settleState?.point).toBe(3);
    expect(settleState!.dy, 'the higher target overshoots upward').toBeLessThan(0);
  });

  it('saving mid-ripple saves the exact new shape, as with the flag off', async () => {
    const saved = async (joy: Record<string, unknown>) => {
      const { card } = await rippleCard(joy);
      await choose(card, 'late_starter');
      await play(card, 64);
      await internals(card)._onSave();
      const callWS = (card as unknown as { _hass: { callWS: ReturnType<typeof vi.fn> } })._hass
        .callWS;
      return callWS.mock.calls.find(([msg]) => msg.type === 'lightener/save_curves')?.[0];
    };
    const on = await saved({ ripple: true });
    expect(on, 'a save went out').toBeDefined();
    expect(on).toEqual(await saved({ ripple: false }));
  });

  it.each<[string, (card: LightenerCurveCard) => void]>([
    ['undo', (card) => internals(card)._undo()],
    ['cancel', (card) => internals(card)._onCancel()],
  ])("%s mid-ripple draws the line at the undo animation's own pace", async (_name, act) => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    const onScreen = (await play(card, 144)).curveFrame!.pieces;
    const target = drawnShape(LINEAR).pieces;
    act(card);
    await settle(card);
    let elapsed = 0;
    for (const to of [16, 48, 96, 160, 224]) {
      const graph = await play(card, to - elapsed);
      elapsed = to;
      const expected = blendPieces(onScreen, target, easeOutCubic(elapsed / 300));
      expect(gapSvg(graph.curveFrame!.pieces, expected), `at ${elapsed}ms`).toBeLessThan(1e-9);
    }
  });

  it.each([
    ['the flag off', { ripple: false }, false],
    ['reduced motion', { ripple: true }, true],
  ])('with %s a chip click computes no ripple geometry', async (_name, joy, reduce) => {
    reducedMotion = reduce;
    const { card } = await rippleCard(joy);
    const read = vi.spyOn(card as unknown as { _shownShape: () => unknown }, '_shownShape');
    const graph = await choose(card, 'late_starter');
    expect(read).not.toHaveBeenCalled();
    expect(graph.curveFrame).toBeNull();
    expect(pointsOf(card)).toEqual(LATE);
  });

  it('applies the shape at once under reduced motion', async () => {
    reducedMotion = true;
    const { card } = await rippleCard();
    const graph = await choose(card, 'late_starter');
    expect(graph.curveFrame).toBeNull();
    expect(pointsOf(card)).toEqual(LATE);
  });

  it('stops at the next frame when reduced motion comes on mid-ripple', async () => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    reducedMotion = true;
    const graph = await play(card, 16);
    expect(graph.curveFrame).toBeNull();
    expect(internals(card)._cancelRippleLoop).toBeNull();
  });

  it.each<[string, (card: LightenerCurveCard) => void]>([
    ['the card is removed', (card) => card.remove()],
    [
      'the card switches to another group',
      (card) => card.setConfig({ entity: 'light.other', joy: { ripple: true } }),
    ],
    [
      'the flag turns off',
      (card) => card.setConfig({ entity: 'light.lightener', joy: { ripple: false } }),
    ],
  ])('ends when %s', async (_name, act) => {
    const { card } = await rippleCard();
    await choose(card, 'late_starter');
    act(card);
    expect(internals(card)._cancelRippleLoop).toBeNull();
    expect(internals(card)._ripple).toBeNull();
    vi.advanceTimersByTime(500);
    expect(internals(card)._ripple, 'no frame brings it back').toBeNull();
  });

  it('starts the origin marker at its own floor', async () => {
    const { card } = await rippleCard(
      { ripple: true },
      { 'light.a': { brightness: { '0': '12', '100': '100' } } }
    );
    const graph = await choose(card, 'linear');
    expect(graph.curveFrame!.knots![0]).toEqual({ lightener: 0, target: 12 });
  });

  describe('draw_in: added lights draw themselves', () => {
    const THREE_LIGHTS: Entities = {
      ...TWO_LIGHTS,
      'light.c': { brightness: { '1': '1', '100': '100' } },
    };

    beforeEach(() => {
      vi.useFakeTimers({
        toFake: [
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'performance',
          'setTimeout',
          'clearTimeout',
        ],
      });
    });
    // Restore spies before the outer afterEach switches to real timers; restoring
    // them afterwards would put the fake setTimeout back.
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    /** Applies a membership change and lets the draw-in start delay pass. */
    async function applyMembers(
      card: LightenerCurveCard,
      entities: Entities,
      added: string[] = []
    ): Promise<CurveGraph> {
      const hass = (card as unknown as { _hass: Hass })._hass;
      vi.mocked(hass.callWS).mockImplementation(testBackend(entities) as Hass['callWS']);
      internals(card)._onMembershipApplied(
        new CustomEvent('membership-applied', {
          detail: { entities, added_entity_ids: added },
        })
      );
      await settle(card);
      // Focus restoration then hands the graph `ready`; let that render first.
      await settle(card);
      return play(card, DRAW_IN_DELAY_MS);
    }

    /** A card with light.b just added through Add or remove lights, so it draws in. */
    async function drawInCard(
      joy: Record<string, unknown> = { draw_in: true }
    ): Promise<{ card: LightenerCurveCard; graph: CurveGraph }> {
      const card = await mountCard({ joy }, LINEAR_LIGHT);
      const graph = await applyMembers(card, TWO_LIGHTS, ['light.b']);
      // Add or remove lights leaves the editor in View; the shape chips need Edit.
      card.enterEditMode();
      await card.updateComplete;
      return { card, graph };
    }

    /** Hovers or focuses the Late starter shape chip and returns it. */
    function enterChip(card: LightenerCurveCard, type: string): Element {
      const button = card.shadowRoot!.querySelector('.preset-option[data-preset="late_starter"]')!;
      button.dispatchEvent(
        type === 'focus'
          ? new FocusEvent('focus')
          : pointer('pointerenter', { pointerType: 'mouse' })
      );
      return button;
    }

    it('animates only actual additions and keeps membership data committed and clean', async () => {
      const card = await mountCard({ joy: { draw_in: true } }, LINEAR_LIGHT);
      const graph = await applyMembers(card, THREE_LIGHTS, ['light.b', 'light.c']);
      expect(graph.drawIn?.ids).toEqual(new Set(['light.b', 'light.c']));
      expect(graph.selectedCurveId).toBe('light.b');
      expect(internals(card)._curves).toEqual(internals(card)._originalCurves);
      expect(internals(card)._isDirty).toBe(false);
      expect(internals(card)._undoStack).toEqual([]);
      expect(graph.shadowRoot!.querySelectorAll('.marker-pop')).toHaveLength(3);
      expect((internals(card)._hass.callWS as ReturnType<typeof vi.fn>).mock.calls).toEqual([
        [{ type: 'lightener/get_curves', entity_id: 'light.lightener' }],
        [{ type: 'lightener/get_curves', entity_id: 'light.lightener' }],
      ]);
    });

    it('uses before/after IDs rather than trusting the reported additions', async () => {
      const card = await mountCard({ joy: { draw_in: true } }, LINEAR_LIGHT);
      const graph = await applyMembers(card, TWO_LIGHTS, ['light.a', 'light.missing']);
      expect(graph.drawIn?.ids).toEqual(new Set(['light.b']));
      // light.a is selected but was not added: only light.b is clipped, and no point pops.
      expect(graph.selectedCurveId).toBe('light.a');
      expect(graph.shadowRoot!.querySelectorAll('.draw-in-clip')).toHaveLength(1);
      expect(graph.shadowRoot!.querySelectorAll('.marker-pop')).toHaveLength(0);
    });

    it.each([
      ['the flag is off', { draw_in: false }, false],
      ['reduced motion is on', { draw_in: true }, true],
    ])('appears immediately when %s', async (_name, joy, reduce) => {
      reducedMotion = reduce;
      const { card, graph } = await drawInCard(joy);
      expect(graph.drawIn).toBeNull();
      expect(internals(card)._drawInTimer).toBeNull();
      expect(graph.shadowRoot!.querySelector('.draw-in-clip, .marker-pop')).toBeNull();
    });

    it('fades removed lights out as they were drawn, then clears after DRAW_OUT_MS', async () => {
      const card = await mountCard({ joy: { draw_in: true } }, THREE_LIGHTS);
      await select(card, 'light.b');
      const graph = await applyMembers(card, LINEAR_LIGHT);
      expect(graph.drawOut?.curves.map(({ curve, index }) => [curve.entityId, index])).toEqual([
        ['light.b', 1],
        ['light.c', 2],
      ]);
      expect(graph.drawOut?.selectedCurveId).toBe('light.b');
      expect(graph.selectedCurveId).toBeNull();
      expect(graph.shadowRoot!.querySelectorAll('.draw-out .curve-line')).toHaveLength(2);
      expect(internals(card)._curves.map((curve) => curve.entityId)).toEqual(['light.a']);
      // applyMembers already let DRAW_IN_DELAY_MS pass.
      await play(card, DRAW_OUT_MS - DRAW_IN_DELAY_MS - 1);
      expect(graph.drawOut).not.toBeNull();
      expect((await play(card, 1)).drawOut).toBeNull();
      expect(graph.shadowRoot!.querySelector('.draw-out')).toBeNull();
      expect(internals(card)._drawOutTimer).toBeNull();
    });

    it.each([
      ['the flag is off', { draw_in: false }, false],
      ['reduced motion is on', { draw_in: true }, true],
    ])('removes lights at once when %s', async (_name, joy, reduce) => {
      reducedMotion = reduce;
      const card = await mountCard({ joy }, TWO_LIGHTS);
      const graph = await applyMembers(card, LINEAR_LIGHT);
      expect(graph.drawOut).toBeNull();
      expect(internals(card)._drawOutTimer).toBeNull();
    });

    it('a newer change replaces the fade; turning the flag off or disconnecting ends it', async () => {
      const card = await mountCard({ joy: { draw_in: true } }, THREE_LIGHTS);
      const first = (await applyMembers(card, TWO_LIGHTS)).drawOut!;
      expect(first.curves.map(({ curve }) => curve.entityId)).toEqual(['light.c']);
      const graph = await applyMembers(card, LINEAR_LIGHT);
      expect(graph.drawOut!.token).toBeGreaterThan(first.token);
      expect(graph.drawOut!.curves.map(({ curve }) => curve.entityId)).toEqual(['light.b']);
      card.setConfig({ entity: 'light.lightener', joy: { draw_in: false } });
      expect(internals(card)._drawOut).toBeNull();
      expect(internals(card)._drawOutTimer).toBeNull();

      const again = await mountCard({ joy: { draw_in: true } }, TWO_LIGHTS);
      await applyMembers(again, LINEAR_LIGHT);
      expect(internals(again)._drawOut).not.toBeNull();
      again.remove();
      expect(internals(again)._drawOut).toBeNull();
      expect(internals(again)._drawOutTimer).toBeNull();
    });

    it('does nothing for removed-only and unchanged membership', async () => {
      const card = await mountCard({ joy: { draw_in: true } }, TWO_LIGHTS);
      expect((await applyMembers(card, LINEAR_LIGHT)).drawIn).toBeNull();
      expect((await applyMembers(card, LINEAR_LIGHT)).drawIn).toBeNull();
      expect(internals(card)._drawInTimer).toBeNull();
    });

    it('cleans up at 1200ms even when no animation frame runs', async () => {
      vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1234);
      const { card } = await drawInCard();
      await play(card, 1199);
      expect(internals(card)._drawIn).not.toBeNull();
      const graph = await play(card, 1);
      expect(graph.drawIn).toBeNull();
      expect(graph.shadowRoot!.querySelector('.draw-in-clip, .marker-pop')).toBeNull();
      expect(internals(card)._drawInTimer).toBeNull();
    });

    it('keeps long point pops alive until the last marker finishes', async () => {
      const card = await mountCard({ joy: { draw_in: true } }, LINEAR_LIGHT);
      (card as unknown as { _scrubberPosition: number })._scrubberPosition = 100;
      const longBrightness = Object.fromEntries(
        Array.from({ length: 20 }, (_, index) => {
          const percent = (index + 1) * 5;
          return [String(percent), String(percent)];
        })
      );
      const graph = await applyMembers(
        card,
        { ...TWO_LIGHTS, 'light.b': { brightness: longBrightness } },
        ['light.b']
      );
      const pointCount = graph.curves.find((curve) => curve.entityId === 'light.b')!.controlPoints
        .length;
      const clearMs = drawInClearMs(pointCount);
      const animatedPointCount = graph.curves
        .find((curve) => curve.entityId === 'light.b')!
        .controlPoints.filter((point) => point.lightener <= graph.scrubberPosition!).length;

      await play(card, DRAW_IN_CLEAR_MS);
      expect(internals(card)._drawIn).not.toBeNull();
      expect(graph.shadowRoot!.querySelectorAll('.marker-pop')).toHaveLength(animatedPointCount);
      await play(card, clearMs - DRAW_IN_CLEAR_MS - 1);
      expect(internals(card)._drawIn).not.toBeNull();
      await play(card, 1);
      expect(internals(card)._drawIn).toBeNull();
    });

    it('does not wait for points past the scrubber or on an unselected added curve', async () => {
      const card = await mountCard({ joy: { draw_in: true } }, LINEAR_LIGHT);
      card
        .shadowRoot!.querySelector('curve-scrubber')!
        .dispatchEvent(new CustomEvent('scrubber-move', { detail: { position: 50 } }));
      await settle(card);
      const longBrightness = Object.fromEntries(
        Array.from({ length: 100 }, (_, index) => [String(index + 1), String(index + 1)])
      );
      await applyMembers(
        card,
        {
          ...TWO_LIGHTS,
          'light.b': { brightness: longBrightness },
          'light.c': { brightness: longBrightness },
        },
        ['light.b', 'light.c']
      );
      // 51 selected markers through 50%: last index 50 ends at 2650ms.
      const clearMs = drawInClearMs(51);
      await play(card, clearMs - 1);
      expect(internals(card)._drawIn).not.toBeNull();
      await play(card, 1);
      expect(internals(card)._drawIn).toBeNull();
    });

    it('ignores an unselected added curve when timing marker cleanup', async () => {
      const card = await mountCard({ joy: { draw_in: true } }, LINEAR_LIGHT);
      const longBrightness = Object.fromEntries(
        Array.from({ length: 100 }, (_, index) => [String(index + 1), String(index + 1)])
      );
      const graph = await applyMembers(
        card,
        {
          ...TWO_LIGHTS,
          'light.c': { brightness: longBrightness },
        },
        ['light.b', 'light.c']
      );
      expect(graph.selectedCurveId).toBe('light.b');
      expect(graph.shadowRoot!.querySelectorAll('.marker-pop')).toHaveLength(3);
      await play(card, DRAW_IN_CLEAR_MS);
      expect(internals(card)._drawIn).toBeNull();
    });

    it('waits for an offscreen graph and survives a touch scroll until it becomes visible', async () => {
      // Show me how watches the same graph, so every observer hears the change.
      const callbacks: IntersectionObserverCallback[] = [];
      let notify: IntersectionObserverCallback | null = null;
      class ObserverStub {
        constructor(callback: IntersectionObserverCallback) {
          callbacks.push(callback);
          notify = (entries, observer) => callbacks.forEach((each) => each(entries, observer));
        }
        observe(): void {}
        disconnect(): void {}
        unobserve(): void {}
        takeRecords(): IntersectionObserverEntry[] {
          return [];
        }
      }
      vi.stubGlobal('IntersectionObserver', ObserverStub);
      const { card, graph } = await drawInCard();
      expect(internals(card)._drawInWaitingForVisible).toBe(true);
      expect(internals(card)._drawInTimer).toBeNull();
      expect(graph.shadowRoot!.querySelectorAll('.draw-in-clip')).toHaveLength(1);
      expect(
        Number(graph.shadowRoot!.querySelector('.draw-in-reveal')!.getAttribute('width'))
      ).toBe(0);
      expect(graph.shadowRoot!.querySelector('.marker-pop')).toBeNull();

      card.dispatchEvent(pointer('pointerdown', { pointerType: 'touch' }));
      expect(internals(card)._drawIn).not.toBeNull();

      expect(notify).not.toBeNull();
      notify!(
        [
          {
            target: graph,
            isIntersecting: true,
            intersectionRatio: 1,
          } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver
      );
      // Visible: the reveal starts DRAW_IN_DELAY_MS later, and a touch still scrolls.
      await play(card, DRAW_IN_DELAY_MS - 1);
      card.dispatchEvent(pointer('pointerdown', { pointerType: 'touch' }));
      expect(internals(card)._drawInWaitingForVisible).toBe(true);
      expect(graph.shadowRoot!.querySelector('.marker-pop')).toBeNull();
      await play(card, 1);
      expect(internals(card)._drawInWaitingForVisible).toBe(false);
      expect(internals(card)._drawInTimer).not.toBeNull();
      expect(graph.shadowRoot!.querySelectorAll('.draw-in-clip')).toHaveLength(1);
      expect(graph.shadowRoot!.querySelectorAll('.marker-pop')).toHaveLength(3);

      await play(card, 300);
      notify!(
        [
          {
            target: graph,
            isIntersecting: false,
            intersectionRatio: 0,
          } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver
      );
      await play(card, 2000);
      expect(internals(card)._drawInWaitingForVisible).toBe(true);
      expect(internals(card)._drawInTimer).toBeNull();
      expect(graph.drawIn).not.toBeNull();
      expect(graph.shadowRoot!.querySelector('.marker-pop')).toBeNull();
      notify!(
        [
          {
            target: graph,
            isIntersecting: true,
            intersectionRatio: 1,
          } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver
      );
      await play(card, DRAW_IN_DELAY_MS);
      await play(card, DRAW_IN_CLEAR_MS - 1);
      expect(graph.drawIn).not.toBeNull();
      await play(card, 1);
      expect(graph.drawIn).toBeNull();
    });

    it('an older cleanup cannot clear a newer membership effect', async () => {
      const { card } = await drawInCard();
      await play(card, 300);
      const graph = await applyMembers(card, THREE_LIGHTS, ['light.c']);
      const newerToken = graph.drawIn!.token;
      // The first cleanup was due 900ms into the newer effect.
      await play(card, 1199);
      expect(internals(card)._drawIn?.token).toBe(newerToken);
      expect((await play(card, 1)).drawIn).toBeNull();
    });

    it.each([
      ['after the first one ended', DRAW_IN_CLEAR_MS],
      ['while the first one still runs', 300],
    ])('a second add %s draws only the new light, from the start', async (_name, wait) => {
      const { card } = await drawInCard();
      const first = internals(card)._drawIn!.token;
      await play(card, wait);
      const graph = await applyMembers(card, THREE_LIGHTS, ['light.c']);
      expect(graph.drawIn?.ids).toEqual(new Set(['light.c']));
      expect(graph.drawIn!.token).toBeGreaterThan(first);
      expect(graph.shadowRoot!.querySelectorAll('.draw-in-clip')).toHaveLength(1);
      expect(
        Number(graph.shadowRoot!.querySelector('.draw-in-reveal')!.getAttribute('width'))
      ).toBe(0);
      expect((await play(card, DRAW_IN_CLEAR_MS)).drawIn).toBeNull();
    });

    it.each(['pointerdown', 'keydown'])(
      '%s cancels before descendant handlers without blocking input',
      async (type) => {
        const { card, graph } = await drawInCard();
        const event =
          type === 'pointerdown'
            ? pointer(type, { cancelable: true })
            : new KeyboardEvent(type, {
                key: 'Shift',
                bubbles: true,
                composed: true,
                cancelable: true,
              });
        const cancel = vi.spyOn(event, 'preventDefault');
        const stop = vi.spyOn(event, 'stopPropagation');
        // Dispatch from a plain descendant so only the card boundary handles this input.
        const descendant = document.createElement('span');
        graph.shadowRoot!.append(descendant);
        let seen: DrawIn | null | undefined;
        descendant.addEventListener(type, () => {
          seen = internals(card)._drawIn;
        });
        descendant.dispatchEvent(event);
        // Asserted after dispatch, as a throw inside a listener would not fail the test.
        expect(seen).toBeNull();
        expect(cancel).not.toHaveBeenCalled();
        expect(stop).not.toHaveBeenCalled();
        expect((await settle(card)).drawIn).toBeNull();
      }
    );

    it('a point can be edited while it is still drawing in, using committed values', async () => {
      const { card, graph } = await drawInCard({ draw_in: true, settle: true });
      stubSvg(graph);
      hitCircle(graph, 1, 2).dispatchEvent(
        pointer('pointerdown', { clientX: toSvgX(100), clientY: toSvgY(100) })
      );
      expect(internals(card)._drawIn).toBeNull();
      graph
        .shadowRoot!.querySelector('svg')!
        .dispatchEvent(pointer('pointermove', { clientX: toSvgX(100), clientY: toSvgY(60) }));
      await settle(card);
      expect(pointsOf(card, 'light.b')[2].target).toBe(60);
      expect(internals(card)._undoStack).toHaveLength(1);
      graph.shadowRoot!.querySelector('svg')!.dispatchEvent(pointer('pointerup'));
    });

    it('the shared boundary ends draw-in while a shape starts and continues its own ripple', async () => {
      const { card } = await drawInCard({ draw_in: true, ripple: true });
      const button = card.shadowRoot!.querySelector('.preset-option[data-preset="late_starter"]')!;
      button.dispatchEvent(pointer('pointerdown'));
      const graph = await choose(card, 'late_starter');
      expect(graph.drawIn).toBeNull();
      expect(graph.curveFrame?.entityId).toBe('light.b');
      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
      await play(card, 64);
      expect((await settle(card)).curveFrame?.entityId).toBe('light.b');
    });

    it.each(['pointerenter', 'focus'])(
      'resumes a shape trial on %s when draw-in finishes under the chip',
      async (type) => {
        const { card, graph } = await drawInCard();
        const token = graph.drawIn!.token;
        const button = enterChip(card, type);
        await settle(card);
        expect(graph.drawIn?.token).toBe(token);
        expect(graph.shadowRoot!.querySelector('.preview-curve')).toBeNull();
        expect(card.shadowRoot!.querySelector('.preset-option.trial')).toBeNull();
        await play(card, 1200);
        expect(graph.drawIn).toBeNull();
        await settle(card);
        expect(graph.shadowRoot!.querySelector('.preview-curve')).not.toBeNull();
        expect(card.shadowRoot!.querySelector('.preset-option.trial')).toBe(button);
      }
    );

    it('does not resume a deferred shape trial after the pointer leaves', async () => {
      const { card, graph } = await drawInCard();
      const button = enterChip(card, 'pointerenter');
      button.dispatchEvent(pointer('pointerleave', { pointerType: 'mouse' }));
      await settle(card);
      await play(card, 1200);
      expect(graph.drawIn).toBeNull();
      expect(graph.shadowRoot!.querySelector('.preview-curve')).toBeNull();
      expect(card.shadowRoot!.querySelector('.preset-option.trial')).toBeNull();
    });

    it.each(['pointerleave', 'blur'])(
      'resumes a deferred trial after %s while the other engagement remains',
      async (leave) => {
        const { card, graph } = await drawInCard();
        const button = enterChip(card, 'pointerenter');
        button.dispatchEvent(new FocusEvent('focus'));
        button.dispatchEvent(
          leave === 'blur'
            ? new FocusEvent('blur')
            : pointer('pointerleave', { pointerType: 'mouse' })
        );
        await play(card, DRAW_IN_CLEAR_MS);
        expect(graph.drawIn).toBeNull();
        expect(graph.shadowRoot!.querySelector('.preview-curve')).not.toBeNull();
      }
    );

    it.each(['pointerenter', 'focus'])(
      'reduced motion starting ends draw-in, so a shape trial on %s shows at once',
      async (type) => {
        const listeners = captureReducedMotion();
        const { card, graph } = await drawInCard();
        expect(listeners.size).toBe(CARD_MOTION_LISTENERS + 1);
        startReducedMotion(listeners);
        expect(internals(card)._drawIn).toBeNull();
        expect(internals(card)._drawInTimer).toBeNull();
        expect(listeners.size).toBe(CARD_MOTION_LISTENERS);
        const button = enterChip(card, type);
        await settle(card);
        expect(graph.drawIn).toBeNull();
        expect(graph.shadowRoot!.querySelector('.preview-curve')).not.toBeNull();
        expect(card.shadowRoot!.querySelector('.preset-option.trial')).toBe(button);
      }
    );

    it('reduced motion starting after the reveal ends the marker pops', async () => {
      const listeners = captureReducedMotion();
      const { card } = await drawInCard();
      let graph = await play(card, DRAW_IN_REVEAL_MS);
      expect(graph.shadowRoot!.querySelectorAll('.marker-pop')).not.toHaveLength(0);
      startReducedMotion(listeners);
      graph = await settle(card);
      expect(graph.drawIn).toBeNull();
      expect(graph.shadowRoot!.querySelector('.draw-in-clip, .marker-pop')).toBeNull();
    });

    it('the same config preserves draw-in, and reconnect installs the boundary once', async () => {
      const { card } = await drawInCard();
      const token = internals(card)._drawIn!.token;
      card.setConfig({ entity: 'light.lightener', joy: { draw_in: true }, title: 'Renamed' });
      expect((await settle(card)).drawIn?.token).toBe(token);
      card.remove();
      document.body.append(card);
      await card.updateComplete;
      await Promise.resolve();
      await settle(card);
      await applyMembers(card, THREE_LIGHTS, ['light.c']);
      const cancel = vi.spyOn(internals(card), '_stopDrawIn');
      card.dispatchEvent(pointer('pointerdown'));
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(internals(card)._drawIn).toBeNull();
    });

    it.each<[string, (card: LightenerCurveCard) => void]>([
      ['disconnect', (card) => card.remove()],
      [
        'entity switch',
        (card) => card.setConfig({ entity: 'light.other', joy: { draw_in: true } }),
      ],
      [
        'flag disable',
        (card) => card.setConfig({ entity: 'light.lightener', joy: { draw_in: false } }),
      ],
    ])('clears state and the timer on %s without resurrecting the effect', async (_name, act) => {
      const { card } = await drawInCard();
      act(card);
      expect(internals(card)._drawIn).toBeNull();
      expect(internals(card)._drawInTimer).toBeNull();
      vi.advanceTimersByTime(1500);
      expect(internals(card)._drawIn).toBeNull();
    });

    it('a press clears the pending cleanup timer, not only its handle', async () => {
      const { card } = await drawInCard();
      const pending = vi.getTimerCount();
      card.dispatchEvent(pointer('pointerdown'));
      expect(vi.getTimerCount()).toBe(pending - 1);
    });

    it.each<[string, (card: LightenerCurveCard, motion: Set<MotionListener>) => unknown]>([
      ['the timer', (card) => play(card, DRAW_IN_CLEAR_MS)],
      ['a press', (card) => card.dispatchEvent(pointer('pointerdown'))],
      ['reduced motion starting', (_card, motion) => startReducedMotion(motion)],
    ])('once %s ends it, presses, keys and motion changes reach nothing', async (_name, end) => {
      const motion = captureReducedMotion();
      const { card } = await drawInCard();
      await end(card, motion);
      expect(internals(card)._drawIn).toBeNull();
      expect(motion.size).toBe(CARD_MOTION_LISTENERS);
      const stop = vi.spyOn(internals(card), '_stopDrawIn');
      card.dispatchEvent(pointer('pointerdown'));
      card.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Shift', bubbles: true, composed: true })
      );
      expect(stop).not.toHaveBeenCalled();
    });

    it('a press or key press outside the card leaves the draw-in running', async () => {
      const { card } = await drawInCard();
      const token = internals(card)._drawIn!.token;
      document.body.dispatchEvent(pointer('pointerdown'));
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Shift', bubbles: true, composed: true })
      );
      expect(internals(card)._drawIn?.token).toBe(token);
    });

    it('a later membership update that adds nothing ends a running draw-in', async () => {
      const { card } = await drawInCard();
      expect(internals(card)._drawIn).not.toBeNull();
      const graph = await applyMembers(card, LINEAR_LIGHT);
      expect(internals(card)._drawIn).toBeNull();
      expect(graph.drawIn).toBeNull();
    });

    it('a membership update that lands after the card was removed starts no draw-in', async () => {
      const card = await mountCard({ joy: { draw_in: true } }, LINEAR_LIGHT);
      card.remove();
      const stop = vi.spyOn(internals(card), '_stopDrawIn');
      internals(card)._onMembershipApplied(
        new CustomEvent('membership-applied', {
          detail: { entities: TWO_LIGHTS, added_entity_ids: ['light.b'] },
        })
      );
      expect(internals(card)._drawIn).toBeNull();
      expect(internals(card)._drawInTimer).toBeNull();
      // No capture listener was installed, so a press reaches nothing.
      card.dispatchEvent(pointer('pointerdown'));
      expect(stop).toHaveBeenCalledTimes(1);
    });

    it('Animations off ends a removed-light fade at once, and switching back does not replay it', async () => {
      const card = await mountCard({ joy: { draw_in: true } }, TWO_LIGHTS);
      const graph = await applyMembers(card, LINEAR_LIGHT);
      expect(graph.drawOut).not.toBeNull();
      setAnimationsOff(testUser, true);
      await settle(card);
      expect(internals(card)._drawOut).toBeNull();
      expect(internals(card)._drawOutTimer).toBeNull();
      setAnimationsOff(testUser, false);
      await play(card, DRAW_OUT_MS);
      expect(internals(card)._drawOut).toBeNull();
      expect(graph.shadowRoot!.querySelector('.draw-out')).toBeNull();
    });

    it('Animations off ends a draw-in at once', async () => {
      const { card, graph } = await drawInCard();
      expect(graph.drawIn).not.toBeNull();
      setAnimationsOff(testUser, true);
      await settle(card);
      expect(internals(card)._drawIn).toBeNull();
      expect(internals(card)._drawInTimer).toBeNull();
      expect(graph.shadowRoot!.querySelector('.draw-in-clip, .marker-pop')).toBeNull();
    });
  });

  describe('the Animations switch', () => {
    const refreshSpy = (card: LightenerCurveCard) =>
      vi.spyOn(
        card as unknown as { _refreshActivePreview: (force: boolean) => void },
        '_refreshActivePreview'
      );
    const checkpointSpy = (card: LightenerCurveCard) =>
      vi.spyOn(card as unknown as { _checkpointDraft: () => void }, '_checkpointDraft');

    it.each<[string, (card: LightenerCurveCard) => void]>([
      ['Undo', (card) => internals(card)._undo()],
      ['Cancel', (card) => internals(card)._onCancel()],
    ])('lands %s at once, at the same shape the animation ends on', async (_name, act) => {
      const { card } = await rippleCard();
      await choose(card, 'late_starter');
      await play(card, 500);
      setAnimationsOff(testUser, true);
      act(card);
      const graph = await settle(card);
      expect(pointsOf(card)).toEqual(SAVED_LINEAR);
      expect(internals(card)._cancelAnimating).toBe(false);
      expect(internals(card)._morphLine).toBeNull();
      expect(graph.curveFrame).toBeNull();
      expect(card.dirty).toBe(false);
    });

    it.each<[string, (card: LightenerCurveCard) => void]>([
      ['Undo', (card) => internals(card)._undo()],
      ['Cancel', (card) => internals(card)._onCancel()],
    ])('switching off mid-%s lands it once', async (_name, act) => {
      const { card } = await rippleCard();
      await choose(card, 'late_starter');
      await play(card, 500);
      act(card);
      await play(card, 48);
      expect(internals(card)._cancelAnimating).toBe(true);
      const checkpoint = checkpointSpy(card);
      setAnimationsOff(testUser, true);
      await settle(card);
      expect(pointsOf(card)).toEqual(SAVED_LINEAR);
      expect(internals(card)._cancelAnimating).toBe(false);
      expect(internals(card)._morphLine).toBeNull();
      expect(internals(card)._cancelAnimFrame).toBeNull();
      expect(card.dirty).toBe(false);
      expect(checkpoint).toHaveBeenCalledTimes(1);
      await play(card, 1000);
      expect(checkpoint).toHaveBeenCalledTimes(1);
    });

    it('switching off mid-Undo while watching refreshes the lights once', async () => {
      vi.useFakeTimers({
        toFake: [
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'performance',
          'Date',
          'setTimeout',
          'clearTimeout',
        ],
      });
      const { card } = await rippleCard();
      await choose(card, 'late_starter');
      card.renderRoot
        .querySelector('curve-scrubber')!
        .dispatchEvent(new CustomEvent('scrubber-move', { detail: { position: 50 } }));
      internals(card)._onPreviewToggle();
      await play(card, 1000);
      const refresh = refreshSpy(card);
      internals(card)._undo();
      await play(card, 48);
      expect(refresh).not.toHaveBeenCalled();
      setAnimationsOff(testUser, true);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalledWith(true);
      await play(card, 1000);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('lands at the next frame when reduced motion starts mid-Undo', async () => {
      const { card } = await rippleCard();
      await choose(card, 'late_starter');
      await play(card, 500);
      internals(card)._undo();
      await play(card, 48);
      reducedMotion = true;
      await play(card, 16);
      expect(pointsOf(card)).toEqual(SAVED_LINEAR);
      expect(internals(card)._cancelAnimating).toBe(false);
      expect(internals(card)._morphLine).toBeNull();
    });

    it('OS reduced motion starting stops the shimmer and lands Undo at once', async () => {
      const listeners = captureReducedMotion();
      const { card } = await rippleCard();
      await choose(card, 'late_starter');
      await play(card, 500);
      internals(card)._undo();
      await play(card, 48);
      const stopShimmer = vi.spyOn(internals(card)._coach, 'stopShimmer');
      startReducedMotion(listeners);
      expect(stopShimmer).toHaveBeenCalledTimes(1);
      expect(pointsOf(card)).toEqual(SAVED_LINEAR);
      expect(internals(card)._cancelAnimating).toBe(false);
      card.remove();
      expect(listeners.size).toBe(0);
    });

    it('a late reduced-motion notice leaves an example that started still stepping', async () => {
      const listeners = captureReducedMotion();
      const { card } = await rippleCard();
      const heardBefore = new Set(listeners);
      // The setting is already on when the example starts; the card hears of the change after.
      reducedMotion = true;
      const editor = card as unknown as {
        _toggleCanvasHelp(): void;
        _invitation: { curve: unknown; frozen: boolean };
      };
      editor._toggleCanvasHelp();
      expect(editor._invitation.curve).not.toBeNull();
      startReducedMotion(heardBefore);
      expect(editor._invitation.frozen).toBe(false);
    });

    it('OS reduced motion starting leaves an example held by the switch still stepping', async () => {
      const listeners = captureReducedMotion();
      const { card } = await rippleCard();
      setAnimationsOff(testUser, true);
      await card.updateComplete;
      const editor = card as unknown as {
        _toggleCanvasHelp(): void;
        _invitation: { curve: unknown; frozen: boolean };
      };
      editor._toggleCanvasHelp();
      expect(editor._invitation.curve).not.toBeNull();
      // Every listener hears it, including the one the example added when it started.
      startReducedMotion(listeners);
      expect(editor._invitation.frozen).toBe(false);
      card.remove();
    });

    it('a removed card does not land its Undo when switched off', async () => {
      const { card } = await rippleCard();
      await choose(card, 'late_starter');
      await play(card, 500);
      internals(card)._undo();
      await play(card, 48);
      card.remove();
      const before = structuredClone(internals(card)._curves);
      const refresh = refreshSpy(card);
      setAnimationsOff(testUser, true);
      expect(internals(card)._curves).toEqual(before);
      expect(refresh).not.toHaveBeenCalled();
    });

    it('keeps each signed-in user to their own choice', async () => {
      const first = await mountCard({});
      const firstUser = testUser;
      testUser = crypto.randomUUID();
      const second = await mountCard({});
      setAnimationsOff(firstUser, true);
      await first.updateComplete;
      expect(first.motionOff).toBe(true);
      expect(second.motionOff).toBe(false);
      await chooseAnimations(second);
      expect(second.motionOff).toBe(true);
      expect(localStorage.getItem(`lightener:animations:v1:${firstUser}`)).toBe('off');
      expect(localStorage.getItem(`lightener:animations:v1:${testUser}`)).toBe('off');
      await chooseAnimations(first);
      expect(first.motionOff).toBe(false);
      expect(second.motionOff).toBe(true);
      // Turning animations back on removes that user's key; the other user's stays.
      expect(localStorage.getItem(`lightener:animations:v1:${firstUser}`)).toBeNull();
      expect(localStorage.length).toBe(1);
    });

    it('follows the same user switching it in another editor', async () => {
      const first = await mountCard({});
      const second = await mountCard({});
      await chooseAnimations(first);
      expect(first.motionOff).toBe(true);
      expect(second.motionOff).toBe(true);
    });

    it("reads another tab's change when the editor is opened again", async () => {
      const card = await mountCard({});
      await chooseAnimations(card);
      await chooseAnimations(card);
      expect(card.motionOff).toBe(false);
      card.remove();
      // Another tab wrote this while no editor listened here: no storage event arrives.
      localStorage.setItem(`lightener:animations:v1:${testUser}`, 'off');
      document.body.appendChild(card);
      await card.updateComplete;
      expect(card.motionOff).toBe(true);
    });

    it('keeps a choice that storage refused when the editor is opened again', async () => {
      const card = await mountCard({});
      for (const method of ['setItem', 'getItem', 'removeItem'] as const)
        vi.spyOn(Storage.prototype, method).mockImplementation(() => {
          throw new Error('blocked');
        });
      await chooseAnimations(card);
      expect(card.motionOff).toBe(true);
      card.remove();
      document.body.appendChild(card);
      await card.updateComplete;
      expect(card.motionOff).toBe(true);
    });

    it('waits for Home Assistant to name the user before the switch works', async () => {
      const card = document.createElement('lightener-curve-card') as LightenerCurveCard;
      card.setConfig({ entity: 'light.lightener' });
      const hass = makeHass();
      card.hass = { ...hass, user: { is_admin: true } } as unknown as Hass;
      document.body.appendChild(card);
      await card.updateComplete;
      const item = await animationsItem(card);
      expect(item.disabled).toBe(true);
      item.click();
      expect(card.motionOff).toBe(false);
      expect(localStorage.length).toBe(0);
      card.hass = hass;
      await card.updateComplete;
      expect(item.disabled).toBe(false);
      item.click();
      expect(card.motionOff).toBe(true);
      expect(localStorage.getItem(`lightener:animations:v1:${testUser}`)).toBe('off');
    });

    it('waits again when Home Assistant stops naming the user', async () => {
      const card = await mountCard({});
      const item = await animationsItem(card);
      expect(item.disabled).toBe(false);
      card.hass = { ...makeHass(), user: { is_admin: true } } as unknown as Hass;
      await card.updateComplete;
      expect(item.disabled).toBe(true);
      item.click();
      expect(card.motionOff).toBe(false);
      expect(localStorage.length).toBe(0);
    });

    it("shows a user's saved choice as soon as Home Assistant names them", async () => {
      localStorage.setItem(`lightener:animations:v1:${testUser}`, 'off');
      const card = document.createElement('lightener-curve-card') as LightenerCurveCard;
      card.setConfig({ entity: 'light.lightener' });
      const hass = makeHass();
      card.hass = { ...hass, user: { is_admin: true } } as unknown as Hass;
      document.body.appendChild(card);
      await card.updateComplete;
      expect(card.motionOff).toBe(false);
      card.hass = hass;
      expect(card.motionOff).toBe(true);
    });

    it('stops a running ripple when switched off', async () => {
      const { card } = await rippleCard();
      await choose(card, 'late_starter');
      setAnimationsOff(testUser, true);
      const graph = await settle(card);
      expect(internals(card)._cancelRippleLoop).toBeNull();
      expect(graph.curveFrame).toBeNull();
      expect(pointsOf(card)).toEqual(LATE);
      expect(graph.motionOff).toBe(true);
    });

    it('switching off stops the Watch flicker; switching on lets it move again', async () => {
      const card = await mountCard({});
      const legend = card.renderRoot.querySelector('curve-legend')!;
      expect(legend.watchMotion).toBe(true);
      await chooseAnimations(card);
      expect(legend.watchMotion).toBe(false);
      await chooseAnimations(card);
      expect(legend.watchMotion).toBe(true);
    });

    it('switching back on leaves a moment a joy key turned off still', async () => {
      const card = await mountCard({ joy: { watch: false } });
      const legend = card.renderRoot.querySelector('curve-legend')!;
      expect(legend.watchMotion).toBe(false);
      await chooseAnimations(card);
      expect(legend.watchMotion).toBe(false);
      await chooseAnimations(card);
      expect(card.motionOff).toBe(false);
      expect(legend.watchMotion).toBe(false);
    });

    it("takes the new user's choice when the signed-in user changes", async () => {
      const card = await mountCard({});
      const firstUser = testUser;
      await chooseAnimations(card);
      expect(card.motionOff).toBe(true);
      testUser = crypto.randomUUID();
      card.hass = makeHass();
      await card.updateComplete;
      expect(card.motionOff).toBe(false);
      const item = await animationsItem(card);
      expect(item.disabled).toBe(false);
      await chooseAnimations(card);
      expect(localStorage.getItem(`lightener:animations:v1:${testUser}`)).toBe('off');
      expect(localStorage.getItem(`lightener:animations:v1:${firstUser}`)).toBe('off');
      await chooseAnimations(card);
      expect(localStorage.getItem(`lightener:animations:v1:${testUser}`)).toBeNull();
      expect(localStorage.getItem(`lightener:animations:v1:${firstUser}`)).toBe('off');
    });

    it('applies a shape at once while off', async () => {
      const { card } = await rippleCard();
      setAnimationsOff(testUser, true);
      const graph = await choose(card, 'late_starter');
      expect(graph.curveFrame).toBeNull();
      expect(pointsOf(card)).toEqual(LATE);
    });
  });
});
