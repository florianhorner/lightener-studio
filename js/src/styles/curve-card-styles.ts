import { css, unsafeCSS } from 'lit';
import {
  COMPACT_SHELL,
  MOBILE_MEDIA,
  SHORT_MEDIA,
  TOUCH_TARGET,
} from '../utils/breakpoint-styles.js';
import { COMPACT_GRAPH_VIEWPORT_SHARE, EDITOR_GRAPH_MAX_HEIGHT } from '../utils/graph-math.js';
import { FIRST_USE_TIMING } from '../utils/motion.js';
import { stillWhenMotionOff } from '../utils/motion-styles.js';

/** Card width from which the lights sit beside the graph; the card places chips and Undo by it too. */
export const TWO_LANE_MIN_WIDTH = 1000;

// Shared with the card's CSS.registerProperty fallback.
export const DEFAULT_CURVE_GRAPH_MAX_HEIGHT_PX = EDITOR_GRAPH_MAX_HEIGHT;
/** Header, Room and its line under the graph on a short screen, in CSS px. */
export const SHORT_VIEWPORT_CHROME_PX = 180;

export const curveCardStyles = css`
  @property --curve-graph-max-height {
    syntax: '<length-percentage>';
    inherits: true;
    initial-value: ${DEFAULT_CURVE_GRAPH_MAX_HEIGHT_PX}px;
  }
  :host {
    --card-bg: var(--ha-card-background, var(--card-background-color, #fff));
    --text-color: var(--primary-text-color, #212121);
    --secondary-text: var(--secondary-text-color, #616161);
    --divider: var(--divider-color, rgba(127, 127, 127, 0.2));
    --accent: var(--primary-color, #2563eb);
    /* Warm marks real light in the room while Watch is on; blue stays for data. */
    --watch-warm: #ffb300;
    /* Three tiers: the sheet (--card-bg), the graph's well and the Edit header bed.
       These recipes darken a light theme and lighten a dark one on their own. */
    --graph-panel: color-mix(in srgb, var(--text-color) 5%, var(--card-bg));
    --watch-well: color-mix(in srgb, var(--graph-panel) 96%, var(--watch-warm) 4%);
    --edit-bed: color-mix(in srgb, var(--text-color) 8%, var(--card-bg));
    /* The Room dim overlay and the plot paint with this, so they match the well. */
    --graph-bg: var(--graph-panel);
    --panel-bg: color-mix(in srgb, var(--card-bg) 95%, var(--secondary-text, #616161) 5%);
    --text-xs: 9px;
    --text-sm: 12px;
    --text-md: 13px;
    --text-lg: 14px;
    container: lightener-card-shell / inline-size;
    display: block;
    font-family: var(
      --mdc-typography-body1-font-family,
      var(--paper-font-body1_-_font-family, 'Roboto', sans-serif)
    );
    height: fit-content;
  }
  .card {
    --_graph-panel-padding: 0px;
    /* Layout keys on the card's own width, not the viewport, so the
         Lovelace card and the sidebar panel behave identically at the same
         size (the viewport-keyed embedded-only rules made them diverge). */
    container: lightener-card / inline-size;
    background: var(--card-bg);
    border-radius: var(--ha-card-border-radius, 16px);
    box-shadow: var(
      --ha-card-box-shadow,
      0 1px 3px rgba(0, 0, 0, 0.08),
      0 8px 24px rgba(0, 0, 0, 0.06)
    );
    padding: 20px;
    color: var(--text-color);
  }
  /* The sidebar page supplies the surface and spacing. */
  .card.embedded {
    padding: 0;
    background: transparent;
    box-shadow: none;
  }
  .header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 16px;
    flex-wrap: wrap;
    /* The ⋮ menu opens over the graph but stays below fixed HA chrome. */
    position: relative;
    z-index: 1;
    /* Same footprint in View and Edit: the bed only paints, it never resizes. */
    margin-inline: -8px;
    padding-inline: 8px;
    box-shadow: inset 0 -2px 0 transparent;
    transition:
      background-color 150ms ease,
      box-shadow 150ms ease;
  }
  /* Edit is the header bed plus its blue rule (the exit slot also changes). */
  :host([data-mode='edit']) .header {
    background-color: var(--edit-bed);
    box-shadow: inset 0 -2px 0 #2563eb;
  }
  .card-heading {
    flex: 1 1 160px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .card-group-name {
    color: var(--secondary-text);
    font-size: var(--text-sm);
    line-height: 1.4;
  }
  .header > .editor-toolbar {
    margin-left: auto;
  }
  h2 {
    margin: 0;
    font-size: var(--text-lg);
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .workspace {
    display: grid;
    gap: 8px;
    /* Keep ordinary editor layers below HA chrome, without trapping the
       sibling membership dialog or changing fixed-position geometry. */
    isolation: isolate;
  }
  .editor-column {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
  }
  .main-stack,
  .side-rail,
  .status-stack {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }
  .main-stack {
    /* The graph spans the card; past its height cap the plot widens instead
         of letterboxing. The plot transform sets the Room bar's insets. */
    width: 100%;
    gap: 4px;
  }
  .side-rail {
    gap: 10px;
  }
  .graph-panel {
    container: lightener-graph-panel / inline-size;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: var(--_graph-panel-padding);
    background-color: var(--graph-bg);
    border-radius: 12px;
    /* A ring rather than a border, so the plot never shifts. */
    box-shadow: 0 0 0 1px var(--divider);
    transition:
      background-color 150ms ease,
      box-shadow 150ms ease;
  }
  /* Preview on lights: the well warms a little and takes a warm frame. */
  .card.watching {
    --graph-bg: var(--watch-well);
  }
  .card.watching .graph-panel {
    box-shadow: 0 0 0 1px var(--watch-warm);
  }
  .control-slot {
    min-width: 0;
  }
  /* Adopting suggested shapes holds the height the dock had, until the editor
     is back in View, so the rows under it stay where they were. */
  .control-dock {
    width: 100%;
    min-height: var(--lightener-dock-hold, auto);
  }
  /* The Room grip tucks under the graph's tick labels, close to its edge,
     including the padding a grown plot leaves under its native-size labels. */
  .room-surface {
    position: relative;
    margin-top: calc(-12px - var(--graph-pad-trim, 0px));
    padding: 0 0 14px;
  }
  /* The Watch note hangs under Room on narrow cards, over the list. */
  .room-surface > .watch-hint.snackbar {
    top: calc(100% + 8px);
  }
  /* Edit: the selected light's chips, with Undo at the right end. The row is
     as tall as a chip even while empty, so entering Edit moves nothing. */
  .edit-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    min-height: ${TOUCH_TARGET};
    padding: 0 0 10px;
  }
  .edit-row:focus,
  .message-line:focus {
    outline: none;
  }
  .edit-row > .shape-chip-bar {
    flex: 0 1 300px;
  }
  .edit-row > curve-footer {
    flex: 0 0 auto;
    margin-left: auto;
  }
  .shape-prompt {
    display: none;
    color: var(--secondary-text);
    font-size: var(--text-sm);
  }
  /* One line of guidance or a message that needs an action, only while it exists. */
  .message-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    min-width: 0;
    padding: 0 0 10px;
    color: var(--secondary-text);
    font-size: var(--text-sm);
    line-height: 1.4;
  }
  .message-line > * {
    flex: 1 1 auto;
    min-width: 0;
  }
  /* Suggested shapes: the tip's two-level text, then its two buttons. One row where
     both fit (the chips row's own 44px + 10px). Where the line is too short for both,
     the text takes its own line and the pair stays at the right edge. */
  .message-line.suggesting {
    min-height: ${TOUCH_TARGET};
  }
  .suggestion-prompt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    min-width: 0;
  }
  .suggestion-actions {
    display: flex;
    flex-wrap: wrap;
    flex: 0 1 auto;
    gap: 8px;
    min-width: 0;
    max-width: 100%;
    margin-left: auto;
  }
  .canvas-guidance-text {
    color: var(--secondary-text);
  }
  .room-surface:empty {
    display: none;
  }
  .invitation-replay {
    margin-left: auto;
    min-width: ${TOUCH_TARGET};
    min-height: ${TOUCH_TARGET};
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--secondary-text);
    font: inherit;
    font-size: 24px;
    cursor: pointer;
  }
  .invitation-replay:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .invitation-replay:focus-visible {
    outline: 2px solid var(--accent);
  }
  .first-use-experiment .invitation-insight {
    flex-direction: column;
    align-items: flex-start;
    justify-content: flex-start;
    gap: 3px;
  }
  .first-use-experiment .invitation-insight .graph-insight-secondary {
    text-align: left;
    white-space: nowrap;
    animation: invitation-appear ${FIRST_USE_TIMING.cueFade}ms ease-out both;
  }
  @keyframes invitation-appear {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  ${stillWhenMotionOff(
    ['.first-use-experiment .invitation-insight .graph-insight-secondary'],
    css`
      animation: none;
    `
  )}
  .card .shape-chip.invitation-chip {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .graph-insight {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    min-height: 18px;
    color: var(--secondary-text);
  }
  .graph-insight-primary {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-sm);
    font-weight: 450;
    line-height: 18px;
  }
  .graph-insight.trial .graph-insight-primary {
    color: var(--accent);
  }
  .graph-insight-secondary {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--secondary-text);
    font-size: 11px;
    line-height: 1.25;
  }
  .card.embedded .header {
    margin-bottom: 12px;
    margin-inline: 0;
  }
  .card.embedded h2 {
    font-size: 0.95rem;
    letter-spacing: 0.01em;
    color: var(--secondary-text);
  }
  .error {
    font-size: var(--text-sm);
    color: var(--error-color, #db4437);
    padding: 0;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .error .retry-link {
    cursor: pointer;
    text-decoration: underline;
    opacity: 0.8;
    background: none;
    border: none;
    font: inherit;
    color: inherit;
    padding: 0;
  }
  .error .retry-link:hover {
    opacity: 1;
  }
  .success {
    font-size: var(--text-sm);
    color: var(--accent);
    padding: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    animation: success-fade 2s ease forwards;
  }
  @keyframes success-fade {
    0% {
      opacity: 0;
    }
    10% {
      opacity: 1;
    }
    70% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
  .status-icon {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
  }
  .loading-indicator {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 282px;
    gap: 10px;
    padding: 14px;
    border-radius: 12px;
    background: var(--panel-bg);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.04);
  }
  .loading-graph {
    position: relative;
    min-height: 242px;
    border-radius: 10px;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--divider) 72%, transparent);
    background:
      linear-gradient(
        90deg,
        transparent,
        color-mix(in srgb, var(--text-color) 8%, transparent),
        transparent
      ),
      linear-gradient(
        color-mix(in srgb, var(--secondary-text) 11%, transparent) 1px,
        transparent 1px
      ),
      linear-gradient(
        90deg,
        color-mix(in srgb, var(--secondary-text) 11%, transparent) 1px,
        transparent 1px
      ),
      var(--graph-bg);
    background-size:
      180px 100%,
      100% 25%,
      25% 100%,
      auto;
    background-position:
      -180px 0,
      0 0,
      0 0,
      0 0;
    animation: shimmer 1.8s ease-in-out infinite;
  }
  .loading-graph::before {
    content: '';
    position: absolute;
    inset: 18px 18px 18px 28px;
    border-left: 1px solid color-mix(in srgb, var(--secondary-text) 24%, transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--secondary-text) 24%, transparent);
    border-radius: 0 0 0 6px;
  }
  .loading-curve {
    position: absolute;
    left: 44px;
    right: 34px;
    height: 64px;
    border-radius: 999px;
    opacity: 0.48;
    transform-origin: bottom;
    clip-path: polygon(0% 78%, 18% 76%, 38% 48%, 60% 22%, 80% 28%, 100% 8%, 100% 100%, 0 100%);
    animation: loading-curve-rise 1.8s ease-in-out infinite;
  }
  .loading-curve.primary {
    bottom: 52px;
    background: linear-gradient(
      120deg,
      color-mix(in srgb, var(--accent) 10%, transparent),
      color-mix(in srgb, var(--accent) 42%, transparent) 45%,
      color-mix(in srgb, var(--accent) 14%, transparent)
    );
  }
  .loading-curve.warm {
    bottom: 36px;
    background: linear-gradient(
      120deg,
      color-mix(in srgb, #d97706 8%, transparent),
      color-mix(in srgb, #d97706 26%, transparent) 48%,
      color-mix(in srgb, #d97706 10%, transparent)
    );
    opacity: 0.36;
    transform: scaleY(0.74);
    animation-delay: 0.16s;
  }
  .loading-curve.cool {
    bottom: 78px;
    background: linear-gradient(
      120deg,
      color-mix(in srgb, #0f766e 8%, transparent),
      color-mix(in srgb, #0f766e 24%, transparent) 48%,
      color-mix(in srgb, #0f766e 10%, transparent)
    );
    opacity: 0.32;
    transform: scaleY(0.56);
    animation-delay: 0.28s;
  }
  .loading-point {
    position: absolute;
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 64%, var(--graph-bg));
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 10%, transparent);
    opacity: 0.62;
    animation: loading-point-pulse 1.8s ease-in-out infinite;
  }
  .loading-point.one {
    left: 32%;
    bottom: 116px;
  }
  .loading-point.two {
    left: 58%;
    bottom: 148px;
    animation-delay: 0.14s;
  }
  .loading-point.three {
    left: 80%;
    bottom: 142px;
    animation-delay: 0.28s;
  }
  .loading-caption {
    font-size: var(--text-sm);
    color: var(--secondary-text);
    padding-inline: 2px;
  }
  @keyframes fade-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  @keyframes shimmer {
    0% {
      background-position:
        -180px 0,
        0 0,
        0 0,
        0 0;
    }
    100% {
      background-position:
        calc(100% + 180px) 0,
        0 0,
        0 0,
        0 0;
    }
  }
  @keyframes loading-curve-rise {
    0%,
    100% {
      opacity: 0.34;
    }
    50% {
      opacity: 0.58;
    }
  }
  @keyframes loading-point-pulse {
    0%,
    100% {
      opacity: 0.38;
      transform: scale(0.92);
    }
    50% {
      opacity: 0.72;
      transform: scale(1);
    }
  }
  /* The graph, Room brightness and the rows under it sit on top at every width,
       with the light list underneath. The narrow rules are container queries
       on the card's own width, so the Lovelace card and the sidebar panel
       match at the same size. */
  .side-rail {
    padding-top: 16px;
    border-top: 1px solid var(--divider);
  }
  /* A short screen, such as a phone on its side, keeps the whole graph and
       Room on the first screen. Taller screens keep the normal cap. */
  @media ${SHORT_MEDIA} {
    .room-surface {
      margin-top: calc(-1 * var(--room-tuck, 12px));
    }
    .card.hosted .workspace {
      --curve-graph-max-height: clamp(
        160px,
        calc(var(--lightener-viewport-height, 100dvh) - ${SHORT_VIEWPORT_CHROME_PX}px),
        ${DEFAULT_CURVE_GRAPH_MAX_HEIGHT_PX}px
      );
    }
  }
  @container ${COMPACT_SHELL} {
    .card.hosted .workspace {
      --lightener-fit-legend-to-viewport: 1;
      --curve-graph-min-height: 160px;
      --curve-graph-max-height: clamp(
        160px,
        calc(var(--lightener-viewport-height, 100dvh) * ${COMPACT_GRAPH_VIEWPORT_SHARE}),
        ${DEFAULT_CURVE_GRAPH_MAX_HEIGHT_PX}px
      );
    }
    /* The Room caption sits under the x labels, never on them (measured). */
    .room-surface {
      margin-top: calc(-1 * var(--room-tuck, 12px));
    }
    .card.hosted .room-surface {
      padding-bottom: 4px;
    }
    .card.hosted .edit-row {
      padding-bottom: 4px;
    }
    .card.hosted .preview-toggle-btn {
      min-height: ${TOUCH_TARGET};
    }
    .card.hosted .side-rail {
      padding-top: 4px;
    }
    .shape-prompt {
      display: block;
    }
  }
  /* From 1000px of card width the stacked list would split into three narrow
       columns, so the lights move beside the graph instead: graph and Room on
       the left, one column of lights on the right, separated by the graph
       panel's own edge. Up to eight lights keep their full list. A longer list
       is as tall as the graph and Room (at least the stacked list's cap) and
       scrolls inside, so a dashboard card never grows past them; in the sidebar
       it runs to the bottom of the screen. */
  @container lightener-card (min-width: ${unsafeCSS(TWO_LANE_MIN_WIDTH)}px) {
    .workspace {
      grid-template-columns: minmax(0, 1fr) clamp(440px, 38cqi, 520px);
      column-gap: 24px;
      align-items: start;
    }
    .side-rail {
      padding-top: 0;
      border-top: 0;
    }
    .side-rail.scrolls {
      contain: size;
      align-self: stretch;
      min-height: max(var(--lightener-rail-fill, 0px), calc(min(60vh, 470px) + 42px));
      overflow: auto;
      --lightener-legend-max-height: none;
    }
    .side-rail.scrolls > curve-legend {
      flex: 1 1 auto;
      min-height: 0;
    }
  }
  @container lightener-card (max-width: 859.98px) {
    .graph-panel {
      gap: 8px;
    }
  }
  /* Tips take the message line: a title and up to two short lines. Suggested
     shapes speak the same two levels, without the tip's dot. */
  .coach-prompt {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .coach-prompt,
  .suggestion-text {
    color: var(--primary-text-color, #212121);
    font-size: 12px;
    font-weight: 600;
    line-height: 1.2;
  }
  .coach-copy {
    flex: 1;
    min-width: 0;
  }
  /* Its own width decides when the buttons move under it. */
  .suggestion-text {
    flex: 1 1 auto;
  }
  .coach-copy strong,
  .coach-copy span {
    display: block;
  }
  .coach-copy span {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    color: var(--secondary-text-color, #616161);
    font-size: 11px;
    font-weight: 400;
    line-height: 1.2;
  }
  .coach-dismiss:focus-visible {
    outline: 2px solid var(--primary-color, #1590ad);
    outline-offset: 2px;
  }
  .coach-prompt::before {
    content: '';
    width: 7px;
    height: 7px;
    flex: 0 0 7px;
    border-radius: 50%;
    background: var(--primary-color, #1590ad);
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--primary-color, #1590ad) 14%, transparent);
  }
  .coach-dismiss {
    flex: 0 0 ${TOUCH_TARGET};
    width: ${TOUCH_TARGET};
    height: ${TOUCH_TARGET};
    /* The graph column has no inset, so the target stays inside it. */
    margin: -8px 0 -8px auto;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--secondary-text-color, #616161);
    font: 18px/1 sans-serif;
    cursor: pointer;
  }
  .coach-dismiss:hover {
    background: color-mix(in srgb, var(--primary-text-color) 8%, transparent);
  }
  @container lightener-card-shell ${MOBILE_MEDIA} {
    .card {
      padding: 12px;
    }
    /* A title that fits beside the commands keeps one row; a long one wraps them below. */
    .card-heading {
      flex: 1 1 auto;
    }
    .header,
    .card.embedded .header {
      margin-bottom: 8px;
    }
    .side-rail,
    .status-stack {
      gap: 8px;
    }
    /* The suggestion's pair shares the row in equal halves, edge to edge. A label never
       wraps, so where the two cannot fit side by side each button takes the full width. */
    .suggestion-actions {
      flex: 1 1 100%;
    }
    .suggestion-actions .exit-button {
      flex: 1 1 0;
      /* Never narrower than the label and 6px each side, so a long label
         stacks the pair instead of touching its border. */
      min-width: max-content;
      padding-inline: 6px;
    }
  }
  ${stillWhenMotionOff(
    ['.loading-graph', '.loading-curve', '.loading-point'],
    css`
      animation: none;
    `
  )}
  /* Color fades on a mode change stop only under OS reduced motion, not the Animations switch. */
  @media (prefers-reduced-motion: reduce) {
    .header,
    .graph-panel {
      transition: none;
    }
  }
`;
