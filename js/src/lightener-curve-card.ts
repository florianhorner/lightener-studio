import { LitElement, html, css, nothing, render as renderInto } from 'lit';
import { property, state } from 'lit/decorators.js';
import type { CurveGraph } from './components/curve-graph.js';
import type { GraphInteraction } from './utils/types.js';
import {
  FirstUseInvitation,
  INVITATION_ORIENTATION_MS,
  hasDefaultShapes,
  hasInvitationProgress,
  recordInvitationProgress,
} from './utils/first-use-invitation.js';
import {
  LightCurve,
  Hass,
  type ControlPoint,
  type CurveFrame,
  type CurvePiece,
  type DrawIn,
  type DrawOut,
  type LightLevelIntent,
  type LightLevelInput,
  type ScrubberMove,
} from './utils/types.js';
import {
  CARD_CONFIG_TYPE,
  CARD_TYPE,
  type CustomCardsHost,
  getLightenerEntitySuggestion,
  LIGHTENER_PLATFORM,
  lightenerEntityIds,
  registerCardMetadata,
} from './utils/card-registration.js';
import { safeDefine } from './utils/safe-define.js';
import { EntityPickerLoader } from './utils/entity-picker-loader.js';
import { curvesToWsPayload, wsPayloadToCurves, cloneCurves, curvesEqual } from './utils/data.js';
import {
  adoptSavedShapes,
  compareSavedShapes,
  editedCurves,
  guardedSnapshot,
  intendedEntities,
  savedEntitiesEqual,
  sameShape,
  validEntities,
  type SavedEntities,
  type SavedSnapshot,
  type SaveReview,
} from './utils/save-conflict.js';
import './components/save-conflict-review.js';
import {
  editorDrafts,
  projectGeometry,
  geometryEqual,
  type Principal,
  type Scope,
  type Claim,
  type ResumeTicket,
  type DraftPayload,
  type Geometry,
  type Summary,
  randomId,
} from './utils/editor-draft.js';
import { bottomPadTrimFor, sampleCurveAt, TICK_DESCENT_EM } from './utils/graph-math.js';
import { canSelectCurve, interpolateControlPoints, toggleSelection } from './utils/card-logic.js';
import {
  addPointEdit,
  applyPresetToCurves,
  movePointOnCurves,
  pushEditUndo,
  removePointEdit,
  setLightLevel,
} from './utils/edit-operations.js';
import { easeOutCubic, CURVE_COLORS } from './utils/graph-math.js';
import { PreviewController } from './utils/preview-controller.js';
import { CoachController } from './utils/coach-controller.js';
import {
  blendPieces,
  drawnShape,
  drawInClearMs,
  DRAW_OUT_MS,
  FIRST_USE_TIMING,
  JOY_DEFAULTS,
  type JoyFlags,
  animationsOff,
  momentPlays,
  motionSuppressed,
  onAnimationsChange,
  onReducedMotionStart,
  resolveJoyFlags,
  setAnimationsOff,
  rippleDurationMs,
  rippleFrame,
  rippleKnots,
  type RippleShape,
  rippleSpan,
  startFrameLoop,
  WATCH_SNACKBAR_MS,
} from './utils/motion.js';
import { CURVE_PRESETS, presetPolylinePoints, type PresetDef } from './utils/presets.js';
import { SUGGESTION_ROOM, firstLightIds, suggestShapes } from './utils/shape-suggestion.js';
import { UI } from './utils/strings.js';
import {
  curveCardStyles,
  DEFAULT_CURVE_GRAPH_MAX_HEIGHT_PX,
  TWO_LANE_MIN_WIDTH,
} from './styles/curve-card-styles.js';
import { editorCommandStyles } from './styles/editor-command-styles.js';
import {
  hasDismissedWatchHint,
  recordWatchHintDismissed,
  renderPreviewToggle,
  renderWatchHint,
} from './components/preview-toggle.js';
import { renderEntityPickerField } from './components/entity-picker-field.js';
import {
  INITIAL_SAVE_STATE,
  type SaveState,
  errorMessage as saveErrorMessage,
  isSaved,
  isSaving,
  reduce as reduceSave,
} from './utils/save-lifecycle.js';
import { SaveConfirmGuard } from './utils/save-confirm-guard.js';
import {
  INITIAL_LOAD_STATE,
  type LoadState,
  beginLoad,
  clearForEntity,
  clearLoadedFlag,
  finishLoad,
  needsLoad,
  queueReload,
  resolveError,
  resolveSuccess,
  retryLoad,
  takePendingDirtyReload,
} from './utils/load-lifecycle.js';
import './components/curve-graph.js';
import './components/curve-scrubber.js';
import { OPEN_LIST_LIMIT } from './components/curve-legend.js';
import './components/curve-footer.js';
import type { CurveFooter } from './components/curve-footer.js';
import './components/light-membership-dialog.js';

// Only notices created in this module may carry reviewed display copy through a catch.
class LocalNotice extends Error {}

type WriteReviewStamp = { principal: Principal; entry: string; generation: number };
type SavedReadOperation = { context: number; generation: number };

const CARD_VERSION = '2.18.1';
const CANCEL_ANIM_DURATION_MS = 300;
const toolbarOwners = new WeakMap<HTMLElement, LightenerCurveCard>();

/** One continuous edit owns the Undo snapshot and deferred-load boundary. */
type EditGesture = { undoPushed: boolean } & (
  | { kind: 'point' }
  | {
      kind: 'light';
      entityId: string;
      groupId: string;
      position: number;
      roomValue: number;
      startingPoints: ControlPoint[];
      startingTarget: number;
      dirtyVersion: number;
      undoStack: LightCurve[][];
    }
);

/**
 * joy `ripple`: a light's shape change being drawn. `committed` is the points
 * array the change committed (the data already holds the new shape); `shown`
 * is the shape on screen.
 */
type Ripple = { entityId: string; committed: readonly ControlPoint[]; shown: RippleShape };

/** An undo or cancel that cut a ripple short: that light's line goes `t` of the way from → to. */
type MorphLine = {
  entityId: string;
  from: readonly CurvePiece[];
  to: readonly CurvePiece[];
  t: number;
};
const MEMBERSHIP_STATUS_DURATION_MS = 2000;

function registerGraphHeightCustomProperty(): void {
  const cssRegistry = globalThis.CSS as
    | {
        registerProperty?: (definition: {
          name: string;
          syntax: string;
          inherits: boolean;
          initialValue: string;
        }) => void;
      }
    | undefined;
  if (!cssRegistry?.registerProperty) return;
  try {
    cssRegistry.registerProperty({
      name: '--curve-graph-max-height',
      syntax: '<length-percentage>',
      inherits: true,
      initialValue: `${DEFAULT_CURVE_GRAPH_MAX_HEIGHT_PX}px`,
    });
  } catch {
    // Already registered by another card bundle instance.
  }
}

if (typeof window !== 'undefined') {
  registerGraphHeightCustomProperty();
  (
    window as typeof window & { __LIGHTENER_CURVE_CARD_VERSION__?: string }
  ).__LIGHTENER_CURVE_CARD_VERSION__ = CARD_VERSION;
  // HA 2026.6 card-picker metadata + entity suggestion. First-wins: a second
  // bundle execution (extra-module URL + leftover manual resource) leaves the
  // live entry untouched.
  registerCardMetadata(window as typeof window & CustomCardsHost, {
    type: CARD_TYPE,
    name: 'Lightener Studio',
    description: 'Shape how each light responds to group brightness.',
    documentationURL: 'https://github.com/florianhorner/lightener-studio#readme',
    // Render a live preview in the picker tile (stub config → mock curves).
    preview: true,
    getEntitySuggestion: getLightenerEntitySuggestion,
  });
}

const WARNING_ICON = html`<svg
  class="status-icon"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path
    d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
  ></path>
  <line x1="12" y1="9" x2="12" y2="13"></line>
  <line x1="12" y1="17" x2="12.01" y2="17"></line>
</svg>`;

const CHECK_ICON = html`<svg
  class="exit-icon"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2.4"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d="M5 12.5l4.5 4.5L19 7.5"></path>
</svg>`;

const PENCIL_ICON = html`<svg
  class="exit-icon"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d="M12 20h9"></path>
  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
</svg>`;

/** Home Assistant's Material Design Icons (mdi) paths for the ⋮ menu, as its own menus show them. */
const MENU_ICON_PATHS = {
  help: 'M11,18H13V16H11V18M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,6A4,4 0 0,0 8,10H10A2,2 0 0,1 12,8A2,2 0 0,1 14,10C14,12 11,11.75 11,15H13C13,12.75 16,12.5 16,10A4,4 0 0,0 12,6Z', // mdi:help-circle-outline
  animations:
    'M4,2A2,2 0 0,0 2,4V14H4V4H14V2H4M8,6A2,2 0 0,0 6,8V18H8V8H18V6H8M20,12V20H12V12H20M20,10H12A2,2 0 0,0 10,12V20A2,2 0 0,0 12,22H20A2,2 0 0,0 22,20V12A2,2 0 0,0 20,10M14,13V19L18,16L14,13Z', // mdi:animation-play-outline
  suggest:
    'M7.5,5.6L5,7L6.4,4.5L5,2L7.5,3.4L10,2L8.6,4.5L10,7L7.5,5.6M19.5,15.4L22,14L20.6,16.5L22,19L19.5,17.6L17,19L18.4,16.5L17,14L19.5,15.4M22,2L20.6,4.5L22,7L19.5,5.6L17,7L18.4,4.5L17,2L19.5,3.4L22,2M13.34,12.78L15.78,10.34L13.66,8.22L11.22,10.66L13.34,12.78M14.37,7.29L16.71,9.63C17.1,10 17.1,10.65 16.71,11.04L5.04,22.71C4.65,23.1 4,23.1 3.63,22.71L1.29,20.37C0.9,20 0.9,19.35 1.29,18.96L12.96,7.29C13.35,6.9 14,6.9 14.37,7.29Z', // mdi:auto-fix
  // mdi:lightbulb-group-outline, not a pencil: the Edit button already uses one.
  editLights:
    'M7 19A2.93 2.93 0 0 0 7.17 20H6A1 1 0 0 1 5 19V18H7M10 19A1 1 0 0 0 11 20H13A1 1 0 0 0 14 19V18H10M4 16A1 1 0 0 0 5 17H7V14.88A6.92 6.92 0 0 1 5 10A6.79 6.79 0 0 1 5.68 7A4 4 0 0 0 4 14.45M17 19A2.93 2.93 0 0 1 16.83 20H18A1 1 0 0 0 19 19V18H17M17 10A5 5 0 0 1 15 14V16A1 1 0 0 1 14 17H10A1 1 0 0 1 9 16V14A5 5 0 1 1 17 10M15 10A3 3 0 1 0 11 12.82V15H13V12.82A3 3 0 0 0 15 10M18.32 7A6.79 6.79 0 0 1 19 10A6.92 6.92 0 0 1 17 14.88V17H19A1 1 0 0 0 20 16V14.45A4 4 0 0 0 18.32 7Z',
  newGroup: 'M19,13H13V19H11V13H5V11H11V5H13V11H19V13Z', // mdi:plus
  deleteGroup: 'M19,4H15.5L14.5,3H9.5L8.5,4H5V6H19M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19Z', // mdi:delete
} as const;

function menuIcon(path: string) {
  return html`<svg class="more-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d=${path}></path>
  </svg>`;
}

function createMockCurves(): LightCurve[] {
  return [
    {
      entityId: 'light.ceiling_light',
      friendlyName: 'Ceiling Light',
      controlPoints: [
        { lightener: 0, target: 0 },
        { lightener: 20, target: 0 },
        { lightener: 60, target: 80 },
        { lightener: 100, target: 100 },
      ],
      color: CURVE_COLORS[0],
    },
    {
      entityId: 'light.sofa_lamp',
      friendlyName: 'Sofa Lamp',
      controlPoints: [
        { lightener: 0, target: 0 },
        { lightener: 10, target: 50 },
        { lightener: 40, target: 100 },
        { lightener: 70, target: 100 },
        { lightener: 100, target: 60 },
      ],
      color: CURVE_COLORS[1],
    },
    {
      entityId: 'light.led_strip',
      friendlyName: 'LED Strip',
      controlPoints: [
        { lightener: 0, target: 0 },
        { lightener: 1, target: 1 },
        { lightener: 100, target: 100 },
      ],
      color: CURVE_COLORS[2],
    },
  ];
}

// --- Visual card editor for the HA dashboard UI ---

const LIGHT_DOMAINS = ['light'];

/** Skips the style invalidation when a measured value has not moved. */
function setStyleIfChanged(el: HTMLElement, name: string, value: string): void {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}

function configuredGroupName(hass: Hass | null, entityId?: string): string | undefined {
  if (!entityId) return undefined;
  return hass?.states?.[entityId]?.attributes.friendly_name?.trim() || entityId;
}

export class LightenerCurveCardEditor extends LitElement {
  @state() private _config: Record<string, unknown> = {};
  @state() private _hass: Hass | null = null;
  private _picker = new EntityPickerLoader(
    () => this.isConnected,
    () => this.requestUpdate()
  );

  static styles = css`
    :host {
      display: block;
      --accent: var(--primary-color, #2563eb);
    }
    .form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    label {
      font-size: 12px;
      font-weight: 600;
      color: var(--secondary-text-color, #616161);
    }
    input {
      padding: 8px 12px;
      border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
      border-radius: 8px;
      background: var(--card-background-color, #fff);
      color: var(--primary-text-color, #212121);
      font-size: 14px;
      font-family: inherit;
    }
    input:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .hint {
      font-size: 11px;
      color: var(--secondary-text-color, #616161);
      opacity: 0.7;
    }
  `;

  connectedCallback(): void {
    super.connectedCallback();
    this._picker.ensureLoaded();
  }

  setConfig(config: Record<string, unknown>): void {
    this._config = config;
    this._picker.ensureLoaded();
  }

  set hass(hass: Hass) {
    this._hass = hass;
    this._picker.ensureLoaded();
  }

  private _fireConfigChanged(): void {
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: this._config },
        bubbles: true,
        composed: true,
      })
    );
  }

  /**
   * Commit one editor field. An emptied field removes its key rather than
   * leaving `key: undefined` behind, so the config Lovelace receives has no
   * phantom entries.
   */
  private _commitConfigKey(key: 'entity' | 'title', value: string): void {
    const rest = Object.fromEntries(Object.entries(this._config).filter(([name]) => name !== key));
    this._config = value ? { ...rest, [key]: value } : rest;
    this._fireConfigChanged();
  }

  private _onEntityChange(e: CustomEvent): void {
    this._commitConfigKey('entity', e.detail?.value ?? '');
  }

  private _onTitleChange(e: Event): void {
    this._commitConfigKey('title', (e.target as HTMLInputElement).value);
  }

  private _onFallbackEntityInput(e: Event): void {
    this._commitConfigKey('entity', (e.target as HTMLInputElement).value.trim());
  }

  render() {
    const currentEntity = (this._config.entity as string) ?? '';
    const currentTitle = (this._config.title as string) ?? '';
    // Only lightener-platform lights are valid targets — a normal light loads no
    // curves and errors. Narrow the picker to them. An empty list (registry not
    // hydrated yet, or no Lightener configured) falls back to all lights rather
    // than an empty picker; allow-custom-entity still permits manual entry.
    const lightenerIds = this._hass ? lightenerEntityIds(this._hass) : [];

    return html`
      <div class="form">
        <div class="field">
          <label>Entity</label>
          ${renderEntityPickerField({
            ready: this._picker.ready,
            hass: this._hass,
            value: currentEntity,
            includeDomains: LIGHT_DOMAINS,
            includeEntities: lightenerIds.length ? lightenerIds : undefined,
            placeholder: 'light.your_lightener_group',
            // Editor commits on blur/Enter, not per keystroke, so typing a
            // partial entity id doesn't rewrite the Lovelace config repeatedly.
            fallbackEvent: 'change',
            onValueChanged: this._onEntityChange,
            onFallbackInput: this._onFallbackEntityInput,
          })}
          ${this._picker.ready
            ? html`<span class="hint"
                >Only Lightener groups are listed — pick one to shape its lights.</span
              >`
            : html`<span class="hint">
                Entity picker unavailable — enter the group entity ID manually (must start with
                <code>light.</code>).
              </span>`}
        </div>
        <div class="field">
          <label>Title (optional)</label>
          <input
            type="text"
            .value=${currentTitle}
            placeholder=${configuredGroupName(this._hass, currentEntity) ?? UI.card.defaultTitle}
            @input=${this._onTitleChange}
          />
        </div>
      </div>
    `;
  }
}

safeDefine('lightener-curve-card-editor', LightenerCurveCardEditor);

export class LightenerCurveCard extends LitElement {
  /**
   * Local experiment entry point; never inferred from dashboard YAML. Without it,
   * Show me how runs the example on the editable graph in the sidebar and on dashboards.
   */
  @property({ attribute: false }) experimentalFirstUse = false;
  /**
   * Sidebar only: the first open of an untouched group shows suggested shapes
   * for this user. Set by the panel; never read from card YAML.
   */
  @property({ attribute: false }) suggestOnFirstOpen = false;
  /** Offers New group in ⋮. The sidebar panel enables it for administrators. */
  @property({ attribute: false }) canCreateGroup = false;
  /** Why Show me how did not start; display only, the draft stays as it is. */
  @state() private _canvasHelpNotice: string | null = null;
  private _canvasHelpNoticeTimer: ReturnType<typeof setTimeout> | null = null;
  private _invitation = new FirstUseInvitation(
    () => {
      // Completion restores selection without persisting a tutorial-only choice.
      if (this._invitation.curve && this._invitation.phase === 'complete') {
        this._restoreInvitationSelection();
      }
      this._invitationFrame = true;
      this.requestUpdate();
    },
    () => motionSuppressed(this.motionOff)
  );
  /** The pending update only redraws a tutorial frame; layout is unchanged. */
  private _invitationFrame = false;
  /** Show me how started in View; Done or dismiss returns a clean editor there. */
  private _invitationFromView = false;
  private _invitationSelection: string | null | undefined;
  private _invitationAutoAllowed = false;
  private _invitationVisible = false;
  private _invitationGraph: Element | null = null;
  private _invitationObserver: IntersectionObserver | null = null;
  private _invitationStartTimer: ReturnType<typeof setTimeout> | null = null;
  private _invitationMotionUnsubscribe: (() => void) | null = null;
  private _invitationInput = 'mouse';
  private _invitationHintTimer: ReturnType<typeof setTimeout> | null = null;
  @state() private _invitationEditHint: string | null = null;
  @state() private _invitationTogether = false;
  /**
   * The offered suggestion: a drawing only. `source` is the `_curves` array it
   * was built from, so it stops counting as soon as the shapes are replaced.
   */
  @state() private _suggestion: { source: LightCurve[]; curves: LightCurve[] } | null = null;
  /**
   * A suggestion showed by itself in this visit and was not answered, adopted or
   * withdrawn. Lets it return after a reload or reconnect of the same card.
   */
  private _suggestionOffer = false;
  /**
   * The saved confirmation that follows Save these shapes is on screen. It ends
   * with the next edit and points at no chip, unlike the first-run tip, whose
   * phases keep cycling.
   */
  private _savedSuggestionTip = false;
  /**
   * Height of the controls under the graph, measured when a suggestion is
   * adopted; their least height until the editor is back in View.
   */
  @state() private _dockHold: number | null = null;
  @state() private _curves: LightCurve[] = [];
  @state() private _originalCurves: LightCurve[] = [];
  @state() private _config: Record<string, unknown> = {};
  @state() private _selectedCurveId: string | null = null;
  /** The user asked to edit; with unsaved work or a save in flight this makes Edit mode. */
  @state() private _editRequested = false;
  /** A bar or point drag that entered Edit keeps the View layout until the pointer lifts. */
  @state() private _editLayoutHeld = false;
  /**
   * Counts edit requests so a confirmed save returns to View only when no entry
   * gesture (such as a light-row tap, which saving does not block) arrived meanwhile.
   */
  private _editRequests = 0;
  private _sessionStateInitialized = false;
  @state() private _saveState: SaveState = INITIAL_SAVE_STATE;
  // Curve-load state machine. Held as one @state() object reassigned via the
  // pure helpers in utils/load-lifecycle.ts — never mutated in place — so Lit
  // re-renders on every transition (same pattern as _saveState above).
  @property({ attribute: false }) draftSurface: 'sidebar' | 'dashboard' = 'dashboard';
  private _draftPrincipal: Principal | null = null;
  private _identityAvailable = false;
  private _draftOwner = randomId();
  private _draftClaim: Claim | null = null;
  private _claimedScope: Scope | null = null;
  private _resumeTicket: ResumeTicket | null = null;
  private _draftUnsubscribe: (() => void) | null = null;
  private _knownEntryId: string | null = null;
  private _suppressDraftCapture = false;
  private _writeReview:
    | { kind: 'live' | 'required' }
    | {
        kind: 'accepted';
        stamp: WriteReviewStamp;
      } = { kind: 'live' };
  @state() private _draftLost = false;
  @state() private _savedRead: SavedReadOperation | null = null;
  @state() private _draftNotice: string | null = null;
  @state() private _resumeUnverified = false;
  private _authInvalidated = false;
  private _resumePayload: DraftPayload | null = null;
  private _verifyAfterDiscard = false;
  private _pendingRecoveryClaim: { scope: Scope; claim: Claim } | null = null;
  private _draftSubscriptionKey = '';
  private _pendingDraftWrite: { principal: Principal; entry: string; id: string } | null = null;
  private _captureWriteReview(scope: Scope | null): WriteReviewStamp | null {
    return scope
      ? {
          principal: { origin: scope.origin, userId: scope.userId, authEpoch: scope.authEpoch },
          entry: scope.configEntryId,
          generation: editorDrafts.writeGeneration(scope, scope.configEntryId),
        }
      : null;
  }
  private _writeReviewCurrent(review: WriteReviewStamp | null): boolean {
    if (!review) return !this._draftScope();
    const scope = this._draftScope();
    return (
      !!scope &&
      scope.origin === review.principal.origin &&
      scope.userId === review.principal.userId &&
      scope.authEpoch === review.principal.authEpoch &&
      scope.configEntryId === review.entry &&
      editorDrafts.isCurrent(review.principal) &&
      editorDrafts.writeGeneration(review.principal, review.entry) === review.generation
    );
  }
  private _retainedReview: {
    scope: Scope;
    claim: Claim;
    payload: DraftPayload;
    localCopy: boolean;
  } | null = null;

  private _identityUnavailableRuntimeEntries = new Set<string>();
  private _contextGeneration = 0;
  private _loadGeneration = 0;
  private _recoveryGeneration = 0;
  @state() private _baseline: SavedSnapshot | null = null;
  private _rawBaseline: SavedEntities | null = null;
  private _membershipBaseline: SavedEntities | null = null;
  private _submittedIntent: SavedEntities | null = null;
  @state() private _saveIssue: string | null = null;
  @state() private _saveReview: (SaveReview & { writeReview: WriteReviewStamp | null }) | null =
    null;

  @state() private _load: LoadState = INITIAL_LOAD_STATE;
  @state() private _manageError: string | null = null;
  @state() private _managingLights = false;
  @state() private _groupDeleted = false;

  private get _saving(): boolean {
    return isSaving(this._saveState);
  }
  private get _saveSuccess(): boolean {
    return isSaved(this._saveState);
  }
  private get _saveError(): string | null {
    return saveErrorMessage(this._saveState);
  }

  private _dispatchSave(action: Parameters<typeof reduceSave>[1]): void {
    const leftConfirming = this._saveState.phase === 'confirming';
    this._saveState = reduceSave(this._saveState, action);
    if (action.type === 'save-start' && this._saveState.phase === 'saving') {
      this._clearMembershipStatus();
    }
    if (this._saveState.phase !== 'confirming' && this._saveState.phase !== 'saving') {
      // Leaving (or already out of) the confirming phase: the guard clears its
      // confirm timer and, when we just left, settles any pending saveCurves()
      // awaiter — 'error' (including the confirm-timeout) reports failure,
      // anything else (saved / idle) reports a confirmed success.
      this._saveGuard.onLeaveConfirming(this._saveState.phase, leftConfirming);
    }
  }
  @state() private _scrubberPosition: number | null = null;
  @state() private _cancelAnimating = false;
  /** Lands a running Undo or Cancel on its final frame at once; null when none runs. */
  private _finishCurveAnimation: (() => void) | null = null;
  /** Per-moment motion preferences; defaults respect operating-system reduced motion. */
  @state() private _joy: JoyFlags = JOY_DEFAULTS;
  /** This user's Animations switch is off. Reflected for the paired CSS rules. */
  @property({ type: Boolean, reflect: true, attribute: 'motion-off' }) motionOff = false;
  /** The Home Assistant user whose Animations choice this editor shows; the switch waits for it. */
  @state() private _animationsUserId: string | null = null;
  private _unsubscribeAnimations: (() => void) | null = null;
  /** Newly added lights; their curves are already committed by the membership transaction. */
  @state() private _drawIn: DrawIn | null = null;
  private _drawInToken = 0;
  private _drawInTimer: ReturnType<typeof setTimeout> | null = null;
  private _drawInWaitingForVisible = false;
  private _unsubscribeDrawInMotion: (() => void) | null = null;
  private _boundStopDrawIn = (event?: Event): void => {
    // A pointerdown can begin a touch scroll while this graph is still offscreen.
    // Let the pending reveal wait for visibility; a completed click still ends it.
    if (event?.type === 'pointerdown' && this._drawInWaitingForVisible) return;
    this._stopDrawIn();
  };
  /** Lights just removed; the graph fades their last lines out. Display only. */
  @state() private _drawOut: DrawOut | null = null;
  private _drawOutToken = 0;
  private _drawOutTimer: ReturnType<typeof setTimeout> | null = null;
  /** The running ripple; display only, it ends as soon as that light's points are replaced. */
  @state() private _ripple: Ripple | null = null;
  private _cancelRippleLoop: (() => void) | null = null;
  @state() private _morphLine: MorphLine | null = null;

