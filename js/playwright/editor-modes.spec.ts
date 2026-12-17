import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  GROUP_SWITCHER,
  chooseGroup,
  groupHeadline,
  groupItem,
  moreButton,
  openGroupMenu,
  openMoreMenu,
} from './panel-header';
import { COMPACT_GRAPH_VIEWPORT_SHARE } from '../src/utils/graph-math';
import { COMPACT_ROOM_HEIGHT_PX } from '../src/utils/breakpoints';

/**
 * View and Edit mode, end to end in a real browser with the hosted panel
 * header: real pointer gestures, real geometry, real container queries. The
 * state machine itself is unit tested in src/lightener-curve-card.modes.test.ts;
 * this spec pins what only a browser can show (nothing moves on entry, one
 * visible copy of each control, the save lifecycle on screen).
 */
type Fixture = {
  panel: HTMLElement & {
    _card: HTMLElement & {
      dirty: boolean;
      _curves: unknown;
      _undoStack: unknown[];
      _selectedCurveId: string | null;
    };
  };
  controls: {
    failNextSave: boolean;
    failCode: string;
    holdSave: boolean;
    releaseSave: (() => void) | null;
  };
  calls: Array<{ type: string }>;
  services: unknown[];
  saves: unknown[];
};
declare global {
  interface Window {
    __TOOLBAR__: Fixture;
  }
}

const CARD = 'lightener-curve-card';
const SAVE = 'Save changes (Ctrl+S)';
const WATCH = 'Preview on lights';

async function settle(page: Page) {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
}
async function ready(page: Page, query = '') {
  await page.goto(`/js/playwright/fixtures/top-toolbar.html?seed=${test.info().testId}&${query}`);
  await expect(page.locator('curve-legend .legend-item').first()).toBeVisible();
  await expect(room(page)).toBeVisible();
  await settle(page);
}
function room(page: Page) {
  return page.getByRole('slider', { name: 'Room brightness', exact: true });
}
function watch(page: Page) {
  return page.getByRole('switch', { name: WATCH, exact: true });
}
function undo(page: Page) {
  return page.getByRole('button', { name: 'Undo', exact: true });
}
function saveButton(page: Page) {
  return page.getByRole('button', { name: SAVE, exact: true });
}
function editPill(page: Page) {
  return page.getByRole('button', { name: 'Edit', exact: true });
}
function more(page: Page) {
  return page.getByRole('button', { name: 'More actions', exact: true });
}
async function expectMode(page: Page, mode: 'view' | 'edit') {
  await expect(page.locator(CARD)).toHaveAttribute('data-mode', mode);
}
async function exitState(page: Page) {
  return page.locator('#toolbar-host .exit-slot').getAttribute('data-state');
}
/** The state a gesture must never change in View. */
async function snapshot(page: Page) {
  return page.evaluate(() => {
    const f = window.__TOOLBAR__;
    const card = f.panel._card;
    return {
      curves: JSON.stringify(card._curves),
      dirty: card.dirty,
      undo: card._undoStack.length,
      saves: f.saves.length,
      saveRequests: f.calls.filter((call) => call.type === 'lightener/save_curves').length,
    };
  });
}
/** The graph's document-relative box, so page scrolling cannot read as movement. */
async function graphBox(page: Page) {
  return page.evaluate(() => {
    const graph = window.__TOOLBAR__.panel._card.shadowRoot!.querySelector('curve-graph')!;
    const box = graph.getBoundingClientRect();
    return {
      top: box.top + scrollY,
      left: box.left + scrollX,
      width: box.width,
      height: box.height,
    };
  });
}
function barBox(bar: Locator) {
  return bar.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  });
}
async function dragBy(page: Page, from: { x: number; y: number }, dx: number, dy = 0) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 3 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 3 });
}
async function touchDrag(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let step = 1; step <= 6; step++) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: from.x + (dx * step) / 6, y: from.y + (dy * step) / 6 }],
      });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await session.detach();
  }
}
/** Select a light and apply a starting shape through the real controls: a changed draft with history. */
async function editThroughControls(page: Page, name = 'Ceiling Light') {
  await page
    .locator('curve-legend .legend-item')
    .filter({ hasText: name })
    .locator('.row-select-btn')
    .click();
  await page.locator('.preset-option[data-preset="dim_accent"]:visible').click();
  await expect(saveButton(page)).toBeEnabled();
}
/** One hit target of the first curve, found in View where every curve is available. */
function hitCircle(page: Page) {
  return page.locator('curve-graph .hit-circle[data-curve="0"][data-point="1"]');
}

test.describe('exit-slot keyboard focus', () => {
  test('Edit and Done keep focus on their replacements', async ({ page }) => {
    await ready(page);
    await editPill(page).focus();
    await page.keyboard.press('Enter');
    const done = page.getByRole('button', { name: 'Done', exact: true });
    await expect(done).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(editPill(page)).toBeFocused();
  });

  for (const action of ['save', 'cancel']) {
    test(`${action} keeps keyboard focus after completion`, async ({ page }) => {
      await ready(page);
      await editThroughControls(page);
      const button =
        action === 'save'
          ? saveButton(page)
          : page.getByRole('button', { name: 'Cancel changes', exact: true });
      await button.focus();
      await page.keyboard.press('Enter');
      await expectMode(page, 'view');
      await expect(action === 'save' ? more(page) : editPill(page)).toBeFocused();
    });
  }
});

