import { expect, test, type Page } from '@playwright/test';
import { CURVE_PRESETS } from '../src/utils/presets.js';

const DEMO = '/docs/index.html';
const compare = (page: Page) => page.locator('[data-study="with-shapes"]');
const edit = (page: Page) => page.locator('[data-study="edit-shape"]');
const handle = (page: Page) =>
  edit(page).getByRole('slider', { name: 'Light brightness at 50% room brightness' });

type DemoWindow = Window & {
  __lightenerDemo: { heroSettled: Promise<void> };
  goatcounter: { count: ({ path }: { path: string }) => void };
  shapeCounts: string[];
  comparisonStarts: boolean[];
};

async function openDemo(page: Page, query = ''): Promise<void> {
  await page.goto(`${DEMO}${query}`);
  await expect(handle(page)).toBeAttached();
}

test.describe('Demo brightness examples', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/gc.zgo.at/**', (route) => route.abort());
    await page.setViewportSize({ width: 1440, height: 760 });
  });

  test('shows a static first box and uses the chip points and live marker snapshot in box two', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDemo(page, '?autopreview=0');
    await expect(page.getByRole('heading', { name: 'A normal light group' })).toBeVisible();
    await expect(
      page.locator('[data-study="without-shapes"] .study-plot > svg').first()
    ).toBeVisible();
    // The lamps keep their own proportions while the plot stretches to the box.
    const lamps = page.locator('[data-study="without-shapes"] .study-lamp');
    await expect(lamps).toHaveCount(2);
    for (const lamp of await lamps.all()) {
      const box = (await lamp.boundingBox())!;
      const [, , width, height] = (await lamp.getAttribute('viewBox'))!.split(' ').map(Number);
      expect(box.width / box.height).toBeCloseTo(width / height, 1);
    }

    const lines = compare(page).locator('polyline');
    const entries = [
      { id: 'linear', name: 'Equal', fixture: 2 },
      { id: 'dim_accent', name: 'Dim', fixture: 3 },
      { id: 'late_starter', name: 'Late', fixture: 0 },
    ];
    await expect(lines).toHaveCount(entries.length);
    for (const [index, { id, name, fixture }] of entries.entries()) {
      const expected = CURVE_PRESETS.find((preset) => preset.id === id)!
        .controlPoints.map(
          ({ lightener, target }) => `${16 + (128 * lightener) / 100},${80 - (60 * target) / 100}`
        )
        .join(' ');
      await expect(lines.nth(index)).toHaveAttribute('points', expected);
      const key = compare(page).locator('.study-key li').nth(index);
      await expect(key).toHaveText(name);
      const lamp = page.locator(`[data-fixture="${fixture}"] .fixture-marker`);
      await expect(key.locator('use')).toHaveAttribute(
        'href',
        (await lamp.locator('use').getAttribute('href'))!
      );
      const color = await lamp.evaluate((element: SVGSVGElement) =>
        element.style.getPropertyValue('--marker-color')
      );
      await expect(lines.nth(index)).toHaveAttribute('stroke', color);
      await expect(key.locator('svg')).toHaveCSS('--marker-color', color);
      // The line carries the same shape where it crosses Room at 50%.
      const point = compare(page).locator('.study-point').nth(index);
      await expect(point.locator('use')).toHaveAttribute(
        'href',
        (await key.locator('use').getAttribute('href'))!
      );
      await expect(point).toHaveCSS('--marker-color', color);
    }
    await expect(compare(page).locator('.study-point')).toHaveCount(entries.length);

    const markers = await compare(page)
      .locator('.study-key use')
      .evaluateAll((uses) => uses.map((use) => use.getAttribute('href')));
    await page.getByRole('button', { name: 'More actions', exact: true }).click();
    await page.getByRole('button', { name: 'Add or remove lights', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Add or remove lights' });
    await dialog
      .locator('.light-row')
      .filter({ hasText: 'light.ceiling_light' })
      .getByRole('checkbox')
      .uncheck();
    await dialog.getByRole('button', { name: 'Update lights' }).click();
    await expect(page.locator('[data-fixture="0"] .fixture-marker')).toBeHidden();
    expect(
      await compare(page)
        .locator('.study-key use')
        .evaluateAll((uses) => uses.map((use) => use.getAttribute('href')))
    ).toEqual(markers);
  });

  test('waits for the hero and half visibility, then plays once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1440, height: 590 });
    await openDemo(page, '?attract');
    const study = compare(page);
    await expect(study).toHaveAttribute('data-playback', 'waiting');

    await study.evaluate((element) => {
      const demo = window as DemoWindow;
      demo.comparisonStarts = [];
      let settled = false;
      void demo.__lightenerDemo.heroSettled.then(() => {
        settled = true;
      });
      const observer = new MutationObserver(() => {
        if (element.getAttribute('data-playback') === 'playing')
          demo.comparisonStarts.push(settled);
      });
      observer.observe(element, { attributeFilter: ['data-playback'] });
      const rect = element.getBoundingClientRect();
      scrollTo(0, scrollY + rect.top - innerHeight + rect.height / 4);
    });
    await expect(study).toBeInViewport({ ratio: 0.1 });
    await expect(study).not.toBeInViewport({ ratio: 0.5 });
    await page.evaluate(() => (window as DemoWindow).__lightenerDemo.heroSettled);
    await expect(study).toHaveAttribute('data-playback', 'waiting');
    expect(await page.evaluate(() => (window as DemoWindow).comparisonStarts)).toEqual([]);

    await study.scrollIntoViewIfNeeded();
    await expect(study).toHaveAttribute('data-playback', 'playing');
    await expect(study).toHaveAttribute('data-playback', 'complete');
    await page.evaluate(() => scrollTo(0, 0));
    await study.scrollIntoViewIfNeeded();
    await expect(study).toHaveAttribute('data-playback', 'complete');
    expect(await page.evaluate(() => (window as DemoWindow).comparisonStarts)).toEqual([true]);
  });

  test('half-visible before the sweep ends still waits for the hero', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openDemo(page, '?attract');
    const study = compare(page);
    await study.scrollIntoViewIfNeeded();
    await expect(study).toBeInViewport({ ratio: 0.5 });
    await expect(study).toHaveAttribute('data-playback', 'waiting');
    await page.evaluate(() => (window as DemoWindow).__lightenerDemo.heroSettled);
    await expect(study).toHaveAttribute('data-playback', /playing|complete/);
  });

  test('reduced motion keeps the comparison static and the handle works by keyboard', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDemo(page, '?attract');
    const slider = handle(page);
    await slider.scrollIntoViewIfNeeded();
    await expect(compare(page)).toHaveAttribute('data-playback', 'static');
    await expect(slider).toHaveAttribute('aria-valuenow', '50');
    await expect(slider).toHaveAttribute('aria-valuemin', '1');
    await expect(slider).toHaveAttribute('aria-valuemax', '100');
    await expect(slider).toHaveCSS('width', '44px');
    await expect(slider).toHaveCSS('height', '44px');
    await expect(slider).toHaveCSS('touch-action', 'none');
    await expect(edit(page).locator('.study-plot')).toHaveCSS('touch-action', 'auto');
    await expect(edit(page).getByText('Drag this circle')).toBeVisible();

    const replay = edit(page).getByRole('button', { name: 'Replay', exact: true });
    await replay.click();
    await expect(slider).toHaveAttribute('aria-valuenow', '50');
    await slider.press('ArrowUp');
    await expect(slider).toBeFocused();
    await expect(slider).toHaveCSS('outline-style', 'solid');
    await expect(slider).toHaveAttribute('aria-valuenow', '55');
    await slider.press('ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuenow', '50');
    await slider.press('Home');
    await slider.press('ArrowDown');
    await expect(slider).toHaveAttribute('aria-valuenow', '1');
    await slider.press('End');
    await slider.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuenow', '100');
    await edit(page).getByRole('button', { name: 'Reset example' }).click();
    await expect(slider).toHaveAttribute('aria-valuenow', '50');
    await expect(replay).toBeVisible();
    await expect(compare(page)).toHaveAttribute('data-playback', 'static');
  });

  test('drag changes only the example and counts once when GoatCounter is ready', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (window as DemoWindow).shapeCounts = [];
    });
    await openDemo(page);
    const slider = handle(page);
    const room = page.getByRole('slider', { name: 'Room brightness', exact: true });
    const roomBefore = await room.inputValue();
    const curve = edit(page).locator('polyline');
    const original = await curve.getAttribute('points');
    await slider.scrollIntoViewIfNeeded();

    async function drag(dy: number): Promise<void> {
      const box = (await slider.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + dy, { steps: 5 });
      await page.mouse.up();
    }

    await drag(-22);
    await expect(curve).not.toHaveAttribute('points', original!);
    expect(await page.evaluate(() => (window as DemoWindow).shapeCounts)).toEqual([]);
    await page.evaluate(() => {
      const demo = window as DemoWindow;
      demo.goatcounter = { count: ({ path }) => demo.shapeCounts.push(path) };
    });
    await drag(36);
    await drag(-11);
    await expect
      .poll(() => page.evaluate(() => (window as DemoWindow).shapeCounts))
      .toEqual(['demo-shape-drag']);
    await expect(room).toHaveValue(roomBefore);
    await edit(page).getByRole('button', { name: 'Reset example' }).click();
    await expect(curve).toHaveAttribute('points', original!);
    await expect(slider).toHaveAttribute('aria-valuenow', '50');
  });

  test('without the live card, box two keeps a marker for every line', async ({ page }) => {
    await page.route('**/docs/lightener-curve-card.js*', (route) => route.abort());
    await page.goto(DEMO, { waitUntil: 'commit' });
    await expect(handle(page)).toBeAttached({ timeout: 15_000 });
    const keys = compare(page).locator('.study-key li');
    await expect(keys).toHaveCount(3);
    const expected = [
      { href: '#marker-diamond', color: '#5c6bc0' },
      { href: '#marker-triangle', color: '#ffa726' },
      { href: '#marker-circle', color: '#42a5f5' },
    ];
    for (const [index, { href, color }] of expected.entries()) {
      await expect(keys.nth(index).locator('use')).toHaveAttribute('href', href);
      await expect(compare(page).locator('polyline').nth(index)).toHaveAttribute('stroke', color);
    }
    await expect(compare(page).locator('.study-point')).toHaveCount(3);
  });

  test('without JavaScript the page shows the setup link and no loading state', async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    try {
      await page.goto(DEMO);
      await expect(page.locator('.toolbar')).toBeHidden();
      const notice = page.locator('.card-frame p.demo-availability');
      await expect(notice).toBeVisible();
      await expect(notice).toContainText('The live demo needs JavaScript.');
      await expect(page.locator('.card-label')).toBeHidden();
      await expect(page.locator('.card-frame')).toHaveCSS('outline-style', 'none');
      await expect(page.getByText('Move the circle to change')).toBeHidden();
      await expect(
        page.locator('.card-frame').getByRole('link', { name: 'Setup guide on GitHub' })
      ).toBeVisible();
      expect(
        await page.locator('.card-frame').evaluate((element) => getComputedStyle(element).minHeight)
      ).toBe('0px');
      await expect(page.locator('.card-frame')).not.toHaveAttribute('aria-busy', /./);
    } finally {
      await context.close();
    }
  });

  test('a failed studies import leaves the card and lamp controls working', async ({ page }) => {
    await page.route('**/docs/demo-studies.js*', (route) => route.abort());
    await page.goto(`${DEMO}?autopreview=0`);
    const toggle = page.getByRole('switch', { name: 'Preview on lights' });
    await expect(toggle).not.toBeChecked();
    await expect(page.getByRole('heading', { name: 'A normal light group' })).toBeVisible();
    await expect(edit(page).locator('svg')).toHaveCount(0);
    // The instruction for the missing handle is hidden with it.
    await expect(page.getByText('Move the circle to change')).toBeHidden();
    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect
      .poll(() => page.evaluate(() => Number(document.body.style.getPropertyValue('--light-1'))))
      .toBeGreaterThan(0);
  });
});