  @state() private _hass: Hass | null = null;
  private _undoStack: LightCurve[][] = [];
  private _editGesture: EditGesture | null = null;

  private get _dragActive(): boolean {
    return this._editGesture !== null;
  }

  private get _lightGesture(): Extract<EditGesture, { kind: 'light' }> | null {
    return this._editGesture?.kind === 'light' ? this._editGesture : null;
  }
  @state() private _narrowLayout = false;
  /** Internal presentation mount. The panel retains ownership of its group picker. */
  @property({ attribute: false }) toolbarHost: HTMLElement | null = null;
  private _activeToolbarHost: HTMLElement | null = null;
  private _pendingCommandFocus: string | null = null;
  private _commandFocusVersion = 0;
  private _onToolbarInteraction = (event: Event): void => {
    if (event.isTrusted) this._coach.interrupt();
  };
  private _layoutObserver: ResizeObserver | null = null;
  private _layoutNodes: Element[] = [];
  private _pendingNarrowLayout: boolean | null = null;
  /** The card is wide enough for the lights to sit beside the graph. */
  @state() private _besideLights = false;
  private _pendingBesideLights: boolean | null = null;

  private _boundKeyHandler: ((e: KeyboardEvent) => void) | null = null;
  private _boundBeforeUnload: ((e: BeforeUnloadEvent) => void) | null = null;
  private _boundLayoutSync: (() => void) | null = null;
  private _layoutFrame: number | null = null;
  // Bounds receipt waiting (8s), owns success display (2s) and settles callers.
  // Only validated receipt content confirms saving; reads never confirm a request.
  private _saveGuard = new SaveConfirmGuard({
    dispatchSave: (action) => this._dispatchSave(action),
    getSavePhase: () => this._saveState.phase,
  });
  private _cancelAnimFrame: number | null = null;
  private _curveAnimationGeneration = 0;
  @state() private _previewActive = false;
  /** Bumped after each finished change while watching, so changed lights flicker. */
  @state() private _watchAck = 0;
  @state() private _watchHintDismissed = hasDismissedWatchHint();
  private _watchHintTimer: ReturnType<typeof setTimeout> | null = null;
  /** Pointer hover over a light row. Presentation only, never an edit target. */
  @state() private _hoveredCurveId: string | null = null;
  @state() private _presetGraphTrial: PresetDef | null = null;
  private _pendingPresetGraphTrial: PresetDef | null = null;
  private _hoveredPresetGraphTrial: PresetDef | null = null;
  private _focusedPresetGraphTrial: PresetDef | null = null;
  @state() private _membershipOpen = false;
  /** The ⋮ menu in the header. */
  @state() private _moreOpen = false;
  @state() private _membershipStatus: string | null = null;
  private _membershipStatusTimer: number | null = null;
  private _coach = new CoachController({
    isReady: () => this._load.loaded && this._selectedCurve !== undefined,
    setTrial: (preset) => this._setPresetGraphTrial(preset),
    clearTrial: () => this._clearPresetGraphTrial(),
    requestUpdate: () => this.requestUpdate(),
    motionSuppressed: () => motionSuppressed(this.motionOff),
  });
  private _lastPresetPointerType: string | null = null;
  private _previewController = new PreviewController({
    getHass: () => (this._authInvalidated ? null : this._hass),
    canDispatch: () =>
      this.isConnected && this._isAdmin && !this._runtimeBlocked && !this._authInvalidated,
    restoreBlocked: (entry, principal) => {
      const identity = this._draftPrincipal;
      return (
        !identity ||
        `${identity.origin}/${identity.userId}` !== principal ||
        !editorDrafts.isCurrent(identity) ||
        this._identityUnavailableRuntimeEntries.has(entry) ||
        editorDrafts.isRuntimeBlocked(identity, entry)
      );
    },
    restorationChanged: () => this.requestUpdate(),
    getCurves: () => this._curves,
    getScrubberPosition: () => this._effectiveScrubberPosition,
    setScrubberPosition: (position) => {
      this._scrubberPosition = position;
    },
    getStorageEntityId: () => this._storageEntityId,
    getConfigEntryId: () => this._knownEntryId ?? this._baseline?.config_entry_id,
    persistScrubberPosition: (entityId, position) => {
      this._writeStoredState(entityId, { scrubberPosition: position });
    },
    setPreviewActive: (active) => {
      this._previewActive = active;
    },
  });
  private _lastEmittedDirtyState = false;
  private _dirtyVersion = 0;
  private _cleanVersion = 0;

  get _lastPreviewTime(): number {
    return this._previewController.lastPreviewTime;
  }

  set _lastPreviewTime(value: number) {
    this._previewController.lastPreviewTime = value;
  }

  private get _embedded(): boolean {
    return this._config.embedded === true;
  }

  static styles = css`
    ${curveCardStyles}${editorCommandStyles}
    .navigation-drafts {
      flex: 1 1 100%;
      min-width: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      overflow-wrap: anywhere;
    }
    .navigation-drafts > span {
      flex: 1 1 100%;
      min-width: 0;
    }
  `;

  private get _hostedToolbar(): boolean {
    return !!this.toolbarHost?.isConnected;
  }

  private _clearToolbarHost(): void {
    this._setMoreOpen(false);
    const host = this._activeToolbarHost;
    if (host) {
      host.removeEventListener('pointerdown', this._onInvitationControl, true);
      host.removeEventListener('keydown', this._onInvitationControl, true);
      host.removeEventListener('pointerdown', this._boundStopDrawIn, true);
      host.removeEventListener('keydown', this._boundStopDrawIn, true);
      host.removeEventListener('click', this._boundStopDrawIn, true);
      host.removeEventListener('pointerdown', this._onToolbarInteraction, true);
      host.removeEventListener('keydown', this._onToolbarInteraction, true);
      host.removeEventListener('focusin', this._onToolbarInteraction, true);
    }
    if (host && toolbarOwners.get(host) === this) {
      renderInto(nothing, host);
      host.hidden = true;
      toolbarOwners.delete(host);
    }
    this._activeToolbarHost = null;
  }

  private _syncToolbarHost(): void {
    const host = this.isConnected && this._hostedToolbar ? this.toolbarHost : null;
    if (this._activeToolbarHost !== host) this._clearToolbarHost();
    if (!host) return;
    const previousOwner = toolbarOwners.get(host);
    if (previousOwner && previousOwner !== this) {
      previousOwner.toolbarHost = null;
      previousOwner._clearToolbarHost();
    }
    if (this._activeToolbarHost !== host) {
      host.addEventListener('pointerdown', this._onInvitationControl, true);
      host.addEventListener('keydown', this._onInvitationControl, true);
      host.addEventListener('pointerdown', this._boundStopDrawIn, true);
      host.addEventListener('keydown', this._boundStopDrawIn, true);
      host.addEventListener('click', this._boundStopDrawIn, true);
      host.addEventListener('pointerdown', this._onToolbarInteraction, true);
      host.addEventListener('keydown', this._onToolbarInteraction, true);
      host.addEventListener('focusin', this._onToolbarInteraction, true);
    }
    toolbarOwners.set(host, this);
    this._activeToolbarHost = host;
    host.hidden = false;
    renderInto(
      html`<style>
          ${editorCommandStyles.cssText}</style
        >${this._renderToolbar()}`,
      host,
      { host: this }
    );
  }

  // --- HA card interface ---

  static getConfigElement(): HTMLElement {
    return document.createElement('lightener-curve-card-editor');
  }

  static getStubConfig(): Record<string, unknown> {
    return { type: CARD_CONFIG_TYPE };
  }

  setConfig(config: Record<string, unknown>): void {
    const entityChanged = config.entity !== this._config.entity;
    if (entityChanged) {
      this._previewController.disconnect();
      this._managingLights = false;
      this._leaveDraftContext();
      this._knownEntryId = null;
      this._draftOwner = randomId();
      this._draftLost = false;
      this._savedRead = null;
      this._resumeUnverified = false;
      this._resumePayload = null;
      this._verifyAfterDiscard = false;
      this._writeReview = { kind: 'live' };
      this._suppressDraftCapture = false;
      this._draftNotice = null;
      this._endLightGesture(false);
      this._dismissInvitation();
      this._clearCanvasHelpNotice();
      this._hoveredCurveId = null;
    }
    // First-run guidance belongs to the sidebar panel; dashboard YAML cannot turn it on.
    const firstRun = config.firstRun === true && this.draftSurface === 'sidebar';
    this._config = config.firstRun === true && !firstRun ? { ...config, firstRun: false } : config;
    this._joy = resolveJoyFlags(config.joy);
    if (entityChanged || !this._joy.ripple) this._stopRipple();
    if (entityChanged || !this._joy.draw_in) {
      this._stopDrawIn();
      this._stopDrawOut();
    }
    if (entityChanged) {
      this._contextGeneration++;
      this._loadGeneration++;
      this._baseline = null;
      this._rawBaseline = null;
      this._membershipBaseline = null;
      this._saveIssue = null;
      this._saveReview = null;
      this._submittedIntent = null;
      this._saveGuard.settleError();
      this._saveGuard.dispose();
      this._dispatchSave({ type: 'reset' });
      this._load = { ...this._load, loading: false };
      this._stopCurveAnimation();
      this._clearMembershipStatus();
      if (this._previewActive) this._stopPreview();
      this._setMembershipOpen(false);
      this._editGesture = null;
      this._load = clearForEntity(this._load);
      this._groupDeleted = false;
      this._clearPresetGraphTrial();
      this._selectedCurveId = null;
      this._editRequested = false;
      this._scrubberPosition = null;
      this._sessionStateInitialized = false;
      this._undoStack = [];
      this._invitationAutoAllowed = false;
      this._suggestion = null;
      this._suggestionOffer = false;
      this._invitationEditHint = null;
      this._invitationTogether = false;
      this._coach.configure(firstRun && !this.experimentalFirstUse, true);
      // Abandon any unsaved edits so the dirty-reload guard in _tryLoadCurves()
      // does not block the incoming response for the new entity.
      this._cleanVersion = this._dirtyVersion;
      this._tryLoadCurves();
    } else {
      this._coach.configure(firstRun && !this.experimentalFirstUse, false);
    }
  }

  set hass(hass: Hass) {
    const hadHass = !!this._hass;
    const hadDraftIdentity = this._identityAvailable;
    const userId = hass.user?.id?.trim();
    this._identityAvailable = !!userId;
    // No named user: the switch waits again rather than writing the previous user's choice.
    if ((userId || null) !== this._animationsUserId) {
      this._animationsUserId = userId || null;
      this._syncAnimations();
    }
    if (userId) {
      const prior = this._draftPrincipal;
      const principal = editorDrafts.activatePrincipal(location.origin, userId);
      if (prior && (prior.userId !== principal.userId || prior.authEpoch !== principal.authEpoch))
        this._invalidateDraftIdentity();
      this._draftPrincipal = principal;
      for (const entry of this._identityUnavailableRuntimeEntries)
        editorDrafts.markRuntimeBlocked(principal, entry);
      this._identityUnavailableRuntimeEntries.clear();
      this._identityAvailable = true;
      this._authInvalidated = false;
    }
    this._hass = hass;
    if (this.isConnected) this._previewController.connect();
    else this._previewController.observe();
    if (!this._isAdmin && this._retainedReview) this._dismissSaveReview();
    if (!this._isAdmin && this._pendingRecoveryClaim) {
      editorDrafts.release(this._pendingRecoveryClaim.scope, this._pendingRecoveryClaim.claim);
      this._pendingRecoveryClaim = null;
      this._recoveryGeneration++;
      this._savedRead = null;
    }
    this._subscribeDraft();
    if (this._isDirty && this._identityAvailable && !hadDraftIdentity) this._checkpointDraft();
    if (!this._isAdmin) {
      this._endLightGesture(false);
      this._editRequested = false;
    }
    // Only load on first hass assignment or if not yet loaded
    if (!hadHass || !this._load.loaded) {
      if (!this._dragActive) {
        this._tryLoadCurves();
      }
    }
  }

  getCardSize(): number {
    return 4;
  }

  getGridOptions() {
    return {
      columns: 12,
      rows: 9,
      min_columns: 6,
      min_rows: 6,
    };
  }

  // --- Data loading ---

  private get _isAdmin(): boolean {
    return this._hass?.user?.is_admin ?? false;
  }

  private get _entityId(): string | undefined {
    return this._config.entity as string | undefined;
  }

  // Entity id that keys persisted session UI state (selection, scrubber). Prefer
  // the entity whose curves are actually loaded; fall back to the configured one
  // before the first load settles.
  private get _storageEntityId(): string | undefined {
    return this._load.loadedEntityId ?? this._entityId;
  }

  private get _isDirty(): boolean {
    return this._dirtyVersion !== this._cleanVersion;
  }

  /**
   * View or Edit. Availability notices (`_saveIssue`: read-only, incompatible)
   * are not work, so they never force Edit; a failed save keeps `_isDirty`.
   */
  get editMode(): boolean {
    return this._editRequested || this._isDirty || this._saving;
  }

  /**
   * Home Assistant assigns `editMode` (the dashboard's own edit state) on every
   * dashboard card. View or Edit here is the card's own state, so the value is
   * ignored. Without a setter the assignment throws and the dashboard shows
   * "Configuration error" in place of the card.
   */
  set editMode(_dashboardEditing: boolean) {
    void _dashboardEditing;
  }

  /** Edit's layout (chips, Undo, All lights); it waits for the gesture that entered Edit to end. */
  private get _editLayout(): boolean {
    return this.editMode && !this._editLayoutHeld;
  }

  /** Called before a drag requests Edit: rows must not move under the pointer. */
  private _holdEditLayout(): void {
    if (this.editMode || this._editLayoutHeld || !this._isAdmin) return;
    this._editLayoutHeld = true;
    window.addEventListener('pointerup', this._releaseEditLayout, true);
    window.addEventListener('pointercancel', this._releaseEditLayout, true);
    window.addEventListener('keyup', this._releaseEditLayout, true);
  }

  private _releaseEditLayout = (): void => {
    window.removeEventListener('pointerup', this._releaseEditLayout, true);
    window.removeEventListener('pointercancel', this._releaseEditLayout, true);
    window.removeEventListener('keyup', this._releaseEditLayout, true);
    this._editLayoutHeld = false;
  };