for (const viewport of [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
]) {
  test.describe(`compact sidebar at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport, hasTouch: true });

    test('the last light can be edited, undone, cancelled and saved without leaving the list position', async ({
      page,
      browserName,
    }) => {
      await ready(page, 'count=20&longnames=1&narrow=1');
      const list = page.locator('curve-legend .legend');
      const rows = list.locator('.legend-item');
      await expect(rows).toHaveCount(20);
      await expect(page.locator('.shape-prompt')).toHaveText('Select a light to choose a shape');
      await expect(page.locator('.shape-prompt')).toBeVisible();
      await expect
        .poll(() =>
          list.evaluate((element) => ({
            wholeRows:
              [...element.children].filter(
                (row) =>
                  row.getBoundingClientRect().bottom <= element.getBoundingClientRect().bottom
              ).length >= 2,
            scrolls: element.scrollHeight > element.clientHeight,
            bodyFits: document.documentElement.scrollHeight <= window.innerHeight + 1,
          }))
        )
        .toEqual({ wholeRows: true, scrolls: true, bodyFits: true });
      const graph = await graphBox(page);
      expect(graph.height).toBeLessThanOrEqual(viewport.height * COMPACT_GRAPH_VIEWPORT_SHARE + 1);
      if (browserName === 'chromium') {
        const first = (await rows.first().locator('brightness-bar input').boundingBox())!;
        await touchDrag(
          page,
          { x: first.x + first.width / 2, y: first.y + first.height / 2 },
          0,
          -100
        );
        await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
        await expectMode(page, 'view');
      }
      // Use a stable starting offset after the swipe's momentum has ended.
      await list.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      const scrollTop = await list.evaluate((element) => element.scrollTop);
      const row = rows.last();
      await expect(row).toBeInViewport({ ratio: 1 });
      const target = await page.evaluate(() => {
        const curves = window.__TOOLBAR__.panel._card._curves as Array<{ entityId: string }>;
        return curves.at(-1)!.entityId;
      });
      const readGraph = () =>
        page.locator('curve-graph').evaluate((element, entityId) => {
          const graph = element as HTMLElement & {
            curves: Array<{ entityId: string; controlPoints: unknown }>;
          };
          return graph.curves.find((curve) => curve.entityId === entityId)?.controlPoints;
        }, target);
      const startingPoints = await readGraph();
      const starting = JSON.parse((await snapshot(page)).curves) as Array<{ entityId: string }>;
      const dragLastLight = async () => {
        const bar = row.locator('brightness-bar input');
        const bounds = (await bar.boundingBox())!;
        const value = Number(await bar.inputValue());
        const start = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
        const dx = value > 25 ? -50 : 50;
        if (browserName === 'chromium') await touchDrag(page, start, dx, 0);
        else {
          await dragBy(page, start, dx);
          await page.mouse.up();
        }
        await expect(saveButton(page)).toBeEnabled();
        await expect.poll(readGraph).not.toEqual(startingPoints);
      };
      const expectSamePosition = async () => {
        await expect(row).toBeInViewport({ ratio: 1 });
        await expect(room(page)).toBeInViewport({ ratio: 1 });
        expect(await graphBox(page)).toEqual(graph);
        expect(await list.evaluate((element) => element.scrollTop)).toBe(scrollTop);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
      };

      await dragLastLight();
      await expectSamePosition();
      await expect(page.locator('.shape-prompt')).toBeHidden();
      const cancel = page.getByRole('button', { name: 'Cancel changes', exact: true });
      for (const button of [undo(page), cancel, saveButton(page)])
        await expect(button).toBeInViewport({ ratio: 1 });
      await undo(page).tap();
      await expect.poll(readGraph).toEqual(startingPoints);
      await expectSamePosition();

      await dragLastLight();
      await cancel.tap();
      await expectMode(page, 'view');
      await expect.poll(readGraph).toEqual(startingPoints);
      await expectSamePosition();

      await dragLastLight();
      await saveButton(page).tap();
      await expectMode(page, 'view');
      await expectSamePosition();
      const { saves, services } = await page.evaluate(() => ({
        saves: window.__TOOLBAR__.saves,
        services: window.__TOOLBAR__.services,
      }));
      expect(saves.map((write) => Object.keys(write as object))).toEqual([[target]]);
      expect(services).toHaveLength(0);

      await page.reload();
      await expect(rows).toHaveCount(20);
      await expect.poll(readGraph).not.toEqual(startingPoints);
      const saved = JSON.parse((await snapshot(page)).curves) as Array<{ entityId: string }>;
      expect(saved.filter((curve) => curve.entityId !== target)).toEqual(
        starting.filter((curve) => curve.entityId !== target)
      );
    });
  });
}

test('compact header fits the menu and edit commands at 320px and can reveal a long group name', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await ready(page, 'count=20&long=1&narrow=1');
  const header = page.locator('.panel-toolbar');
  const group = page.locator(GROUP_SWITCHER);
  const groupLabel = groupHeadline(page);
  const before = await header.boundingBox();
  const switcherBefore = await group.boundingBox();
  await expect
    .poll(() => groupLabel.evaluate((label) => label.scrollWidth > label.clientWidth))
    .toBe(true);
  await openGroupMenu(page);
  const fullName = groupItem(page, 'light.room').locator('.menu-label');
  await expect(fullName).toHaveText('Living room with a very long group name for the toolbar');
  expect(await fullName.evaluate((label) => label.scrollWidth)).toBeLessThanOrEqual(
    await fullName.evaluate((label) => label.clientWidth)
  );
  await page.keyboard.press('Escape');
  await expect(group).toBeFocused();
  await editPill(page).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expectMode(page, 'view');
  expect(await group.boundingBox()).toEqual(switcherBefore);
  await editThroughControls(page, 'Ceiling Light');
  const bounds = (await header.boundingBox())!;
  expect(bounds).toEqual(before);
  // Cancel and Save take room from the end of the name; the switcher stays put.
  const switcherChanged = (await group.boundingBox())!;
  expect(switcherChanged.x).toBe(switcherBefore!.x);
  expect(switcherChanged.width).toBeLessThan(switcherBefore!.width);
  await expect(saveButton(page)).toHaveText('Save');
  const cancel = page.getByRole('button', { name: 'Cancel changes', exact: true });
  await expect(cancel).toHaveText('Cancel');
  for (const button of [
    page.locator('#sidebar-menu-button'),
    group,
    cancel,
    saveButton(page),
    moreButton(page),
  ]) {
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width);
    expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('at 360px the group name shows in full in View and keeps its place entering Edit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await ready(page, 'count=6&narrow=1');
  const group = page.locator(GROUP_SWITCHER);
  const label = groupHeadline(page);
  await expect(label).toHaveText('Living room');
  expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const view = await group.boundingBox();
  await page.locator('curve-legend .legend-item').first().locator('.row-select-btn').click();
  await expectMode(page, 'edit');
  await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
  expect(await group.boundingBox()).toEqual(view);
});

test('compact list respects the safe area and returns to page scrolling when a row cannot fit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 667 });
  await ready(page, 'count=6&narrow=1');
  const caption = page.locator('curve-scrubber .room-caption');
  await expect(caption).toBeVisible();
  await expect(caption.locator('span')).toHaveText('Room brightness');
  await expect(page.locator('curve-graph .x-axis-label')).toBeHidden();
  expect((await room(page).boundingBox())!.height).toBe(COMPACT_ROOM_HEIGHT_PX);
  await room(page).press('Home');
  await expect(caption.locator('strong')).toHaveText('Off');
  await expect(room(page)).toHaveValue('0');
  const ticks = page.locator('curve-graph .tick-label').filter({ hasText: /^100%$/ });
  await expect(ticks).toHaveCount(2);
  const graph = await graphBox(page);
  for (const tick of await ticks.all()) {
    const box = (await tick.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(graph.left + graph.width);
  }
  await expectMode(page, 'view');
  const list = page.locator('curve-legend .legend');
  await page.locator('lightener-editor-panel').evaluate((panel: HTMLElement) => {
    panel.style.setProperty('--safe-area-inset-bottom', '34px');
    window.dispatchEvent(new Event('resize'));
  });
  await expect
    .poll(() => list.evaluate((element) => element.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(667 - 34 - 8);
  await expect(list).toHaveAttribute('data-viewport-scroll', '');

  await page.setViewportSize({ width: 390, height: 290 });
  await expect.poll(async () => (await graphBox(page)).height).toBe(160);
  await expect(list).not.toHaveAttribute('data-viewport-scroll');
  await expect
    .poll(() => list.evaluate((element) => element.scrollHeight === element.clientHeight))
    .toBe(true);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
    .toBeGreaterThan(290);

  await page.setViewportSize({ width: 667, height: 390 });
  await expect(list).toBeVisible();
  await page.setViewportSize({ width: 390, height: 667 });
  await expect(list).toHaveAttribute('data-viewport-scroll', '');
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 390, height: 664 },
  { width: 360, height: 640 },
  { width: 320, height: 568 },
]) {
  test(`the Room caption clears readable x labels at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await ready(page, 'count=20&narrow=1');
    const geometry = () =>
      page.evaluate(() => {
        const card = window.__TOOLBAR__.panel._card.shadowRoot!;
        const svg = card.querySelector('curve-graph')!.shadowRoot!.querySelector('svg')!;
        const caption = card
          .querySelector('curve-scrubber')!
          .shadowRoot!.querySelector('.room-caption')!
          .getBoundingClientRect();
        const ticks = [...svg.querySelectorAll<SVGTextElement>('.tick-label')];
        const scale = svg.getScreenCTM()!.d;
        const box = (el: Element) => el.getBoundingClientRect();
        const yTitle = box(
          [...svg.querySelectorAll('.axis-label')].find(
            (el) => !el.classList.contains('x-axis-label')
          )!
        );
        return {
          captionTop: caption.top,
          xTickBottom: Math.max(
            ...ticks
              .filter((el) => el.getAttribute('text-anchor') === 'middle')
              .map((el) => box(el).bottom)
          ),
          rendered: Math.min(
            ...ticks.map((el) => parseFloat(getComputedStyle(el).fontSize) * scale)
          ),
          yTicksLeft: Math.min(
            ...ticks
              .filter((el) => el.getAttribute('text-anchor') === 'end')
              .filter((el) => box(el).bottom > yTitle.top && box(el).top < yTitle.bottom)
              .map((el) => box(el).left)
          ),
          yTitleRight: yTitle.right,
          yTitleLeft: yTitle.left,
          svgLeft: box(svg).left,
        };
      });
    await expect
      .poll(async () => (await geometry()).captionTop)
      .toBeGreaterThanOrEqual((await geometry()).xTickBottom);
    const g = await geometry();
    expect(g.rendered).toBeGreaterThanOrEqual(10.99);
    // The rotated title's line box reaches about 2px past the graph's edge at every size; its glyphs do not.
    expect(g.yTitleLeft).toBeGreaterThanOrEqual(g.svgLeft - 2);
    // Enlarged y labels keep the native spacing to the y-axis title (line boxes touch by about 2px at 390x844).
    expect(g.yTicksLeft).toBeGreaterThanOrEqual(g.yTitleRight - 2);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(viewport.height);
  });
}

