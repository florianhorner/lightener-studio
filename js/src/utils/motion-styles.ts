import { css, unsafeCSS, type CSSResult } from 'lit';

import { REDUCED_MOTION_QUERY } from './motion.js';

/**
 * One stillness rule for both ways of asking for it: the operating system's
 * reduced motion and the editor's Animations switch (the `motion-off` host
 * attribute). List each selector once and write the body once, so the two
 * rules cannot drift apart. The `@media` rule comes first, then the
 * host-scoped rule, as in a hand-written pair.
 *
 * A rule that must stop only under OS reduced motion stays a bare `@media`
 * block; `curve-graph.motion.test.ts` lists those blocks, so a new one is a
 * deliberate choice. `motion.ts` stays free of Lit, so the CSS adapter lives
 * here, like `breakpoint-styles.ts`.
 */
export function stillWhenMotionOff(selectors: readonly string[], body: CSSResult): CSSResult {
  const hostScoped = selectors.map((selector) => `:host([motion-off]) ${selector}`).join(',\n');
  return css`
    @media ${unsafeCSS(REDUCED_MOTION_QUERY)} {
      ${unsafeCSS(selectors.join(',\n'))} {
        ${body}
      }
    }
    ${unsafeCSS(hostScoped)} {
      ${body}
    }
  `;
}
