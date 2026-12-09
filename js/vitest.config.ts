import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: ['playwright/**', 'node_modules/**', 'dist/**'],
    coverage: {
      provider: 'v8',
      // lightener-panel.js is hand-authored and shipped straight out of
      // custom_components (rollup only builds the card), so it sits outside this
      // package. Vitest 5 matches coverage patterns relative to this project
      // root (js/); allowExternal includes the panel from its sibling directory.
      allowExternal: true,
      include: ['src/**/*.ts', '../custom_components/lightener_studio/frontend/lightener-panel.js'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.bench.ts',
        'src/test-guarded-backend.ts',
        'src/demo/**',
      ],
      reporter: ['text', 'html', 'lcov'],
      // Floor, not ratchet, and aggregate rather than per-file. Statements,
      // functions and lines move by a single covered unit between otherwise
      // identical runs, so only the branch figure is reproducible.
      // lightener-curve-card.ts and the panel are both included. Set about
      // 4pp below the measured baseline to allow refactor churn; raise when
      // the baseline moves.
      thresholds: {
        lines: 90,
        branches: 81,
        functions: 90,
        statements: 88,
      },
    },
  },
});