for (const viewport of [
  { width: 750, height: 342 },
  { width: 667, height: 375 },
]) {
  test(`a phone on its side shows the whole graph and Room on the first screen at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await ready(page, 'count=20');
    const caption = page.locator('curve-scrubber .room-caption');
    await expect(caption).toBeVisible();
    await expect(page.locator('curve-graph .x-axis-label')).toBeHidden();
    await expect
      .poll(
        async () => (await room(page).boundingBox())!.y + (await room(page).boundingBox())!.height
      )
      .toBeLessThanOrEqual(viewport.height);
    const graph = await graphBox(page);
    expect(graph.height).toBeGreaterThanOrEqual(160);
    // Wider than a phone, the text base is 10px; the floor still keeps 11px.
    const rendered = await page.evaluate(() => {
      const svg = window.__TOOLBAR__.panel._card
        .shadowRoot!.querySelector('curve-graph')!
        .shadowRoot!.querySelector('svg')!;
      const tick = svg.querySelector('.tick-label')!;
      return parseFloat(getComputedStyle(tick).fontSize) * svg.getScreenCTM()!.d;
    });
    expect(rendered).toBeGreaterThanOrEqual(10.99);
    const xTickBottom = await page.evaluate(() =>
      Math.max(
        ...[
          ...window.__TOOLBAR__.panel._card
            .shadowRoot!.querySelector('curve-graph')!
            .shadowRoot!.querySelectorAll('.tick-label[text-anchor="middle"]'),
        ].map((el) => el.getBoundingClientRect().bottom)
      )
    );
    expect((await caption.boundingBox())!.y).toBeGreaterThanOrEqual(xTickBottom);
  });
}

test('turning the phone keeps Room on the plot edges and the caption under the x labels', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page, 'count=6&narrow=1');
  const aligned = () =>
    page.evaluate(() => {
      const card = window.__TOOLBAR__.panel._card.shadowRoot!;
      const svg = card.querySelector('curve-graph')!.shadowRoot!.querySelector('svg')!;
      const plot = svg.querySelector('.plot-frame')!.getBoundingClientRect();
      const bar = card
        .querySelector('curve-scrubber')!
        .shadowRoot!.querySelector('brightness-bar')!
        .getBoundingClientRect();
      const caption = card
        .querySelector('curve-scrubber')!
        .shadowRoot!.querySelector('.room-caption')!
        .getBoundingClientRect();
      const ticks = [...svg.querySelectorAll('.tick-label[text-anchor="middle"]')].map(
        (el) => el.getBoundingClientRect().bottom
      );
      return {
        left: Math.abs(bar.left - plot.left) <= 1,
        right: Math.abs(bar.right - plot.right) <= 1,
        clear: caption.top >= Math.max(...ticks),
      };
    });
  const expected = { left: true, right: true, clear: true };
  await expect.poll(aligned).toEqual(expected);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(aligned).toEqual(expected);
  // The height measured upright must not linger: Room stays on the first screen.
  await expect
    .poll(async () => {
      const box = (await room(page).boundingBox())!;
      return box.y + box.height <= 390;
    })
    .toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(aligned).toEqual(expected);
});

test('a tall desktop window keeps the full graph and its x-axis title', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page, 'count=6');
  await expect(page.locator('curve-graph .x-axis-label')).toBeVisible();
  await expect(page.locator('curve-scrubber .room-caption')).toBeHidden();
  expect((await graphBox(page)).height).toBe(520);
});

test('a message under the compact list stays on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 667 });
  await ready(page, 'count=12&narrow=1');
  const list = page.locator('curve-legend .legend');
  await expect(list).toHaveAttribute('data-viewport-scroll', '');
  await page.locator('lightener-curve-card').evaluate((card) => {
    (card as unknown as { _manageError: string })._manageError = 'Could not delete group.';
  });
  const error = page.locator('lightener-curve-card .side-rail .error');
  await expect(error).toBeVisible();
  await expect
    .poll(() => error.evaluate((element) => element.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(667);
  await expect(list).toHaveAttribute('data-viewport-scroll', '');
});

test('the compact list keeps its fade while a row is hovered', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Touch has no hover.');
  await page.setViewportSize({ width: 390, height: 667 });
  await ready(page, 'count=12&narrow=1');
  const list = page.locator('curve-legend .legend');
  await expect(list).toHaveAttribute('data-viewport-scroll', '');
  await list.evaluate((element) => {
    element.scrollTop = 40;
    element.dispatchEvent(new Event('scroll'));
  });
  await expect(list).toHaveClass(/\bmore-below\b/);
  const row = list.locator('.legend-item').nth(1);
  await row.hover();
  await expect(list).toHaveClass(/\bhas-hover\b/);
  await settle(page);
  await expect(list).toHaveClass(/\bmore-below\b/);
  await page.mouse.move(1, 1);
  await expect(list).not.toHaveClass(/\bhas-hover\b/);
  await settle(page);
  await expect(list).toHaveClass(/\bmore-below\b/);
});

test('the wide sidebar list leaves room for the safe area', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page, 'count=12');
  await page.locator('lightener-editor-panel').evaluate((panel: HTMLElement) => {
    panel.style.setProperty('--safe-area-inset-bottom', '34px');
    window.dispatchEvent(new Event('resize'));
  });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
    .toBeLessThanOrEqual(900);
});

test('the panel keeps the safe area between phone and desktop widths', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await ready(page, 'count=4');
  const panel = page.locator('lightener-editor-panel');
  await panel.evaluate((element: HTMLElement) =>
    element.style.setProperty('--safe-area-inset-bottom', '21px')
  );
  await expect
    .poll(() => panel.evaluate((element) => getComputedStyle(element).paddingBottom))
    .toBe('43px');
});

test('pinch zoom leaves the compact graph and list sizes alone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 667 });
  await ready(page, 'count=12&narrow=1');
  const list = page.locator('curve-legend .legend');
  await expect(list).toHaveAttribute('data-viewport-scroll', '');
  const before = await graphBox(page);
  await page.evaluate(() => {
    const vv = window.visualViewport!;
    const height = vv.height;
    Object.defineProperty(vv, 'scale', { configurable: true, get: () => 2 });
    Object.defineProperty(vv, 'height', { configurable: true, get: () => height / 2 });
    vv.dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(100);
  expect((await graphBox(page)).height).toBe(before.height);
  await expect(list).toHaveAttribute('data-viewport-scroll', '');
});

test.describe('opens in View', () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test('no chips, no All lights, an Edit pill, ⋮ last; Room, Watch, hover and the switcher stay in View', async ({
    page,
  }) => {
    await ready(page);
    await expectMode(page, 'view');
    await expect(page.locator('.preset-option:visible')).toHaveCount(0);
    await expect(page.locator('curve-legend .all-lights')).toHaveCount(0);
    await expect(undo(page)).toHaveCount(0);
    await expect(editPill(page)).toBeVisible();
    expect(await exitState(page)).toBe('view');
    // ⋮ closes the header's control row.
    expect(
      await page.evaluate(() =>
        document
          .querySelector('lightener-editor-panel')!
          .shadowRoot!.querySelector('#toolbar-host .editor-toolbar')!
          .lastElementChild!.classList.contains('more-anchor')
      )
    ).toBe(true);

    const before = await snapshot(page);
    // Room brightness, by keyboard and by pointer.
    await room(page).focus();
    await page.keyboard.press('ArrowRight');
    const slider = (await room(page).boundingBox())!;
    await page.mouse.click(slider.x + slider.width * 0.3, slider.y + slider.height / 2);
    await expectMode(page, 'view');
    // Hovering a light row.
    const row = page.locator('curve-legend .legend-item').nth(1);
    await row.locator('.row-select-btn').hover();
    await expect(row).toHaveClass(/\bhovered\b/);
    await expectMode(page, 'view');
    // Watch on and off.
    await watch(page).click();
    await expect(page.getByRole('switch', { name: WATCH, checked: true })).toBeVisible();
    await expectMode(page, 'view');
    await watch(page).click();
    await expect(page.getByRole('switch', { name: WATCH, checked: false })).toBeVisible();
    // The group switcher, open and switching groups.
    await openGroupMenu(page);
    await expectMode(page, 'view');
    await page.keyboard.press('Escape');
    await chooseGroup(page, 'light.other_room');
    await chooseGroup(page, 'light.room');
    await expectMode(page, 'view');
    await expect(page.locator('curve-legend .all-lights')).toHaveCount(0);
    expect(await snapshot(page)).toEqual(before);
  });
});

for (const viewport of [
  { width: 390, height: 700, columns: 1 },
  { width: 820, height: 600, columns: 2 },
  { width: 1512, height: 480, columns: 1 }, // two lanes: one column of lights beside the graph
]) {
  test.describe(`first drag enters Edit at ${viewport.width}px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('a point drag enters Edit in the same gesture and the graph never moves', async ({
      page,
    }) => {
      await ready(page, 'count=20&longnames=1');
      await expectMode(page, 'view');
      const hit = hitCircle(page);
      await hit.scrollIntoViewIfNeeded();
      const before = await graphBox(page);
      const box = (await hit.boundingBox())!;
      await dragBy(
        page,
        { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        viewport.width < 500 ? 12 : 30,
        -14
      );
      // Entered by the first move, still held.
      await expectMode(page, 'edit');
      await settle(page);
      expect(await graphBox(page)).toEqual(before);
      await page.mouse.up();
      await settle(page);
      expect(await graphBox(page)).toEqual(before);
      await expect(
        page.locator('.edit-row:not(.reserved), .header-chips .preset-option').first()
      ).toBeAttached();
      await expect(saveButton(page)).toBeEnabled();
      await expect(page.locator('curve-legend .all-lights')).toBeVisible();
      expect(await page.evaluate(() => window.__TOOLBAR__.saves.length)).toBe(0);
    });

    test('a bar drag in a scrolled list enters Edit; the held bar and the graph stay put', async ({
      page,
    }) => {
      await ready(page, 'count=20&longnames=1');
      await expectMode(page, 'view');
      const list = await page.locator('curve-legend').evaluate((legend) => {
        const grid = legend.shadowRoot!.querySelector<HTMLElement>('.legend')!;
        grid.scrollTop = grid.scrollHeight;
        return {
          columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
          scrollable: grid.scrollHeight > grid.clientHeight,
          scrollTop: grid.scrollTop,
        };
      });
      // 390px is one column by CSS (the grid's 320px minimum); 820px flows into two; from
      // 1000px of card the lights sit beside the graph in one column.
      expect(list.columns).toBe(viewport.columns);
      expect(list.scrollable).toBe(true);
      expect(list.scrollTop).toBeGreaterThan(0);

      const bar = page.locator('curve-legend brightness-bar').last();
      await bar.scrollIntoViewIfNeeded();
      const input = bar.locator('input');
      const before = await graphBox(page);
      const held = await barBox(bar);
      const box = (await input.boundingBox())!;
      await dragBy(page, { x: box.x + box.width * 0.4, y: box.y + box.height / 2 }, -60);
      await expectMode(page, 'edit');
      await settle(page);
      // Mode entry waits for the release: the bar under the finger does not move.
      expect(await barBox(bar)).toEqual(held);
      expect(await graphBox(page)).toEqual(before);
      await page.mouse.up();
      await settle(page);
      expect(await graphBox(page)).toEqual(before);
      await expect(saveButton(page)).toBeEnabled();
      await expect(page.locator('curve-legend .all-lights')).toBeVisible();
      expect(await page.evaluate(() => window.__TOOLBAR__.saves.length)).toBe(0);
    });
  });
}