  /**
   * Chips, Watch and Undo have a copy under Room and one in the panel header
   * (Undo from 640px, chips and Watch from 1100px). When a resize hides the focused copy, the browser drops focus
   * to the page; hand it to the copy now shown, so keyboard work continues.
   */
  private _onCopyFocusOut = (event: FocusEvent): void => {
    if (event.relatedTarget) return;
    const path = event.composedPath();
    const host = this.toolbarHost;
    if (!path.includes(this.renderRoot) && !(host && path.includes(host))) return;
    const source = path[0];
    if (!(source instanceof HTMLElement) || !source.isConnected) return;
    if (source.getClientRects().length > 0) return;
    const preset = source.closest('[data-preset]')?.getAttribute('data-preset');
    const selector = preset
      ? `.shape-chip[data-preset="${preset}"]`
      : source.classList.contains('preview-toggle-btn')
        ? '.preview-toggle-btn'
        : source.classList.contains('btn-undo')
          ? 'curve-footer[variant="undo"]'
          : null;
    if (!selector) return;
    queueMicrotask(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      for (const root of [this.renderRoot, this.toolbarHost]) {
        for (const match of root?.querySelectorAll<HTMLElement>(selector) ?? []) {
          const copy =
            match.localName === 'curve-footer'
              ? match.shadowRoot?.querySelector<HTMLElement>('.btn-undo')
              : match;
          if (!copy || copy === source || copy.getClientRects().length === 0) continue;
          if (getComputedStyle(copy).visibility === 'hidden') continue;
          copy.focus();
          return;
        }
      }
    });
  };

  /** Enter Edit without changing anything (the pencil). False while editing is unavailable. */
  enterEditMode(): boolean {
    if (!this._canEditCurves) return false;
    this._requestEdit();
    return true;
  }

  /** Done: return a clean editor to View and clear the light selection. */
  exitEditMode(): boolean {
    if (this._isDirty || this._saving) return false;
    this._endLightGesture();
    this._dismissInvitation();
    this._clearPresetGraphTrial();
    this._returnToView();
    return true;
  }

  /** Only an administrator can enter Edit. Suggested shapes on screen become the draft first. */
  private _requestEdit(): void {
    if (!this._isAdmin) return;
    if (this._savedSuggestionTip) {
      this._savedSuggestionTip = false;
      if (this._coach.phase === 'complete') this._coach.dismiss();
    }
    this._adoptSuggestion();
    this._editRequested = true;
    this._editRequests++;
  }

  /** One Undo step back to the shapes from before; saves nothing and sends nothing. */
  private _adoptSuggestion(): boolean {
    const next = this._suggested;
    if (!next) return false;
    const room = this._suggestionRoom;
    const dock = this.renderRoot.querySelector<HTMLElement>('.control-dock');
    const height = dock?.getBoundingClientRect().height ?? 0;
    this._dockHold = height > 0 ? height : null;
    this._suggestion = null;
    this._suggestionOffer = false;
    // The Room position on screen stays the one edits and Preview on lights use. Memory only.
    if (room !== null) this._scrubberPosition = room;
    this._commitCurveEdit(next);
    return true;
  }

  private _returnToView(): void {
    this._releaseEditLayout();
    this._editRequested = false;
    this._selectedCurveId = null;
    if (this._storageEntityId)
      this._writeStoredState(this._storageEntityId, { selectedCurveId: null });
  }

  private get _membershipLocked(): boolean {
    return this._membershipOpen || this._managingLights;
  }

  private get _canEditCurves(): boolean {
    return !this._cancelAnimating && this._canUndoCurves;
  }

  /** Presentation never blocks an otherwise eligible Undo. */
  private get _canUndoCurves(): boolean {
    return (
      this._isAdmin &&
      !this._saving &&
      !this._membershipLocked &&
      !this._load.loadError &&
      this._load.loadedEntityId === this._entityId &&
      !this._groupDeleted &&
      !this._runtimeBlocked &&
      !this._draftLost &&
      !this._savedRead &&
      !this._resumeUnverified &&
      !this._draftAuthStale &&
      !this._saveReview
    );
  }

  private get _draftAuthStale(): boolean {
    return (
      this._authInvalidated ||
      (!!this._draftPrincipal && !editorDrafts.isCurrent(this._draftPrincipal))
    );
  }
  private _draftScope(): Scope | null {
    return this._identityAvailable &&
      this._draftPrincipal &&
      editorDrafts.isCurrent(this._draftPrincipal) &&
      this._knownEntryId
      ? { ...this._draftPrincipal, configEntryId: this._knownEntryId, surface: this.draftSurface }
      : null;
  }
  private get _draftWriteNeedsReview(): boolean {
    const scope = this._draftScope();
    return (
      !!scope &&
      (this._writeReview.kind !== 'live' ||
        editorDrafts.hasUnknownWrite(scope, scope.configEntryId)) &&
      !(
        this._writeReview.kind === 'accepted' && this._writeReviewCurrent(this._writeReview.stamp)
      ) &&
      editorDrafts.hasUnresolvedWrite(scope, scope.configEntryId)
    );
  }
  private _beginSavedRead() {
    return (this._savedRead = {
      context: this._contextGeneration,
      generation: ++this._recoveryGeneration,
    });
  }
  private _ownsSavedRead(operation: SavedReadOperation): boolean {
    return (
      this._savedRead === operation &&
      operation.context === this._contextGeneration &&
      operation.generation === this._recoveryGeneration
    );
  }
  private _finishSavedRead(operation: SavedReadOperation): void {
    if (this._ownsSavedRead(operation)) this._savedRead = null;
  }
  /** Reads and verifies only; each caller owns eligibility, claims and adoption. */
  private async _readLatestSaved(
    current: () => boolean,
    entry: string | null,
    unavailable: string
  ) {
    const writeReview = this._captureWriteReview(this._draftScope());
    const valid = () => {
      if (!current()) return false;
      if (!this._writeReviewCurrent(writeReview)) throw new LocalNotice(UI.drafts.savedChanged);
      return true;
    };
    const result = await this._hass!.callWS({
      type: 'lightener/get_curves',
      entity_id: this._entityId,
    });
    if (!valid()) return null;
    const latest = guardedSnapshot(result);
    if (!latest || (entry && latest.config_entry_id !== entry)) throw new LocalNotice(unavailable);
    return {
      latest,
      curves: wsPayloadToCurves(latest.entities, this._hass!.states, CURVE_COLORS),
      writeReview,
      valid,
    };
  }
  private _subscribeDraft(): void {
    const scope = this._draftScope(),
      key = scope ? JSON.stringify(scope) : '';
    if (this._draftSubscriptionKey === key && this._draftUnsubscribe) return;
    this._draftUnsubscribe?.();
    this._draftUnsubscribe = null;
    this._draftSubscriptionKey = '';
    if (!scope || !this.isConnected) return;
    this._draftSubscriptionKey = key;
    if (editorDrafts.hasUnresolvedWrite(scope, scope.configEntryId))
      this._writeReview = { kind: 'required' };
    this._draftUnsubscribe = editorDrafts.subscribe(scope, () => {
      if (!editorDrafts.isCurrent(scope)) this._invalidateDraftIdentity();
      if (this._runtimeBlocked) {
        this._previewController.observe();
        if (this._saveReview) this._dismissSaveReview();
      }
      this.requestUpdate();
    });
  }
  private _invalidateDraftIdentity(): void {
    this._authInvalidated = true;
    this._suggestion = null;
    this._suggestionOffer = false;
    this._managingLights = false;
    this._writeReview = { kind: 'live' };
    this._previewController.disconnect(false);
    this._draftUnsubscribe?.();
    this._draftUnsubscribe = null;
    this._draftSubscriptionKey = '';
    this._contextGeneration++;
    this._loadGeneration++;
    this._recoveryGeneration++;
    this._saveGuard.settleError();
    this._saveGuard.dispose();
    this._stopCurveAnimation();
    this._curves = [];
    this._originalCurves = [];
    this._undoStack = [];
    this._baseline = null;
    this._rawBaseline = null;
    this._membershipBaseline = null;
    this._knownEntryId = null;
    this._draftClaim = null;
    this._claimedScope = null;
    this._resumeTicket = null;
    this._resumePayload = null;
    this._resumeUnverified = false;
    this._pendingRecoveryClaim = null;
    this._retainedReview = null;
    this._draftPrincipal = null;
    this._identityAvailable = false;
    this._draftLost = false;
    this._savedRead = null;
    this._saveReview = null;
    this._saveIssue = null;
    this._submittedIntent = null;
    this._dirtyVersion++;
    this._cleanVersion = this._dirtyVersion;
    this._identityUnavailableRuntimeEntries.clear();
    this._dispatchSave({ type: 'reset' });
    this._load = { ...INITIAL_LOAD_STATE };
  }
  private _draftPayload(): DraftPayload {
    const outcome: DraftPayload['outcome'] = this._runtimeBlocked
      ? 'runtime'
      : this._saving || this._saveIssue === 'uncertain' || this._draftWriteNeedsReview
        ? 'unknown'
        : this._membershipBaseline || this._saveIssue === 'reread'
          ? 'reread'
          : this._saveIssue === 'conflict'
            ? 'conflict'
            : this._saveIssue === 'incompatible'
              ? 'unsupported'
              : 'ordinary';
    return {
      schema: 1,
      entityId: this._entityId!,
      baselineRevision: this._membershipBaseline ? null : (this._baseline?.revision ?? null),
      baseline: projectGeometry(this._originalCurves),
      local: projectGeometry(this._curves),
      undo: this._undoStack.map(projectGeometry),
      outcome,
    };
  }
  private _checkpointDraft(): void {
    if (
      this._suppressDraftCapture ||
      this._draftLost ||
      this._retainedReview ||
      this._resumeUnverified
    )
      return;
    const scope = this._draftScope();
    const dirty = !geometryEqual(
      projectGeometry(this._originalCurves),
      projectGeometry(this._curves)
    );
    if (!scope) {
      if (dirty) this._draftNotice = UI.drafts.unavailable;
      return;
    }
    if (
      this._draftClaim &&
      this._claimedScope &&
      !editorDrafts.owns(this._claimedScope, this._draftClaim)
    ) {
      this._draftLost = true;
      return;
    }
    if (!dirty) {
      if (this._draftClaim && this._claimedScope)
        editorDrafts.clear(this._claimedScope, this._draftClaim);
      this._draftClaim = null;
      this._claimedScope = null;
      return;
    }
    const result = this._draftClaim
      ? editorDrafts.update(scope, this._draftClaim, this._draftPayload())
      : editorDrafts.create(scope, this._draftOwner, this._draftPayload());
    if (result.ok) {
      this._draftClaim = result.value;
      this._claimedScope = scope;
      this._draftNotice = null;
    } else {
      if (result.claim) this._draftClaim = result.claim;
      this._draftNotice = UI.drafts.notRetained;
    }
  }
  private _leaveDraftContext(resume = false): void {
    this._checkpointDraft();
    if (resume) this._writeReview = { kind: 'required' };
    if (this._pendingRecoveryClaim)
      editorDrafts.release(this._pendingRecoveryClaim.scope, this._pendingRecoveryClaim.claim);
    this._pendingRecoveryClaim = null;
    if (this._pendingDraftWrite)
      editorDrafts.settleWrite(
        this._pendingDraftWrite.principal,
        this._pendingDraftWrite.entry,
        this._pendingDraftWrite.id,
        'unknown'
      );
    if (this._retainedReview && !this._retainedReview.localCopy)
      editorDrafts.release(this._retainedReview.scope, this._retainedReview.claim);
    this._retainedReview = null;
    if (this._draftClaim && this._claimedScope) {
      const ticket = editorDrafts.release(this._claimedScope, this._draftClaim);
      this._resumeTicket = resume ? ticket : null;
    }
    this._draftClaim = null;
    if (!resume) {
      this._claimedScope = null;
      this._resumeTicket = null;
    }
    this._draftUnsubscribe?.();
    this._draftUnsubscribe = null;
    this._draftSubscriptionKey = '';
  }
  /** Discard only this editor's owned navigation checkpoint before a deliberate switch. */
  public discardNavigationDraft(): void {
    if (this._draftClaim && this._claimedScope)
      editorDrafts.clear(this._claimedScope, this._draftClaim);
    this._draftClaim = null;
    this._claimedScope = null;
    this._resumeTicket = null;
    this._draftLost = false;
    this._suppressDraftCapture = true;
    this._resumePayload = null;
    this._draftNotice = null;
  }
  private _curvesFromGeometry(geometry: Geometry): LightCurve[] {
    const display = new Map(this._curves.map((curve) => [curve.entityId, curve]));
    return geometry.map((item) => ({
      entityId: item.entityId,
      friendlyName: this._hass?.states[item.entityId]?.attributes.friendly_name ?? item.entityId,
      color: display.get(item.entityId)?.color ?? CURVE_COLORS[0],
      controlPoints: item.points.map((point) => ({ ...point })),
    }));
  }
  private async _resumeNavigationDraft(): Promise<void> {
    this._writeReview = { kind: 'required' };
    const scope = this._claimedScope,
      ticket = this._resumeTicket;
    if (!scope || !ticket || !this._hass || !this._draftScope()) {
      if (ticket) this._draftLost = true;
      return;
    }
    const resumed = editorDrafts.resume(scope, ticket);
    this._resumeTicket = null;
    if (!resumed.ok) {
      this._draftLost = true;
      this._draftNotice = UI.drafts.openedElsewhere;
      return;
    }
    this._draftClaim = resumed.value.claim;
    this._resumePayload = resumed.value.payload;
    this._resumeUnverified = true;
    await this._readNavigationDraft(scope, resumed.value.claim, resumed.value.payload, true);
  }
  private async _recoverNavigationDraft(summary: Summary): Promise<void> {
    this._writeReview = { kind: 'required' };
    const scope = this._draftScope();
    if (!scope || this._isDirty || this._savedRead || !this._isAdmin) return;
    const result = editorDrafts.claim(scope, summary.draftId, summary.version, this._draftOwner);
    if (!result.ok) {
      this._draftNotice = UI.drafts.changed;
      this.requestUpdate();
      return;
    }
    this._pendingRecoveryClaim = { scope, claim: result.value.claim };
    await this._readNavigationDraft(scope, result.value.claim, result.value.payload, false);
  }
  private async _readNavigationDraft(
    scope: Scope,
    claim: Claim,
    payload: DraftPayload,
    resuming: boolean
  ): Promise<void> {
    if (!this._hass) return;
    const operation = this._beginSavedRead(),
      owner = this._draftOwner;
    const current = () =>
      this.isConnected &&
      this._ownsSavedRead(operation) &&
      owner === this._draftOwner &&
      editorDrafts.isCurrent(scope) &&
      editorDrafts.owns(scope, claim) &&
      this._isAdmin &&
      JSON.stringify(this._draftScope()) === JSON.stringify(scope);
    try {
      const read = await this._readLatestSaved(
        current,
        scope.configEntryId,
        UI.drafts.unavailableSaved
      );
      if (!read?.valid()) {
        editorDrafts.release(scope, claim);
        return;
      }
      const { latest, curves: saved, writeReview } = read;
      const coherent = geometryEqual(payload.baseline, projectGeometry(saved));
      const sameMembers = (candidate: Geometry) =>
        JSON.stringify(candidate.map((item) => item.entityId)) ===
        JSON.stringify(payload.baseline.map((item) => item.entityId));
      const ordinary =
        payload.outcome === 'ordinary' &&
        payload.baselineRevision === latest.revision &&
        !editorDrafts.hasUnresolvedWrite(scope, scope.configEntryId);
      if (
        ordinary &&
        (!coherent ||
          !sameMembers(payload.local) ||
          payload.undo.some((snapshot) => !sameMembers(snapshot)))
      )
        throw new LocalNotice(UI.drafts.inconsistent);
      if (payload.outcome === 'runtime')
        editorDrafts.markRuntimeBlocked(scope, scope.configEntryId);
      const runtime = editorDrafts.isRuntimeBlocked(scope, scope.configEntryId);
      if (
        runtime &&
        (!coherent ||
          payload.baselineRevision !== latest.revision ||
          !sameMembers(payload.local) ||
          payload.undo.some((snapshot) => !sameMembers(snapshot)))
      )
        throw new LocalNotice(UI.drafts.unavailableSaved);
      if (ordinary || runtime) {
        this._draftClaim = claim;
        this._claimedScope = scope;
        this._knownEntryId = scope.configEntryId;
        if (!resuming) {
          this._curves = this._curvesFromGeometry(payload.local);
          this._originalCurves = cloneCurves(saved);
          this._undoStack = payload.undo.map((snapshot) => this._curvesFromGeometry(snapshot));
          this._dirtyVersion++;
          this._cleanVersion = this._dirtyVersion - 1;
        }
        this._baseline = latest;
        this._rawBaseline = latest.entities;
        this._saveIssue = editorDrafts.isRuntimeBlocked(scope, scope.configEntryId)
          ? 'runtime'
          : null;
        this._draftNotice = null;
        this._resumeUnverified = false;
        this._resumePayload = null;
        this._pendingRecoveryClaim = null;
        this._suppressDraftCapture = false;
        this._requestEdit();
      } else if (resuming) {
        this._resumeUnverified = true;
        this._baseline = null;
        this._submittedIntent = null;
        this._saveIssue = payload.outcome === 'unknown' ? 'uncertain' : 'conflict';
      } else {
        this._pendingRecoveryClaim = null;
        this._retainedReview = { scope, claim, payload, localCopy: false };
        const baseline = this._curvesFromGeometry(payload.baseline),
          local = this._curvesFromGeometry(payload.local);
        this._saveReview = {
          writeReview,
          latest,
          curves: saved,
          members: compareSavedShapes(baseline, local, saved),
        };
      }
    } catch (error) {
      if (current()) {
        this._draftNotice =
          error instanceof LocalNotice ? error.message : UI.drafts.unavailableSaved;
        if (resuming) {
          this._resumeUnverified = true;
          this._baseline = null;
          this._saveIssue = 'reread';
        }
      }
      if (!resuming) editorDrafts.release(scope, claim);
    } finally {
      if (
        this._pendingRecoveryClaim?.claim.draftId === claim.draftId &&
        this._pendingRecoveryClaim.claim.claimEpoch === claim.claimEpoch
      ) {
        editorDrafts.release(scope, claim);
        this._pendingRecoveryClaim = null;
      }
      this._finishSavedRead(operation);
    }
  }
  private async _retryNavigationResume(): Promise<void> {
    if (!this._isAdmin || this._savedRead || this._draftAuthStale) return;
    if (this._claimedScope && this._draftClaim && this._resumePayload)
      await this._readNavigationDraft(
        this._claimedScope,
        this._draftClaim,
        this._resumePayload,
        true
      );
    else if (this._entityId) this._reloadCurvesAfterCurrentLoad(this._entityId);
  }
  private async _discardOrphanDraft(summary: Summary): Promise<void> {
    const scope = this._draftScope();
    if (!scope || this._isDirty) return;
    const claimed = editorDrafts.claim(scope, summary.draftId, summary.version, this._draftOwner);
    if (claimed.ok) editorDrafts.clear(scope, claimed.value.claim);
    else this._draftNotice = UI.drafts.changed;
    this.requestUpdate();
  }
  private async _reviewLostLocalCopy(): Promise<void> {
    this._writeReview = { kind: 'required' };
    if (!this._draftLost || !this._hass || !this._draftScope() || !this._isAdmin || this._savedRead)
      return;
    const scope = this._draftScope()!,
      operation = this._beginSavedRead(),
      owner = this._draftOwner;
    const current = () =>
      this._draftLost &&
      this.isConnected &&
      this._ownsSavedRead(operation) &&
      owner === this._draftOwner &&
      this._isAdmin &&
      editorDrafts.isCurrent(scope) &&
      JSON.stringify(this._draftScope()) === JSON.stringify(scope);
    try {
      const read = await this._readLatestSaved(
        current,
        scope.configEntryId,
        UI.drafts.unavailableSaved
      );
      if (!read?.valid()) return;
      const { latest, curves, writeReview } = read;
      this._retainedReview = {
        scope,
        claim: { draftId: '', ownerId: this._draftOwner, claimEpoch: 0, version: 0 },
        payload: this._draftPayload(),
        localCopy: true,
      };
      this._saveReview = {
        writeReview,
        latest,
        curves,
        members: compareSavedShapes(this._originalCurves, this._curves, curves),
      };
    } catch {
      if (current()) this._draftNotice = UI.drafts.unavailableSaved;
    } finally {
      this._finishSavedRead(operation);
    }
  }
  /** Drafts left by navigation that this editor offers for recovery now. */
  private get _recoverableDrafts(): Summary[] {
    const scope = this._draftScope();
    return scope &&
      this._isAdmin &&
      !this._isDirty &&
      !this._savedRead &&
      !this._draftClaim &&
      this._baseline
      ? editorDrafts.list(scope)
      : [];
  }
  private _renderNavigationDrafts() {
    const scope = this._draftScope();
    const summaries = this._recoverableDrafts;
    if (
      !this._resumeUnverified &&
      !this._draftNotice &&
      !(!scope && this._isDirty) &&
      !this._draftLost &&
      !this._draftWriteNeedsReview &&
      !summaries.length
    )
      return nothing;
    return html`<div class="navigation-drafts">
      ${this._resumeUnverified
        ? html`<span role="status"
            >${UI.drafts.unverified}<button
              class="command-retry"
              type="button"
              ?disabled=${this._savedRead || !this._isAdmin}
              @click=${() => this._retryNavigationResume()}
            >
              ${UI.guardedSave.check}
            </button></span
          >`
        : nothing}${this._draftNotice
        ? html`<span role="status">${this._draftNotice}</span>`
        : !scope && this._isDirty
          ? html`<span role="status">${UI.drafts.unavailable}</span>`
          : nothing}
      ${this._draftLost
        ? html`<span role="status"
            >${UI.drafts.openedElsewhere}<button
              class="command-retry"
              type="button"
              ?disabled=${this._savedRead}
              @click=${() => this._reviewLostLocalCopy()}
            >
              ${UI.drafts.reviewLocal}
            </button></span
          >`
        : nothing}
      ${this._draftWriteNeedsReview && !this._draftLost
        ? html`<span role="status"
            >${UI.drafts.unknown}<button
              class="command-retry"
              type="button"
              ?disabled=${this._savedRead || this._runtimeBlocked}
              @click=${() => this._reviewLatest()}
            >
              ${UI.guardedSave.review}
            </button></span
          >`
        : nothing}
      ${summaries.map(
        (summary) =>
          html`<span role="status"
            >${summary.complete ? UI.drafts.available : UI.drafts.older}
            ${summary.affectedIds
              .map((id) => this._hass?.states[id]?.attributes.friendly_name ?? id)
              .join(', ')}
            · ${summary.affectedIds.length}
            ${summary.affectedIds.length === 1 ? UI.drafts.changedLight : UI.drafts.changedLights} ·
            ${new Date(summary.updatedAt).toLocaleTimeString(undefined, {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              fractionalSecondDigits: 3,
            })}<button
              class="command-retry"
              type="button"
              data-draft-recover
              @click=${() => this._recoverNavigationDraft(summary)}
            >
              ${UI.drafts.recover}</button
            ><button
              class="command-retry"
              type="button"
              data-draft-discard
              @click=${() => this._discardOrphanDraft(summary)}
            >
              ${UI.drafts.discard}
            </button></span
          >`
      )}
    </div>`;
  }

  private get _runtimeBlocked(): boolean {
    const entry = this._baseline?.config_entry_id ?? this._knownEntryId;
    return (
      !!entry &&
      (this._identityUnavailableRuntimeEntries.has(entry) ||
        (!!this._draftPrincipal && editorDrafts.isRuntimeBlocked(this._draftPrincipal, entry)))
    );
  }

  private get _canGuardedSave(): boolean {
    return (
      this._canEditCurves &&
      !!this._baseline &&
      !this._membershipBaseline &&
      !this._saveIssue &&
      !this._draftWriteNeedsReview &&
      !this._runtimeBlocked
    );
  }

  // The curve for the currently-selected light, or undefined when nothing is
  // selected or the selected id no longer maps to a curve (race during reload).
  private get _selectedCurve(): LightCurve | undefined {
    if (this._selectedCurveId === null) return undefined;
    return this._curves.find((c) => c.entityId === this._selectedCurveId);
  }

  private get _canShowPresetGraphTrial(): boolean {
    return (
      this._selectedCurve !== undefined &&
      !this._saving &&
      !this._cancelAnimating &&
      !this._drawIn &&
      !this._membershipLocked &&
      !this._previewActive
    );
  }

  private get _isShowingPresetGraphTrial(): boolean {
    return (
      this._presetGraphTrial !== null &&
      this._canShowPresetGraphTrial &&
      this._liveRipple?.entityId !== this._selectedCurveId
    );
  }

  private get _graphCurves(): LightCurve[] {
    const example = this._invitation.curve;
    return example
      ? this._curves.map((c) => (c.entityId === example.entityId ? example : c))
      : (this._suggested ?? this._curves);
  }

  /**
   * The one position every surface shows. The scrubber thumb used to default
   * on its own while the graph and legend received null and rendered
   * nothing — the slider claimed a brightness the graph never showed.
   * Internal state stays null until touched so session restore still works.
   */
  private get _effectiveScrubberPosition(): number {
    return this._scrubberPosition ?? 100;
  }

  /** The suggested shapes while they are on screen, else null. Self-invalidating. */
  private get _suggested(): LightCurve[] | null {
    const s = this._suggestion;
    return s &&
      s.source === this._curves &&
      !this.editMode &&
      !this._previewActive &&
      !this._invitation.curve &&
      this._canEditCurves &&
      // A draft offered for recovery owns the message line, also one that turns up later.
      this._recoverableDrafts.length === 0
      ? s.curves
      : null;
  }

  /** Room is drawn at 30% while a suggestion shows and the user has not moved Room. */
  private get _suggestionRoom(): number | null {
    return this._suggested && this._scrubberPosition === null ? SUGGESTION_ROOM : null;
  }

  /** The Room position a gesture starts from: the drawn one while a suggestion shows. */
  private get _editRoomPosition(): number {
    return this._suggestionRoom ?? this._effectiveScrubberPosition;
  }

  /**
   * Drawing only: a tutorial position never reaches Watch or stored UI state; a
   * suggestion's 30% reaches neither until the suggestion is adopted.
   */
  private get _shownRoomPosition(): number {
    return this._invitation.roomPosition ?? this._editRoomPosition;
  }

  private _restoreInvitationSelection(): void {
    if (this._invitationSelection === undefined) return;
    this._selectedCurveId = this._invitationSelection;
    this._invitationSelection = undefined;
  }

  private get _invitationGuidance(): string {
    if (this._invitation.frozen) return UI.canvasHelp.paused;
    const phase = this._invitation.phase;
    if (phase === 'preset') {
      const name = CURVE_PRESETS.find((p) => p.id === this._invitation.presetId)?.name ?? '';
      return UI.canvasHelp.choose(name);
    }
    if (phase === 'point' && this._invitationInput === 'keyboard')
      return UI.canvasHelp.keyboardPoint;
    if (phase === 'add') return this._invitationGestureText(false);
    if (phase === 'remove') return this._invitationGestureText(true);
    return UI.canvasHelp.steps[phase];
  }

  /** The add and remove steps name the gesture for the input in use. */
  private get _invitationGestureInput(): 'keyboard' | 'touch' | 'mouse' {
    if (this._invitationInput === 'keyboard') return 'keyboard';
    return this._invitationInput === 'touch' || this._invitationInput === 'pen' ? 'touch' : 'mouse';
  }

  private _invitationGestureText(remove: boolean): string {
    return UI.canvasHelp[`${this._invitationGestureInput}${remove ? 'Remove' : 'Add'}`];
  }

  /** The key cap beside the focused point while the keyboard adds or removes one. */
  private get _invitationKey(): string | null {
    if (this._invitation.frozen || this._invitationInput !== 'keyboard') return null;
    const message = this._invitation.message;
    const key =
      this._invitation.cue?.key ?? (message === 'add' || message === 'remove' ? message : null);
    return key ? UI.canvasHelp.keys[key] : null;
  }

  private get _invitationCaption(): string | null {
    if (this._invitation.frozen) return null;
    if (this._invitation.phase === 'point')
      return this._invitation.message === 'lightDimmer'
        ? UI.canvasHelp.dimLight
        : UI.canvasHelp.brightenLight;
    if (this._invitation.phase === 'room') return UI.canvasHelp.adjustRoom;
    const input = this._invitationGestureInput;
    if (this._invitation.message === 'add') return UI.canvasHelp.captions[`${input}Add`];
    if (this._invitation.message === 'remove') return UI.canvasHelp.captions[`${input}Remove`];
    return null;
  }

  private get _presetPreviewCurve(): LightCurve | null {
    const selected = this._selectedCurve;
    if (!selected) return null;
    // A chosen shape stays visible until its drawing reaches it. The ripple
    // owns this target, so cancellation cannot leave a stale hover preview.
    const ripple = this._liveRipple;
    const points =
      ripple?.entityId === selected.entityId
        ? ripple.committed
        : this._canShowPresetGraphTrial && this._isShowingPresetGraphTrial
          ? this._presetGraphTrial?.controlPoints
          : null;
    if (!points) return null;
    return {
      ...selected,
      controlPoints: [...points],
    };
  }

  private get _invitationTarget(): LightCurve | undefined {
    const available = (curve: LightCurve): boolean => {
      const status = this._hass?.states[curve.entityId]?.state;
      return status !== undefined && status !== 'unavailable' && status !== 'unknown';
    };
    return (
      this._curves.find((curve) => curve.entityId === this._selectedCurveId && available(curve)) ??
      this._curves.find(available)
    );
  }

  /** Loaded, clean and idle: nothing is being edited, saved, previewed or animated. */
  private get _editorQuiet(): boolean {
    return (
      this.isConnected &&
      this._isAdmin &&
      this._load.loaded &&
      this._load.loadedEntityId === this._entityId &&
      !this._load.loading &&
      !this._load.loadError &&
      !this._groupDeleted &&
      !this._saving &&
      !this._saveSuccess &&
      !this._saveError &&
      !this._isDirty &&
      !this._cancelAnimating &&
      !this._membershipLocked &&
      !this._previewActive &&
      !this._drawIn &&
      !this._isShowingPresetGraphTrial
    );
  }

  private get _canRunInvitation(): boolean {
    const selected = this._invitation.curve
      ? this._curves.find((curve) => curve.entityId === this._invitation.curve?.entityId)
      : this._invitationTarget;
    const graph = this.renderRoot.querySelector<CurveGraph>('curve-graph');
    const status = selected && this._hass?.states[selected.entityId]?.state;
    return (
      (!graph?.interactionActive || !!this._invitation.curve) &&
      this._editorQuiet &&
      !!selected &&
      status !== undefined &&
      status !== 'unavailable' &&
      status !== 'unknown'
    );
  }

  private _startInvitation(automatic = false): void {
    this._clearInvitationStartTimer();
    if (this.renderRoot.querySelector<CurveGraph>('curve-graph')?.interactionActive) return;
    if (automatic && !hasDefaultShapes(this._curves)) {
      this._invitationAutoAllowed = false;
      return;
    }
    const target = this._invitationTarget;
    if (!this._canRunInvitation || !target || !this._entityId) return;
    // The example takes the graph: a showing suggestion leaves, unanswered.
    this._suggestion = null;
    this._suggestionOffer = false;
    this._invitationSelection = this._selectedCurveId;
    this._selectedCurveId = target.entityId;
    this._invitationAutoAllowed = false;
    this._clearPresetGraphTrial();
    this._coach.dismiss();
    this._invitationEditHint = null;
    this._invitationTogether = false;
    this._invitation.start(target, this._joy.ripple, this._scrubberPosition, this._invitationInput);
    // Done or dismissing returns to the mode the example started from.
    this._invitationFromView = !this.editMode;
    if (!automatic) this._requestEdit();
    this._invitationMotionUnsubscribe?.();
    // Only a moving run freezes; one already shown in held steps keeps stepping.
    this._invitationMotionUnsubscribe = onReducedMotionStart(() => {
      if (this._invitation.animated) this._invitation.freeze();
    });
    recordInvitationProgress(this._entityId, 'seen');
  }

  /** Draws suggested shapes when the names give some; changes nothing else. */
  private _showSuggestion(): boolean {
    if (this.editMode || !this._canGuardedSave || this._recoverableDrafts.length > 0) return false;
    const { curves } = suggestShapes(this._curves);
    if (!curves) return false;
    this._coach.dismiss();
    this._clearCanvasHelpNotice();
    // Clean by construction here (View, not dirty): older steps would bring abandoned shapes back over the drawing.
    this._undoStack = [];
    this._suggestion = { source: this._curves, curves };
    return true;
  }

  private _showShapeTip(): void {
    if (this._isAdmin && this._coach.phase === 'inactive') this._coach.toggle(false);
  }

  /**
   * After shapes load. A first open shows suggested shapes, or else the shape tip once.
   * A later load in the same visit only brings back a suggestion that was already showing.
   */
  private _syncFirstLight(firstOpen: boolean): void {
    const ids = this._firstLightIds;
    const open =
      !!ids &&
      this._isAdmin &&
      hasDefaultShapes(this._curves) &&
      !hasInvitationProgress(ids.answer);
    if (!firstOpen) {
      if (!this._suggestionOffer) return;
      if (open) this._showSuggestion();
      else this._suggestionOffer = false;
      return;
    }
    this._suggestionOffer = false;
    if (
      !ids ||
      !open ||
      !this.suggestOnFirstOpen ||
      this.experimentalFirstUse ||
      this._config.firstRun === true ||
      this._recoverableDrafts.length > 0 ||
      !this._canGuardedSave
    )
      return;
    if (this._showSuggestion()) {
      this._suggestionOffer = true;
      return;
    }
    if (hasInvitationProgress(ids.tip)) return;
    recordInvitationProgress(ids.tip, 'seen');
    this._showShapeTip();
  }

  /** Answer and tip records belong to the config entry: a re-created group with the same name is a new group. */
  private get _firstLightIds(): { answer: string; tip: string } | null {
    return firstLightIds(
      this._hass?.user?.id,
      this._baseline?.config_entry_id ?? this._knownEntryId ?? undefined
    );
  }

  private _recordSuggestionAnswer(answer: 'completed' | 'dismissed'): void {
    const ids = this._firstLightIds;
    if (ids) recordInvitationProgress(ids.answer, answer);
  }

  /**
   * The suggestion's blue button. An untouched group saves the suggested shapes
   * through the guarded save. A group with saved shapes of its own only gets
   * them as an unsaved draft in Edit: Save and Cancel in the header then decide.
   */
  private _saveSuggestion(): void {
    if (!this._suggested || !this._canGuardedSave) return;
    if (!hasDefaultShapes(this._curves)) {
      this._requestEdit();
      this._refocusEditor();
      return;
    }
    this._recordSuggestionAnswer('completed');
    this._adoptSuggestion();
    void this._onSave().then((saved) => {
      // The confirmed-save tip answers where the two buttons stood; a failed save shows none.
      if (!saved || this._coach.phase !== 'inactive') return;
      this._coach.toggle(true);
      this._coach.afterSave();
      this._savedSuggestionTip = true;
    });
    this._refocusEditor();
  }

  /** Keep and Escape: the suggestion leaves, the shapes stay as they are. */
  private _declineSuggestion(): void {
    if (!this._suggested) return;
    const untouched = hasDefaultShapes(this._curves);
    this._recordSuggestionAnswer('dismissed');
    this._suggestion = null;
    this._suggestionOffer = false;
    if (untouched) this._showShapeTip();
    this._refocusEditor();
  }

  private get _suggestionDisabledReason(): string | null {
    const copy = UI.suggestion.unavailable;
    if (this._load.loading) return copy.loading;
    if (!this._canGuardedSave) return copy.editing;
    if (this._suggested) return copy.showing;
    if (this._recoverableDrafts.length > 0) return copy.recovery;
    const { unavailable } = suggestShapes(this._curves);
    return unavailable ? copy[unavailable] : null;
  }

  /** ⋮ Suggest shapes. A draft or Preview on lights gets a notice and stays as it is. */
  private _runSuggest(): void {
    if (this._suggested) return;
    this._hoveredCurveId = null;
    this._dismissInvitation();
    this._clearPresetGraphTrial();
    if (!this._editorQuiet) {
      this._showCanvasHelpNotice(
        this._isDirty
          ? UI.suggestion.draft
          : this._previewActive
            ? UI.suggestion.watching
            : UI.suggestion.busy
      );
      return;
    }
    if (this.editMode) this._returnToView();
    if (!this._showSuggestion()) this._showCanvasHelpNotice(UI.suggestion.busy);
  }

  private _dismissInvitation(): void {
    this._clearInvitationStartTimer();
    this._invitationAutoAllowed = false;
    if (!this._invitation.curve) return;
    const graph = this.renderRoot.querySelector<CurveGraph>('curve-graph');
    const focused = graph?.shadowRoot?.activeElement;
    const focusCurve = focused && graph?.curves[Number(focused.getAttribute('data-curve'))];
    const focusPoint = focusCurve?.controlPoints[Number(focused?.getAttribute('data-point'))];
    const group = this._entityId;
    graph?.cancelInteraction();
    this._editGesture = null;
    this._restoreInvitationSelection();
    this._invitation.clear();
    // The example never saves or changes lights; a clean editor it opened goes back to View.
    if (this._invitationFromView && !this._isDirty && !this._saving) this._editRequested = false;
    this._invitationFromView = false;
    this._invitationMotionUnsubscribe?.();
    this._invitationMotionUnsubscribe = null;
    if (this._entityId) recordInvitationProgress(this._entityId, 'dismissed');
    if (focused) {
      void this.updateComplete.then(async () => {
        await graph?.updateComplete;
        const current = this.shadowRoot?.activeElement;
        const activePoint = graph?.shadowRoot?.activeElement;
        // Rendering can remove a temporary handle, but recovery must not reclaim
        // focus after the user has already moved outside this card (including HA shadows).
        let pageFocus = document.activeElement;
        while (pageFocus?.shadowRoot?.activeElement) {
          pageFocus = pageFocus.shadowRoot.activeElement;
        }
        const ownsFocus =
          !pageFocus ||
          [document.body, document.documentElement, this, graph, focused].includes(pageFocus);
        if (
          group === this._entityId &&
          ownsFocus &&
          (!current || current === graph) &&
          (!activePoint || activePoint === focused)
        ) {
          if (
            !focusCurve ||
            !focusPoint ||
            !graph?.focusPoint(focusCurve.entityId, focusPoint.lightener)
          ) {
            this._focusHelpButton({ preventScroll: true });
          }
        }
      });
    }
  }

  private _finishInvitation(): void {
    if (!this._invitation.curve) return;
    // The same native gesture now owns the edit. Never reset its graph/capture here.
    this._invitationSelection = undefined;
    this._invitationFromView = false;
    this._invitation.clear();
    this._invitationMotionUnsubscribe?.();
    this._invitationMotionUnsubscribe = null;
    if (this._entityId) recordInvitationProgress(this._entityId, 'completed');
    this._invitationTogether = true;
    this._invitationEditHint =
      this._invitationInput === 'touch' || this._invitationInput === 'pen'
        ? UI.invitation.touchAdd
        : this._invitationInput === 'keyboard'
          ? UI.invitation.keyboardAdd
          : UI.invitation.mouseAdd;
    if (this._invitationHintTimer !== null) clearTimeout(this._invitationHintTimer);
    this._invitationHintTimer = setTimeout(() => {
      this._invitationEditHint = null;
      this._invitationTogether = false;
      this._invitationHintTimer = null;
    }, FIRST_USE_TIMING.context);
    if (this._storageEntityId)
      this._writeStoredState(this._storageEntityId, { selectedCurveId: this._selectedCurveId });
  }

  /** Help lives in the ⋮ menu, last in the panel toolbar or the card header. */
  private _focusHelpButton(options?: FocusOptions): void {
    const replay = this.experimentalFirstUse
      ? this._visible<HTMLButtonElement>('.invitation-replay')
      : null;
    if (replay) replay.focus(options);
    else this._focusMoreButton(options);
  }

  /**
   * Show me how. The example only replaces the drawing; curves, the draft,
   * Undo and the lights stay as they are until a point is changed.
   */
  private _toggleCanvasHelp(replay = false): void {
    if (this._invitation.curve && !replay) {
      this._closeCanvasHelp();
      return;
    }
    this._hoveredCurveId = null;
    if (replay) this._dismissInvitation();
    this._clearPresetGraphTrial();
    this._clearInvitationStartTimer();
    if (!this._canRunInvitation) {
      this._showCanvasHelpNotice(
        this._isDirty
          ? UI.canvasHelp.draft
          : this._previewActive
            ? UI.canvasHelp.watching
            : UI.canvasHelp.busy
      );
      return;
    }
    this._clearCanvasHelpNotice();
    // The example ends when its graph scrolls away, so bring the graph into view first.
    const graph = this.renderRoot.querySelector<CurveGraph>('curve-graph');
    const bounds = graph?.getBoundingClientRect();
    if (bounds && (bounds.top < 0 || bounds.bottom > window.innerHeight)) {
      graph?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    }
    this._startInvitation();
  }

  /** Done and Escape: the example leaves and focus returns to ⋮. */
  private _closeCanvasHelp(): void {
    this._dismissInvitation();
    this._refocusEditor();
  }

  /** A control that held focus left the editor: focus goes to ⋮ unless it already has a home. */
  private _refocusEditor(): void {
    const graph = this.renderRoot.querySelector<CurveGraph>('curve-graph');
    void this.updateComplete.then(async () => {
      // Runs after the dismissal has returned focus to a graph point, if it could.
      await graph?.updateComplete;
      if (!this.isConnected) return;
      const focused = this._activeFocusPath().at(-1);
      if (focused && focused !== document.body && focused !== this && focused.isConnected) return;
      this._focusHelpButton({ preventScroll: true });
    });
  }

  private _showCanvasHelpNotice(notice: string): void {
    this._clearCanvasHelpNotice();
    this._canvasHelpNotice = notice;
    this._canvasHelpNoticeTimer = setTimeout(() => {
      this._canvasHelpNoticeTimer = null;
      this._canvasHelpNotice = null;
    }, FIRST_USE_TIMING.context);
  }

  private _clearCanvasHelpNotice(): void {
    if (this._canvasHelpNoticeTimer !== null) clearTimeout(this._canvasHelpNoticeTimer);
    this._canvasHelpNoticeTimer = null;
    this._canvasHelpNotice = null;
  }

  private _onGraphInteraction(e: CustomEvent<GraphInteraction>): void {
    if (e.detail.phase === 'start') {
      this._endLightGesture();
      this._hoveredCurveId = null;
    }
    this.requestUpdate();
    if (e.detail.phase !== 'start') return;
    this._clearInvitationStartTimer();
    this._invitationAutoAllowed = false;
    this._invitationInput = e.detail.input;
    if (this._invitation.curve) {
      this._invitation.freeze();
      // The native handler continues synchronously after this event. Give it
      // the frozen visible points before it reads its edit baseline.
      const graph = this.renderRoot.querySelector<CurveGraph>('curve-graph');
      if (graph) {
        graph.curves = this._graphCurves;
        graph.curveFrame = this._curveFrame;
      }
    }
  }

  private _onInvitationControl = (e: Event): void => {
    if (
      e
        .composedPath()
        .some(
          (node) =>
            node instanceof Element &&
            (node.classList.contains('canvas-help') || node.classList.contains('canvas-replay'))
        )
    ) {
      if (typeof PointerEvent !== 'undefined' && e instanceof PointerEvent)
        this._invitationInput = e.pointerType || 'mouse';
      else if (e instanceof KeyboardEvent && ['Enter', ' '].includes(e.key))
        this._invitationInput = 'keyboard';
    }
    if (
      e
        .composedPath()
        .some(
          (node) =>
            node instanceof Element &&
            (node.localName === 'curve-graph' ||
              node.classList.contains('invitation-dismiss') ||
              node.classList.contains('animations-toggle'))
        )
    )
      return;
    if (e instanceof KeyboardEvent && ['Tab', 'Shift', 'Escape'].includes(e.key)) return;
    this._dismissInvitation();
  };

  private _onInvitationVisibility = (): void => {
    if (!document.hidden) return;
    this._hoveredCurveId = null;
    this._dismissInvitation();
  };

  private _clearInvitationStartTimer(): void {
    if (this._invitationStartTimer !== null) clearTimeout(this._invitationStartTimer);
    this._invitationStartTimer = null;
  }

  private _scheduleAutomaticInvitation(): void {
    if (
      !this._invitationAutoAllowed ||
      !this._invitationVisible ||
      document.hidden ||
      !this._canRunInvitation
    ) {
      this._clearInvitationStartTimer();
      return;
    }
    if (this._invitationStartTimer !== null) return;
    const group = this._entityId;
    const graph = this._invitationGraph;
    this._invitationStartTimer = setTimeout(() => {
      this._invitationStartTimer = null;
      if (
        group === this._entityId &&
        graph === this._invitationGraph &&
        this._invitationAutoAllowed &&
        this._invitationVisible &&
        !document.hidden
      )
        this._startInvitation(true);
    }, INVITATION_ORIENTATION_MS);
  }

  private _syncInvitation(): void {
    const graph = this.renderRoot.querySelector('curve-graph');
    if (graph !== this._invitationGraph) {
      this._clearInvitationStartTimer();
      this._invitationObserver?.disconnect();
      this._invitationGraph = graph;
      this._invitationVisible = false;
      if (graph && typeof IntersectionObserver !== 'undefined') {
        this._invitationObserver = new IntersectionObserver(
          (entries) => {
            const entry = entries.find((e) => e.target === this._invitationGraph);
            if (!entry) return;
            const wasVisible = this._invitationVisible;
            this._invitationVisible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
            if (!this._invitationVisible) {
              this._clearInvitationStartTimer();
              if (wasVisible || this._invitation.curve) this._dismissInvitation();
            } else this._scheduleAutomaticInvitation();
          },
          { threshold: [0, 0.5] }
        );
        this._invitationObserver.observe(graph);
      } else this._invitationVisible = !!graph;
    }
    if (this._invitation.curve && !this._canRunInvitation) this._dismissInvitation();
    this._scheduleAutomaticInvitation();
  }

  private get _canManageLights(): boolean {
    return (
      this._isAdmin &&
      !!this._hass &&
      !!this._entityId &&
      !this._isDirty &&
      !this._saving &&
      !this._cancelAnimating &&
      !this._load.loading &&
      !this._membershipLocked &&
      !this._load.loadError &&
      !this._groupDeleted &&
      !this._runtimeBlocked &&
      !this._draftLost &&
      !this._savedRead &&
      !this._resumeUnverified &&
      !this._draftAuthStale &&
      !this._saveReview
    );
  }

  public get dirty(): boolean {
    return this._isDirty;
  }

  connectedCallback(): void {
    this._previewController.connect();
    super.connectedCallback();
    if (this._draftPrincipal && !editorDrafts.isCurrent(this._draftPrincipal))
      this._invalidateDraftIdentity();
    this._subscribeDraft();
    if (this._resumeTicket && this._claimedScope) void this._resumeNavigationDraft();
    // Reset load state on re-mount so data is refreshed.
    // Skip the reset if we already have a load error for the same entity — avoids
    // re-spamming the backend (and the HA log) every time the card re-mounts on a
    // misconfigured entity ID.
    if (this._load.loadErrorEntityId !== this._entityId) {
      this._load = clearLoadedFlag(this._load);
    }
    // If the card was previously deleted from inside this instance and the
    // dashboard has since been re-pointed at a different entity, clear the
    // sentinel so the new entity loads. If the entity is unchanged across
    // remount (navigate away and back, conditional re-render), keep the
    // deleted state — re-fetching curves for a removed config entry would
    // either 404 or render an empty grid that looks like a fresh group.
    if (this._groupDeleted && this._load.loadedEntityId !== this._entityId) {
      this._groupDeleted = false;
      this._load = clearLoadedFlag(this._load);
    }
    this._tryLoadCurves();

    this._boundKeyHandler = this._onKeyDown.bind(this);
    this._boundBeforeUnload = this._onBeforeUnload.bind(this);
    window.addEventListener('keydown', this._boundKeyHandler);
    window.addEventListener('beforeunload', this._boundBeforeUnload);
    this._boundLayoutSync = () => this._scheduleLayoutSync();
    window.addEventListener('resize', this._boundLayoutSync);
    window.visualViewport?.addEventListener('resize', this._boundLayoutSync);
    this._coach.connect(this);
    const unsubscribeSwitch = onAnimationsChange(() => this._syncAnimations());
    // OS reduced motion starting ends running effects the same way as the switch.
    const unsubscribeOs = onReducedMotionStart(() => this._onMotionSuppressed());
    this._unsubscribeAnimations = () => {
      unsubscribeSwitch();
      unsubscribeOs();
    };
    this._syncAnimations();
    this.addEventListener('pointerdown', this._onInvitationControl, true);
    this.addEventListener('keydown', this._onInvitationControl, true);
    document.addEventListener('visibilitychange', this._onInvitationVisibility);
    window.addEventListener('focusout', this._onCopyFocusOut, true);
  }

  disconnectedCallback(): void {
    this._managingLights = false;
    this._previewController.disconnect();
    this._leaveDraftContext(true);
    if (this._saving) this._saveIssue = 'uncertain';
    this._contextGeneration++;
    this._loadGeneration++;
    this._recoveryGeneration++;
    this._savedRead = null;
    this._saveReview = null;
    this._load = { ...this._load, loading: false };
    this._commandFocusVersion++;
    this._pendingCommandFocus = null;
    this._clearToolbarHost();
    this._endLightGesture(false);
    this._layoutObserver?.disconnect();
    this._layoutObserver = null;
    this._layoutNodes = [];
    this._pendingNarrowLayout = null;
    this._pendingBesideLights = null;
    this._releaseEditLayout();
    this._dismissInvitation();
    // The by-itself offer stays remembered: a re-attached card shows it again after its reload.
    this._suggestion = null;
    this._invitationObserver?.disconnect();
    this._invitationGraph = null;
    this._invitationMotionUnsubscribe?.();
    this._invitationMotionUnsubscribe = null;
    if (this._invitationHintTimer !== null) clearTimeout(this._invitationHintTimer);
    this._invitationHintTimer = null;
    this._clearWatchHintTimer();
    this._invitationEditHint = null;
    this._invitationTogether = false;
    this._clearCanvasHelpNotice();
    this.removeEventListener('pointerdown', this._onInvitationControl, true);
    this.removeEventListener('keydown', this._onInvitationControl, true);
    document.removeEventListener('visibilitychange', this._onInvitationVisibility);
    this._unsubscribeAnimations?.();
    this._unsubscribeAnimations = null;
    window.removeEventListener('focusout', this._onCopyFocusOut, true);
    super.disconnectedCallback();
    this._stopDrawIn();
    this._stopDrawOut();
    this._clearMembershipStatus();
    if (this._previewActive) this._stopPreview();
    this._clearPresetGraphTrial();
    this._setMembershipOpen(false);
    this._coach.disconnect();
    this._previewController.disconnect();
    this._editGesture = null;
    if (this._boundKeyHandler) {
      window.removeEventListener('keydown', this._boundKeyHandler);
    }
    if (this._boundBeforeUnload) {
      window.removeEventListener('beforeunload', this._boundBeforeUnload);
    }
    if (this._boundLayoutSync) {
      window.removeEventListener('resize', this._boundLayoutSync);
      window.visualViewport?.removeEventListener('resize', this._boundLayoutSync);
    }
    if (this._layoutFrame !== null) {
      cancelAnimationFrame(this._layoutFrame);
      this._layoutFrame = null;
    }
    // A disconnect mid-confirmation must not leave the card stuck. The backend
    // re-fetch never confirmed, so settle the pending saveCurves() awaiter as a
    // failure BEFORE the reset — `reset` -> idle would otherwise make the guard
    // (via _dispatchSave -> onLeaveConfirming) settle it as 'confirmed'. Then
    // drop the load flag and leave `confirming` so a reconnected card has live
    // controls. settleError() must run before the reset dispatch; dispose()
    // (timers + a final idempotent settle) runs last.
    if (this._saving) {
      this._saveGuard.settleError();
      this._load = {
        ...this._load,
        loading: false,
        loaded: false,
        reloadAfterLoadEntityId: undefined,
      };
      this._dispatchSave({ type: 'reset' });
    }
    this._saveGuard.dispose();
    this._stopCurveAnimation();
    this._stopRipple();
  }

  private _commandButtons(): Map<string, HTMLButtonElement> {
    const buttons = new Map<string, HTMLButtonElement>();
    for (const root of [this.renderRoot, this._activeToolbarHost]) {
      if (!root) continue;
      const roots: (Element | DocumentFragment)[] = [root];
      for (const element of root.querySelectorAll('curve-footer, curve-scrubber'))
        if ((element as LitElement).renderRoot) roots.push((element as LitElement).renderRoot);
      for (const scope of roots) {
        for (const name of [
          'preview-toggle-btn',
          'btn-save',
          'btn-undo',
          'more-button',
          'edit-button',
          'done-button',
          'invitation-replay',
          'command-retry',
        ]) {
          for (const button of scope.querySelectorAll<HTMLButtonElement>(`.${name}`)) {
            // Copies can exist for narrow and wide layouts; the visible one wins.
            if (!buttons.has(name) || button.getClientRects().length > 0) buttons.set(name, button);
          }
        }
        const cancel = scope.querySelector<HTMLButtonElement>('[aria-label="Cancel changes"]');
        if (cancel) buttons.set('cancel', cancel);
      }
    }
    return buttons;
  }

  private _exitFocusBeforeUpdate: { active: HTMLElement; slot: HTMLElement } | null = null;

  protected willUpdate(changedProps: Map<PropertyKey, unknown>): void {
    super.willUpdate(changedProps);
    const path = this._activeFocusPath();
    const slot = path
      .map((node) => node.closest<HTMLElement>('.exit-slot'))
      .find(
        (node) =>
          node && (this.renderRoot.contains(node) || this._activeToolbarHost?.contains(node))
      );
    const active = path.at(-1);
    // Show me how's Done and Replay return focus through the help dismissal path.
    this._exitFocusBeforeUpdate =
      slot && active instanceof HTMLElement && !active.classList.contains('invitation-dismiss')
        ? { active, slot }
        : null;
    this.dataset.mode = this.editMode ? 'edit' : 'view';
    if (
      this._hoveredCurveId !== null &&
      !this._curves.some((curve) => curve.entityId === this._hoveredCurveId)
    )
      this._hoveredCurveId = null;
    if (this._suggestion && this._suggestion.source !== this._curves) this._suggestion = null;
    if (this.editMode) this._suggestionOffer = false;
    // Its tip is gone, whoever closed it: a later tip draws its chips again.
    if (this._savedSuggestionTip && this._coach.phase !== 'complete')
      this._savedSuggestionTip = false;
    if (
      this._dockHold !== null &&
      (!this.editMode || changedProps.has('_narrowLayout') || changedProps.has('_besideLights'))
    )
      this._dockHold = null;
    // Chips and Undo exist once: a layout switch removes the focused copy and draws another.
    if (
      !changedProps.has('_narrowLayout') &&
      !changedProps.has('toolbarHost') &&
      !changedProps.has('_besideLights')
    )
      return;
    this._commandFocusVersion++;
    const focused = (element: Element) =>
      (element.getRootNode() as Document | ShadowRoot).activeElement === element;
    for (const [name, button] of this._commandButtons()) {
      if (focused(button)) {
        this._pendingCommandFocus = name;
        return;
      }
    }
    const chip = this._shapeChips().find(focused);
    if (chip) this._pendingCommandFocus = `chip:${chip.dataset.preset}`;
  }

  /** Every shape chip drawn now, under Room or in a header. */
  private _shapeChips(): HTMLButtonElement[] {
    return [this.renderRoot, this._activeToolbarHost].flatMap((root) =>
      root ? [...root.querySelectorAll<HTMLButtonElement>('.shape-chip[data-preset]')] : []
    );
  }

  private async _restoreCommandFocus(): Promise<void> {
    const name = this._pendingCommandFocus;
    if (!name) return;
    this._pendingCommandFocus = null;
    const version = this._commandFocusVersion;
    const roots = [this.renderRoot, this._activeToolbarHost];
    await Promise.all(
      roots.flatMap((root) =>
        root
          ? [...root.querySelectorAll('curve-footer, curve-scrubber')].map(
              (element) => (element as LitElement).updateComplete
            )
          : []
      )
    );
    if (!this.isConnected || version !== this._commandFocusVersion) return;
    if (name.startsWith('chip:')) {
      const chips = this._shapeChips().filter((chip) => chip.dataset.preset === name.slice(5));
      (chips.find((chip) => chip.getClientRects().length > 0) ?? chips[0])?.focus({
        preventScroll: true,
      });
      return;
    }
    this._commandButtons().get(name)?.focus({ preventScroll: true });
  }

  protected updated(changedProps: Map<PropertyKey, unknown>): void {
    super.updated(changedProps);
    const exitFocus = this._exitFocusBeforeUpdate;
    this._exitFocusBeforeUpdate = null;
    this._syncInvitation();
    this._observeLayout();
    this._syncDockHold();
    if (
      this._lightGesture &&
      (!this._canEditCurves ||
        this._lightGesture.roomValue !== this._effectiveScrubberPosition ||
        !this._curves.some((curve) => curve.entityId === this._lightGesture?.entityId))
    )
      this._endLightGesture();

    if (
      changedProps.has('_curves') ||
      changedProps.has('_originalCurves') ||
      changedProps.has('_cancelAnimating')
    ) {
      const dirty = this._isDirty;
      if (dirty !== this._lastEmittedDirtyState) {
        this._lastEmittedDirtyState = dirty;
        this.dispatchEvent(
          new CustomEvent('curve-dirty-state', {
            detail: { dirty, entityId: this._entityId },
            bubbles: true,
            composed: true,
          })
        );
        if (dirty) {
          this._dispatchSave({ type: 'dirty' });
        }
      }
    }
    // Tutorial frames change no layout; resize observers still re-measure if
    // something else moves the graph meanwhile.
    const frameOnly = this._invitationFrame && changedProps.size === 0;
    this._invitationFrame = false;
    if (!frameOnly) this._scheduleLayoutSync();
    this._syncToolbarHost();
    if (exitFocus) void this._restoreExitFocus(exitFocus);
    this._syncWatchHintTimer();
    void this._restoreCommandFocus();
  }

  /** Keep keyboard work in the exit slot when its focused control is replaced or disabled. */
  private async _restoreExitFocus({
    active,
    slot,
  }: {
    active: HTMLElement;
    slot: HTMLElement;
  }): Promise<void> {
    const currentSlot = this._visible<HTMLElement>('.exit-slot');
    const footer = currentSlot?.querySelector<CurveFooter>('curve-footer');
    await footer?.updateComplete;
    if (!this.isConnected || !currentSlot?.isConnected) return;
    if (active.isConnected && active !== slot && !active.matches(':disabled')) return;
    const focused = this._activeFocusPath().at(-1);
    if (focused && focused !== document.body && focused !== active && focused !== slot) return;
    const button =
      currentSlot.querySelector<HTMLButtonElement>('button:not(:disabled)') ??
      footer?.renderRoot.querySelector<HTMLButtonElement>('button:not(:disabled)');
    // While saving/cancelling the slot holds focus; Saved has no action, so use ⋮.
    const target =
      button ??
      (this._saving || this._cancelAnimating
        ? currentSlot
        : this._visible<HTMLElement>('.more-button'));
    target?.focus({ preventScroll: true });
  }

  /** A widened plot moves its edges without resizing the graph box. */
  private _onPlotResize = (): void => this._scheduleLayoutSync();

  private _scheduleLayoutSync(): void {
    if (this._layoutFrame !== null) return;
    this._layoutFrame = requestAnimationFrame(() => {
      this._layoutFrame = null;
      const beside = this._pendingBesideLights;
      this._pendingBesideLights = null;
      if (beside !== null && beside !== this._besideLights) this._besideLights = beside;
      const narrow = this._pendingNarrowLayout;
      this._pendingNarrowLayout = null;
      if (narrow !== null && narrow !== this._narrowLayout) {
        // Rendering changes the observed dock and ancestor card dimensions.
        // Apply the mode outside ResizeObserver delivery to avoid a loop.
        this._endLightGesture();
        this._narrowLayout = narrow;
        return;
      }
      this._syncRoomAxis();
      this._syncRailFill();
    });
  }

  /**
   * The sidebar list fills the space below its controls on phones or beside
   * the graph on wide screens. Use the unscrolled top so scrolling never
   * changes the height budget.
   */
  private _syncRailFill(): void {
    const workspace = this.renderRoot.querySelector<HTMLElement>('.workspace');
    if (!workspace) return;
    // The sidebar only: `embedded` is chrome, and a dashboard card never grows past its graph.
    if (!this._embedded || this.draftSurface !== 'sidebar') {
      workspace.style.removeProperty('--lightener-rail-fill');
      return;
    }
    const fitLegend =
      getComputedStyle(workspace).getPropertyValue('--lightener-fit-legend-to-viewport').trim() ===
      '1';
    const legend = fitLegend ? workspace.querySelector('curve-legend') : null;
    const start = legend ?? workspace;
    let top = start.getBoundingClientRect().top;
    for (let node: Node | null = start.parentNode; node; ) {
      if (node instanceof Element) top += node.scrollTop;
      node = node.parentNode ?? (node instanceof ShadowRoot ? node.host : null);
    }
    // The panel's bottom padding includes the safe-area inset.
    const root = this.getRootNode();
    const hostPadding =
      root instanceof ShadowRoot ? parseFloat(getComputedStyle(root.host).paddingBottom) : NaN;
    if (legend) {
      // Pinch zoom shrinks the visible height by its scale; the on-screen keyboard does not.
      const vv = window.visualViewport;
      const viewportHeight = vv ? vv.height * vv.scale : window.innerHeight;
      // Messages below the list (a failed Delete group, Add or remove lights results) stay on screen.
      const trailing = Math.max(
        0,
        this.getBoundingClientRect().bottom - legend.getBoundingClientRect().bottom
      );
      legend.fitListToViewport(viewportHeight - top - (hostPadding || 0) - trailing);
      // Written after every read above. The on-screen keyboard changes the visible viewport
      // without changing CSS viewport units, so the stylesheet sizes the graph from this.
      setStyleIfChanged(workspace, '--lightener-viewport-height', `${viewportHeight}px`);
      return;
    }
    const gap = Number.isFinite(hostPadding)
      ? hostPadding
      : parseFloat(getComputedStyle(this).getPropertyValue('--lightener-rail-bottom-gap'));
    const fill = Math.floor(window.innerHeight - top - (Number.isFinite(gap) ? gap : 28));
    workspace.style.setProperty('--lightener-rail-fill', `${Math.max(0, fill)}px`);
    // A short screen sizes the graph from this too, so a phone turned on its
    // side never keeps the height measured while it stood upright.
    const vv = window.visualViewport;
    setStyleIfChanged(
      workspace,
      '--lightener-viewport-height',
      `${vv ? vv.height * vv.scale : window.innerHeight}px`
    );
  }

  private _observeLayout(): void {
    if (typeof ResizeObserver === 'undefined') return;
    this._layoutObserver ??= new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target.classList.contains('card') && entry.contentRect.width > 0) {
          this._pendingNarrowLayout = entry.contentRect.width < 860;
          this._pendingBesideLights = entry.contentRect.width >= TWO_LANE_MIN_WIDTH;
        }
      }
      this._scheduleLayoutSync();
    });
    const nodes = [...this.renderRoot.querySelectorAll('.card, .main-stack, .control-dock')];
    const shell = this.toolbarHost?.closest('.shell');
    // A sidebar notice can shift the card without resizing its controls.
    if (shell) nodes.push(shell);
    if (
      nodes.length === this._layoutNodes.length &&
      nodes.every((node, i) => node === this._layoutNodes[i])
    )
      return;
    this._layoutObserver.disconnect();
    this._layoutNodes = nodes;
    for (const node of nodes) this._layoutObserver.observe(node);
  }

  /** The stylesheet owns the rule; this only hands it the height measured at adoption. */
  private _syncDockHold(): void {
    const dock = this.renderRoot.querySelector<HTMLElement>('.control-dock');
    if (!dock) return;
    if (this._dockHold === null) dock.style.removeProperty('--lightener-dock-hold');
    else dock.style.setProperty('--lightener-dock-hold', `${this._dockHold}px`);
  }

  /** The Room grip sits under the plot's edges in every layout. */
  private _syncRoomAxis(): void {
    const dock = this.renderRoot.querySelector<HTMLElement>('.control-dock');
    const room = dock?.querySelector<HTMLElement>('curve-scrubber');
    const graph = this.renderRoot.querySelector('curve-graph');
    const svg = graph?.renderRoot?.querySelector('svg');
    const plot = svg?.querySelector<SVGRectElement>('.plot-frame');
    const matrix = svg?.getScreenCTM?.();
    if (!dock || !room || !svg || !plot || !matrix || typeof DOMPoint === 'undefined') return;
    const left = new DOMPoint(plot.x.baseVal.value, 0).matrixTransform(matrix).x;
    const right = new DOMPoint(plot.x.baseVal.value + plot.width.baseVal.value, 0).matrixTransform(
      matrix
    ).x;
    // Every layout read first, then the writes.
    const bounds = room.getBoundingClientRect();
    const surface = dock.querySelector<HTMLElement>('.room-surface');
    const tick = svg.querySelector<SVGTextElement>('.tick-label[text-anchor="middle"]');
    const baseline = tick?.y?.baseVal?.numberOfItems ? tick.y.baseVal.getItem(0).value : NaN;
    const size = tick ? parseFloat(getComputedStyle(tick).fontSize) : NaN;
    const svgBottom = svg.getBoundingClientRect().bottom;
    room.style.setProperty('--room-axis-left', `${Math.max(0, left - bounds.left)}px`);
    room.style.setProperty('--room-axis-right', `${Math.max(0, bounds.right - right)}px`);
    // A grown plot keeps native-size x labels; the grip follows them up.
    surface?.style.setProperty('--graph-pad-trim', `${bottomPadTrimFor(matrix.d)}px`);
    // The compact Room caption starts just under the x labels' descenders.
    if (surface && Number.isFinite(baseline) && Number.isFinite(size) && svgBottom > 0) {
      const inkBottom = matrix.f + matrix.d * (baseline + size * TICK_DESCENT_EM);
      // Whole pixels: the dock hold and row positions are measured in them.
      surface.style.setProperty(
        '--room-tuck',
        `${Math.max(0, Math.floor(svgBottom - inkBottom - 1))}px`
      );
    }
  }

  private _setPresetGraphTrial(preset: PresetDef | null): void {
    if (this._presetGraphTrial?.id === preset?.id) return;
    this._presetGraphTrial = preset;
    this.dispatchEvent(
      new CustomEvent('preset-trial-change', {
        detail: { presetId: preset?.id ?? null },
        bubbles: true,
        composed: true,
      })
    );
  }

  private _clearPresetGraphTrial(): void {
    this._pendingPresetGraphTrial = null;
    this._hoveredPresetGraphTrial = null;
    this._focusedPresetGraphTrial = null;
    this._setPresetGraphTrial(null);
    this._lastPresetPointerType = null;
  }

  private _dismissCoach(event?: Event): void {
    const escapePath =
      event instanceof KeyboardEvent && event.key === 'Escape' ? event.composedPath() : null;
    this._savedSuggestionTip = false;
    this._coach.dismiss();
    void this.updateComplete.then(() => {
      if (escapePath) {
        const focused = this._activeFocusPath().at(-1);
        if (
          focused &&
          focused !== document.body &&
          focused.isConnected &&
          !escapePath.includes(focused)
        ) {
          return;
        }
      }
      this._focusHelpButton();
    });
  }

  private _rememberPresetPointer(event: PointerEvent): void {
    this._lastPresetPointerType = event.pointerType;
  }

  private _startPresetGraphTrial(preset: PresetDef, event?: Event): void {
    if (this._invitation.curve) return;
    const pointerType =
      event && 'pointerType' in event
        ? String((event as PointerEvent).pointerType)
        : this._lastPresetPointerType;
    if (pointerType === 'touch') return;
    if (!this._canShowPresetGraphTrial && !this._drawIn) return;
    this._coach.stopShimmer();
    if (event?.type === 'pointerenter') this._hoveredPresetGraphTrial = preset;
    if (event?.type === 'focus') this._focusedPresetGraphTrial = preset;
    if (this._drawIn) {
      this._pendingPresetGraphTrial = preset;
      return;
    }
    if (!this._canShowPresetGraphTrial) return;
    this._setPresetGraphTrial(preset);
  }

  private _endPresetGraphTrial(preset: PresetDef, event: Event): void {
    if (event.type === 'blur') {
      if (this._focusedPresetGraphTrial?.id === preset.id) this._focusedPresetGraphTrial = null;
    } else if (this._hoveredPresetGraphTrial?.id === preset.id) {
      this._hoveredPresetGraphTrial = null;
    }
    // The remembered pointer type only stands in for the synthetic focus that
    // follows a tap/click on this button. Once the pointer or focus leaves,
    // drop it so a later keyboard focus isn't suppressed by a stale 'touch'.
    this._lastPresetPointerType = null;
    const remaining = this._hoveredPresetGraphTrial ?? this._focusedPresetGraphTrial;
    if (remaining) this._startPresetGraphTrial(remaining);
    else this._clearPresetGraphTrial();
  }

  private _applyPreset(preset: PresetDef): void {
    this._dismissInvitation();
    if (this._cancelAnimating || this._saving || this._membershipLocked) return;
    // End a held graph drag first, so it cannot move a point of the new shape.
    this.renderRoot.querySelector<CurveGraph>('curve-graph')?.cancelInteraction();
    this._completeDragMaybeReload();
    const selectedCurve = this._selectedCurve;
    if (!selectedCurve) {
      this._clearPresetGraphTrial();
      return;
    }
    this._requestEdit();
    const selectedCurveId = selectedCurve.entityId;
    const nextCurves = applyPresetToCurves(this._curves, selectedCurveId, preset.controlPoints);
    this._clearPresetGraphTrial();
    if (curvesEqual(nextCurves, this._curves)) {
      return;
    }
    // Read before the commit replaces the points: a running ripple's frame, if any.
    // With the moment off nothing is read, so a chip click runs the code it always did.
    const shown = momentPlays(this._joy, 'ripple', this.motionOff)
      ? this._shownShape(selectedCurve)
      : null;
    this._commitCurveEdit(nextCurves);
    this._startRipple(selectedCurveId, shown);
    this._coach.afterEdit();
  }

  /** The running ripple while its light still holds the points it committed, else null. */
  private get _liveRipple(): Ripple | null {
    const ripple = this._ripple;
    const current = ripple && this._curves.find((c) => c.entityId === ripple.entityId);
    return ripple && current?.controlPoints === ripple.committed ? ripple : null;
  }

  /** The shape a curve shows: a running ripple's frame, else its own points. */
  private _shownShape(curve: LightCurve): RippleShape {
    const ripple = this._liveRipple;
    return ripple?.entityId === curve.entityId ? ripple.shown : drawnShape(curve.controlPoints);
  }

  /**
   * Joy moment `ripple`: the light's new shape is already the data; only the
   * drawing moves from `shown` to it, point by point from the left. Its own
   * frame loop, so input is never blocked. `shown` is null when the moment
   * does not play (flag off or reduced motion): then it only ends a ripple.
   */
  private _startRipple(entityId: string, shown: RippleShape | null): void {
    this._stopRipple();
    if (!shown) return;
    const committed = this._curves.find((c) => c.entityId === entityId)?.controlPoints;
    if (!committed) return;
    const span = rippleSpan(shown, drawnShape(committed));
    this._ripple = { entityId, committed, shown: rippleFrame(span, 0) };
    this._cancelRippleLoop = startFrameLoop(
      rippleDurationMs(span),
      (elapsed) => {
        // The light's points were replaced (a drag, an add, a reload) or reduced
        // motion came on: the data is already right, so just stop drawing.
        if (!this._liveRipple || motionSuppressed(this.motionOff)) {
          this._stopRipple();
          return;
        }
        this._ripple = { entityId, committed, shown: rippleFrame(span, elapsed) };
      },
      () => this._stopRipple()
    );
  }

  private _stopRipple(): void {
    this._cancelRippleLoop?.();
    this._cancelRippleLoop = null;
    this._ripple = null;
  }

  /** A press on a point of the rippling light ends the ripple, so the drag starts where the point really is. */
  private _onGraphPointerDown = (e: PointerEvent): void => {
    // Only the primary button starts a drag in the graph.
    if (e.button !== 0) return;
    const ripple = this._liveRipple;
    if (!ripple) return;
    const curveIdx = (e.composedPath()[0] as Element | undefined)?.getAttribute?.('data-curve');
    if (curveIdx == null) return;
    if (this._curves[Number(curveIdx)]?.entityId === ripple.entityId) this._stopRipple();
  };

  private _onRoomEdgeGrab = (e: CustomEvent<PointerEvent>): void => {
    this._dismissInvitation();
    this.renderRoot.querySelector('curve-scrubber')?.grab(e.detail);
  };

  /** The one curve the graph draws mid-animation, or null. */
  private get _curveFrame(): CurveFrame | null {
    if (this._invitation.curveFrame) return this._invitation.curveFrame;
    const morph = this._morphLine;
    if (morph) {
      return {
        entityId: morph.entityId,
        pieces: blendPieces(morph.from, morph.to, morph.t),
        knots: null,
      };
    }
    const ripple = this._liveRipple;
    if (!ripple) return null;
    return {
      entityId: ripple.entityId,
      pieces: ripple.shown.pieces,
      knots: rippleKnots(ripple.committed, ripple.shown),
    };
  }

  private _matchingPresetId(curve: LightCurve): string | null {
    return CURVE_PRESETS.find((preset) => sameShape(curve, preset))?.id ?? null;
  }

  private _presetChipLabel(preset: PresetDef): string {
    return UI.presets.chipLabels[preset.id as keyof typeof UI.presets.chipLabels] ?? preset.name;
  }

  private _renderPresetSparkline(preset: PresetDef) {
    return html`
      <svg class="shape-chip-spark" viewBox="0 0 64 40" aria-hidden="true">
        <polyline
          points=${presetPolylinePoints(preset)}
          fill="none"
          stroke="var(--accent, #2563eb)"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        ></polyline>
      </svg>
    `;
  }

  private _renderShapeChips() {
    const selected = this._selectedCurve;
    if (!selected || !this._isAdmin || this._membershipLocked) return nothing;
    // Edit only; the example and the tips may still point at a chip from View.
    if (
      !this._editLayout &&
      !this._invitation.curve &&
      (this._coach.phase === 'inactive' || this._savedSuggestionTip)
    )
      return nothing;
    const currentPresetId = this._matchingPresetId(selected);
    const trialPresetId = this._isShowingPresetGraphTrial ? this._presetGraphTrial?.id : null;

    return html`
      <div class="shape-chip-bar" role="group" aria-label=${UI.presets.panelAria}>
        ${CURVE_PRESETS.map((preset) => {
          const isTrial = trialPresetId === preset.id;
          const isExample =
            this._invitation.presetHighlighted && preset.id === this._invitation.presetId;
          const isActive =
            !this._invitation.curve &&
            (isTrial || (!trialPresetId && currentPresetId === preset.id));
          return html`
            <button
              class="preset-option shape-chip ${isTrial ? 'trial' : ''} ${isActive
                ? 'active'
                : ''} ${isExample ? 'invitation-chip' : ''}"
              data-preset=${preset.id}
              aria-current=${isActive ? 'true' : nothing}
              aria-label=${`${preset.name}. ${isExample ? UI.invitation.forLight(selected.friendlyName) : UI.presets.chooseForLight(selected.friendlyName)}`}
              @pointerdown=${(event: PointerEvent) => this._rememberPresetPointer(event)}
              @pointerenter=${(event: PointerEvent) => this._startPresetGraphTrial(preset, event)}
              @pointerleave=${(event: PointerEvent) => this._endPresetGraphTrial(preset, event)}
              @pointercancel=${(event: PointerEvent) => this._endPresetGraphTrial(preset, event)}
              @focus=${(event: FocusEvent) => this._startPresetGraphTrial(preset, event)}
              @blur=${(event: FocusEvent) => this._endPresetGraphTrial(preset, event)}
              @click=${() => this._applyPreset(preset)}
            >
              ${this._renderPresetSparkline(preset)}
              <span class="shape-chip-name">${this._presetChipLabel(preset)}</span>
            </button>
          `;
        })}
      </div>
    `;
  }

  private _storedStateKey(entityId: string): string {
    return `lightener:curve-card:v1:${entityId}`;
  }

  private _readStoredState(
    entityId: string
  ): { selectedCurveId: string | null; scrubberPosition: number | null } | null {
    try {
      const raw = sessionStorage.getItem(this._storedStateKey(entityId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const selectedCurveId =
        typeof parsed.selectedCurveId === 'string' || parsed.selectedCurveId === null
          ? parsed.selectedCurveId
          : null;
      let scrubberPosition = null;
      if (typeof parsed.scrubberPosition === 'number' && isFinite(parsed.scrubberPosition)) {
        scrubberPosition = Math.round(Math.min(100, Math.max(0, parsed.scrubberPosition)));
      }
      return { selectedCurveId, scrubberPosition };
    } catch {
      return null;
    }
  }

  private _writeStoredState(
    entityId: string,
    partial: { selectedCurveId?: string | null; scrubberPosition?: number | null }
  ): void {
    // A user choice owns this session even when browser storage is unavailable.
    if (entityId === this._entityId) this._sessionStateInitialized = true;
    try {
      const existing = this._readStoredState(entityId) ?? {
        selectedCurveId: null,
        scrubberPosition: null,
      };
      const updated = { ...existing, ...partial };
      sessionStorage.setItem(this._storedStateKey(entityId), JSON.stringify(updated));
    } catch {
      // blocked or quota exceeded — ignore
    }
  }

  private _onKeyDown(e: KeyboardEvent): void {
    // The event path identifies this card even when HA shadow roots retarget focus to a host.
    const path = e.composedPath();
    const commandHost = path.find(
      (node): node is HTMLElement => node instanceof HTMLElement && toolbarOwners.has(node)
    );
    const owner = commandHost
      ? toolbarOwners.get(commandHost)
      : path.find((node) => node instanceof LightenerCurveCard);
    if (e.key === 'Escape') {
      // Escape belongs only to the original card/hosted commands in this event's
      // path. A render may remove focus before this window listener runs.
      if (e.defaultPrevented || owner !== this) return;
      if (this._invitation.curve) {
        e.preventDefault();
        if (this.experimentalFirstUse) this._dismissInvitation();
        else this._closeCanvasHelp();
      } else if (this._presetGraphTrial) {
        e.preventDefault();
        this._clearPresetGraphTrial();
      } else if (this._suggested && !this._escapeOwnedElsewhere(path)) {
        e.preventDefault();
        this._declineSuggestion();
      } else if (this._coach.phase !== 'inactive') {
        e.preventDefault();
        if (
          path.some((node) => node instanceof Element && node.classList.contains('coach-prompt'))
        ) {
          this._dismissCoach(e);
        } else {
          this._coach.dismiss();
        }
      } else if (this._escapeLeavesEditStep(path)) {
        // Draft-safe: clear the selection, then leave a clean Edit; never discard work.
        e.preventDefault();
        if (this._selectedCurveId !== null) this._clearSelection();
        else this.exitEditMode();
      }
      return;
    }
    if (
      e.defaultPrevented ||
      owner !== this ||
      e.isComposing ||
      e.altKey ||
      e.shiftKey ||
      !(e.ctrlKey || e.metaKey)
    )
      return;
    if (
      path.some((node) => {
        if (!(node instanceof HTMLElement)) return false;
        return (
          node.isContentEditable ||
          (node.hasAttribute('contenteditable') &&
            node.getAttribute('contenteditable') !== 'false') ||
          node instanceof HTMLTextAreaElement ||
          node instanceof HTMLSelectElement ||
          (node instanceof HTMLInputElement && node.type !== 'range')
        );
      })
    )
      return;

    const key = e.key.toLowerCase();
    if (key === 's') {
      // The editor owns Save even while clean or temporarily unable to save.
      e.preventDefault();
      if (this._canEditCurves && this._isDirty) this._onSave();
    }
    if (key === 'z' && this._canUndoCurves && this._undoStack.length > 0) {
      e.preventDefault();
      this._undo();
    }
  }

  /** A dialog, review, open ⋮, delete confirmation or text field owns Escape. */
  private _escapeOwnedElsewhere(path: EventTarget[]): boolean {
    if (this._membershipOpen || this._saveReview || this._moreOpen) return true;
    if (this.renderRoot.querySelector('curve-legend')?.confirmingDelete) return true;
    return path.some(
      (node) =>
        node instanceof HTMLElement &&
        (node.isContentEditable ||
          node instanceof HTMLTextAreaElement ||
          node instanceof HTMLSelectElement ||
          (node instanceof HTMLInputElement && node.type !== 'range'))
    );
  }

  /**
   * Whether Escape takes Edit one step back: only in Edit, with no dialog,
   * review, confirmation or text field owning the key, and only while that
   * step loses nothing (a selection to clear, or a clean draft to leave).
   */
  private _escapeLeavesEditStep(path: EventTarget[]): boolean {
    if (!this.editMode || !this._isAdmin) return false;
    if (this._escapeOwnedElsewhere(path)) return false;
    if (this._selectedCurveId !== null) return true;
    return !this._isDirty && !this._saving && !this._cancelAnimating;
  }

  private _onBeforeUnload(e: BeforeUnloadEvent): void {
    if (this._isDirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  }

  private async _tryLoadCurves(): Promise<void> {
    if (this._draftAuthStale) return;
    // Every response belongs to its load and group context, including A→B→A.
    const context = this._contextGeneration;
    // Skip if the current entity is already loaded, or a load is in flight.
    if (!needsLoad(this._load, this._entityId)) return;

    if (!this._hass || !this._entityId) {
      // No hass or entity yet — use mock data for dev/preview
      if (this._curves.length === 0) {
        const mock = createMockCurves();
        this._curves = mock;
        this._originalCurves = cloneCurves(mock);
        this._cleanVersion = this._dirtyVersion;
      }
      return;
    }

    const loadGeneration = ++this._loadGeneration;
    this._load = beginLoad(this._load);
    // Capture the entity we're loading so we can discard stale responses
    const requestedEntity = this._entityId;

    try {
      const result = await this._hass.callWS<{ entities: SavedEntities }>({
        type: 'lightener/get_curves',
        entity_id: requestedEntity,
      });

      if (context !== this._contextGeneration || loadGeneration !== this._loadGeneration) return;
      if (!validEntities(result.entities)) throw new Error(UI.guardedSave.invalidResponse);
      const snapshot = guardedSnapshot(result);
      if (this._membershipBaseline) {
        this._load = { ...this._load, loaded: true, loadedEntityId: requestedEntity };
        if (!snapshot) {
          this._saveIssue = 'incompatible';
          return;
        }
        if (!savedEntitiesEqual(snapshot.entities, this._membershipBaseline)) {
          this._saveIssue = 'conflict';
          return;
        }
        this._baseline = snapshot;
        this._rawBaseline = snapshot.entities;
        this._membershipBaseline = null;
        this._saveIssue = null;
        this._load = { ...this._load, loaded: true, loadedEntityId: requestedEntity };
        return;
      }
      const { state, action } = resolveSuccess(
        this._load,
        requestedEntity,
        this._entityId,
        this._isDirty
      );
      // Parse BEFORE committing the new load state. wsPayloadToCurves throws on
      // a malformed payload (e.g. missing `entities`); committing `state` first
      // would strand pendingReloadEntityId from a 'defer-dirty' transition on a
      // load that actually failed — a later cancel/undo would then drain it as a
      // spurious reload. Parsing first leaves the catch's resolveError working
      // on the pre-transition state. The eager parse on the defer-dirty path
      // still keeps a malformed dirty response failing loud, as before.
      let curves: LightCurve[] | undefined;
      if (action === 'apply' || action === 'defer-dirty') {
        curves = wsPayloadToCurves(result.entities, this._hass.states, CURVE_COLORS);
      }
      this._load = state;
      if (action === 'apply' || action === 'defer-dirty') {
        if (action === 'apply' && curves) {
          this._endLightGesture(false);
          this._curves = curves;
          this._originalCurves = cloneCurves(curves);
          this._baseline = snapshot;
          if (this._verifyAfterDiscard && snapshot) {
            this._draftLost = false;
            this._resumeUnverified = false;
            this._verifyAfterDiscard = false;
            this._draftNotice = null;
          }
          if (snapshot) this._knownEntryId = snapshot.config_entry_id;
          this._subscribeDraft();
          this._rawBaseline = structuredClone(result.entities);
          this._saveIssue = !this._isAdmin ? 'readonly' : snapshot ? null : 'incompatible';
          this._cleanVersion = this._dirtyVersion;

          // Hydrate once per group, after members arrive. A reload/reconnect or
          // an explicit choice (including deselection) must not reset selection.
          let firstOpen = false;
          if (
            !this._sessionStateInitialized &&
            this._curves.length > 0 &&
            this._selectedCurveId === null &&
            this._scrubberPosition === null
          ) {
            firstOpen = true;
            this._sessionStateInitialized = true;
            const stored = this._readStoredState(requestedEntity);
            this._invitationAutoAllowed =
              this.experimentalFirstUse &&
              this._config.firstRun === true &&
              !stored &&
              !hasInvitationProgress(requestedEntity) &&
              hasDefaultShapes(this._curves);
            if (stored) {
              // The editor opens in View, which shows no selected light; only
              // first-run guidance restores one, because it picks a light for its example.
              if (
                stored.selectedCurveId !== null &&
                this._config.firstRun === true &&
                this._coach.phase === 'choose_shape' &&
                canSelectCurve(this._curves, stored.selectedCurveId)
              ) {
                this._selectedCurveId = stored.selectedCurveId;
              }
              if (stored.scrubberPosition !== null) {
                this._scrubberPosition = stored.scrubberPosition;
              }
            } else if (this._invitationAutoAllowed) {
              // The experiment's example picks its own light.
              this._selectedCurveId = this._invitationTarget?.entityId ?? null;
            } else if (this._config.firstRun === true && this._coach.phase === 'choose_shape') {
              this._selectedCurveId = this._curves[0].entityId;
              this._writeStoredState(requestedEntity, {
                selectedCurveId: this._selectedCurveId,
              });
            }
          }
          this._syncFirstLight(firstOpen);
          void this.updateComplete.then(() => this._coach.maybeStartShimmer());
        }
      }
      // action 'discard' / 'run-queued-reload' need no curve write here;
      // finishLoad() below issues any follow-up reload.
    } catch (err) {
      if (context !== this._contextGeneration || loadGeneration !== this._loadGeneration) return;
      const { state, discarded } = resolveError(
        this._load,
        requestedEntity,
        this._entityId,
        String(err)
      );
      this._load = state;
      if (!discarded) {
        console.error('[Lightener] Failed to load curves:', err);
      }
    } finally {
      if (context !== this._contextGeneration || loadGeneration !== this._loadGeneration) return;
      const { state, followUp } = finishLoad(this._load, requestedEntity, this._entityId);
      this._load = state;
      // followUp: 'reload-changed-entity' (entity switched mid-flight) or
      // 'run-queued-reload' (a reload was queued for this entity).
      if (followUp !== 'none') {
        void this._tryLoadCurves();
      }
    }
  }

  // --- Event handlers ---

  private _onScrubberMove(e: CustomEvent<ScrubberMove>): void {
    if (!this._canEditCurves || !Number.isFinite(e.detail.position)) return;
    this._endLightGesture();
    this._dismissInvitation();
    this._invitationTogether = false;
    this._clearPresetGraphTrial();
    const position = Math.min(100, Math.max(0, e.detail.position));
    this._scrubberPosition = position;
    if (this._load.loadedEntityId) {
      this._writeStoredState(this._load.loadedEntityId, { scrubberPosition: position });
    }
    if (this._previewActive) {
      this._previewLights(position);
    }
  }

  private _onScrubberStart(): void {
    this._endLightGesture();
    this._dismissInvitation();
  }

  private _onScrubberEnd(): void {
    // Preview follows the explicit Watch switch; a finished Room move only acknowledges.
    this._ackWatch();
  }

  private _onPreviewToggle = (): void => {
    if (!this._canEditCurves && !this._previewActive) return;
    this._endLightGesture();
    this._dismissInvitation();
    this._clearPresetGraphTrial();
    if (this._previewActive) {
      this._stopPreview();
    } else {
      // Suggested shapes become the draft first, and only when the preview can start.
      if (this._suggested) {
        if (!this._previewController.canStart) return;
        if (!this._previewController.lightsFree) {
          // Another editor holds some of these lights: say so and keep the suggestion as it is.
          this._previewController.refuseOverlap();
          return;
        }
      }
      this._adoptSuggestion();
      this._startPreview();
    }
  };

  private _startPreview = (): void => {
    this._previewController.start();
  };

  private _stopPreview = (): void => {
    void this._previewController.stop();
  };

  private async _settlePreviewForMembership(): Promise<boolean> {
    const context = this._contextGeneration;
    await this._previewController.stop();
    if (context !== this._contextGeneration || !this.isConnected) return false;
    if (this._previewController.mutationBlocked) {
      this._manageError = UI.restoration.operationBlocked;
      return false;
    }
    if (this._previewController.blocked) {
      this._manageError = UI.restoration.membershipBlocked;
      return false;
    }
    return true;
  }

  private _refreshActivePreview(force = false): void {
    this._previewController.refresh(force);
  }

  private _previewLights(position: number, force = false): void {
    this._previewController.previewLights(position, force);
  }

  // Preview a single light, holding every other light. Used while editing one
  // curve so the edited light tracks the point under the user's finger instead
  // of only ever showing its value at the global scrubber. Pass `value` (the
  // dragged point's target) to drive the light to that exact level.
  private _previewSingleLight(
    entityId: string,
    position: number,
    force = false,
    value?: number
  ): void {
    this._previewController.previewSingleLight(entityId, position, force, value);
  }

  private _onSelectCurve(e: CustomEvent): void {
    this._endLightGesture();
    this._dismissInvitation();
    if (this._hoveredCurveId !== e.detail.entityId) this._hoveredCurveId = null;
    if (this._cancelAnimating) return;
    const { entityId } = e.detail;
    // Always allow deselect of the currently-selected curve, even if it has
    // since gone missing (race during reload). Otherwise require the curve
    // to exist.
    if (entityId !== this._selectedCurveId && !canSelectCurve(this._curves, entityId)) return;
    this._clearPresetGraphTrial();
    this._selectedCurveId = toggleSelection(this._selectedCurveId, entityId);
    if (this._selectedCurveId !== null) this._requestEdit();
    if (this._storageEntityId) {
      this._writeStoredState(this._storageEntityId, { selectedCurveId: this._selectedCurveId });
    }
  }

  /** Hover only isolates a member light; selection, drafts and lights stay unchanged. */
  private _onHoverCurve(e: CustomEvent<{ entityId: string | null }>): void {
    const { entityId } = e.detail;
    this._hoveredCurveId =
      entityId !== null && this._curves.some((curve) => curve.entityId === entityId)
        ? entityId
        : null;
  }

  /** "All lights" clears the selection through the row toggle path. */
  private _clearSelection(): void {
    const entityId = this._selectedCurveId;
    if (entityId === null) return;
    // The All lights row stays in place when pressed, so focus stays on it.
    this._onSelectCurve(new CustomEvent('select-curve', { detail: { entityId } }));
  }

  private _onFocusCurve(e: CustomEvent<LightLevelIntent>): void {
    this._endLightGesture();
    if (this._hoveredCurveId !== e.detail.entityId) this._hoveredCurveId = null;
    if (this._invitation.curve && e.detail.entityId === this._selectedCurveId) {
      this._invitation.freeze();
      return;
    }
    this._dismissInvitation();
    if (this._cancelAnimating) return;
    const { entityId } = e.detail;
    // Focus selects only an existing curve and never toggles (unlike
    // _onSelectCurve): re-focusing the active curve leaves it selected.
    if (!canSelectCurve(this._curves, entityId)) return;
    this._clearPresetGraphTrial();
    this._selectedCurveId = entityId;
    if (this._storageEntityId) {
      this._writeStoredState(this._storageEntityId, { selectedCurveId: this._selectedCurveId });
    }
  }

  /** A light-row bar tap, Enter or Space selects that light for editing; graph focus does not. */
  private _onLightRowFocus(event: CustomEvent<LightLevelIntent>): void {
    this._onFocusCurve(event);
    if (this._selectedCurveId === event.detail.entityId) this._requestEdit();
  }

  private _onLightLevelStart(event: CustomEvent<LightLevelIntent>): void {
    this._endLightGesture();
    this.renderRoot.querySelector<CurveGraph>('curve-graph')?.cancelInteraction();
    this._completeDragMaybeReload();
    this._dismissInvitation();
    const { entityId } = event.detail;
    // The position on screen: a suggestion draws Room at its own until it is adopted.
    const position = Math.round(this._editRoomPosition);
    if (
      !this._canEditCurves ||
      this._load.loading ||
      !this._entityId ||
      this._load.loadedEntityId !== this._entityId ||
      position <= 0 ||
      !canSelectCurve(this._curves, entityId)
    )
      return;
    this._onFocusCurve(event);
    this._holdEditLayout();
    this._requestEdit();
    this._stopRipple();
    const points = this._curves.find((curve) => curve.entityId === entityId)!.controlPoints;
    this._editGesture = {
      kind: 'light',
      undoPushed: false,
      entityId,
      groupId: this._entityId,
      position,
      roomValue: this._effectiveScrubberPosition,
      startingPoints: points.map((point) => ({ ...point })),
      startingTarget: sampleCurveAt(points, position),
      dirtyVersion: this._dirtyVersion,
      // Entries are immutable deep snapshots; only the stack container changes.
      undoStack: this._undoStack.slice(),
    };
  }

  private _onLightLevelInput(event: CustomEvent<LightLevelInput>): void {
    const gesture = this._lightGesture;
    if (!gesture || event.detail.entityId !== gesture.entityId) return;
    if (
      !this._canEditCurves ||
      this._load.loading ||
      gesture.groupId !== this._entityId ||
      gesture.roomValue !== this._effectiveScrubberPosition ||
      !canSelectCurve(this._curves, gesture.entityId)
    ) {
      this._endLightGesture();
      return;
    }
    const target = event.detail.target;
    if (!Number.isFinite(target)) return;
    const returning = target === gesture.startingTarget;
    const curve = this._curves.find((item) => item.entityId === gesture.entityId)!;
    // Restore this gesture's exact geometry before ordinary level rounding can
    // quantize a fractional response or leave an inserted knot behind.
    const next = returning
      ? sameShape(curve, { controlPoints: gesture.startingPoints })
        ? null
        : this._curves.map((item) =>
            item.entityId === gesture.entityId
              ? { ...item, controlPoints: gesture.startingPoints.map((point) => ({ ...point })) }
              : item
          )
      : setLightLevel(this._curves, gesture.entityId, gesture.position, target);
    if (!next) return;
    this._commitGestureEdit(next);
    this._coach.afterEdit();
    this._previewSingleLight(
      gesture.entityId,
      gesture.position,
      false,
      returning ? gesture.startingTarget : Math.round(Math.min(100, Math.max(0, target)))
    );
  }

  private _onLightLevelEnd(event: CustomEvent<LightLevelIntent>): void {
    this._releaseEditLayout();
    if (event.detail.entityId === this._lightGesture?.entityId) this._endLightGesture();
  }

  private _endLightGesture(reload = true): void {
    if (!this._lightGesture) return;
    if (reload) this._completeDragMaybeReload();
    else {
      this._restoreNetZeroLightGesture();
      this._editGesture = null;
    }
  }

  private _restoreNetZeroLightGesture(): void {
    const gesture = this._lightGesture;
    if (!gesture?.undoPushed) return;
    const points = this._curves.find((curve) => curve.entityId === gesture.entityId)?.controlPoints;
    if (!points || !sameShape({ controlPoints: points }, { controlPoints: gesture.startingPoints }))
      return;
    this._dirtyVersion = gesture.dirtyVersion;
    // A push at the 50-entry cap already evicted the oldest snapshot.
    this._undoStack = gesture.undoStack;
    if (!this._isDirty) this._coach.afterClean();
    // Re-enter the existing render and curve-dirty-state notification boundary.
    this._curves = [...this._curves];
  }

  // Graph movement starts on its first effective change; a bar has already
  // captured its light and room coordinate. Both commit through this boundary.
  private _commitGestureEdit(nextCurves: LightCurve[]): void {
    this._suppressDraftCapture = false;
    const gesture = (this._editGesture ??= { kind: 'point', undoPushed: false });
    const first = !gesture.undoPushed;
    if (first) {
      this._pushUndo();
      gesture.undoPushed = true;
    }
    this._curves = nextCurves;
    this._dirtyVersion++;
    if (first) this._checkpointDraft();
  }

  private _pushUndo(): void {
    pushEditUndo(this._undoStack, this._curves);
  }

  // Shared discrete-edit commit: snapshot undo, swap in the new curves, mark
  // dirty, and force-refresh the preview at the scrubber. Used by add / remove /
  // preset. Continuous edits use _commitGestureEdit for one Undo per gesture;
  // their handlers preview only the edited light at its exact target.
  private _commitCurveEdit(nextCurves: LightCurve[]): void {
    this._suppressDraftCapture = false;
    this._pushUndo();
    this._curves = nextCurves;
    this._dirtyVersion++;
    this._checkpointDraft();
    this._refreshActivePreview(true);
    this._ackWatch();
  }

  /**
   * Got it, or the snackbar's timeout: the note never returns in this browser.
   * Got it sends focus back to the switch.
   */
  private _dismissWatchHint(refocus = true): void {
    this._clearWatchHintTimer();
    recordWatchHintDismissed();
    this._watchHintDismissed = true;
    if (!refocus) return;
    void this.updateComplete.then(() =>
      this._commandButtons().get('preview-toggle-btn')?.focus({ preventScroll: true })
    );
  }

  private _clearWatchHintTimer(): void {
    if (this._watchHintTimer !== null) clearTimeout(this._watchHintTimer);
    this._watchHintTimer = null;
  }

  /** The snackbar leaves on its own; the popover waits for Got it. */
  private _syncWatchHintTimer(): void {
    if (this._watchHintMode !== 'snackbar') return this._clearWatchHintTimer();
    if (this._watchHintTimer !== null) return;
    this._watchHintTimer = setTimeout(() => {
      this._watchHintTimer = null;
      // Only move focus when it was on the note, so a timeout never steals it.
      const focused = (this.renderRoot as ShadowRoot).activeElement;
      if (this._watchHintMode === 'snackbar')
        this._dismissWatchHint(!!focused?.closest('.watch-hint'));
    }, WATCH_SNACKBAR_MS);
  }

  /** While watching, a finished change lets the lights whose brightness moved flicker. */
  private _ackWatch(): void {
    if (this._previewActive) this._watchAck++;
  }

  // End-of-drag bookkeeping shared by point-drop and long-press point-remove
  // (which skips point-drop): finish the transaction and, if a hass push was
  // suppressed mid-drag (no live load), pull the latest curves now.
  private _completeDragMaybeReload(): void {
    this._restoreNetZeroLightGesture();
    this._editGesture = null;
    this._checkpointDraft();
    this._ackWatch();
    if (this.isConnected && !this._load.loaded && this._hass) {
      this._tryLoadCurves();
    }
  }

  private _undo(): void {
    this._endLightGesture();
    this._dismissInvitation();
    if (!this._canUndoCurves || this._undoStack.length === 0) return;
    this._dirtyVersion++;
    this._clearPresetGraphTrial();
    // Undo keeps live preview active (unlike cancel, which stops it first), so
    // repush the preview at the current scrubber position once the restore
    // animation lands — otherwise real lights stay at the pre-undo brightness.
    this._animateCurvesTo(this._undoStack.pop()!, () => {
      this._refreshActivePreview(true);
      this._ackWatch();
    });
  }

  private _stopCurveAnimation(): void {
    this._curveAnimationGeneration++;
    if (this._cancelAnimFrame !== null) cancelAnimationFrame(this._cancelAnimFrame);
    this._cancelAnimFrame = null;
    this._finishCurveAnimation = null;
    this._cancelAnimating = false;
    this._morphLine = null;
  }

  /** Read current focus through every nested shadow root. */
  private _activeFocusPath(): Element[] {
    const path: Element[] = [];
    let focused = document.activeElement;
    while (focused) {
      path.push(focused);
      focused = focused.shadowRoot?.activeElement ?? null;
    }
    return path;
  }

  /** Move only focus that this animation is about to remove or disable. */
  private _retainAnimationFocus(): void {
    const path = this._activeFocusPath();
    const active = path.at(-1);
    const hosted = path.some((node) => this._activeToolbarHost?.contains(node));
    if (!active || (!path.includes(this) && !hosted)) return;
    // Watch has a header copy and a Room copy; either one is the same command.
    const command =
      [...this._commandButtons()].find(([, button]) => button === active)?.[0] ??
      (active.classList.contains('preview-toggle-btn') ? 'preview-toggle-btn' : undefined);
    const legendRoot = this.renderRoot.querySelector('curve-legend')?.renderRoot;
    // The delete confirmation leaves and ⋮'s management items disable while work is in progress.
    const disappearingManagement =
      (legendRoot?.contains(active) && active.matches('.delete-group-btn')) ||
      (active.matches('.suggest-shapes, .add-light-btn, .delete-group-btn') &&
        !!active.closest('.more-menu'));
    if (
      !disappearingManagement &&
      !active.classList.contains('hit-circle') &&
      !(active instanceof HTMLInputElement && active.type === 'range') &&
      (!command ||
        (command === 'btn-undo' && this._undoStack.length > 0) ||
        (command === 'preview-toggle-btn' && this._previewActive))
    )
      return;
    // Stay with the header controls or the rows under Room when one of them held focus.
    const group = path.reduceRight<HTMLElement | null>(
      (found, node) =>
        found ?? node.closest<HTMLElement>('.editor-toolbar, .edit-row, .message-line'),
      null
    );
    const slot = path.map((node) => node.closest<HTMLElement>('.exit-slot')).find(Boolean);
    const anchor = slot ?? group ?? this.renderRoot.querySelector<HTMLElement>('.card');
    anchor?.focus({ preventScroll: true });
  }

  /**
   * Animate curves from current state to endCurves over CANCEL_ANIM_DURATION_MS.
   * Shared by undo and cancel. onComplete runs after the final frame. A ripple
   * cut short this way hands its light's line to the animation, so that line
   * continues from the frame on screen instead of jumping to the data first.
   */
  private _animateCurvesTo(endCurves: LightCurve[], onComplete?: () => void): void {
    const startCurves = cloneCurves(this._curves);
    const frame = this._curveFrame;
    const endLine = frame && endCurves.find((curve) => curve.entityId === frame.entityId);
    const cutLine =
      frame && endLine
        ? {
            entityId: frame.entityId,
            from: frame.pieces,
            to: drawnShape(endLine.controlPoints).pieces,
          }
        : null;
    this._stopCurveAnimation();
    const generation = this._curveAnimationGeneration;
    this._retainAnimationFocus();
    this._stopRipple();
    this._morphLine = cutLine ? { ...cutLine, t: 0 } : null;
    this._cancelAnimating = true;
    const startTime = performance.now();

    // The final frame and everything that follows it. Runs once: on the last
    // frame, or at once when Animations is off or switches off mid-way.
    const land = (): void => {
      if (generation !== this._curveAnimationGeneration) return;
      this._curveAnimationGeneration++;
      if (this._cancelAnimFrame !== null) cancelAnimationFrame(this._cancelAnimFrame);
      this._cancelAnimFrame = null;
      this._finishCurveAnimation = null;
      this._morphLine = null;
      // Fresh objects, so the live curves never alias the undo or clean snapshot.
      this._curves = endCurves.map((curve) => ({ ...curve }));
      this._cancelAnimating = false;
      // If undo/cancel landed back at the clean state, sync versions so _isDirty is O(1).
      const landedClean = curvesEqual(this._curves, this._originalCurves);
      if (landedClean) {
        this._cleanVersion = this._dirtyVersion;
        this._coach.afterClean();
      }
      onComplete?.();
      this._checkpointDraft();
      if (landedClean) this._reloadPendingDirtyResponse();
    };
    if (motionSuppressed(this.motionOff)) {
      land();
      return;
    }
    this._finishCurveAnimation = land;

    const tick = (now: number) => {
      if (generation !== this._curveAnimationGeneration) return;
      // Reduced motion switched on mid-way: land at once.
      if (motionSuppressed(this.motionOff)) {
        land();
        return;
      }
      const elapsed = Math.max(0, now - startTime);
      const rawT = Math.min(elapsed / CANCEL_ANIM_DURATION_MS, 1);
      const t = easeOutCubic(rawT);
      // A frame can be stamped before startTime; the cut line still starts from the frame on screen.
      this._morphLine = cutLine && rawT < 1 ? { ...cutLine, t: Math.max(t, 0) } : null;

      const interpolated: LightCurve[] = endCurves.map((endCurve, ci) => {
        const startCurve = startCurves[ci];
        if (!startCurve) return endCurve;

        const startPts = startCurve.controlPoints;
        const endPts = endCurve.controlPoints;
        const points = interpolateControlPoints(startPts, endPts, t);

        // Extra end points snap in on final frame
        if (endPts.length > points.length && rawT >= 1) {
          for (let pi = points.length; pi < endPts.length; pi++) points.push({ ...endPts[pi] });
        }
        // Extra start points kept until final frame
        if (startPts.length > points.length && rawT < 1) {
          for (let pi = points.length; pi < startPts.length; pi++) points.push({ ...startPts[pi] });
        }

        points.sort((a, b) => a.lightener - b.lightener);
        return { ...endCurve, controlPoints: points };
      });

      this._curves = interpolated;

      if (rawT < 1) {
        this._cancelAnimFrame = requestAnimationFrame(tick);
      } else {
        land();
      }
    };

    this._cancelAnimFrame = requestAnimationFrame(tick);
  }

  private _onPointMove(e: CustomEvent): void {
    if (!this._canEditCurves) return;
    this._holdEditLayout();
    this._endLightGesture();
    this._clearPresetGraphTrial();
    const { curveIndex, pointIndex, lightener, target } = e.detail;
    const base = this._graphCurves;
    const point = base[curveIndex]?.controlPoints[pointIndex];
    if (point?.lightener === lightener && point.target === target) return;
    const nextCurves = movePointOnCurves(base, curveIndex, pointIndex, lightener, target);
    if (nextCurves === null) return;
    // Only a gesture that changes a shape enters Edit; a no-op or blocked one stays in View.
    this._requestEdit();

    // Auto-select the curve being dragged so others dim
    const draggedCurve = this._curves[curveIndex];
    if (draggedCurve && this._selectedCurveId !== draggedCurve.entityId) {
      this._selectedCurveId = draggedCurve.entityId;
      if (this._storageEntityId) {
        this._writeStoredState(this._storageEntityId, { selectedCurveId: this._selectedCurveId });
      }
    }
    this._commitGestureEdit(nextCurves);
    this._finishInvitation();
    this._coach.afterEdit();
    // Live-edit: drive the edited light to the dragged point's target so the
    // bulb tracks the user's finger. We pass `target` directly (not a curve
    // sample at `lightener`) so the origin point works too — its non-zero dim
    // floor samples to 0 at lightener 0, which would wrongly turn the light off
    // while you drag the floor up. Other lights hold; fall back to the all-lights
    // refresh only if the dragged curve can't be resolved.
    if (draggedCurve) {
      this._previewSingleLight(draggedCurve.entityId, lightener, false, target);
    } else {
      this._refreshActivePreview();
    }
  }

  private _onPointDrop(_e: CustomEvent): void {
    this._releaseEditLayout();
    if (this._lightGesture) return;
    this._completeDragMaybeReload();
  }

  private _onPointAdd(e: CustomEvent): void {
    if (!this._canEditCurves) return;
    this._endLightGesture();
    this._clearPresetGraphTrial();
    const { lightener, target, entityId } = e.detail;
    const targetEntityId = entityId ?? this._selectedCurveId;
    if (!targetEntityId) return;

    const next = addPointEdit(this._graphCurves, targetEntityId, lightener, target);
    if (next === null) return;
    this._requestEdit();

    // Discrete edit (not a drag): re-light all visible lights at the scrubber
    // position. Only point *movement* pushes a single light to its dragged
    // target; add/remove/presets stay scrubber-based.
    this._commitCurveEdit(next);
    this._finishInvitation();
    this._coach.afterEdit();
  }

  private _onPointRemove(e: CustomEvent): void {
    if (!this._canEditCurves) return;
    this._endLightGesture();
    this._clearPresetGraphTrial();
    // Long-press removal can skip point-drop, so run the same end-of-drag
    // bookkeeping (transaction completion + maybe-reload) here before applying the edit.
    this._completeDragMaybeReload();
    const { curveIndex, pointIndex } = e.detail;

    const next = removePointEdit(this._graphCurves, curveIndex, pointIndex);
    if (next === null) return;
    this._requestEdit();

    this._commitCurveEdit(next);
    this._finishInvitation();
    this._coach.afterEdit();
  }

  private async _onDeleteGroup(): Promise<void> {
    if (!this._hass || !this._entityId || this._managingLights || this._runtimeBlocked) return;
    this._clearPresetGraphTrial();
    if (
      (this._previewActive || this._previewController.blocked) &&
      !(await this._settlePreviewForMembership())
    )
      return;
    if (!this._isAdmin || this._runtimeBlocked || this._managingLights) return;
    const context = this._contextGeneration;
    const entityId = this._entityId;
    this._manageError = null;
    this._managingLights = true;
    try {
      const reg = (await this._hass.callWS({
        type: 'config/entity_registry/get',
        entity_id: entityId,
      })) as { config_entry_id?: string | null; platform?: string } | null;
      if (reg?.platform !== LIGHTENER_PLATFORM) {
        throw new LocalNotice(UI.legend.deleteWrongGroup);
      }
      const configEntryId = reg?.config_entry_id;
      if (!configEntryId) {
        throw new LocalNotice(UI.legend.deleteMissingEntry);
      }
      if (
        context !== this._contextGeneration ||
        !this.isConnected ||
        !this._isAdmin ||
        this._runtimeBlocked ||
        this._previewController.blocked
      )
        return;
      const settleMutation = this._previewController.beginMutation([]);
      if (!settleMutation) {
        this._manageError = UI.restoration.membershipBlocked;
        return;
      }
      // A successful HTTP response confirms this mutation settled. A failed or
      // lost response conservatively keeps its document reservation.
      await this._hass.callApi('DELETE', `config/config_entries/entry/${configEntryId}`);
      settleMutation();
      if (
        context !== this._contextGeneration ||
        !this.isConnected ||
        this._authInvalidated ||
        !this._isAdmin ||
        this._runtimeBlocked
      )
        return;
      this.discardNavigationDraft();
      // Standalone Lovelace card: no parent panel listens for the event, so
      // clear our own state immediately and surface a deleted-group view.
      // The panel handles its own teardown via _handleGroupDeleted (which
      // navigates away), so the deleted-group view is only seen when this
      // card is mounted directly in a Lovelace dashboard.
      // _groupDeleted gates _canManageLights and the render path, preventing
      // affordances (add light, manage mode) against a config entry that no
      // longer exists.
      this._curves = [];
      this._originalCurves = [];
      this._undoStack = [];
      // Mark the deleted group as cleanly loaded with no error so the render
      // path shows the deleted-group view, not a spinner or a load error.
      this._load = {
        ...this._load,
        loaded: true,
        loadedEntityId: entityId,
        loadError: null,
        loadErrorEntityId: undefined,
      };
      this._selectedCurveId = null;
      this._writeStoredState(entityId, { selectedCurveId: null });
      this._groupDeleted = true;
      this.dispatchEvent(
        new CustomEvent('lightener-group-deleted', {
          detail: { entityId, configEntryId },
          bubbles: true,
          composed: true,
        })
      );
    } catch (err) {
      console.error('[Lightener] Failed to delete group:', err);
      if (context === this._contextGeneration && this.isConnected && !this._authInvalidated)
        this._manageError = err instanceof LocalNotice ? err.message : UI.legend.deleteError;
    } finally {
      if (context === this._contextGeneration) this._managingLights = false;
    }
  }

  private async _openMembershipEditor(): Promise<void> {
    this._dismissInvitation();
    if (!this._canManageLights) return;
    this._hoveredCurveId = null;
    this._coach.interrupt();
    this._clearPresetGraphTrial();
    if (
      (this._previewActive || this._previewController.blocked) &&
      !(await this._settlePreviewForMembership())
    )
      return;
    if (!this._canManageLights) return;
    this._manageError = null;
    this._clearMembershipStatus();
    this._setMembershipOpen(true);
  }

  private _closeMembershipEditor(): Promise<void> {
    this._setMembershipOpen(false);
    return (async () => {
      await this.updateComplete;
      if (this._membershipOpen) return;
      const legend = this.renderRoot.querySelector('curve-legend') as
        | (HTMLElement & { renderRoot?: ShadowRoot; updateComplete?: Promise<boolean> })
        | null;
      await legend?.updateComplete;
      if (this._membershipOpen || !this.isConnected) return;
      this._focusMoreButton();
    })().catch((err: unknown) => this._reportMembershipFocusRestoreError(err));
  }

  private _reportMembershipFocusRestoreError(err: unknown): void {
    console.warn('[Lightener] Could not restore focus after closing Add or remove lights:', err);
  }

  private _onMembershipApplied(event: CustomEvent): void {
    if (!this._hass) return;
    const result = event.detail as {
      entities: Record<string, { brightness: Record<string, string> }>;
      added_entity_ids: string[];
    };
    this._baseline = null;
    this._membershipBaseline = structuredClone(result.entities);
    this._rawBaseline = structuredClone(result.entities);
    this._saveIssue = null;
    const previousIds = new Set(this._curves.map((curve) => curve.entityId));
    const previousCurves = this._curves;
    const previousSelection = this._selectedCurveId;
    this._stopDrawIn();
    this._stopDrawOut();
    this._curves = wsPayloadToCurves(result.entities, this._hass.states, CURVE_COLORS);
    const kept = new Set(this._curves.map((curve) => curve.entityId));
    const removed = previousCurves.flatMap((curve, index) =>
      !kept.has(curve.entityId) ? [{ curve, index }] : []
    );
    this._originalCurves = cloneCurves(this._curves);
    const added = new Set(
      this._curves
        .filter((curve) => !previousIds.has(curve.entityId))
        .map((curve) => curve.entityId)
    );
    this._cleanVersion = this._dirtyVersion;
    this._undoStack = [];
    const firstAdded = (result.added_entity_ids ?? []).find((entityId) =>
      this._curves.some((curve) => curve.entityId === entityId)
    );
    // The first added light becomes the edit target, so adding from View enters Edit:
    // View never shows a selected light.
    if (firstAdded && this._isAdmin) {
      this._selectedCurveId = firstAdded;
      this._requestEdit();
    } else if (
      this._selectedCurveId !== null &&
      !this._curves.some((curve) => curve.entityId === this._selectedCurveId)
    ) {
      this._selectedCurveId = null;
    }
    if (this._load.loadedEntityId) {
      this._writeStoredState(this._load.loadedEntityId, {
        selectedCurveId: this._selectedCurveId,
      });
    }
    void this._bindMembershipBaseline();
    this._showMembershipStatus();
    const focusRestored = this._closeMembershipEditor();
    // Last, once the membership change is fully committed. The dialog can apply
    // after the card was removed, and a removed card must not start one.
    if (added.size > 0 && this.isConnected && momentPlays(this._joy, 'draw_in', this.motionOff)) {
      this._startDrawIn(added);
      const token = this._drawIn!.token;
      void focusRestored.then(() => {
        if (this._drawIn?.token === token && !this._membershipOpen && this.isConnected) {
          this._drawIn = { ...this._drawIn, ready: true };
        }
      });
    }
    if (
      removed.length > 0 &&
      this.isConnected &&
      momentPlays(this._joy, 'draw_in', this.motionOff)
    ) {
      this._drawOut = {
        token: ++this._drawOutToken,
        curves: removed,
        selectedCurveId: previousSelection,
      };
      this._drawOutTimer = setTimeout(() => this._stopDrawOut(), DRAW_OUT_MS);
    }
  }

  private async _bindMembershipBaseline(): Promise<void> {
    if (!this._hass || !this._entityId || !this._membershipBaseline) return;
    const entity = this._entityId,
      context = this._contextGeneration;
    const generation = ++this._loadGeneration;
    const acknowledged = this._membershipBaseline;
    // Keep the acknowledged graph and its Joy/input behavior mounted while Save
    // waits for a token. Local edits made during this read retain that baseline.
    this._load = { ...this._load, loading: false, loaded: true, loadedEntityId: entity };
    const current = () =>
      context === this._contextGeneration && generation === this._loadGeneration;
    try {
      const result = await this._hass.callWS({ type: 'lightener/get_curves', entity_id: entity });
      if (!current()) return;
      const snapshot = guardedSnapshot(result);
      if (!snapshot) {
        this._saveIssue = 'incompatible';
        return;
      }
      if (!savedEntitiesEqual(snapshot.entities, acknowledged)) {
        this._saveIssue = 'conflict';
        return;
      }
      this._baseline = snapshot;
      this._rawBaseline = snapshot.entities;
      this._membershipBaseline = null;
      this._saveIssue = null;
      // A suggestion that showed by itself returns for the lights that are left.
      this._syncFirstLight(false);
      this._checkpointDraft();
    } catch (error) {
      if (!current()) return;
      this._saveIssue = (error as { code?: string })?.code === 'not_found' ? 'not_found' : 'reread';
      if (this._saveIssue === 'not_found') this._groupDeleted = true;
      this._saveState = { phase: 'error', message: UI.guardedSave.readFailed };
    }
  }

  private _stopDrawOut(): void {
    if (this._drawOutTimer !== null) clearTimeout(this._drawOutTimer);
    this._drawOutTimer = null;
    this._drawOut = null;
  }

  /**
   * Joy moment `draw_in`: the graph reveals these newly added lights once visible.
   * A pending reveal permits touch scrolling and ends on a click or key press.
   * Once running, a press also ends it in capture phase without consuming input.
   * Reduced motion and rendered-marker cleanup end it; a ripple keeps its own boundary.
   */
  private _startDrawIn(ids: ReadonlySet<string>): void {
    this._stopDrawIn();
    this._drawIn = { ids, token: ++this._drawInToken, ready: false };
    this._drawInWaitingForVisible = true;
    this._unsubscribeDrawInMotion = onReducedMotionStart(this._boundStopDrawIn);
    this.addEventListener('pointerdown', this._boundStopDrawIn, true);
    this.addEventListener('keydown', this._boundStopDrawIn, true);
    this.addEventListener('click', this._boundStopDrawIn, true);
  }

  private _onDrawInWaiting = (event: CustomEvent<{ token: number }>): void => {
    if (!this._drawIn || event.detail?.token !== this._drawIn.token) return;
    this._drawInWaitingForVisible = true;
    if (this._drawInTimer !== null) clearTimeout(this._drawInTimer);
    this._drawInTimer = null;
  };

  private _onDrawInStarted = (event: CustomEvent<{ token: number; pointCount: number }>): void => {
    if (!this._drawIn || event.detail?.token !== this._drawIn.token) return;
    this._drawInWaitingForVisible = false;
    if (this._drawInTimer !== null) clearTimeout(this._drawInTimer);
    this._drawInTimer = setTimeout(this._boundStopDrawIn, drawInClearMs(event.detail.pointCount));
  };

  private _stopDrawIn(): void {
    if (this._drawInTimer !== null) clearTimeout(this._drawInTimer);
    this._drawInTimer = null;
    this._unsubscribeDrawInMotion?.();
    this._unsubscribeDrawInMotion = null;
    this.removeEventListener('pointerdown', this._boundStopDrawIn, true);
    this.removeEventListener('keydown', this._boundStopDrawIn, true);
    this.removeEventListener('click', this._boundStopDrawIn, true);
    this._drawInWaitingForVisible = false;
    this._drawIn = null;
    const pendingPreset = this._pendingPresetGraphTrial;
    this._pendingPresetGraphTrial = null;
    if (pendingPreset && this.isConnected && this._canShowPresetGraphTrial) {
      // Keep the preview active when the pointer or keyboard focus remains on
      // its chip for the whole draw-in. The normal leave/blur path clears it.
      this._startPresetGraphTrial(pendingPreset);
    }
  }

  private _showMembershipStatus(): void {
    this._clearMembershipStatus();
    // Retire a stale success banner so it can't stack with "Lights updated."
    // An `error` banner is NOT ours to retire: `reset` maps to `idle`
    // unconditionally, so clearing it here would swap an unacknowledged curve
    // save failure for a success toast the user never earned. A membership
    // update succeeding says nothing about the curve save that failed, and the
    // error carries the only Retry affordance. Both banners stay.
    if (this._saveState.phase !== 'error') {
      this._dispatchSave({ type: 'reset' });
    }
    this._membershipStatus = UI.membership.updated;
    this._membershipStatusTimer = window.setTimeout(() => {
      this._membershipStatusTimer = null;
      this._membershipStatus = null;
    }, MEMBERSHIP_STATUS_DURATION_MS);
  }

  private _clearMembershipStatus(): void {
    if (this._membershipStatusTimer !== null) {
      window.clearTimeout(this._membershipStatusTimer);
      this._membershipStatusTimer = null;
    }
    this._membershipStatus = null;
  }

  private _setMembershipOpen(open: boolean): void {
    if (open) this._endLightGesture();
    if (this._membershipOpen === open) return;
    this._membershipOpen = open;
    this.dispatchEvent(
      new CustomEvent('lightener-membership-state', {
        detail: { open },
        bubbles: true,
        composed: true,
      })
    );
  }

  public async saveCurves(): Promise<boolean> {
    return this._onSave();
  }

  private _guardedSaveFailure(error: unknown) {
    const code = (error as { code?: string })?.code ?? '';
    const errors: Record<string, ['runtime' | 'refused' | 'unknown', string | null, string]> = {
      conflict: ['refused', 'conflict', UI.guardedSave.conflict],
      precondition_required: ['refused', 'refresh', UI.guardedSave.refresh],
      not_found: ['refused', 'not_found', UI.guardedSave.notFound],
      unknown_entities: ['refused', 'conflict', UI.guardedSave.unknownEntities],
      invalid_format: ['refused', null, UI.guardedSave.invalid],
      unauthorized: ['refused', null, UI.guardedSave.unauthorized],
      reload_failed: ['refused', 'reread', UI.guardedSave.rolledBack],
      rollback_reload_failed: ['runtime', 'runtime', UI.guardedSave.runtime],
    };
    const [disposition, issue, message] = errors[code] ?? [
      'unknown',
      'uncertain',
      UI.guardedSave.uncertain,
    ];
    return { disposition, issue, message, deleted: code === 'not_found' };
  }

  private async _onSave(): Promise<boolean> {
    this._endLightGesture();
    this._dismissInvitation();
    if (!this._hass || !this._entityId || !this._canGuardedSave || !this._baseline) return false;
    this._clearPresetGraphTrial();
    if (this._previewActive) this._stopPreview();
    const entity = this._entityId;
    const context = this._contextGeneration;
    const baseline = this._baseline;
    const dirtyVersion = this._dirtyVersion;
    const draft = cloneCurves(this._curves);
    const patch = curvesToWsPayload(editedCurves(this._originalCurves, draft));
    const intended = intendedEntities(baseline.entities, patch);
    this._checkpointDraft();
    if (this._draftLost) return false;
    const capturedClaim = this._draftClaim ? { ...this._draftClaim } : null;
    const capturedScope = this._claimedScope ? { ...this._claimedScope } : null;
    const principal = this._identityAvailable ? this._draftPrincipal : null;
    const operationId = randomId();
    if (principal) {
      editorDrafts.beginWrite(principal, baseline.config_entry_id, operationId);
      this._pendingDraftWrite = { principal, entry: baseline.config_entry_id, id: operationId };
    }
    this._submittedIntent = intended;
    const editRequests = this._editRequests;
    this._dispatchSave({ type: 'save-start' });
    // The receipt, including its complete saved content, is the confirmation.
    const { generation, settled } = this._saveGuard.arm();
    const current = () =>
      context === this._contextGeneration && entity === this._entityId && this.isConnected;
    try {
      const response = await Promise.race([
        this._hass
          .callWS({
            type: 'lightener/save_curves',
            entity_id: entity,
            expected_revision: baseline.revision,
            curves: patch,
          })
          .then((value) => {
            const receipt = guardedSnapshot(value, true);
            if (
              principal &&
              receipt &&
              receipt.config_entry_id === baseline.config_entry_id &&
              savedEntitiesEqual(receipt.entities, intended)
            )
              editorDrafts.settleWrite(
                principal,
                baseline.config_entry_id,
                operationId,
                'confirmed'
              );
            else if (principal)
              editorDrafts.settleWrite(principal, baseline.config_entry_id, operationId, 'unknown');
            return { value };
          })
          .catch((error: unknown) => {
            // Runtime uncertainty belongs to the originating entry even when
            // this response arrives after a timeout, switch or disconnect.
            const failure = this._guardedSaveFailure(error);
            if (principal)
              editorDrafts.settleWrite(
                principal,
                baseline.config_entry_id,
                operationId,
                failure.disposition
              );
            if (
              failure.disposition === 'runtime' &&
              (!principal || editorDrafts.isCurrent(principal))
            ) {
              if (!principal) this._identityUnavailableRuntimeEntries.add(baseline.config_entry_id);
              if (
                this._baseline?.config_entry_id === baseline.config_entry_id &&
                this._previewActive
              )
                this._stopPreview();
              this.requestUpdate();
            }
            throw error;
          }),
        settled.then(() => ({ timeout: true as const })),
      ]);
      if (!current()) return false;
      if ('timeout' in response) {
        this._saveIssue = 'uncertain';
        if (principal)
          editorDrafts.settleWrite(principal, baseline.config_entry_id, operationId, 'unknown');
        this._checkpointDraft();
        return false;
      }
      const receipt = guardedSnapshot(response.value, true);
      if (
        !receipt ||
        receipt.config_entry_id !== baseline.config_entry_id ||
        !savedEntitiesEqual(receipt.entities, intended)
      ) {
        throw { code: 'uncertain' };
      }
      if (this._dirtyVersion !== dirtyVersion || !curvesEqual(this._curves, draft))
        throw { code: 'uncertain' };
      this._loadGeneration++;
      this._load = {
        ...this._load,
        loading: false,
        loaded: true,
        loadedEntityId: entity,
        pendingReloadEntityId: undefined,
        reloadAfterLoadEntityId: undefined,
      };
      const committed = wsPayloadToCurves(receipt.entities, this._hass.states, CURVE_COLORS);
      this._baseline = receipt;
      this._rawBaseline = receipt.entities;
      this._curves = committed;
      this._originalCurves = cloneCurves(committed);
      this._cleanVersion = this._dirtyVersion;
      this._undoStack = [];
      this._submittedIntent = null;
      this._saveIssue = null;
      this._dispatchSave({ type: 'save-success' });
      this._saveGuard.confirm(generation);
      if (capturedScope && capturedClaim) editorDrafts.clear(capturedScope, capturedClaim);
      if (this._draftClaim?.draftId === capturedClaim?.draftId) {
        this._draftClaim = null;
        this._claimedScope = null;
      }
      this._coach.afterSave();
      // A confirmed save returns to View unless the user asked to edit meanwhile.
      if (this._editRequests === editRequests) this._returnToView();
      return true;
    } catch (error) {
      if (!current()) return false;
      const failure = this._guardedSaveFailure(error);
      this._saveIssue = failure.issue;
      if (failure.deleted) this._groupDeleted = true;
      this._saveGuard.fail(generation, failure.message);
      this._checkpointDraft();
      return false;
    }
  }

  private async _reviewLatest(): Promise<void> {
    this._writeReview = { kind: 'required' };
    if (!this._hass || !this._entityId || !this._isAdmin || this._savedRead || this._runtimeBlocked)
      return;
    this._endLightGesture();
    const operation = this._beginSavedRead();
    this._loadGeneration++;
    this._load = { ...this._load, loading: false };
    const current = () => this._ownsSavedRead(operation) && this.isConnected && this._isAdmin;
    try {
      const read = await this._readLatestSaved(
        current,
        this._knownEntryId,
        UI.guardedSave.incompatibleRead
      );
      if (!read?.valid()) return;
      const { latest, curves, writeReview } = read;
      if (
        this._saveIssue === 'uncertain' &&
        this._submittedIntent &&
        savedEntitiesEqual(latest.entities, this._submittedIntent) &&
        savedEntitiesEqual(
          intendedEntities(
            this._rawBaseline!,
            curvesToWsPayload(editedCurves(this._originalCurves, this._curves))
          ),
          this._submittedIntent
        )
      ) {
        this._installRecovery(latest, curves, curves);
        this._saveState = {
          phase: 'error',
          message: UI.guardedSave.present,
        };
        return;
      }
      this._saveReview = {
        writeReview,
        latest,
        curves,
        members: compareSavedShapes(this._originalCurves, this._curves, curves),
      };
    } catch (error) {
      if (!current()) return;
      if ((error as { code?: string })?.code === 'not_found') {
        this._groupDeleted = true;
        this._saveIssue = 'not_found';
      }
      this._saveState = {
        phase: 'error',
        message: error instanceof LocalNotice ? error.message : UI.guardedSave.readFailed,
      };
    } finally {
      this._finishSavedRead(operation);
    }
  }

  private _installRecovery(
    latest: SavedSnapshot,
    saved: LightCurve[],
    accepted: LightCurve[]
  ): void {
    this._stopCurveAnimation();
    this._stopDrawIn();
    this._stopDrawOut();
    this._stopRipple();
    this._baseline = latest;
    this._knownEntryId = latest.config_entry_id;
    this._subscribeDraft();
    this._rawBaseline = latest.entities;
    this._membershipBaseline = null;
    this._originalCurves = cloneCurves(saved);
    this._curves = cloneCurves(accepted);
    this._undoStack = curvesEqual(saved, accepted) ? [] : [cloneCurves(this._originalCurves)];
    this._dirtyVersion++;
    this._cleanVersion = curvesEqual(saved, accepted) ? this._dirtyVersion : this._dirtyVersion - 1;
    if (!this._curves.some((curve) => curve.entityId === this._selectedCurveId))
      this._selectedCurveId = null;
    this._saveIssue = null;
    this._submittedIntent = null;
    this._loadGeneration++;
    this._load = {
      ...this._load,
      loaded: true,
      loading: false,
      loadedEntityId: this._entityId,
      pendingReloadEntityId: undefined,
      reloadAfterLoadEntityId: undefined,
      loadError: null,
    };
    this._dispatchSave({ type: 'reset' });
  }

  private _dismissSaveReview(): void {
    const retained = this._retainedReview;
    this._retainedReview = null;
    this._saveReview = null;
    if (retained && !retained.localCopy) editorDrafts.release(retained.scope, retained.claim);
  }

  private _acceptSaveReview(event: CustomEvent<{ keep: Set<string> }>): void {
    const review = this._saveReview;
    if (!review || !this._isAdmin || this._draftAuthStale || this._runtimeBlocked) {
      if (this._runtimeBlocked) this._dismissSaveReview();
      return;
    }
    const reviewedWrite = review.writeReview;
    if (!this._writeReviewCurrent(reviewedWrite)) {
      this._dismissSaveReview();
      this._draftNotice = UI.drafts.savedChanged;
      return;
    }
    const retained = this._retainedReview;
    if (retained && JSON.stringify(this._draftScope()) !== JSON.stringify(retained.scope)) {
      this._dismissSaveReview();
      this._draftNotice = UI.drafts.changed;
      return;
    }
    if (retained && !retained.localCopy && !editorDrafts.owns(retained.scope, retained.claim)) {
      this._dismissSaveReview();
      this._draftNotice = UI.drafts.changed;
      return;
    }
    if (retained) {
      this._draftClaim = retained.localCopy ? null : retained.claim;
      this._claimedScope = retained.localCopy ? null : retained.scope;
      this._retainedReview = null;
      this._resumeTicket = null;
      this._draftLost = false;
      if (retained.localCopy) this._draftOwner = randomId();
    }
    this._writeReview = reviewedWrite
      ? { kind: 'accepted', stamp: reviewedWrite }
      : { kind: 'required' };
    this._resumeUnverified = false;
    this._resumePayload = null;
    this._installRecovery(
      review.latest,
      review.curves,
      adoptSavedShapes(review.curves, review.members, event.detail.keep)
    );
    this._dismissSaveReview();
    this._checkpointDraft();
  }

  private _retryLoad(): void {
    this._load = retryLoad(this._load);
    this._tryLoadCurves();
  }

  private _reloadCurvesAfterCurrentLoad(entityId: string): void {
    const { state, runNow } = queueReload(this._load, entityId);
    this._load = state;
    if (runNow) void this._tryLoadCurves();
  }

  private _reloadPendingDirtyResponse(): void {
    const { state, reloadEntityId } = takePendingDirtyReload(this._load, this._entityId);
    this._load = state;
    if (reloadEntityId) this._reloadCurvesAfterCurrentLoad(reloadEntityId);
  }

  private _onCancel(): void {
    this._endLightGesture();
    this._dismissInvitation();
    if (this._cancelAnimating) return;
    const verifyDiscard = this._draftLost || this._resumeUnverified;
    this.discardNavigationDraft();
    if (verifyDiscard) {
      this._resumeUnverified = true;
      this._verifyAfterDiscard = true;
    }
    this._clearPresetGraphTrial();
    if (this._previewActive) this._stopPreview();
    this._undoStack = [];
    this._animateCurvesTo(cloneCurves(this._originalCurves), () => {
      this._selectedCurveId =
        this._config.firstRun === true && this._coach.phase === 'choose_shape'
          ? (this._curves[0]?.entityId ?? null)
          : null;
      if (this._load.loadedEntityId) {
        this._writeStoredState(this._load.loadedEntityId, {
          selectedCurveId: this._selectedCurveId,
        });
      }
      this._editRequested = false;
      this._dispatchSave({ type: 'reset' });
      this._suppressDraftCapture = false;
      if (verifyDiscard && this._entityId) this._reloadCurvesAfterCurrentLoad(this._entityId);
    });
  }

  private _renderLoadingSkeleton() {
    return html`
      <div class="loading-indicator" role="status" aria-live="polite">
        <div class="loading-graph" aria-hidden="true">
          <span class="loading-curve primary"></span>
          <span class="loading-curve warm"></span>
          <span class="loading-curve cool"></span>
          <span class="loading-point one"></span>
          <span class="loading-point two"></span>
          <span class="loading-point three"></span>
        </div>
        <div class="loading-caption">${UI.card.loading}</div>
      </div>
    `;
  }

  /** A hovered or focused chip trials its shape in the graph; screen readers hear its name. */
  private _renderTrialStatus() {
    if (!this._isShowingPresetGraphTrial || !this._presetGraphTrial || !this._selectedCurve)
      return nothing;
    return html`<span class="graph-insight trial sr-only" role="status" aria-live="polite"
      ><span class="graph-insight-primary"
        >${UI.presets.trying(this._presetGraphTrial.name)}</span
      ></span
    >`;
  }

  /** Example captions and tips: one line under Room, only while they exist. */
  private _renderMessageInsight() {
    if (this.experimentalFirstUse) {
      const name = this._selectedCurve?.friendlyName;
      if (this._invitation.curve || this._invitationEditHint) {
        return html`<div class="graph-insight invitation-insight">
          <span class="graph-insight-primary" title=${name ?? ''}>${name}</span>
          <span class="graph-insight-secondary"
            >${this._invitation.curve ? UI.invitation.example : this._invitationEditHint}</span
          >
        </div>`;
      }
    } else if (this._invitation.curve || this._invitationEditHint) {
      // Guidance has its own line, so this line names the light; then the next step.
      const line = this._invitation.curve
        ? this._selectedCurve?.friendlyName
        : this._invitationEditHint;
      return html`<div class="graph-insight invitation-insight">
        <span class="graph-insight-primary" title=${line ?? ''}>${line}</span>
      </div>`;
    }
    if (this._isAdmin && this._coach.phase !== 'inactive') {
      const title =
        this._coach.phase === 'choose_shape'
          ? UI.coach.chooseTitle
          : this._coach.phase === 'complete'
            ? UI.coach.savedTitle
            : UI.coach.readyTitle;
      const body =
        this._coach.phase === 'choose_shape'
          ? UI.coach.chooseBody
          : this._coach.phase === 'complete'
            ? UI.coach.savedBody
            : UI.coach.readyBody;
      return html`
        <div class="coach-prompt" role="status" aria-live="polite">
          <span class="coach-copy"><strong>${title}</strong><span>${body}</span></span>
          <button
            type="button"
            class="coach-dismiss"
            aria-label=${UI.coach.dismiss}
            title=${UI.coach.dismiss}
            @click=${this._dismissCoach}
          >
            ×
          </button>
        </div>
      `;
    }

    return nothing;
  }

  /**
   * Suggested shapes under Room: the tip's title and line, then the two buttons
   * that answer it, in the exit slot's order (the outlined one, then the blue
   * one). The blue one saves on an untouched group; on a group with saved shapes
   * of its own it only opens them as an unsaved draft.
   */
  private _renderSuggestion() {
    if (!this._suggested) return nothing;
    const untouched = hasDefaultShapes(this._curves);
    return html`<div class="suggestion-prompt">
      <span class="suggestion-text coach-copy"
        ><strong>${UI.suggestion.title}</strong><span>${UI.suggestion.body}</span></span
      >
      <span class="suggestion-actions" role="group" aria-label=${UI.suggestion.title}>
        <button
          type="button"
          class="exit-button suggestion-keep"
          @click=${() => this._declineSuggestion()}
        >
          ${untouched ? UI.suggestion.keepEqual : UI.suggestion.keepSaved}
        </button>
        <button
          type="button"
          class="exit-button primary suggestion-save"
          ?disabled=${!this._canGuardedSave}
          @click=${() => this._saveSuggestion()}
        >
          ${untouched ? UI.suggestion.save : UI.suggestion.editSuggested}
        </button>
      </span>
    </div>`;
  }

  /** The ⋮ menu's first item: Show me how, in the sidebar and on dashboards alike. */
  private get _helpLabel(): string {
    if (!this.experimentalFirstUse) return UI.canvasHelp.open;
    return this._invitation.curve ? UI.invitation.dismiss : UI.invitation.replay;
  }

  private get _helpAvailable(): boolean {
    if (!this._isAdmin || this._curves.length === 0 || this._load.loading) return false;
    if (this.experimentalFirstUse) return !!this._invitation.curve || this._canRunInvitation;
    return true;
  }

  private _runHelp(): void {
    if (!this.experimentalFirstUse) this._toggleCanvasHelp(!!this._invitation.curve);
    else if (this._invitation.curve) this._dismissInvitation();
    else this._startInvitation();
  }

  private _setMoreOpen(open: boolean): void {
    if (this._moreOpen === open) return;
    this._moreOpen = open;
    if (open) document.addEventListener('pointerdown', this._onMoreOutside, true);
    else document.removeEventListener('pointerdown', this._onMoreOutside, true);
  }

  private _onMoreOutside = (event: PointerEvent): void => {
    if (
      event
        .composedPath()
        .some((node) => node instanceof Element && node.classList.contains('more-anchor'))
    )
      return;
    this._setMoreOpen(false);
  };

  private _onMoreKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !this._moreOpen) return;
    // The window Escape handler skips handled events.
    event.preventDefault();
    this._setMoreOpen(false);
    void this.updateComplete.then(() => this._focusMoreButton());
  }

  /** The visible copy of a toolbar or card control; jsdom has no layout, so fall back to the first. */
  private _visible<T extends Element>(selector: string): T | null {
    const roots = [this._activeToolbarHost, this.renderRoot].filter(
      (root): root is HTMLElement | ShadowRoot => !!root
    );
    const all = roots.flatMap((root) => [...root.querySelectorAll<T>(selector)]);
    return all.find((element) => element.getClientRects().length > 0) ?? all[0] ?? null;
  }

  private _focusMoreButton(options?: FocusOptions): void {
    this._visible<HTMLButtonElement>('.more-button')?.focus(options);
  }

  private _chooseMore(action: () => void): void {
    this._setMoreOpen(false);
    action();
  }

  private _startDeleteGroup(): void {
    if (!this._canManageLights) return;
    this.renderRoot.querySelector('curve-legend')?.startDeleteGroup();
  }

  /**
   * Editor help and group management, in the last control in the header, each item with its
   * Home Assistant icon. Animations is a switch and a preference, not an edit: every user gets it
   * in every editor state, and choosing it leaves the menu open to show the new state.
   */
  private _renderMoreMenu() {
    const open = this._moreOpen;
    const manage = this._isAdmin && !this._groupDeleted;
    const suggestionReason = open && manage ? this._suggestionDisabledReason : null;
    const reasonId = suggestionReason ? 'suggest-shapes-reason' : undefined;
    return html`<div class="more-anchor" @keydown=${this._onMoreKeyDown}>
      <button
        type="button"
        class="more-button invitation-dismiss"
        aria-label=${UI.toolbar.more}
        title=${UI.toolbar.more}
        aria-expanded=${open ? 'true' : 'false'}
        aria-controls=${open ? 'more-menu' : nothing}
        @click=${() => this._setMoreOpen(!open)}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.8"></circle>
          <circle cx="12" cy="12" r="1.8"></circle>
          <circle cx="12" cy="19" r="1.8"></circle>
        </svg>
      </button>
      ${open
        ? html`<div class="more-menu" id="more-menu" role="group" aria-label=${UI.toolbar.more}>
            <button
              type="button"
              class="more-item show-me-how ${this.experimentalFirstUse
                ? ''
                : 'canvas-help'} invitation-dismiss"
              ?disabled=${!this._helpAvailable}
              @click=${() =>
                this._chooseMore(() => {
                  this._runHelp();
                  // The chosen item leaves the DOM; keep focus on ⋮ so Escape still reaches this card.
                  void this.updateComplete.then(() =>
                    this._focusMoreButton({ preventScroll: true })
                  );
                })}
            >
              ${menuIcon(MENU_ICON_PATHS.help)}${this._helpLabel}
            </button>
            <button
              type="button"
              class="more-item animations-toggle"
              role="switch"
              aria-checked=${this.motionOff ? 'false' : 'true'}
              ?disabled=${!this._animationsUserId}
              @click=${() => this._toggleAnimations()}
            >
              ${menuIcon(MENU_ICON_PATHS.animations)}${UI.animations.label}
              <span class="more-switch" aria-hidden="true"
                ><span class="more-switch-knob"></span
              ></span>
            </button>
            ${manage
              ? html`<button
                    type="button"
                    class="more-item suggest-shapes"
                    ?disabled=${reasonId !== undefined}
                    aria-describedby=${reasonId ?? nothing}
                    @click=${() =>
                      this._chooseMore(() => {
                        this._runSuggest();
                        // Keep focus on ⋮ so Escape still reaches this card.
                        void this.updateComplete.then(() =>
                          this._focusMoreButton({ preventScroll: true })
                        );
                      })}
                  >
                    ${menuIcon(MENU_ICON_PATHS.suggest)}${UI.suggestion.open}
                  </button>
                  ${reasonId
                    ? html`<p class="more-item-reason" id=${reasonId}>${suggestionReason}</p>`
                    : nothing}`
              : nothing}
            ${manage
              ? html`<button
                  type="button"
                  class="more-item add-light-btn"
                  ?disabled=${!this._canManageLights}
                  @click=${() => this._chooseMore(() => void this._openMembershipEditor())}
                >
                  ${menuIcon(MENU_ICON_PATHS.editLights)}${UI.toolbar.editLights}
                </button>`
              : nothing}
            ${this.canCreateGroup
              ? html`<button
                  type="button"
                  class="more-item new-group-btn"
                  ?disabled=${this._membershipLocked}
                  @click=${() =>
                    this._chooseMore(() =>
                      this.dispatchEvent(
                        new CustomEvent('lightener-new-group', { bubbles: true, composed: true })
                      )
                    )}
                >
                  ${menuIcon(MENU_ICON_PATHS.newGroup)}${UI.toolbar.newGroup}
                </button>`
              : nothing}
            ${manage
              ? html`<button
                  type="button"
                  class="more-item delete-group-btn"
                  ?disabled=${!this._canManageLights}
                  @click=${() => this._chooseMore(() => this._startDeleteGroup())}
                >
                  ${menuIcon(MENU_ICON_PATHS.deleteGroup)}${UI.legend.deleteGroup}
                </button>`
              : nothing}
          </div>`
        : nothing}
    </div>`;
  }

  /**
   * The exit slot keeps one footprint so Watch and ⋮ never move: Edit in View,
   * Done while clean, Cancel and Save while changed, Saved briefly after a
   * confirmed save, Replay and Done while Show me how runs.
   */
  private _renderExitSlot() {
    let content: unknown = nothing;
    let kind = 'empty';
    if (!this.experimentalFirstUse && this._invitation.curve) {
      kind = 'tutorial';
      content = html`<button
          type="button"
          class="exit-button canvas-replay invitation-dismiss"
          @click=${() => this._toggleCanvasHelp(true)}
        >
          ${UI.canvasHelp.replay}
        </button>
        <button
          type="button"
          class="exit-button primary canvas-done invitation-dismiss"
          @click=${() => this._closeCanvasHelp()}
        >
          ${CHECK_ICON}${UI.canvasHelp.done}
        </button>`;
    } else if (!this._isAdmin) {
      kind = 'empty';
    } else if (this._isDirty || this._saving || this._cancelAnimating || !!this._saveError) {
      kind = 'changed';
      content = html`<curve-footer
        variant="commit"
        .dirty=${this._isDirty || this._cancelAnimating || !!this._saveError}
        .saving=${this._saving || this._membershipLocked}
        .animating=${this._cancelAnimating}
        .saveDisabled=${!this._canGuardedSave}
        @save-curves=${() => this._onSave()}
        @cancel-curves=${() => this._onCancel()}
      ></curve-footer>`;
    } else if (this.editMode) {
      kind = 'clean';
      content = html`<button
        type="button"
        class="exit-button primary done-button"
        @click=${() => this.exitEditMode()}
      >
        ${CHECK_ICON}${UI.toolbar.done}
      </button>`;
    } else if (this._saveSuccess) {
      kind = 'saved';
      content = html`<span class="save-confirmed" role="status"
        >${CHECK_ICON}${UI.footer.saved}</span
      >`;
    } else {
      kind = 'view';
      content = html`<button
        type="button"
        class="exit-button edit-button"
        aria-label=${UI.toolbar.edit}
        title=${UI.toolbar.edit}
        ?disabled=${!this._canEditCurves}
        @click=${() => this.enterEditMode()}
      >
        ${PENCIL_ICON}<span class="exit-label">${UI.toolbar.edit}</span>
      </button>`;
    }
    return html`<div class="exit-slot" data-state=${kind} tabindex="-1">${content}</div>`;
  }

  /** The first-use experiment keeps its own replay control beside the header commands. */
  private _renderInvitationReplay() {
    if (!this.experimentalFirstUse || !this._isAdmin) return nothing;
    return html`<button
      type="button"
      class="invitation-replay ${this._invitation.curve ? 'invitation-dismiss' : ''}"
      aria-label=${this._invitation.curve ? UI.invitation.dismiss : UI.invitation.replay}
      title=${this._invitation.curve ? UI.invitation.dismiss : UI.invitation.replay}
      ?disabled=${!this._invitation.curve && !this._canRunInvitation}
      @click=${() => (this._invitation.curve ? this._dismissInvitation() : this._startInvitation())}
    >
      ${this._invitation.curve ? '×' : '↻'}
    </button>`;
  }

  /**
   * One control group for the panel's hosted toolbar and the dashboard card header.
   * Chips, Watch and Undo sit under Room; the panel's header shows its own copies
   * instead (Undo from a 640px shell, chips and Watch from 1100px), and a
   * dashboard card beside its lights shows chips and Undo in its header, so
   * exactly one of each is ever visible.
   */
  private _renderToolbar() {
    const hosted = this._hostedToolbar;
    return html`<div class="editor-toolbar" tabindex="-1">
      ${hosted || this._besideLights
        ? html`<div class="header-chips">${this._renderShapeChips()}</div>
            ${hosted ? this._renderWatchControl() : nothing}
            ${this._isAdmin
              ? html`<div class="header-undo" ?data-reserved=${!this._editLayout}>
                  ${this._renderUndo()}
                </div>`
              : nothing}`
        : nothing}${this._renderInvitationReplay()}${this._renderExitSlot()}${this._renderMoreMenu()}
    </div>`;
  }

  private _toggleAnimations(): void {
    if (this._animationsUserId) setAnimationsOff(this._animationsUserId, !this.motionOff);
  }

  private _syncAnimations(): void {
    const userId = this._animationsUserId;
    const off = userId ? animationsOff(userId) : false;
    if (off === this.motionOff) return;
    this.motionOff = off;
    if (off) this._onMotionSuppressed();
  }

  /**
   * Animations switched off, or OS reduced motion started: every running effect jumps to where it
   * would end. Show me how is left alone: its own frames hold a moving example still, and one that
   * started still must keep stepping, even when the change notice arrives after it began.
   */
  private _onMotionSuppressed(): void {
    this._coach.stopShimmer();
    this._stopRipple();
    this._stopDrawIn();
    this._stopDrawOut();
    this._finishCurveAnimation?.();
  }

  /** Where the one-time Watch note shows: under the switch, or under Room on narrow cards. */
  private get _watchHintMode(): 'popover' | 'snackbar' | null {
    if (!this._previewActive || this._watchHintDismissed) return null;
    return this._narrowLayout ? 'snackbar' : 'popover';
  }

  private _renderWatchControl() {
    const blocked = !this._canEditCurves;
    return html`<span class="watch-anchor" title=${UI.scrubber.watchGuidance}
      >${renderPreviewToggle(
        this._previewActive,
        (blocked || this._previewController.blocked) && !this._previewActive,
        () => this._onPreviewToggle()
      )}${this._watchHintMode === 'popover'
        ? renderWatchHint(() => this._dismissWatchHint())
        : nothing}</span
    >`;
  }

  private _renderUndo() {
    return html`<curve-footer
      variant="undo"
      .saving=${this._saving || this._membershipLocked}
      .canUndo=${this._undoStack.length > 0 && this._canUndoCurves}
      @undo-curves=${() => this._undo()}
    ></curve-footer>`;
  }

  /**
   * Under Room in Edit: the selected light's shape chips with Undo at the right
   * end. Undo stays while there is history, with or without a selection. An
   * administrator's editor keeps the row's place while it is empty, so entering
   * Edit never moves the lights or grows the page (beside the lights too, where
   * a sidebar under 1100px still shows the chips here).
   */
  private _renderEditRow() {
    // A dashboard card beside its lights shows chips and Undo in its header.
    if (!this._isAdmin || (this._besideLights && !this._hostedToolbar)) return nothing;
    // Suggested shapes take this row's place until they are adopted or declined.
    if (this._suggested) return nothing;
    const chips = this._renderShapeChips();
    const undo = this._editLayout && (chips !== nothing || this._undoStack.length > 0);
    const empty = chips === nothing && !undo;
    const prompt =
      empty &&
      this._hostedToolbar &&
      this._canEditCurves &&
      this._curves.length > 0 &&
      !this._selectedCurve &&
      !this._invitation.curve &&
      !this._invitationEditHint &&
      this._coach.phase === 'inactive';
    return html`<div class="edit-row ${empty ? 'reserved' : ''}" tabindex="-1">
      ${chips}${prompt
        ? html`<span class="shape-prompt">${UI.presets.selectionPrompt}</span>`
        : nothing}
      ${undo ? this._renderUndo() : nothing}
    </div>`;
  }

  /** Save, Watch and recovery messages; an empty list renders no line. */
  private _renderCommandStatus() {
    const notice =
      (this._runtimeBlocked ? UI.guardedSave.runtime : this._saveError) ??
      (this._saveIssue === 'conflict'
        ? UI.guardedSave.conflict
        : this._saveIssue === 'uncertain'
          ? UI.guardedSave.uncertain
          : null);
    const quiet =
      this._saveIssue === 'readonly'
        ? UI.guardedSave.readOnly
        : this._saveIssue === 'incompatible'
          ? UI.guardedSave.incompatible
          : this._membershipBaseline
            ? UI.guardedSave.checking
            : '';
    const preview = this._previewController;
    if (
      !notice &&
      !quiet &&
      !preview.otherWatching &&
      !preview.mutationBlocked &&
      !preview.admissionIssue
    )
      return nothing;
    return html`<div class="command-status">
      ${preview.otherWatching
        ? html`<span role="status">${UI.restoration.otherWatching}</span>`
        : nothing}
      ${preview.mutationBlocked
        ? html`<span role="status">${UI.restoration.operationBlocked}</span>`
        : nothing}
      ${preview.admissionIssue
        ? html`<span role="status">${preview.admissionIssue}</span>`
        : nothing}
      ${notice
        ? html`<span role="alert"
            >${WARNING_ICON}${notice}
            <button
              type="button"
              class="command-retry"
              ?disabled=${this._savedRead ||
              this._runtimeBlocked ||
              this._saveIssue === 'refresh' ||
              this._saveIssue === 'not_found'}
              @click=${() => (this._saveIssue ? this._reviewLatest() : this._onSave())}
            >
              ${this._saveIssue === 'conflict'
                ? UI.guardedSave.review
                : this._saveIssue
                  ? UI.guardedSave.check
                  : UI.footer.retry}
            </button></span
          >`
        : html`<span role="status" aria-live="polite">${quiet}</span>`}
    </div>`;
  }

  /** Show me how's guidance, while the example runs or after it refused. */
  private _renderCanvasGuidance() {
    if (!this.experimentalFirstUse && this._invitation.curve) {
      return html`<div class="canvas-guidance">
        <span class="canvas-guidance-text">${this._invitationGuidance}</span>
      </div>`;
    }
    if (this._canvasHelpNotice) {
      return html`<div class="canvas-guidance">
        <span class="canvas-guidance-text canvas-notice">${this._canvasHelpNotice}</span>
      </div>`;
    }
    return nothing;
  }

  /**
   * One line under Room, only while it has something to say: suggested shapes,
   * guidance, a tip, a save or Watch message, or recovered drafts. Nothing above
   * the graph moves.
   */
  private _renderMessageLine() {
    const parts = [
      this._renderSuggestion(),
      this._renderCanvasGuidance(),
      this._renderMessageInsight(),
      this._renderCommandStatus(),
      this._renderNavigationDrafts(),
    ].filter((part) => part !== nothing);
    if (parts.length === 0) return nothing;
    return html`<div class="message-line ${this._suggested ? 'suggesting' : ''}" tabindex="-1">
      ${parts}
    </div>`;
  }

  private _renderCardHeading() {
    const groupName = configuredGroupName(this._hass, this._entityId);
    const customTitle = typeof this._config.title === 'string' ? this._config.title.trim() : '';
    return html`<div class="card-heading">
      <h2>${customTitle || groupName || UI.card.defaultTitle}</h2>
      ${customTitle && groupName && customTitle !== groupName
        ? html`<div class="card-group-name">${groupName}</div>`
        : nothing}
    </div>`;
  }

  render() {
    const graphCurves = this._graphCurves;
    return html`
      <div
        class="card ${this._embedded ? 'embedded' : ''} ${this.experimentalFirstUse
          ? 'first-use-experiment'
          : ''} ${this._hostedToolbar ? 'hosted' : ''} ${this._previewActive ? 'watching' : ''}"
        role="region"
        tabindex="-1"
        aria-label="Brightness editor"
      >
        <span class="sr-only invitation-announcement" role="status" aria-atomic="true"
          >${this._invitation.curve
            ? `${this._invitation.curve.friendlyName}. ${this._invitationGuidance}`
            : (this._canvasHelpNotice ??
              (this._suggested ? `${UI.suggestion.title}. ${UI.suggestion.body}` : ''))}</span
        >
        ${this._hostedToolbar
          ? nothing
          : html`<div class="header">${this._renderCardHeading()} ${this._renderToolbar()}</div>`}

        <div class="workspace">
          <div class="editor-column">
            <div class="main-stack">
              ${this._load.loading
                ? this._renderLoadingSkeleton()
                : html`<div class="graph-panel">
                    <curve-graph
                      .curves=${graphCurves}
                      .selectedCurveId=${this._selectedCurveId}
                      .hoveredCurveId=${this._hoveredCurveId}
                      .entityId=${this._entityId ?? null}
                      .readOnly=${!this._canEditCurves}
                      .showXAxisLabel=${true}
                      .scrubberPosition=${this._shownRoomPosition}
                      .watching=${this._previewActive}
                      .suggesting=${!!this._suggested}
                      .previewCurve=${this._presetPreviewCurve}
                      .exampleEntityId=${this._invitation.curve?.entityId ?? null}
                      .exampleInput=${this._invitationInput}
                      .exampleCue=${this._invitation.frozen ? null : this._invitation.cue}
                      .exampleInstruction=${this._invitationCaption}
                      .exampleKey=${this._invitationKey}
                      .joy=${this._joy}
                      .motionOff=${this.motionOff}
                      .curveFrame=${this._curveFrame}
                      .drawIn=${this._drawIn}
                      .drawOut=${this._drawOut}
                      @draw-in-started=${this._onDrawInStarted}
                      @draw-in-waiting=${this._onDrawInWaiting}
                      @pointerdown=${this._onGraphPointerDown}
                      @room-edge-grab=${this._onRoomEdgeGrab}
                      @point-move=${this._onPointMove}
                      @point-drop=${this._onPointDrop}
                      @point-add=${this._onPointAdd}
                      @point-remove=${this._onPointRemove}
                      @graph-interaction=${this._onGraphInteraction}
                      @focus-curve=${this._onFocusCurve}
                      @plot-resize=${this._onPlotResize}
                    ></curve-graph>
                  </div>`}
            </div>
            <div class="control-slot">
              <div class="control-dock" ?data-narrow=${this._narrowLayout}>
                <div class="room-surface">
                  ${this._curves.length > 0 && !this._load.loading
                    ? html`<curve-scrubber
                        .curves=${graphCurves}
                        .alignToAxis=${true}
                        .contextKey=${`${this._entityId}:${this._narrowLayout}`}
                        .example=${!!this._invitation.curve}
                        .exampleMoving=${this._invitation.phase === 'room' &&
                        !this._invitation.frozen}
                        .firstUseHints=${this.experimentalFirstUse}
                        .invitation=${this._invitationTogether}
                        .readOnly=${!this._canEditCurves}
                        .showPreviewToggle=${false}
                        .canPreview=${this._canEditCurves || this._previewActive}
                        .previewActive=${this._previewActive}
                        .watchingDraft=${this._isDirty}
                        .suggested=${!!this._suggested}
                        .position=${this._shownRoomPosition}
                        .interactionPosition=${this._editRoomPosition}
                        @scrubber-move=${this._onScrubberMove}
                        @scrubber-start=${this._onScrubberStart}
                        @scrubber-end=${this._onScrubberEnd}
                        @preview-toggle=${this._onPreviewToggle}
                        ><span slot="watch" class="watch-under-room"
                          >${this._renderWatchControl()}</span
                        ></curve-scrubber
                      >`
                    : nothing}
                  ${this._watchHintMode === 'snackbar'
                    ? renderWatchHint(() => this._dismissWatchHint(), true)
                    : nothing}
                </div>
                ${this._renderEditRow()}${this._renderTrialStatus()}${this._renderMessageLine()}
              </div>
            </div>
          </div>

          <aside
            class="side-rail ${graphCurves.length > OPEN_LIST_LIMIT ? 'scrolls' : ''}"
            aria-label=${UI.card.railAria}
          >
            <curve-legend
              .curves=${graphCurves}
              .exampleEntityId=${this._invitation.curve?.entityId ?? null}
              .selectedCurveId=${this._selectedCurveId}
              .hoveredCurveId=${this._hoveredCurveId}
              .scrubberPosition=${this._shownRoomPosition}
              .readOnly=${!this._canEditCurves || this._load.loading}
              .editingCurves=${this._suggested ?? this._curves}
              .suggested=${!!this._suggested}
              .editingPosition=${this._editRoomPosition}
              .watching=${this._previewActive}
              .watchAck=${this._watchAck}
              .watchMotion=${this._joy.watch && !this.motionOff}
              .contextKey=${`${this._entityId}:${this._narrowLayout}:${this._load.loadedEntityId}`}
              @focus-curve=${this._onLightRowFocus}
              @hover-curve=${this._onHoverCurve}
              @light-level-start=${this._onLightLevelStart}
              @light-level-input=${this._onLightLevelInput}
              @light-level-end=${this._onLightLevelEnd}
              .canManage=${this._canManageLights}
              .managing=${this._managingLights}
              .showAllLights=${this._editLayout && this._isAdmin}
              @clear-selection=${this._clearSelection}
              @select-curve=${this._onSelectCurve}
              @delete-group=${this._onDeleteGroup}
              @delete-group-dismiss=${() => this._focusMoreButton()}
            ></curve-legend>
            ${this._manageError
              ? html`<div class="error" role="alert">${WARNING_ICON} ${this._manageError}</div>`
              : nothing}
          </aside>
        </div>

        ${this._saveReview
          ? html`<save-conflict-review
              .review=${this._saveReview}
              @review-dismiss=${() => this._dismissSaveReview()}
              @review-accept=${this._acceptSaveReview}
            ></save-conflict-review>`
          : nothing}
        ${this._membershipOpen && this._hass && this._entityId
          ? html`<light-membership-dialog
              .hass=${this._hass}
              .groupEntityId=${this._entityId}
              .beginApply=${(ids: readonly string[]) => this._previewController.beginMutation(ids)}
              @membership-close=${this._closeMembershipEditor}
              @membership-applied=${this._onMembershipApplied}
            ></light-membership-dialog>`
          : nothing}

        <div class="status-stack">
          ${this._membershipStatus
            ? html`<div class="success" role="status" aria-live="polite">
                ${this._membershipStatus}
              </div>`
            : nothing}
          ${this._load.loadError
            ? html`<div class="error" role="alert">
                ${WARNING_ICON} Failed to load curves
                <button type="button" class="retry-link" @click=${this._retryLoad}>Retry</button>
              </div>`
            : nothing}
          ${this._groupDeleted
            ? html`<div class="error" role="status">
                ${WARNING_ICON} This Lightener group was deleted. Remove this card or point it at a
                different group.
              </div>`
            : nothing}
        </div>
      </div>
    `;
  }
}

safeDefine(CARD_TYPE, LightenerCurveCard);

declare global {
  interface HTMLElementTagNameMap {
    'lightener-curve-card': LightenerCurveCard;
  }
}
