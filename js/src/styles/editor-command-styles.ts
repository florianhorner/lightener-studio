import { css } from 'lit';
import {
  COARSE_MEDIA,
  COMPACT_SHELL,
  MOBILE_MEDIA,
  TOUCH_TARGET,
} from '../utils/breakpoint-styles.js';
import { previewToggleStyles } from '../components/preview-toggle.js';

/** Commands at touch-target size, shared by a phone viewport and a compact sidebar on a wider screen. */
const phoneCommandTargets = css`
  /* Chip names read at the 12px of the other small copy on a phone. */
  .shape-chip-name {
    font-size: 12px;
  }
  .exit-button,
  .more-button {
    min-height: ${TOUCH_TARGET};
  }
  .more-button {
    width: ${TOUCH_TARGET};
    height: ${TOUCH_TARGET};
  }
  .edit-button {
    width: ${TOUCH_TARGET};
  }
  .edit-button .exit-label {
    display: none;
  }
`;

/**
 * The editor's header controls, the shape chips and the message line under
 * Room brightness. Also installed in the panel's toolbar mount; selectors stay
 * local.
 */
export const editorCommandStyles = css`
  ${previewToggleStyles}
  /*
   * Chips, Watch and Undo sit under Room. Undo's header copy takes over from a
   * 640px shell (the panel's lightener-shell container); the chips' and Watch's
   * from 1100px. A dashboard card beside its lights (1000px of card width) moves
   * chips and Undo into its own header instead, so exactly one of each shows at
   * any width and entering Edit never grows the card.
   */
  .editor-toolbar .watch-anchor,
  .editor-toolbar .header-chips,
  .editor-toolbar .header-undo {
    display: none;
  }
  @container lightener-shell (min-width: 640px) {
    .editor-toolbar .header-undo {
      display: flex;
      align-items: center;
    }
    /* The row keeps its place for the chips while Undo lives in the header. */
    .card.hosted .edit-row > curve-footer {
      display: none;
    }
  }
  @container lightener-shell (min-width: 1100px) {
    .editor-toolbar .watch-anchor {
      display: inline-flex;
    }
    .editor-toolbar .header-chips {
      display: flex;
      align-items: center;
    }
    .card.hosted .watch-under-room,
    .card.hosted .edit-row {
      display: none;
    }
  }
  /* The card renders these only while it is beside its lights. */
  .card:not(.hosted) .editor-toolbar .header-chips:not(:empty),
  .card:not(.hosted) .editor-toolbar .header-undo {
    display: flex;
    align-items: center;
  }
  /* View keeps Undo's place in the header, so Watch never moves. */
  .editor-toolbar .header-undo[data-reserved] {
    visibility: hidden;
  }
  .editor-toolbar .header-chips:empty {
    display: none;
  }
  /* Shape chips: a tiny signature of the shape and its short name. */
  .shape-chip-bar {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
    min-width: 0;
    width: 100%;
  }
  .editor-toolbar .shape-chip-bar {
    grid-template-columns: repeat(4, 64px);
    width: auto;
  }
  .shape-chip {
    --_chip-accent: var(--accent, var(--primary-color, #2563eb));
    --_chip-divider: var(--divider, var(--divider-color, rgba(127, 127, 127, 0.2)));
    display: grid;
    grid-template-rows: 12px auto;
    align-content: center;
    gap: 4px;
    min-width: 0;
    min-height: ${TOUCH_TARGET};
    padding: 6px 6px 5px;
    border: 1px solid var(--_chip-divider);
    border-radius: 8px;
    background: transparent;
    color: var(--primary-text-color, #212121);
    cursor: pointer;
    font: inherit;
    transition:
      border-color 0.15s ease,
      background 0.15s ease,
      box-shadow 0.15s ease;
  }
  .editor-toolbar .shape-chip {
    min-height: 36px;
    padding: 4px 6px 3px;
  }
  .shape-chip:hover {
    border-color: var(--_chip-accent);
    background: color-mix(in srgb, var(--_chip-accent) 4%, transparent);
  }
  .shape-chip.active,
  .shape-chip.trial {
    border-color: var(--_chip-accent);
    background: color-mix(in srgb, var(--_chip-accent) 8%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--_chip-accent) 35%, transparent);
  }
  .shape-chip:focus-visible {
    outline: 2px solid var(--_chip-accent);
    outline-offset: 2px;
  }
  .shape-chip-spark {
    display: block;
    justify-self: stretch;
    width: 100%;
    height: 12px;
    opacity: 0.85;
  }
  .shape-chip-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: center;
    color: var(--primary-text-color, #212121);
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    .shape-chip {
      transition: none;
    }
  }
  .editor-toolbar .preview-toggle-btn {
    box-sizing: border-box;
    flex: 0 1 auto;
    min-width: 0;
    min-height: 36px;
    padding: 6px 8px 6px 14px;
    gap: 10px;
    font-size: 14px;
    color: var(--primary-text-color, #212121);
  }
  .message-line .command-status {
    min-width: 0;
    font-size: 12px;
    line-height: 1.25;
  }
  .message-line .command-status [role='alert'] {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    color: var(--error-color, #db4437);
  }
  .message-line .command-status [role='status'] {
    color: var(--secondary-text-color, #616161);
  }
  .message-line .command-retry {
    flex: 0 0 auto;
    white-space: nowrap;
    font: inherit;
    color: var(--primary-color, #2563eb);
    background: transparent;
    border: 0;
    text-decoration: underline;
    cursor: pointer;
    padding: 4px;
    min-height: ${TOUCH_TARGET};
  }
  .message-line button:focus-visible,
  .editor-toolbar button:focus-visible {
    outline: 2px solid var(--primary-color, #2563eb);
    outline-offset: 2px;
  }
  /* Header controls: chips, Watch and Undo (wide panel), the exit slot and ⋮, last. */
  .editor-toolbar {
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    min-width: 0;
    min-height: ${TOUCH_TARGET};
    font-family: inherit;
    color: var(--primary-text-color, #212121);
  }
  .editor-toolbar:focus {
    outline: none;
  }
  /* One footprint for Edit, Done, Cancel + Save and Saved, so Watch and ⋮ never move. */
  .exit-slot {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    min-width: 184px;
    min-height: 36px;
  }
  .exit-slot[data-state='empty'] {
    min-width: 0;
  }
  .exit-button {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 14px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font: inherit;
    font-size: 14px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: background 150ms ease;
  }
  .exit-button:hover:not(:disabled) {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 6%, transparent);
  }
  .exit-button:active:not(:disabled) {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 10%, transparent);
  }
  .exit-button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  /* The pencil is a ghost pill reading Edit. */
  .edit-button {
    border-color: var(--divider-color, rgba(127, 127, 127, 0.2));
    border-radius: 18px;
  }
  /* Done and Save are the filled blue commands; never the theme's accent. */
  .exit-button.primary {
    border-color: #2563eb;
    background: #2563eb;
    color: #fff;
  }
  .exit-button.primary:hover:not(:disabled) {
    background: color-mix(in srgb, #2563eb 88%, #000);
  }
  /* The suggestion's Keep button has Cancel's place and a neutral border; both
     buttons are as tall as Cancel and Save at every width. */
  .suggestion-keep {
    border-color: var(--divider-color, rgba(127, 127, 127, 0.2));
  }
  .exit-icon {
    width: 16px;
    height: 16px;
    flex: 0 0 16px;
  }
  /* A confirmed save: a blue checkmark and Saved, briefly, then Edit. */
  .save-confirmed {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 6px;
    color: #2563eb;
    font-size: 14px;
    font-weight: 500;
    white-space: nowrap;
  }
  .more-anchor {
    position: relative;
    flex: 0 0 auto;
  }
  .more-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--primary-text-color, #212121);
    cursor: pointer;
  }
  .more-button svg {
    width: 20px;
    height: 20px;
  }
  .more-button:hover,
  .more-button[aria-expanded='true'] {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 6%, transparent);
  }
  .more-menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 10;
    display: flex;
    flex-direction: column;
    min-width: 200px;
    padding: 6px;
    border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.2));
    border-radius: 12px;
    background: var(--ha-card-background, var(--card-background-color, #fff));
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.28);
  }
  .more-item {
    box-sizing: border-box;
    width: 100%;
    min-height: ${TOUCH_TARGET};
    padding: 8px 12px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font: inherit;
    font-size: 14px;
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 16px;
  }
  /* Leading icons, as in Home Assistant's own menus. */
  .more-icon {
    flex: none;
    width: 24px;
    height: 24px;
    fill: currentColor;
    color: var(--secondary-text-color, #616161);
  }
  .more-item.delete-group-btn .more-icon {
    color: inherit;
  }
  .more-switch {
    position: relative;
    flex: none;
    box-sizing: border-box;
    width: 36px;
    height: 20px;
    margin-left: auto;
    border: 1px solid var(--secondary-text-color, #616161);
    border-radius: 999px;
    transition:
      background-color 150ms ease,
      border-color 150ms ease;
  }
  .more-switch-knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--secondary-text-color, #616161);
    transition: transform 150ms ease;
  }
  .animations-toggle[aria-checked='true'] .more-switch {
    border-color: var(--primary-color, #2563eb);
    background: var(--primary-color, #2563eb);
  }
  .animations-toggle[aria-checked='true'] .more-switch-knob {
    background: var(--text-primary-color, #fff);
    transform: translateX(16px);
  }
  .more-item:hover:not(:disabled) {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 6%, transparent);
  }
  .more-item:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .more-item-reason {
    max-inline-size: 192px;
    margin: -4px 12px 8px;
    color: var(--secondary-text-color, #616161);
    font-size: 13px;
    line-height: 1.3;
  }
  .more-item.delete-group-btn {
    color: var(--error-color, #db4437);
  }
  .editor-toolbar .invitation-replay {
    flex: 0 0 ${TOUCH_TARGET};
    box-sizing: border-box;
    width: ${TOUCH_TARGET};
    min-width: ${TOUCH_TARGET};
    height: ${TOUCH_TARGET};
    border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.2));
    border-radius: 50%;
    font: inherit;
    color: var(--secondary-text-color, #616161);
    background: transparent;
    cursor: pointer;
    margin: 0;
  }
  .editor-toolbar .invitation-replay:disabled {
    opacity: 0.5;
    cursor: default;
  }
  @media (prefers-reduced-motion: reduce) {
    .exit-button,
    .more-switch,
    .more-switch-knob {
      transition: none;
    }
  }
  /* Touch screens wider than a phone (a tablet): touch targets, words kept. */
  @media ${COARSE_MEDIA} {
    .exit-button,
    .more-button,
    .editor-toolbar .preview-toggle-btn {
      min-height: ${TOUCH_TARGET};
    }
    .more-button {
      width: ${TOUCH_TARGET};
      height: ${TOUCH_TARGET};
    }
  }
  /* Phones: touch targets; the pencil may drop its word. The exit slot keeps its
     width, so entering Edit never reflows the header under a gesture. */
  @media ${MOBILE_MEDIA} {
    ${phoneCommandTargets}
    .editor-toolbar .preview-toggle-btn {
      min-height: ${TOUCH_TARGET};
    }
    .edit-button {
      padding: 0;
    }
  }
  /* The compact sidebar keeps the group switcher and commands on one line. */
  @container ${COMPACT_SHELL} {
    .editor-toolbar,
    .exit-slot {
      gap: 4px;
    }
    /* Edit, Done and Saved share Done's width, so entering Edit leaves the
       group name where it is; it gives up room only while Cancel and Save (or
       Replay and Done) show, which hold room for wider fallback fonts too. */
    .exit-slot:not([data-state='empty']) {
      min-width: 80px;
    }
    .exit-slot[data-state='changed'],
    .exit-slot[data-state='tutorial'] {
      min-width: 128px;
    }
    ${phoneCommandTargets}
    .exit-button {
      min-width: ${TOUCH_TARGET};
      padding-inline: 8px;
    }
  }
`;