/** Where the graph, the second row and the page sit; a light tap must change none of it. */
async function stillness(page: Page) {
  return page.evaluate(() => {
    const card = window.__TOOLBAR__.panel._card.shadowRoot!;
    const legend = card.querySelector('curve-legend')!.shadowRoot!;
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return [r.left + scrollX, r.top + scrollY, r.width, r.height].map(Math.round);
    };
    return {
      graph: box(card.querySelector('curve-graph')!),
      row: box(legend.querySelectorAll('.legend-item')[1]),
      page: [document.documentElement.scrollHeight, document.documentElement.clientWidth],
    };
  });
}

for (const viewport of [
  { width: 390, height: 844, sidebar: 0 },
  { width: 820, height: 1000, sidebar: 0 },
  { width: 1280, height: 1000, sidebar: 256 },
  { width: 1366, height: 650, sidebar: 256 }, // beside the lights, chips still under Room
  { width: 1440, height: 1000, sidebar: 256 },
]) {
  for (const count of [2, 8, 20]) {
    test(`a light tap enters Edit and moves nothing: ${count} lights at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await ready(page, `count=${count}&longnames=1&sidebar=${viewport.sidebar}`);
      await expectMode(page, 'view');
      const before = await stillness(page);
      await page.locator('curve-legend .legend-item').nth(1).locator('.row-select-btn').click();
      await page.mouse.move(1, 1);
      await expectMode(page, 'edit');
      await expect(page.locator('curve-legend .all-lights')).toBeVisible();
      await settle(page);
      expect(await stillness(page)).toEqual(before);
    });
  }
}

test.describe('two lanes from 1000px of card width', () => {
  test.use({ viewport: { width: 1600, height: 1000 } });

  async function atCardWidth(page: Page, width: number) {
    return page.evaluate(async (target) => {
      const panel = window.__TOOLBAR__.panel;
      const card = panel._card.shadowRoot!.querySelector<HTMLElement>('.card')!;
      const inner = () => parseFloat(getComputedStyle(card).width);
      const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      // The panel's padding and the shell's cap sit between the two widths.
      for (let i = 0; i < 4 && inner() !== target; i++) {
        panel.style.width = `${panel.getBoundingClientRect().width + target - inner()}px`;
        panel.style.maxWidth = 'none';
        await frame();
      }
      const root = panel._card.shadowRoot!;
      const rect = (sel: string) => root.querySelector(sel)!.getBoundingClientRect();
      return {
        card: inner(),
        beside: rect('.side-rail').left > rect('curve-graph').right,
        roomMatchesGraph: Math.abs(rect('.control-dock').width - rect('.graph-panel').width) < 1,
        hairline: getComputedStyle(root.querySelector('.side-rail')!).borderTopWidth,
      };
    }, width);
  }

  test('switches exactly at the threshold, with Room as wide as the graph lane', async ({
    page,
  }) => {
    await ready(page, 'count=20&longnames=1');
    const below = await atCardWidth(page, 999);
    expect(below).toMatchObject({ card: 999, beside: false, hairline: '1px' });
    const at = await atCardWidth(page, 1000);
    expect(at).toMatchObject({ card: 1000, beside: true, roomMatchesGraph: true, hairline: '0px' });
  });

  test('up to eight lights show in full beside the graph; more scroll with a fade', async ({
    page,
  }) => {
    const list = () =>
      page.locator('curve-legend').evaluate((legend) => {
        const grid = legend.shadowRoot!.querySelector<HTMLElement>('.legend')!;
        return {
          scrolls: grid.scrollHeight > grid.clientHeight + 1,
          fade: grid.classList.contains('more-below'),
        };
      });
    await ready(page, 'count=8&longnames=1');
    expect((await atCardWidth(page, 1000)).beside).toBe(true);
    expect(await list()).toEqual({ scrolls: false, fade: false });
    await ready(page, 'count=20&longnames=1');
    expect((await atCardWidth(page, 1000)).beside).toBe(true);
    expect(await list()).toEqual({ scrolls: true, fade: true });
    // In the sidebar the list runs to the bottom of the screen without scrolling the page.
    const fit = await page.evaluate(() => ({
      page: document.documentElement.scrollHeight <= innerHeight,
      rail: Math.round(
        window.__TOOLBAR__.panel._card
          .shadowRoot!.querySelector('.side-rail')!
          .getBoundingClientRect().bottom
      ),
    }));
    expect(fit.page).toBe(true);
    expect(fit.rail).toBeGreaterThan(900);
  });
});

test.describe('leaving Edit', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('Done on a clean Edit returns to View and keeps Watch running', async ({ page }) => {
    await ready(page);
    await editPill(page).click();
    await expectMode(page, 'edit');
    expect(await exitState(page)).toBe('clean');
    await watch(page).click();
    await expect(page.getByRole('switch', { name: WATCH, checked: true })).toBeVisible();
    const lightCount = await page.locator('curve-legend .legend-item').count();
    const sent = () => page.evaluate(() => window.__TOOLBAR__.services.length);
    await expect.poll(sent).toBe(lightCount);
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expectMode(page, 'view');
    expect(await exitState(page)).toBe('view');
    await expect(page.getByRole('switch', { name: WATCH, checked: true })).toBeVisible();
    // Done sends nothing: no restore, no save.
    expect(await sent()).toBe(lightCount);
    expect(await page.evaluate(() => window.__TOOLBAR__.saves.length)).toBe(0);
  });

  test('Cancel returns to View and Watch ends with the silent restore', async ({ page }) => {
    await ready(page);
    await editThroughControls(page);
    await watch(page).click();
    await expect(page.getByRole('switch', { name: WATCH, checked: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel changes', exact: true }).click();
    await expectMode(page, 'view');
    await expect(page.getByRole('switch', { name: WATCH, checked: false })).toBeVisible();
    await expect(editPill(page)).toBeVisible();
    const state = await snapshot(page);
    expect(state.dirty).toBe(false);
    expect(state.undo).toBe(0);
    expect(state.saveRequests).toBe(0);
  });

  test('Save returns to View only once the save confirms', async ({ page }) => {
    await ready(page);
    await editThroughControls(page);
    await watch(page).click();
    await expect(page.getByRole('switch', { name: WATCH, checked: true })).toBeVisible();
    await page.evaluate(() => {
      window.__TOOLBAR__.controls.holdSave = true;
    });
    await saveButton(page).click();
    await expect(saveButton(page)).toHaveText('Saving…');
    await expect(saveButton(page)).toBeDisabled();
    await settle(page);
    await expectMode(page, 'edit');
    await page.evaluate(() => {
      window.__TOOLBAR__.controls.holdSave = false;
      window.__TOOLBAR__.controls.releaseSave!();
    });
    await expect(page.locator('.save-confirmed')).toHaveText('Saved');
    await expectMode(page, 'view');
    expect((await snapshot(page)).dirty).toBe(false);
    expect(await page.evaluate(() => window.__TOOLBAR__.saves.length)).toBe(1);
    // Save ends Watch; the shapes stay saved.
    await expect(page.getByRole('switch', { name: WATCH, checked: false })).toBeVisible();
    await expect(editPill(page)).toBeVisible();
  });

  for (const failure of [
    { name: 'a failed save', code: 'invalid_format', text: 'Save failed' },
    { name: 'a conflicting save', code: 'conflict', text: 'Saved shapes changed' },
  ]) {
    test(`${failure.name} stays in Edit with the draft and Undo intact, and the message sits under Room`, async ({
      page,
    }) => {
      await ready(page);
      await editThroughControls(page);
      const draft = await snapshot(page);
      expect(draft.undo).toBe(1);
      const before = await graphBox(page);
      await page.evaluate((code) => {
        window.__TOOLBAR__.controls.failNextSave = true;
        window.__TOOLBAR__.controls.failCode = code;
      }, failure.code);
      await saveButton(page).click();
      const line = page.locator('.message-line');
      await expect(line).toContainText(failure.text);
      await settle(page);
      await expectMode(page, 'edit');
      const after = await snapshot(page);
      expect(after.curves).toBe(draft.curves);
      expect(after.dirty).toBe(true);
      expect(after.undo).toBe(1);
      expect(after.saves).toBe(0);
      await expect(undo(page)).toBeEnabled();
      // The message is under the Room row; the graph above it does not move.
      const roomBox = (await room(page).boundingBox())!;
      const lineBox = (await line.boundingBox())!;
      expect(lineBox.y).toBeGreaterThanOrEqual(roomBox.y + roomBox.height - 1);
      expect(await graphBox(page)).toEqual(before);
    });
  }
});

test.describe('Undo after deselecting', () => {
  async function deselectThenUndo(page: Page, tap: boolean) {
    const press = (locator: Locator) => (tap ? locator.tap() : locator.click());
    await press(
      page
        .locator('curve-legend .legend-item')
        .filter({ hasText: 'Ceiling Light' })
        .locator('.row-select-btn')
    );
    await press(page.locator('.preset-option[data-preset="dim_accent"]:visible'));
    await expect(saveButton(page)).toBeEnabled();
    await expect(undo(page)).toBeEnabled();
    await press(page.locator('curve-legend .all-lights'));
    await expect
      .poll(() => page.evaluate(() => window.__TOOLBAR__.panel._card._selectedCurveId))
      .toBeNull();
    // The draft and its history stay; Undo does not depend on a selection.
    await expect(page.locator('.preset-option:visible')).toHaveCount(0);
    await expectMode(page, 'edit');
    await expect(undo(page)).toBeVisible();
    await expect(undo(page)).toBeEnabled();
    const draft = await snapshot(page);
    expect(draft.dirty).toBe(true);
    expect(draft.undo).toBe(1);
    await press(undo(page));
    await expect.poll(async () => (await snapshot(page)).dirty).toBe(false);
    expect((await snapshot(page)).undo).toBe(0);
    await expectMode(page, 'edit');
  }

  for (const width of [1440, 900]) {
    test(`with the mouse at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await ready(page);
      await deselectThenUndo(page, false);
    });
  }
  test.describe('on touch', () => {
    test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
    test('with a tap at 390px', async ({ page }) => {
      await ready(page);
      await deselectThenUndo(page, true);
    });
  });
});

