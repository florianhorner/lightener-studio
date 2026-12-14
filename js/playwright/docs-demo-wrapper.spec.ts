import { expect, test, type Page } from '@playwright/test';
import { LEGEND_SHAPES, sampleCurveAt } from '../src/utils/graph-math.js';
import type { LightCurve } from '../src/utils/types.js';

const DEMO = '/docs/index.html';
const REPO = 'https://github.com/florianhorner/lightener-studio';
const GUIDE = `${REPO}#installing`;
const INSTALL =
  'https://my.home-assistant.io/redirect/hacs_repository/?owner=florianhorner&repository=lightener-studio&category=integration';
const HEADLINE = 'One slider for the room. The right brightness for every light.';
const ON =
  'Move Room brightness. The ceiling light comes on later, while the LED strip stays dim. At home, these are your own lights.';
const OFF = 'Turn on Preview on lights to light the demo lamps.';
const PHONE_ON =
  'Move Room brightness. The ceiling light comes on later, while the LED strip stays dim.';
const CHANGED = 'Move Room brightness to see how each light responds.';
const INTRO =
  'A normal light group gives every light the same brightness setting. With Lightener Studio’s visual editor, you choose how bright each light gets as you move the slider. Free for Home Assistant.';
const SAVE = 'Save changes (Ctrl+S)';
const LIGHTS = ['ceiling_light', 'sofa_lamp', 'floor_lamp', 'led_strip'];

type DemoCard = HTMLElement & {
  _load: { loaded: boolean };
  _curves: LightCurve[];
  _originalCurves: LightCurve[];
  _isDirty: boolean;
  _undoStack: LightCurve[][];
  _onPreviewToggle: () => void;
  requestUpdate: () => void;
};

type DemoWindow = Window & {
  __lightenerDemo: {
    internals: ReadonlyArray<{ name: string; kind: string; feature: string }>;
    check: (card: unknown) => string[];
    heroSettled: Promise<void>;
  };
  storageBefore: string;
  demoCounts: string[];
  goatcounter: { count?: unknown };
};

const card = (page: Page) => page.locator('lightener-curve-card');
const room = (page: Page) => card(page).getByRole('slider', { name: 'Room brightness' });
const previewSwitch = (page: Page) => card(page).getByRole('switch', { name: 'Preview on lights' });
const status = (page: Page) => page.locator('#demo-status-text');
const install = (page: Page) => page.locator('[data-goatcounter-click="cta-hacs-install"]');
const fixture = (page: Page, index: number) => page.locator(`[data-fixture="${index}"]`);

async function openDemo(page: Page, query = ''): Promise<void> {
  await page.goto(`${DEMO}${query}`);
  await expect(page.locator('.card-frame')).not.toHaveAttribute('aria-busy', 'true');
  await expect(card(page).locator('curve-legend .legend-item')).toHaveCount(4);
}

const levels = (page: Page) =>
  page.evaluate(() =>
    Array.from({ length: 4 }, (_, index) =>
      Number(document.body.style.getPropertyValue(`--light-${index}`))
    )
  );

const heroSettled = (page: Page) =>
  page.evaluate(() => (window as DemoWindow).__lightenerDemo.heroSettled);
const takeoverSettled = (page: Page) =>
  page.evaluate(() =>
    Promise.race([
      (window as DemoWindow).__lightenerDemo.heroSettled.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 700)),
    ])
  );

async function dark(page: Page): Promise<void> {
  await expect.poll(() => levels(page)).toEqual([0, 0, 0, 0]);
}

async function stubCounter(page: Page, ready = true): Promise<void> {
  await page.addInitScript((available) => {
    const demo = window as DemoWindow;
    demo.demoCounts = [];
    demo.goatcounter = available
      ? { count: ({ path }: { path: string }) => demo.demoCounts.push(path) }
      : { count: 'loading' };
  }, ready);
}

const counts = (page: Page) => page.evaluate(() => (window as DemoWindow).demoCounts);

async function blockAutoStart(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const demo = window as Window & { blockPreview?: boolean };
    demo.blockPreview = true;
    void customElements.whenDefined('lightener-curve-card').then(() => {
      const element = document.querySelector<DemoCard>('lightener-curve-card')!;
      const toggle = element._onPreviewToggle;
      element._onPreviewToggle = () => {
        if (!demo.blockPreview) toggle.call(element);
      };
    });
  });
}

async function allowAutoStart(page: Page): Promise<void> {
  await page.evaluate(() => {
    delete (window as Window & { blockPreview?: boolean }).blockPreview;
    document.querySelector<DemoCard>('lightener-curve-card')!.requestUpdate();
  });
}

