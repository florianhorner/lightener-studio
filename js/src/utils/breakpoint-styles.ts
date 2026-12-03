import { css, unsafeCSS } from 'lit';

import {
  COMPACT_ROOM_HEIGHT_PX,
  MOBILE_BREAKPOINT_PX,
  SHORT_VIEWPORT_MAX_HEIGHT_PX,
  TOUCH_TARGET_PX,
} from './breakpoints.js';

/**
 * Lit `css` fragment for the shared mobile-breakpoint media condition.
 * Use inside a static `css` block as: `` @media ${MOBILE_MEDIA} { ... } ``.
 *
 * `breakpoints.ts` stays framework-free (a plain number + string); this module
 * is the Lit-aware adapter so the `@media (max-width: …)` wrapper lives in one
 * place instead of being hand-written in every component.
 */
export const MOBILE_MEDIA = css`(max-width: ${unsafeCSS(MOBILE_BREAKPOINT_PX)}px)`;

/**
 * The sidebar panel's shell at phone width, which a wide window can reach
 * without a phone viewport. Use as: `` @container ${COMPACT_SHELL} { ... } ``.
 */
export const COMPACT_SHELL = css`lightener-shell ${MOBILE_MEDIA}`;

/**
 * A short landscape viewport, such as a phone on its side: the Room caption
 * replaces the graph's x-axis title. Portrait stays out, so an on-screen
 * keyboard that shortens a standing phone never switches the layout. Use as: `` @media ${SHORT_MEDIA} { ... } ``.
 */
export const SHORT_MEDIA = css`(max-height: ${unsafeCSS(SHORT_VIEWPORT_MAX_HEIGHT_PX)}px) and (orientation: landscape)`;

/**
 * A touch screen, whatever its width (a tablet): controls keep 44px targets.
 * Use as: `` @media ${COARSE_MEDIA} { ... } ``.
 */
export const COARSE_MEDIA = css`(pointer: coarse)`;

/** `TOUCH_TARGET_PX` as a CSS length. */
export const TOUCH_TARGET = unsafeCSS(`${TOUCH_TARGET_PX}px`);

/** `COMPACT_ROOM_HEIGHT_PX` as a CSS length. */
export const COMPACT_ROOM_HEIGHT = unsafeCSS(`${COMPACT_ROOM_HEIGHT_PX}px`);