test.describe('Escape per mode', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('does nothing in View', async ({ page }) => {
    await ready(page);
    await room(page).focus();
    const before = await snapshot(page);
    await page.keyboard.press('Escape');
    await settle(page);
    await expectMode(page, 'view');
    expect(await snapshot(page)).toEqual(before);
    await expect(editPill(page)).toBeVisible();
  });

  test('closes the ⋮ menu in the hosted header and returns focus to ⋮', async ({ page }) => {
    await ready(page);
    await moreButton(page).press('Enter');
    await expect(page.locator('.more-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.more-menu')).toHaveCount(0);
    await expect(moreButton(page)).toBeFocused();
    await expectMode(page, 'view');
  });

  test('in a clean Edit it clears the selection first, then leaves to View', async ({ page }) => {
    await ready(page);
    await page.locator('curve-legend .row-select-btn').first().click();
    await expectMode(page, 'edit');
    expect(
      await page.evaluate(() => window.__TOOLBAR__.panel._card._selectedCurveId)
    ).not.toBeNull();
    await page.keyboard.press('Escape');
    await expect
      .poll(() => page.evaluate(() => window.__TOOLBAR__.panel._card._selectedCurveId))
      .toBeNull();
    await expectMode(page, 'edit');
    await page.keyboard.press('Escape');
    await expectMode(page, 'view');
    expect(await page.evaluate(() => window.__TOOLBAR__.saves.length)).toBe(0);
  });

  test('on a changed draft it never discards: selection clears, then nothing', async ({ page }) => {
    await ready(page);
    await editThroughControls(page);
    const draft = await snapshot(page);
    await page.keyboard.press('Escape');
    await expect
      .poll(() => page.evaluate(() => window.__TOOLBAR__.panel._card._selectedCurveId))
      .toBeNull();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await settle(page);
    await expectMode(page, 'edit');
    expect(await snapshot(page)).toEqual(draft);
    await expect(undo(page)).toBeEnabled();
    await expect(saveButton(page)).toBeEnabled();
  });

  test('Show me how closes first, back to the mode it started in', async ({ page }) => {
    await ready(page);
    await more(page).click();
    await page.locator('.more-item.show-me-how').click();
    await expectMode(page, 'edit');
    await expect(page.locator('.canvas-done')).toBeVisible();
    await page.keyboard.press('Escape');
    await expectMode(page, 'view');
    await expect(editPill(page)).toBeVisible();
  });
});

test.describe('non-administrators', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('load in View with no Edit pill, no writing ⋮ items, and drags change nothing', async ({
    page,
  }) => {
    await ready(page, 'admin=0');
    await expectMode(page, 'view');
    await expect(editPill(page)).toHaveCount(0);
    expect(await exitState(page)).toBe('empty');
    await more(page).click();
    await expect(page.locator('.more-menu .more-item')).toHaveText(['Show me how', 'Animations']);
    await page.keyboard.press('Escape');
    const before = await snapshot(page);

    const bar = page.locator('curve-legend brightness-bar').first();
    const input = bar.locator('input');
    const box = (await input.boundingBox())!;
    await dragBy(page, { x: box.x + box.width * 0.5, y: box.y + box.height / 2 }, -50);
    await page.mouse.up();
    // Viewers get no draggable points; a drag across the graph changes nothing either.
    await expect(hitCircle(page)).toHaveCount(0);
    const graph = (await page.locator('curve-graph').boundingBox())!;
    await dragBy(
      page,
      { x: graph.x + graph.width * 0.5, y: graph.y + graph.height * 0.5 },
      40,
      -30
    );
    await page.mouse.up();
    await settle(page);
    await expectMode(page, 'view');
    expect(await snapshot(page)).toEqual(before);
    await expect(page.locator('curve-legend .all-lights')).toHaveCount(0);
    await expect(saveButton(page)).toHaveCount(0);
  });
});