const ceilingPoint = (page: Page) =>
  card(page).getByRole('button', { name: /Ceiling Light point 70% group brightness/ });

test.describe('GitHub Pages demo page', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/gc.zgo.at/**', (route) => route.abort());
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test('uses the published Lightener mark as its favicon', async ({ page, request }) => {
    await page.goto(DEMO);

    const favicon = page.locator('head link[rel="icon"]');
    await expect(favicon).toHaveAttribute('href', 'favicon.svg');
    await expect(favicon).toHaveAttribute('type', 'image/svg+xml');

    const response = await request.get('/docs/favicon.svg');
    expect(response.ok()).toBe(true);
    expect(await response.text()).toContain('<title id="title">Lightener Studio icon</title>');
  });

  test('keeps the social image and uses one sticky Install and GitHub action', async ({ page }) => {
    await openDemo(page);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      /social-preview\.png$/
    );
    await expect(page.locator('script[data-goatcounter]')).toHaveCount(1);
    await expect(install(page)).toHaveCount(1);
    await expect(install(page)).toHaveAccessibleName('Install in Home Assistant Marketplace');
    await expect(install(page)).toHaveAttribute('href', INSTALL);
    const github = page.getByRole('link', { name: 'GitHub', exact: true });
    await expect(github).toHaveCount(1);
    await expect(github).toHaveAttribute('href', REPO);
    await expect(github).toHaveAttribute('data-goatcounter-click', 'cta-repo-docs');
    await expect(
      page.locator(
        '[data-goatcounter-click="cta-github"], [data-goatcounter-click="cta-open-room-lab"]'
      )
    ).toHaveCount(0);
    await expect(page.locator('footer')).toContainText('Lightener Studio by Florian Horner');

    const header = page.locator('.page-header');
    const height = (await header.boundingBox())!.height;
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(install(page)).toBeInViewport({ ratio: 1 });
    await expect(github).toBeInViewport({ ratio: 1 });
    await expect(header).toHaveCSS('height', `${height}px`);
    await expect(page.locator('html')).toHaveCSS('scroll-padding-top', `${height}px`);
  });

  test('starts Preview on lights without adopting shapes or spending switch counts', async ({
    page,
  }) => {
    await stubCounter(page);
    await openDemo(page);
    await expect(previewSwitch(page)).toBeChecked();
    await expect(room(page)).toHaveValue('28');
    await expect(status(page)).toHaveText(ON);
    await expect
      .poll(async () => Math.min(...(await levels(page)).slice(1)), { timeout: 3000 })
      .toBeGreaterThan(0);
    expect((await levels(page))[0]).toBe(0);
    const shapes = await card(page).evaluate((element: DemoCard) => ({
      dirty: element._isDirty,
      undo: element._undoStack.length,
      current: element._curves,
      loaded: element._originalCurves,
    }));
    expect(shapes).toMatchObject({ dirty: false, undo: 0 });
    expect(shapes.current).toEqual(shapes.loaded);
    expect(await counts(page)).toEqual([]);
  });

  test('the override starts dark, says what would happen and lets the visitor light the page', async ({
    page,
  }) => {
    await openDemo(page, '?autopreview=0');
    await expect(previewSwitch(page)).not.toBeChecked();
    await dark(page);
    await expect(status(page)).toHaveText(OFF);
    await expect(card(page)).toContainText('would be on');

    await room(page).fill('76');
    await previewSwitch(page).click();
    await expect(status(page)).toHaveText(ON);
    await expect.poll(async () => (await levels(page))[1]).toBeGreaterThan(0.5);

    await previewSwitch(page).click();
    await expect(status(page)).toHaveText(OFF);
    await dark(page);
  });

  test('sweeps Room once and finishes with each lamp at its own brightness', async ({ page }) => {
    await openDemo(page, '?attract');
    await expect.poll(async () => Number(await room(page).inputValue())).toBeGreaterThan(28);
    await heroSettled(page);
    await expect(room(page)).toHaveValue('76');

    const curves = await card(page).evaluate((element: DemoCard) => element._curves);
    const expected = LIGHTS.map((id) => {
      const curve = curves.find(({ entityId }) => entityId === `light.${id}`)!;
      return Math.round((sampleCurveAt(curve.controlPoints, 76) * 255) / 100) / 255;
    });
    await expect.poll(() => levels(page)).toEqual(expected);
  });

  test('sweeps without commands when automatic Preview on lights is disabled', async ({ page }) => {
    await openDemo(page, '?autopreview=0&attract');
    await expect.poll(async () => Number(await room(page).inputValue())).toBeGreaterThan(28);
    // Track the brightest lamp on every frame until the sweep ends.
    const brightest = await page.evaluate(async () => {
      let max = 0;
      let done = false;
      void (window as DemoWindow).__lightenerDemo.heroSettled.then(() => (done = true));
      while (!done) {
        for (let index = 0; index < 4; index++)
          max = Math.max(max, Number(document.body.style.getPropertyValue(`--light-${index}`)));
        await new Promise(requestAnimationFrame);
      }
      return max;
    });
    expect(brightest).toBe(0);
    await expect(room(page)).toHaveValue('76');
    await expect(previewSwitch(page)).not.toBeChecked();
    await dark(page);
  });

  test('eases the lamp levels between light commands', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openDemo(page);
    const floor = 2;
    await expect.poll(async () => (await levels(page))[floor]).toBeGreaterThan(0);
    await expect
      .poll(() =>
        page.evaluate(() => Number(getComputedStyle(document.body).getPropertyValue('--light-2')))
      )
      .toBeCloseTo((await levels(page))[floor], 5);

    const sample = page.evaluate(
      () =>
        new Promise<number | null>((resolve) => {
          const name = '--light-2';
          const initial = Number(document.body.style.getPropertyValue(name));
          const deadline = performance.now() + 2000;
          function frame() {
            const target = Number(document.body.style.getPropertyValue(name));
            const intermediate = Number(getComputedStyle(document.body).getPropertyValue(name));
            if (intermediate > initial && intermediate < target) resolve(intermediate);
            else if (performance.now() > deadline) resolve(null);
            else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        })
    );
    await room(page).fill('76');
    expect(await sample).not.toBeNull();
  });

  test('each glow reaches visible page surface on a wide screen', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDemo(page, '?autopreview=0');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const box = (await card(page).boundingBox())!;
    const clips = [
      { x: 28, y: 333, width: 10, height: 10 },
      { x: 145, y: 211, width: 10, height: 10 },
      { x: 1200, y: 5, width: 10, height: 10 },
      { x: 1400, y: 525, width: 10, height: 10 },
    ];
    await page.evaluate(() => {
      for (let index = 0; index < 4; index++)
        document.body.style.setProperty(`--light-${index}`, '1');
    });
    for (const [index, clip] of clips.entries()) {
      expect(
        clip.x + clip.width <= box.x || clip.x >= box.x + box.width || clip.y + clip.height <= box.y
      ).toBe(true);
      const allOn = await page.screenshot({ clip });
      await page.evaluate((i) => document.body.style.setProperty(`--light-${i}`, '0'), index);
      expect(await page.screenshot({ clip })).not.toEqual(allOn);
      await page.evaluate((i) => document.body.style.setProperty(`--light-${i}`, '1'), index);
    }
  });

  test('stops the sweep on the first touch of a control', async ({ page }) => {
    await openDemo(page, '?attract');
    await expect.poll(async () => Number(await room(page).inputValue())).toBeGreaterThan(28);

    await page.getByRole('button', { name: 'Light', exact: true }).click();
    const frozen = await room(page).inputValue();
    await heroSettled(page);
    await expect(room(page)).toHaveValue(frozen);
  });

  test('grabbing the graph edge during the sweep keeps the visitor’s Room value', async ({
    page,
  }) => {
    await openDemo(page, '?attract');
    await expect.poll(async () => Number(await room(page).inputValue())).toBeGreaterThan(28);
    // The edge moves with the sweep. Press only while it stands still for a
    // few frames (the hold at 64), so the press cannot land beside it.
    const start = await page.waitForFunction(
      () => {
        const w = window as DemoWindow & { __edgeWatch?: { left: number; still: number } };
        const host = document.querySelector('lightener-curve-card')!;
        const graph = host.shadowRoot!.querySelector('curve-graph')!;
        const hit = graph.shadowRoot!.querySelector('.room-edge-hit');
        if (!hit) return null;
        const box = hit.getBoundingClientRect();
        const watch = (w.__edgeWatch ??= { left: box.left, still: 0 });
        watch.still = watch.left === box.left ? watch.still + 1 : 0;
        watch.left = box.left;
        return watch.still >= 3
          ? { x: box.left + box.width / 2, y: box.top + box.height * 0.3 }
          : null;
      },
      undefined,
      { polling: 'raf' }
    );
    const aim = (await start.jsonValue())!;
    const before = Number(await room(page).inputValue());
    await page.mouse.move(aim.x, aim.y);
    await page.mouse.down();
    await page.mouse.move(aim.x + 120, aim.y, { steps: 6 });
    await page.mouse.up();
    expect(await takeoverSettled(page)).toBe(true);
    const visitor = await room(page).inputValue();
    // The drag moved Room to the right of where the press found it.
    expect(Number(visitor)).toBeGreaterThan(before + 5);
    // The sweep would have ended at 76 by now; the visitor's value stays.
    await page.waitForTimeout(5000);
    await expect(room(page)).toHaveValue(visitor);
  });

  test('a page opened in a background tab plays the sweep once shown', async ({ page }) => {
    await page.addInitScript(() => {
      const demo = window as typeof window & { __hidden: boolean };
      demo.__hidden = true;
      Object.defineProperty(document, 'hidden', { get: () => demo.__hidden });
      Object.defineProperty(document, 'visibilityState', {
        get: () => (demo.__hidden ? 'hidden' : 'visible'),
      });
    });
    await openDemo(page, '?attract');
    await expect(previewSwitch(page)).toBeChecked();
    await page.waitForTimeout(2500);
    await expect(room(page)).toHaveValue('28');
    await page.evaluate(() => {
      (window as typeof window & { __hidden: boolean }).__hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => Number(await room(page).inputValue())).toBeGreaterThan(40);
    await heroSettled(page);
    await expect(room(page)).toHaveValue('76');
  });

  test('a press on the blank graph during the sweep takes over', async ({ page }) => {
    await openDemo(page, '?attract');
    await expect.poll(async () => Number(await room(page).inputValue())).toBeGreaterThan(28);
    // Top left of the plot: no line, no point and no Room edge there.
    const area = (await card(page).locator('curve-graph .hit-area').boundingBox())!;
    await page.mouse.dblclick(area.x + area.width * 0.08, area.y + area.height * 0.1);
    expect(await takeoverSettled(page)).toBe(true);
    const visitor = await room(page).inputValue();
    await page.waitForTimeout(1500);
    await expect(room(page)).toHaveValue(visitor);
  });

  test('does not interrupt a point drag started half a second into the retry window', async ({
    page,
  }) => {
    await blockAutoStart(page);
    await openDemo(page, '?attract');
    await expect(previewSwitch(page)).not.toBeChecked();
    // Exercise the gesture while the two-second retry window is still open.
    await page.waitForTimeout(500);
    const point = (await ceilingPoint(page).boundingBox())!;
    const x = point.x + point.width / 2;
    const y = point.y + point.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 24, { steps: 3 });
    expect(await takeoverSettled(page)).toBe(true);
    await allowAutoStart(page);
    await page.mouse.move(x, y - 52, { steps: 4 });
    await page.mouse.up();
    await expect(card(page).getByRole('button', { name: SAVE, exact: true })).toBeEnabled();
    await expect(previewSwitch(page)).not.toBeChecked();
    await expect(room(page)).toHaveValue('28');
    await dark(page);
  });

  test('switch-off at 0.6 seconds stops the sweep and stays off', async ({ page }) => {
    await openDemo(page, '?attract');
    await expect(previewSwitch(page)).toBeChecked();
    await page.waitForTimeout(600);
    await previewSwitch(page).click();
    // Settled by the click, not by the sweep reaching its end.
    expect(await takeoverSettled(page)).toBe(true);
    const frozen = await room(page).inputValue();
    expect(Number(frozen)).toBeLessThan(76);
    await expect(status(page)).toHaveText(OFF);
    await dark(page);
    // Past the two-second deadline and the sweep's end: still off, Room unmoved.
    await page.waitForTimeout(2500);
    await expect(previewSwitch(page)).not.toBeChecked();
    await expect(status(page)).toHaveText(OFF);
    await expect(room(page)).toHaveValue(frozen);
    expect(await levels(page)).toEqual([0, 0, 0, 0]);
  });

  test('Show me how and Suggest shapes work while automatic Preview on lights is on', async ({
    page,
  }) => {
    await openDemo(page);
    await expect(previewSwitch(page)).toBeChecked();
    const more = card(page).getByRole('button', { name: 'More actions', exact: true });

    await more.click();
    await card(page).getByRole('button', { name: 'Show me how', exact: true }).click();
    await expect(previewSwitch(page)).not.toBeChecked();
    await expect(card(page)).not.toContainText('Turn off Preview on lights before');
    await expect(card(page).getByRole('button', { name: /Replay/ })).toBeVisible();
    await dark(page);
  });

  test('a Preview the visitor turned on keeps the card notice for menu actions', async ({
    page,
  }) => {
    await openDemo(page, '?autopreview=0');
    await previewSwitch(page).click();
    await expect(previewSwitch(page)).toBeChecked();
    await card(page).getByRole('button', { name: 'More actions', exact: true }).click();
    await card(page).getByRole('button', { name: 'Show me how', exact: true }).click();
    await expect(card(page)).toContainText('Turn off Preview on lights before');
    await expect(previewSwitch(page)).toBeChecked();
  });

  test('an open menu never covers Install after the card scrolls under the header', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await openDemo(page);
    await card(page).getByRole('button', { name: 'More actions', exact: true }).click();
    await expect(page.locator('.card-frame')).toHaveAttribute('data-menu-open', '');
    await page.mouse.wheel(0, 400);
    await expect(page.locator('.card-frame')).not.toHaveAttribute('data-menu-open', '');
    const box = (await install(page).boundingBox())!;
    const hit = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('a')?.dataset.goatcounterClick,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    );
    expect(hit).toBe('cta-hacs-install');
  });

  test('the card label never covers the header while a menu is open', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await openDemo(page);
    await card(page).getByRole('button', { name: 'More actions', exact: true }).click();
    const frame = page.locator('.card-frame');
    await expect(frame).toHaveAttribute('data-menu-open', '');
    // Scroll until the card sits 8px below the header, with its label behind it.
    await page.evaluate(() => {
      const top = document.querySelector('.card-frame')!.getBoundingClientRect().top;
      const bottom = document.querySelector('.page-header')!.getBoundingClientRect().bottom;
      window.scrollBy(0, top - bottom - 8);
    });
    await expect(frame).not.toHaveAttribute('data-menu-open', '');
  });

  test('an unsaved edit keeps Preview on lights when a menu action is refused', async ({
    page,
  }) => {
    await openDemo(page);
    await expect(previewSwitch(page)).toBeChecked();
    await ceilingPoint(page).press('ArrowUp');
    await card(page).getByRole('button', { name: 'More actions', exact: true }).click();
    await card(page).getByRole('button', { name: 'Show me how', exact: true }).click();
    await expect(card(page)).toContainText('Save or cancel your draft');
    await expect(previewSwitch(page)).toBeChecked();
    await expect.poll(async () => (await levels(page))[1]).toBeGreaterThan(0);
  });

  test('Suggest shapes works while automatic Preview on lights is on', async ({ page }) => {
    await openDemo(page);
    await expect(previewSwitch(page)).toBeChecked();
    await card(page).getByRole('button', { name: 'More actions', exact: true }).click();
    await card(page).getByRole('button', { name: 'Suggest shapes', exact: true }).click();
    await expect(previewSwitch(page)).not.toBeChecked();
    await expect(card(page)).not.toContainText('Turn off Preview on lights before');
    await expect(card(page)).toContainText('Suggested shapes');
  });

  test('sets the fallback status at the deadline and does not retry after it', async ({ page }) => {
    await blockAutoStart(page);
    await openDemo(page, '?attract');
    await expect(status(page)).toHaveText(CHANGED);
    await allowAutoStart(page);
    await heroSettled(page);
    await expect(room(page)).toHaveValue('76');
    await expect(previewSwitch(page)).not.toBeChecked();
    await dark(page);
  });

  test('respects reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDemo(page, '?attract');
    await heroSettled(page);
    await expect(room(page)).toHaveValue('28');
    await expect(page.locator('body')).toHaveCSS('transition-duration', '0s');
    await expect(fixture(page, 0)).toHaveCSS('transition-duration', '0s');
  });

  test('skips the sweep for automated browsers without ?attract', async ({ page }) => {
    await openDemo(page);
    await heroSettled(page);
    await expect(room(page)).toHaveValue('28');
  });

  test('switches the card theme', async ({ page }) => {
    await openDemo(page);
    const light = page.getByRole('button', { name: 'Light', exact: true });

    await light.click();
    await expect(light).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.card-frame')).toHaveClass(/light-theme/);
  });

  test('offers a fresh start after Delete group', async ({ page }) => {
    await openDemo(page);
    await card(page).getByRole('button', { name: /more/i }).first().click();
    await card(page).getByText('Delete group', { exact: true }).click();
    await card(page)
      .getByRole('button', { name: /^Delete group/ })
      .last()
      .click();

    await expect(status(page)).toHaveText('You deleted the demo group.');
    await expect(page.locator('#demo-restart')).toBeVisible();
    await expect(page.locator('#demo-restart')).toBeFocused();
    await expect(page.locator('.fixture-marker:not([hidden])')).toHaveCount(0);
    await expect(page.locator('[data-fixture][data-removed]')).toHaveCount(4);
    await expect(card(page)).not.toContainText('not a Lightener Studio group');
  });

  test('keeps the wordmark, Install and GitHub within a 320px phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openDemo(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320
    );
    await expect(page.locator('.brand')).toHaveText('Lightener Studio');
    await expect(page.locator('.brand')).toHaveCSS('font-size', '15px');
    await expect(install(page)).toHaveAccessibleName('Install');
    await expect(install(page)).toBeInViewport({ ratio: 1 });
    const github = page.getByRole('link', { name: 'GitHub', exact: true });
    await expect(github).toHaveCSS('width', '44px');
    await expect(github).toBeInViewport({ ratio: 1 });
    await expect(status(page)).toHaveText(PHONE_ON);
    await previewSwitch(page).click();
    await expect(status(page)).toHaveText(OFF);
  });

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 390, height: 664 },
  ]) {
    test(`keeps the first-screen priorities in view at ${viewport.width}×${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openDemo(page);
      await expect(page.getByRole('heading', { name: HEADLINE })).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.intro')).toHaveText(INTRO);
      await expect(page.locator('.intro')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.card-label')).toHaveText('This is Lightener Studio');
      await expect(page.locator('.card-label')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.page-lighting')).toBeInViewport({ ratio: 1 });
      await expect(install(page)).toBeInViewport({ ratio: 1 });
      await expect(card(page).locator('curve-graph svg').first()).toBeInViewport({ ratio: 1 });
      await expect(card(page).locator('curve-graph .plot-frame')).toBeInViewport({ ratio: 1 });
      await expect(card(page).locator('curve-graph .room-edge-hit')).toBeInViewport({ ratio: 1 });
      await expect(card(page).locator('curve-scrubber brightness-bar .marker')).toBeInViewport({
        ratio: 1,
      });
      if (viewport.width > 760) {
        await expect(previewSwitch(page)).toBeInViewport({ ratio: 1 });
      } else {
        expect(
          (await card(page).locator('curve-graph svg').first().boundingBox())!.height
        ).toBeGreaterThanOrEqual(180);
      }
      const columns = await page
        .locator('.demo-layout')
        .evaluate((element) =>
          getComputedStyle(element)
            .gridTemplateColumns.split(' ')
            .map(Number.parseFloat)
            .filter(Number.isFinite)
        );
      expect(columns).toHaveLength(viewport.width >= 1100 ? 2 : 0);
    });
  }

  for (const width of [320, 390, 1440]) {
    test(`marks the card with a labelled outline that clears the hint at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await openDemo(page);
      const frame = page.locator('.card-frame');
      await expect(frame).toHaveCSS('outline-style', 'solid');
      await expect(frame).toHaveCSS('outline-width', '2px');
      const label = (await page.locator('.card-label').boundingBox())!;
      const toolbar = (await page.locator('.toolbar').boundingBox())!;
      const box = (await frame.boundingBox())!;
      // The toolbar's dark bar reaches 6px past its box; the label starts below it.
      expect(label.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height + 6);
      // The label sits on the outline and leaves the card's own heading clear.
      expect(label.y).toBeLessThan(box.y - 5);
      expect(label.y + label.height).toBeLessThan(box.y + 12);
      // The outline stays on screen.
      expect(box.x - 7).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width + 7).toBeLessThanOrEqual(width);
    });
  }

  test('keeps the visible copy in the demo vocabulary', async ({ page }) => {
    await openDemo(page);
    await page.getByRole('heading', { name: HEADLINE }).waitFor();
    await expect(page.locator('.requirements')).toHaveText(
      'Requires Home Assistant 2024.8.0 or newer. Before 2026.11, install it with HACS.'
    );
    await expect(page.locator('.requirements a')).toHaveAttribute('href', GUIDE);
    const copy = await page.locator('body').innerText();
    // Page prose may say slider; the hint names the control as the card does.
    await expect(page.locator('.toolbar')).not.toContainText(/\bslider\b/i);
    expect(copy).not.toMatch(/\bPreview\b(?! on lights)/);
    expect(copy.replaceAll('Lightener Studio', '')).not.toMatch(/\bStudio\b/);
  });

  test('automatic Preview on lights and the sweep store nothing in the browser', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (window as DemoWindow).storageBefore = JSON.stringify([
        { ...localStorage },
        { ...sessionStorage },
      ]);
    });
    await openDemo(page, '?attract');
    await heroSettled(page);
    await expect(room(page)).toHaveValue('76');
    expect(
      await page.evaluate(
        () =>
          JSON.stringify([{ ...localStorage }, { ...sessionStorage }]) ===
          (window as DemoWindow).storageBefore
      )
    ).toBe(true);
  });

  test('every adapter entry exists on the live card', async ({ page }) => {
    await openDemo(page);
    const result = await page.evaluate(() => {
      const demo = (window as DemoWindow).__lightenerDemo;
      return {
        missing: demo.check(document.querySelector('lightener-curve-card')),
        frozen: Object.isFrozen(demo) && Object.isFrozen(demo.internals),
      };
    });
    expect(result).toEqual({ missing: [], frozen: true });
  });

  test('shows a useful failure and exposes a non-throwing adapter when the card import fails', async ({
    page,
  }) => {
    const warnings: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'warning' && message.text().startsWith('[demo] card internals:')) {
        warnings.push(message.text());
      }
    });
    await page.route('**/docs/lightener-curve-card.js*', (route) => route.abort());
    await page.goto(DEMO, { waitUntil: 'commit' });
    await expect(status(page)).toHaveText("The live demo couldn't load.");
    await expect(page.getByRole('button', { name: 'Reload', exact: true })).toBeVisible();
    // No card, so no card theme switch and nothing to mark as the product.
    await expect(page.locator('.theme')).toBeHidden();
    await expect(page.locator('.card-label')).toBeHidden();
    await expect(page.locator('.card-frame')).toHaveCSS('outline-style', 'none');
    const guide = page.getByRole('link', { name: 'Setup guide on GitHub', exact: true });
    await expect(guide).toHaveAttribute('href', GUIDE);
    await expect(guide).not.toHaveAttribute('data-goatcounter-click', /./);
    await expect(page.locator('.card-frame')).not.toHaveAttribute('aria-busy', 'true');
    // The examples need no card.
    await expect(
      page.getByRole('slider', { name: 'Light brightness at 50% room brightness' })
    ).toBeVisible();
    await expect(page.locator('[data-study="with-shapes"] polyline')).toHaveCount(3);
    await heroSettled(page);
    const { entries, missing, repeated } = await page.evaluate(() => {
      const demo = (window as DemoWindow).__lightenerDemo;
      return { entries: demo.internals, missing: demo.check({}), repeated: demo.check({}) };
    });
    expect(missing).toEqual(entries.map(({ name }) => name));
    expect(repeated).toEqual(missing);
    await expect
      .poll(() => warnings)
      .toEqual(
        entries.map(
          ({ name, feature }) => `[demo] card internals: ${name} missing; ${feature} skipped`
        )
      );
  });

  test('clears the watchdog failure when a delayed card arrives', async ({ page }) => {
    let release!: () => void;
    const delayed = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/docs/lightener-curve-card.js*', async (route) => {
      await delayed;
      await route.continue();
    });
    await page.goto(DEMO, { waitUntil: 'commit' });
    try {
      await expect(status(page)).toHaveText('Loading the live demo…');
      await expect(status(page)).toHaveText("The live demo couldn't load.", { timeout: 12_000 });
      await heroSettled(page);
      await page.getByRole('button', { name: 'Reload', exact: true }).focus();
    } finally {
      release();
    }
    await expect(page.locator('#demo-failure')).toBeHidden();
    // Focus on a hidden fallback button moves to the status line, not the page.
    await expect(page.locator('#demo-status')).toBeFocused();
    await expect(page.locator('.theme')).toBeVisible();
    // The failure ended the automatic attempt for good: the page waits for the visitor.
    await expect(previewSwitch(page)).not.toBeChecked();
    await expect(status(page)).toHaveText(OFF);
    await dark(page);
    await previewSwitch(page).click();
    await expect(status(page)).toHaveText(ON);
    await expect.poll(async () => Math.max(...(await levels(page)))).toBeGreaterThan(0);
  });

  test('matches lamp markers to the card and updates them after membership changes', async ({
    page,
  }) => {
    await openDemo(page, '?autopreview=0');
    async function matchMarkers() {
      const curves = await card(page).evaluate((element: DemoCard) => element._curves);
      for (const [lamp, id] of LIGHTS.entries()) {
        const index = curves.findIndex(({ entityId }) => entityId === `light.${id}`);
        if (index < 0) continue;
        const marker = fixture(page, lamp).locator('.fixture-marker');
        await expect(marker).toBeVisible();
        await expect(marker.locator('use')).toHaveAttribute(
          'href',
          `#marker-${LEGEND_SHAPES[index % LEGEND_SHAPES.length]}`
        );
        await expect(marker).toHaveCSS('--marker-color', curves[index].color);
      }
    }
    await matchMarkers();

    await card(page).getByRole('button', { name: 'More actions', exact: true }).click();
    await card(page).getByRole('button', { name: 'Add or remove lights', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Add or remove lights' });
    await dialog
      .locator('.light-row')
      .filter({ hasText: 'light.ceiling_light' })
      .getByRole('checkbox')
      .uncheck();
    await dialog
      .locator('.light-row')
      .filter({ hasText: 'light.desk_lamp' })
      .getByRole('checkbox')
      .check();
    await dialog.getByRole('button', { name: 'Update lights' }).click();

    await expect(fixture(page, 0).getByRole('img')).toHaveAccessibleName(
      'Ceiling Light, removed from the demo group'
    );
    // Only the icon dims; the name keeps readable contrast.
    await expect(fixture(page, 0)).toHaveCSS('opacity', '1');
    await expect(fixture(page, 0).locator('svg').first()).toHaveCSS('opacity', '0.3');
    await expect(fixture(page, 0).locator('.fixture-marker')).toBeHidden();
    await expect(card(page).locator('curve-legend')).toContainText('Desk Lamp');
    await expect(page.locator('[data-fixture]')).toHaveCount(4);
    await matchMarkers();
    // Without the Ceiling Light the hint can no longer point at it.
    await previewSwitch(page).click();
    await expect(status(page)).toHaveText(CHANGED);
  });

  for (const action of [SAVE, 'Cancel changes']) {
    test(`${action} stops Preview on lights and restores the lamps`, async ({ page }) => {
      await openDemo(page);
      await expect(previewSwitch(page)).toBeChecked();
      await expect.poll(async () => (await levels(page))[1]).toBeGreaterThan(0);
      await ceilingPoint(page).press('ArrowUp');
      await card(page).getByRole('button', { name: action, exact: true }).click();
      await expect(status(page)).toHaveText(OFF);
      await expect(previewSwitch(page)).not.toBeChecked();
      await dark(page);
    });
  }

  test('editing a Late point while previewing moves only the Ceiling Light', async ({ page }) => {
    await openDemo(page);
    await room(page).fill('76');
    await expect.poll(async () => (await levels(page))[2]).toBe(Math.round(0.76 * 255) / 255);
    const before = await levels(page);
    await card(page)
      .locator('curve-legend')
      .getByRole('button', { name: /Ceiling Light/ })
      .click();
    await expect(card(page)).toHaveAttribute('data-mode', 'edit');
    // The legend click can scroll the graph under the sticky header.
    await page.evaluate(() => window.scrollTo(0, 0));
    const point = (await ceilingPoint(page).boundingBox())!;
    const x = point.x + point.width / 2;
    const y = point.y + point.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 70, { steps: 6 });
    await expect.poll(async () => (await levels(page))[0]).toBeGreaterThan(before[0]);
    expect((await levels(page)).slice(1)).toEqual(before.slice(1));
    await page.mouse.up();
    await expect(previewSwitch(page)).toBeChecked();
    // The Ceiling Light may no longer come on later, so the hint stops saying so.
    await expect(status(page)).toHaveText(CHANGED);
  });

  test('counts only the first trusted visitor switch change and Room move of each kind', async ({
    page,
  }) => {
    await stubCounter(page);
    await openDemo(page);
    await expect(previewSwitch(page)).toBeChecked();
    await previewSwitch(page).evaluate((button: HTMLButtonElement) => button.click());
    await expect(previewSwitch(page)).not.toBeChecked();
    expect(await counts(page)).toEqual([]);
    await previewSwitch(page).click();
    await previewSwitch(page).click();
    await previewSwitch(page).click();
    await previewSwitch(page).click();
    await room(page).fill('70');
    await room(page).fill('75');
    await expect
      .poll(() => counts(page))
      .toEqual(['demo-preview-on', 'demo-preview-off', 'demo-room-drag']);
  });

  test('a dropped event leaves its slot available when the counter arrives', async ({ page }) => {
    await stubCounter(page, false);
    await openDemo(page);
    await expect(previewSwitch(page)).toBeChecked();
    await previewSwitch(page).click();
    await expect(previewSwitch(page)).not.toBeChecked();
    expect(await counts(page)).toEqual([]);
    await page.evaluate(() => {
      const demo = window as DemoWindow;
      demo.goatcounter.count = ({ path }: { path: string }) => demo.demoCounts.push(path);
    });
    await previewSwitch(page).click();
    await previewSwitch(page).click();
    await expect.poll(() => counts(page)).toEqual(['demo-preview-on', 'demo-preview-off']);
  });
});