test.describe('one visible copy at the 640px and 1100px shell boundaries', () => {
  for (const target of [639, 640, 1099, 1100]) {
    test(`Watch, chips and Undo at a ${target}px shell`, async ({ page }) => {
      await page.setViewportSize({ width: 1200, height: 900 });
      await ready(page);
      await editThroughControls(page);
      // Size the viewport from the shell, so the container is exactly `target` wide.
      const shellWidth = () =>
        page.evaluate(() => {
          const shell = document
            .querySelector('lightener-editor-panel')!
            .shadowRoot!.querySelector<HTMLElement>('.shell')!;
          const style = getComputedStyle(shell);
          return shell.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        });
      // The panel's padding changes with width, so converge on the target instead
      // of assuming the shell tracks the viewport one to one.
      let viewportWidth = 1200;
      for (let attempt = 0; attempt < 6; attempt++) {
        const current = await shellWidth();
        if (current === target) break;
        viewportWidth += target - current;
        await page.setViewportSize({ width: viewportWidth, height: 900 });
      }
      await expect.poll(shellWidth).toBe(target);
      await settle(page);

      // Chips are one set of presets; the other copy is display:none.
      const total = await page.locator('.preset-option').count();
      expect(total).toBeGreaterThan(0);
      expect(total % 2).toBe(0);
      await expect(page.locator('.preset-option:visible')).toHaveCount(total / 2);
      await expect(watch(page)).toHaveCount(1);
      await expect(page.locator('.btn-undo:visible')).toHaveCount(1);
      await expect(undo(page)).toHaveCount(1);

      const graph = (await page.evaluate(() => {
        const box = window.__TOOLBAR__.panel._card
          .shadowRoot!.querySelector('curve-graph')!
          .getBoundingClientRect();
        return { top: box.top, bottom: box.bottom };
      }))!;
      const chip = (await page.locator('.preset-option:visible').first().boundingBox())!;
      const undoBox = (await undo(page).boundingBox())!;
      const watchBox = (await watch(page).boundingBox())!;
      // Undo moves into the panel header from 640px; chips and Watch from 1100px.
      const expectPlacement = (box: { y: number; height: number }, inHeader: boolean) => {
        if (inHeader) expect(box.y + box.height).toBeLessThanOrEqual(graph.top);
        else expect(box.y).toBeGreaterThanOrEqual(graph.bottom - 1);
      };
      expectPlacement(undoBox, target >= 640);
      expectPlacement(chip, target >= 1100);
      expectPlacement(watchBox, target >= 1100);
    });
  }
});

test.describe('⋮ menu', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('lists Show me how, Animations, Suggest shapes, Add or remove lights, New group and Delete group; Add or remove lights opens the membership dialog', async ({
    page,
  }) => {
    await ready(page);
    await more(page).click();
    await expect(page.locator('.more-menu .more-item')).toHaveText([
      'Show me how',
      'Animations',
      'Suggest shapes',
      'Add or remove lights',
      'New group',
      'Delete group',
    ]);
    await page.getByRole('button', { name: 'Add or remove lights', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Add or remove lights' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.list')).toHaveAttribute('aria-busy', 'false');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => window.__TOOLBAR__.saves.length)).toBe(0);
  });

  test('leads each item with a Home Assistant icon, aligned in one column', async ({ page }) => {
    await ready(page);
    await more(page).click();
    const icons = page.locator('.more-menu .more-item .more-icon');
    await expect(icons).toHaveCount(6);
    const boxes = await icons.evaluateAll((list) =>
      list.map((icon) => {
        const box = icon.getBoundingClientRect();
        const label = icon.parentElement!.getBoundingClientRect();
        return { x: box.x, width: box.width, height: box.height, before: box.x - label.x < 20 };
      })
    );
    for (const box of boxes) {
      expect(box.width).toBe(24);
      expect(box.height).toBe(24);
      expect(box.before).toBe(true);
      expect(box.x).toBeCloseTo(boxes[0]!.x, 0);
    }
    const switchBox = await page
      .locator('.more-menu .animations-toggle .more-switch')
      .boundingBox();
    const itemBox = await page.locator('.more-menu .animations-toggle').boundingBox();
    expect(switchBox!.x + switchBox!.width).toBeGreaterThan(itemBox!.x + itemBox!.width - 20);
  });

  test("the Animations switch is Save's blue when on, never the theme's cyan", async ({ page }) => {
    await ready(page);
    await more(page).click();
    const toggle = page.locator('.more-menu .animations-toggle');
    const track = toggle.locator('.more-switch');
    // The fixture's Home Assistant primary colour is cyan (#03a9f4).
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect(track).toHaveCSS('background-color', 'rgb(37, 99, 235)');
    await expect(toggle.locator('.more-switch-knob')).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)'
    );
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(track).not.toHaveCSS('background-color', 'rgb(37, 99, 235)');
  });

  test('Delete group asks first and, left unconfirmed, deletes nothing', async ({ page }) => {
    await ready(page);
    await more(page).click();
    await page.getByRole('button', { name: 'Delete group', exact: true }).click();
    await expect(page.locator('curve-legend .delete-group-confirm')).toBeVisible();
    await settle(page);
    // Not confirmed: no delete or removal request left the card, and the group is intact.
    expect(
      await page.evaluate(() =>
        window.__TOOLBAR__.calls.some((call) => /delete|remove/i.test(call.type))
      )
    ).toBe(false);
    expect(await page.evaluate(() => window.__TOOLBAR__.services.length)).toBe(0);
    await expect(page.locator('curve-legend .legend-item').first()).toBeVisible();
  });

  test('Show me how from View ends back in View, never saves and never commands lights', async ({
    page,
  }) => {
    await ready(page);
    await more(page).click();
    await page.locator('.more-item.show-me-how').click();
    await expectMode(page, 'edit');
    const done = page.locator('.canvas-done');
    await expect(done).toBeVisible();
    await expect(page.locator('.canvas-guidance')).toBeVisible();
    await done.click();
    await expectMode(page, 'view');
    await expect(editPill(page)).toBeVisible();
    const state = await snapshot(page);
    expect(state.dirty).toBe(false);
    expect(state.undo).toBe(0);
    expect(state.saveRequests).toBe(0);
    expect(await page.evaluate(() => window.__TOOLBAR__.services.length)).toBe(0);
  });
});

/** The real panel's first open of an untouched group: Ceiling Light, Sofa Lamp, LED Strip. */
const FIRST_OPEN = 'shape=equal&firstOpen=1';
function suggestion(page: Page) {
  return page.locator('.suggestion-prompt');
}
function suggestionButtons(page: Page) {
  return page.locator('.suggestion-actions button');
}
async function suggestFromMenu(page: Page) {
  // A finished Cancel or load animation first: a busy editor only explains itself.
  await expect
    .poll(() =>
      page.evaluate(
        () => (window.__TOOLBAR__.panel._card as unknown as { _editorQuiet: boolean })._editorQuiet
      )
    )
    .toBe(true);
  await more(page).click();
  await page.locator('.more-item.suggest-shapes').click();
  await expect(suggestion(page)).toBeVisible();
}

test('the real sidebar panel shows suggested shapes on a first open and plays nothing', async ({
  page,
}) => {
  await ready(page, FIRST_OPEN);
  await expect(suggestion(page)).toBeVisible();
  await expect(page.locator('.suggestion-text strong')).toHaveText('Suggested shapes');
  await expect(page.locator('.suggestion-text span')).toHaveText(
    'Not saved. Nothing sent to your lights.'
  );
  await expect(suggestionButtons(page)).toHaveText(['Keep all lights equal', 'Save these shapes']);
  await expect(page.locator('curve-legend .legend-label')).toHaveText('Lights · suggested');
  await expect(page.locator('curve-scrubber .meaning-line')).toHaveText(
    '2 of 3 lights would be on'
  );
  await expectMode(page, 'view');
  const before = await snapshot(page);
  expect(before).toMatchObject({ dirty: false, undo: 0, saves: 0, saveRequests: 0 });
  // Long enough for an example to have started by itself.
  await page.waitForTimeout(2000);
  const state = await page.evaluate(() => {
    const f = window.__TOOLBAR__;
    const card = f.panel._card as any;
    return {
      example: (card._invitation.curve?.entityId ?? null) as string | null,
      selected: card._selectedCurveId as string | null,
      services: f.services.length,
    };
  });
  expect(state).toEqual({ example: null, selected: null, services: 0 });
  expect(await snapshot(page)).toEqual(before);
  await expect(suggestion(page)).toBeVisible();
  await expect(page.locator('.canvas-done')).toHaveCount(0);
  await expect(page.locator('.coach-prompt')).toHaveCount(0);
  await expectMode(page, 'view');
  expect(await exitState(page)).toBe('view');
});

for (const viewport of [
  { width: 320, height: 700, sidebar: 0 },
  { width: 360, height: 760, sidebar: 0 },
  { width: 390, height: 844, sidebar: 0 },
  { width: 820, height: 1000, sidebar: 0 },
  { width: 1280, height: 1000, sidebar: 256 },
  { width: 1366, height: 650, sidebar: 256 }, // beside the lights, chips still under Room
  { width: 1440, height: 1000, sidebar: 256 },
  { width: 1440, height: 700, sidebar: 256 }, // short: the graph lane sets the page height
]) {
  for (const entry of ['a row tap', 'a bar drag'] as const) {
    test(`adopting a suggestion moves nothing: ${entry} at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await ready(page, `${FIRST_OPEN}&sidebar=${viewport.sidebar}`);
      await expect(suggestion(page)).toBeVisible();
      await expectMode(page, 'view');
      const row = page.locator('curve-legend .legend-item').nth(1);
      // Bring the row on screen first: with wider fonts (CI's) it starts below
      // the fold at 320x700, and the test's own scroll is not a layout move.
      await row.locator('brightness-bar input').scrollIntoViewIfNeeded();
      await settle(page);
      const before = await stillness(page);
      if (entry === 'a row tap') {
        // Click where the row is, like a person: locator.click() first scrolls
        // the list by its scroll padding when the row sits near the fade.
        const target = (await row.locator('.row-select-btn').boundingBox())!;
        await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
        await page.mouse.move(1, 1);
      } else {
        const input = row.locator('brightness-bar input');
        await input.scrollIntoViewIfNeeded();
        const box = (await input.boundingBox())!;
        await dragBy(page, { x: box.x + box.width * 0.5, y: box.y + box.height / 2 }, -30);
        // Adopted by the first move, still held.
        await expect(suggestion(page)).toHaveCount(0);
        await settle(page);
        expect(await stillness(page)).toEqual(before);
        await page.mouse.up();
        await page.mouse.move(1, 1);
      }
      await expectMode(page, 'edit');
      await expect(suggestion(page)).toHaveCount(0);
      await expect(page.locator('curve-legend .all-lights')).toBeVisible();
      await settle(page);
      expect(await stillness(page)).toEqual(before);
      // Adoption is one Undo step; the drag adds its own.
      const draft = await snapshot(page);
      expect(draft).toMatchObject({
        dirty: true,
        undo: entry === 'a row tap' ? 1 : 2,
        saves: 0,
        saveRequests: 0,
      });
      expect(await page.evaluate(() => window.__TOOLBAR__.services.length)).toBe(0);
    });
  }
}

for (const viewport of [
  { width: 320, height: 700, sidebar: 0, chipsUnderRoom: true },
  { width: 360, height: 760, sidebar: 0, chipsUnderRoom: true },
  { width: 390, height: 844, sidebar: 0, chipsUnderRoom: true },
  { width: 540, height: 900, sidebar: 0, chipsUnderRoom: true }, // past the phone width, still too short for one row
  { width: 768, height: 1000, sidebar: 0, chipsUnderRoom: true },
  { width: 1280, height: 900, sidebar: 256, chipsUnderRoom: true },
  { width: 1310, height: 900, sidebar: 256, chipsUnderRoom: true }, // two lanes, the narrowest left lane
  { width: 1440, height: 900, sidebar: 0, chipsUnderRoom: false }, // chips sit in the panel header
]) {
  test(`the prompt fits: ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await ready(page, `${FIRST_OPEN}&sidebar=${viewport.sidebar}`);
    await expect(suggestion(page)).toBeVisible();
    await expect(suggestionButtons(page)).toHaveText([
      'Keep all lights equal',
      'Save these shapes',
    ]);
    const fit = await page.evaluate(() => {
      const panel = window.__TOOLBAR__.panel;
      const root = panel._card.shadowRoot!;
      const within = (inner: DOMRect, outer: DOMRect, slack = 1) =>
        inner.left >= outer.left - slack &&
        inner.right <= outer.right + slack &&
        inner.top >= outer.top - slack &&
        inner.bottom <= outer.bottom + slack;
      /** One laid-out line of text, all of it inside the element's own box. */
      const oneLine = (element: HTMLElement) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const box = element.getBoundingClientRect();
        const lines = [...range.getClientRects()];
        return (
          element.scrollWidth <= element.clientWidth &&
          element.scrollHeight <= element.clientHeight &&
          new Set(lines.map((line) => Math.round(line.top))).size === 1 &&
          lines.every((line) => within(line, box))
        );
      };
      const text = root.querySelector<HTMLElement>('.suggestion-text')!;
      const title = text.querySelector<HTMLElement>('strong')!;
      const body = text.querySelector<HTMLElement>('span')!;
      const buttons = [...root.querySelectorAll<HTMLElement>('.suggestion-actions button')];
      const [keep, save] = buttons.map((button) => button.getBoundingClientRect());
      const dock = root.querySelector('.control-dock')!.getBoundingClientRect();
      const graph = root.querySelector('curve-graph')!.getBoundingClientRect();
      const words = text.getBoundingClientRect();
      const style = (element: Element) => {
        const { color, fontSize, fontWeight } = getComputedStyle(element);
        return { color, fontSize, fontWeight };
      };
      return {
        heights: [keep.height, save.height],
        // The header's own exit button at this width: Edit, where Cancel and Save will stand.
        exitHeight: panel
          .shadowRoot!.querySelector('#toolbar-host .exit-slot .exit-button')!
          .getBoundingClientRect().height,
        primary: buttons.map((button) => button.classList.contains('primary')),
        sideBySide: Math.abs(keep.top - save.top) < 1,
        gap: Math.round(save.left - keep.right),
        // Stacked: the outlined button above the blue one, each across the whole line.
        stacked:
          Math.round(save.top - keep.bottom) === 8 &&
          Math.round(keep.left - save.left) === 0 &&
          Math.round(keep.right - save.right) === 0,
        pairLeft: Math.round(keep.left - graph.left),
        pairRight: Math.round(save.right - graph.right),
        widths: [keep.width, save.width],
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        title: oneLine(title),
        body: oneLine(body),
        titleAbove: title.getBoundingClientRect().bottom <= body.getBoundingClientRect().top + 1,
        labels: buttons.map(oneLine),
        insideDock: within(words, dock) && within(keep, dock) && within(save, dock),
        // One row with the text first, or the text above the buttons.
        textBeside: words.right <= keep.left + 1,
        textAbove: words.bottom <= keep.top + 1,
        // The text starts at the graph's left edge, like the Room control above it.
        graphLeft: Math.round(words.left - graph.left),
        styles: { title: style(title), body: style(body) },
        // The card's own phone width, where its padding tightens.
        phone: panel._card.getBoundingClientRect().width <= 500,
      };
    });
    // As tall as the header's exit buttons at this width: 36px, or 44px on a phone.
    expect(fit.heights).toEqual([fit.exitHeight, fit.exitHeight]);
    expect(fit.exitHeight).toBe(viewport.width <= 500 ? 44 : 36);
    // The exit slot's order: the outlined button, then the blue one, which ends on the graph's edge.
    expect(fit.primary).toEqual([false, true]);
    expect(fit.pairRight).toBe(0);
    if (fit.sideBySide) expect(fit.gap).toBe(8);
    else expect(fit.stacked).toBe(true);
    // A label never wraps, and neither does the title or its line.
    expect(fit.labels).toEqual([true, true]);
    expect(fit.title).toBe(true);
    expect(fit.body).toBe(true);
    expect(fit.titleAbove).toBe(true);
    expect(fit.overflow).toBeLessThanOrEqual(0);
    expect(fit.insideDock).toBe(true);
    expect(fit.textBeside || fit.textAbove).toBe(true);
    expect(fit.graphLeft).toBe(0);
    if (fit.phone) {
      // The text has its own line and the pair runs from edge to edge.
      expect(fit.textAbove).toBe(true);
      expect(fit.pairLeft).toBe(0);
    }
    // Wide enough for both labels with room to spare: equal halves.
    if (viewport.width === 390)
      expect(Math.abs(fit.widths[0] - fit.widths[1])).toBeLessThanOrEqual(1);
    // The tip's two levels: a bold title in the primary colour over a smaller, regular line.
    expect(Number(fit.styles.title.fontWeight)).toBeGreaterThanOrEqual(600);
    expect(fit.styles.body.fontWeight).toBe('400');
    expect(fit.styles.title.fontSize).toBe('12px');
    expect(fit.styles.body.fontSize).toBe('11px');
    expect(fit.styles.title.color).not.toBe(fit.styles.body.color);

    // On stacked layouts the dock keeps its height once the suggestion turns into the draft.
    const dock = () =>
      page.evaluate(() => {
        const root = window.__TOOLBAR__.panel._card.shadowRoot!;
        return {
          height: root.querySelector('.control-dock')!.getBoundingClientRect().height,
          // The row is rendered at every width; from 1100px of header its chips sit there.
          chips:
            (root.querySelector<HTMLElement>('.control-dock .edit-row')?.offsetHeight ?? 0) > 0,
        };
      });
    const before = await dock();
    expect(before.chips).toBe(false);
    await page.locator('curve-legend .legend-item').nth(1).locator('.row-select-btn').click();
    await page.mouse.move(1, 1);
    await expectMode(page, 'edit');
    await settle(page);
    const after = await dock();
    expect(after.chips).toBe(viewport.chipsUnderRoom);
    expect(after.height).toBe(before.height);
    // Cancel and Save now stand in the header at the height the two buttons had.
    const exits = await page.evaluate(() =>
      [
        ...window.__TOOLBAR__.panel
          .shadowRoot!.querySelector('#toolbar-host .exit-slot curve-footer')!
          .shadowRoot!.querySelectorAll('.btn-cancel, .btn-save'),
      ].map((button) => button.getBoundingClientRect().height)
    );
    expect(exits).toEqual([fit.heights[0], fit.heights[1]]);
  });
}

test('the tip that follows a declined suggestion speaks the same two levels', async ({ page }) => {
  await ready(page, FIRST_OPEN);
  const levels = (scope: string) =>
    page.evaluate((selector) => {
      const copy = window.__TOOLBAR__.panel._card.shadowRoot!.querySelector(selector)!;
      return [copy.querySelector('strong')!, copy.querySelector('span')!].map((part) => {
        const { color, fontSize, fontWeight, lineHeight } = getComputedStyle(part);
        return { color, fontSize, fontWeight, lineHeight };
      });
    }, scope);
  const prompt = await levels('.suggestion-text');
  await page.getByRole('button', { name: 'Keep all lights equal', exact: true }).click();
  await expect(page.locator('.coach-prompt')).toContainText('Dim a bright light');
  expect(await levels('.coach-prompt .coach-copy')).toEqual(prompt);
});

for (const width of [320, 360, 390]) {
  test(`suggestion labels keep their padding at ${width}px, stacking Keep above when they cannot share the row`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await ready(page);
    await suggestFromMenu(page);
    const buttons = await suggestionButtons(page).evaluateAll((els) =>
      els.map((el) => {
        const box = el.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();
        return { top: box.top, pad: Math.min(text.left - box.left, box.right - text.right) };
      })
    );
    for (const button of buttons) expect(button.pad).toBeGreaterThanOrEqual(6);
    // Keep saved shapes, then Edit suggested shapes: stacked only where both cannot fit.
    if (width === 320) expect(buttons[1].top).toBeGreaterThan(buttons[0].top);
    else expect(buttons[1].top).toBe(buttons[0].top);
  });
}

test('suggested shapes stay readable past Room; the usual dim returns once answered', async ({
  page,
}) => {
  await ready(page, FIRST_OPEN);
  await expect(suggestion(page)).toBeVisible();
  const dim = () =>
    page.evaluate(
      () =>
        getComputedStyle(
          window.__TOOLBAR__.panel._card
            .shadowRoot!.querySelector('curve-graph')!
            .shadowRoot!.querySelector('.scrubber-dim')!
        ).fillOpacity
    );
  expect(await dim()).toBe('0.5');
  await page.getByRole('button', { name: 'Keep all lights equal', exact: true }).click();
  await expect(suggestion(page)).toHaveCount(0);
  await expect(page.locator('curve-graph')).not.toHaveAttribute('suggesting');
  // Room left 30% with the suggestion; moved back there, the usual dim applies.
  await room(page).press('Home');
  await expect.poll(dim).toBe('0.8');
});

test('Suggest shapes on a group with saved shapes shows Keep saved shapes', async ({ page }) => {
  await ready(page);
  await expect(suggestion(page)).toHaveCount(0);
  const before = await snapshot(page);
  await suggestFromMenu(page);
  await expect(suggestionButtons(page)).toHaveText(['Keep saved shapes', 'Edit suggested shapes']);
  await expectMode(page, 'view');
  expect(await snapshot(page)).toEqual(before);

  // The blue button only opens the suggestion as a draft: one click saves nothing.
  await page.getByRole('button', { name: 'Edit suggested shapes', exact: true }).click();
  await expectMode(page, 'edit');
  // The button left the page: focus stays in the editor, on ⋮.
  await expect(moreButton(page)).toBeFocused();
  await expect(suggestion(page)).toHaveCount(0);
  const draft = await snapshot(page);
  expect(draft).toMatchObject({ dirty: true, undo: 1, saves: 0, saveRequests: 0 });
  expect(draft.curves).not.toBe(before.curves);
  await page.getByRole('button', { name: 'Cancel changes', exact: true }).click();
  await expectMode(page, 'view');
  await expect.poll(() => snapshot(page)).toEqual(before);

  await suggestFromMenu(page);
  await page.getByRole('button', { name: 'Keep saved shapes', exact: true }).click();
  await expect(suggestion(page)).toHaveCount(0);
  // Saved shapes of its own: no tip follows.
  await expect(page.locator('.coach-prompt')).toHaveCount(0);
  await expectMode(page, 'view');
  expect(await snapshot(page)).toEqual(before);
  expect(await page.evaluate(() => window.__TOOLBAR__.services.length)).toBe(0);
});

for (const touch of [true, false]) {
  test.describe(`a ${touch ? 'touch' : 'mouse'} tablet at 768px`, () => {
    test.use({ hasTouch: touch, viewport: { width: 768, height: 1024 } });
    test(`${touch ? 'keeps 44px targets with their words' : 'keeps the compact desktop sizes'}`, async ({
      page,
    }) => {
      await ready(page, 'count=6');
      await page.locator('curve-legend .legend-item').first().locator('.row-select-btn').click();
      await expectMode(page, 'edit');
      const size = touch ? 44 : undefined;
      for (const target of [
        watch(page),
        page.locator('curve-legend .all-lights'),
        page.getByRole('button', { name: 'Done', exact: true }),
        moreButton(page),
      ]) {
        const height = (await target.boundingBox())!.height;
        if (size) expect(height).toBeGreaterThanOrEqual(size);
        else expect(height).toBeLessThan(44);
      }
      await expect(page.getByRole('button', { name: 'Done', exact: true })).toHaveText('Done');
      // A draft: Cancel, Save and Undo follow the same target size.
      await page.locator('.edit-row .shape-chip, .header-chips .shape-chip').last().click();
      for (const target of [
        page.getByRole('button', { name: 'Cancel changes' }).first(),
        page.getByRole('button', { name: /^Save changes/ }).first(),
        undo(page).first(),
      ]) {
        await expect(target).toBeVisible();
        const height = (await target.boundingBox())!.height;
        if (size) expect(height).toBeGreaterThanOrEqual(size);
        else expect(height).toBeLessThan(44);
      }
    });
  });
}

test('phone shape chips show their names at 12px without cutting them', async ({ page }) => {
  // 360px: at 320px a wide fallback font (CI's) can cut "Equal" by a few pixels.
  await page.setViewportSize({ width: 360, height: 800 });
  await ready(page, 'count=6');
  await page.locator('curve-legend .legend-item').first().locator('.row-select-btn').click();
  await expectMode(page, 'edit');
  const names = await page
    .locator('.shape-chip-name')
    .evaluateAll((els) =>
      els
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => [
          el.textContent,
          getComputedStyle(el).fontSize,
          el.scrollWidth <= el.clientWidth,
        ])
    );
  expect(names).toEqual([
    ['Equal', '12px', true],
    ['Dim', '12px', true],
    ['Early', '12px', true],
    ['Late', '12px', true],
  ]);
});
