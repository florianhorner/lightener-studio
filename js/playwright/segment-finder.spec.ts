import { test, expect } from '@playwright/test';

const path = '/js/dev/segment-finder/';

for (const count of [15, 16]) {
  for (const reverse of [false, true]) {
    test(`maps ${count} segments, reverse=${reverse}, and opens the matching shape`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: reverse ? 390 : 1280, height: 840 });
      await page.goto(path);
      await page.locator('#count').selectOption(String(count));
      await page.locator('#reverse').setChecked(reverse);
      await page.locator('#demo').click();
      const markers = page.locator('#markers button');
      await expect(markers).toHaveCount(count);
      const points = await markers.evaluateAll((buttons) =>
        buttons.map((button) => {
          const { left, top } = (button as HTMLElement).style;
          return {
            id: Number(button.textContent),
            x: parseFloat(left) * 6.4,
            y: parseFloat(top) * 2.8,
          };
        })
      );
      for (let i = 0; i < count; i++) {
        const point = points[reverse ? count - 1 - i : i];
        expect(point.id).toBe(reverse ? count - i : i + 1);
        const col = i < 8 ? i : 15 - i;
        expect(Math.abs(point.x - (50 + col * 68))).toBeLessThan(col === 7 ? 55 : 12);
        expect(point.y < 140).toBe(i < 8);
      }
      for (const id of [count, 1, 7, 7]) {
        await markers.nth(id - 1).click();
        await expect(page.locator('#message')).toContainText('Segment ' + id + ' ·');
        await page.locator('#edit').click();
        await expect(page.locator('.row-select-btn[aria-pressed=true]')).toHaveAccessibleName(
          new RegExp('^Segment ' + id + ' ')
        );
      }
      await page.locator('#image').click({ position: { x: 10, y: 10 } });
      await expect(page.locator('#edit')).toBeHidden();
      await page.locator('#reset').click();
      await expect(markers).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
    });
  }
}

test('camera capture reads rendered frames and stops the track', async ({ page }) => {
  await page.goto(path);
  // A canvas stream exercises the real video crop, reference and luma path.
  await page.evaluate(async () => {
    const source = document.createElement('canvas');
    source.width = 640;
    source.height = 280;
    const context = source.getContext('2d')!;
    const stream = source.captureStream(30);
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => stream });
    const paint = (light: boolean) => {
      context.fillStyle = '#111';
      context.fillRect(0, 0, 640, 280);
      context.fillStyle = light ? '#eee' : '#444';
      context.fillRect(70, 80, 80, 40);
    };
    paint(true);
    Object.assign(window, { paint, track: stream.getVideoTracks()[0] });
  });
  await page.locator('#camera').click();
  await page.getByText('Freeze view', { exact: true }).click();
  // ID 11 encodes zero-based value 10 (low bits first) and even parity.
  for (const level of [0, 1, 1, 0, 0, 1, 1, 0, 0, 1]) {
    await expect
      .poll(() =>
        page.evaluate((level) => {
          const video = document.querySelector('video')!;
          const { paint } = window as unknown as { paint: (light: boolean) => void };
          paint(Boolean(level));
          const probe = document.createElement('canvas').getContext('2d')!;
          probe.drawImage(video, 100, 100, 1, 1, 0, 0, 1, 1);
          return probe.getImageData(0, 0, 1, 1).data[0] > 150;
        }, level)
      )
      .toBe(Boolean(level));
    await page.locator('#capture').click();
  }
  await expect(page.locator('#markers button')).toHaveText(['11']);
  expect(
    await page.evaluate(() => (window as unknown as { track: MediaStreamTrack }).track.readyState)
  ).toBe('ended');
  await page.locator('#reset').click();
  await expect(page.locator('#markers button')).toHaveCount(0);
});

test('camera refusal leaves the demo usable', async ({ page }) => {
  await page.goto(path);
  await page.evaluate(
    () =>
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: async () => {
          throw new Error('denied');
        },
      }) && undefined
  );
  await page.locator('#camera').click();
  await expect(page.locator('#message')).toContainText('Camera unavailable');
  await page.locator('#demo').click();
  await expect(page.locator('#markers button')).toHaveCount(16);
});

test('cancel also releases a camera granted after cancellation', async ({ page }) => {
  await page.goto(path);
  await page.evaluate(() => {
    const stream = document.createElement('canvas').captureStream();
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () =>
        new Promise((resolve) => {
          Object.assign(window, {
            grant: () => resolve(stream),
            track: stream.getVideoTracks()[0],
          });
        }),
    });
  });
  await page.locator('#camera').click();
  await page.locator('#cancel').click();
  await page.evaluate(() => (window as unknown as { grant: () => void }).grant());
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { track: MediaStreamTrack }).track.readyState)
    )
    .toBe('ended');
  await expect(page.locator('#demo')).toBeVisible();
  await expect(page.locator('video')).toBeHidden();
});

test('second screen follows count, direction and capture order', async ({ page }) => {
  await page.goto(path);
  await page.locator('#count').selectOption('15');
  const popup = page.waitForEvent('popup');
  await page.locator('#target').click();
  const target = await popup;
  await expect(target.locator('#label')).toContainText('Top left is segment 15');
  for (let n = 1; n <= 10; n++) {
    await target.locator('#next').click();
    await expect(target.locator('#label')).toContainText('Pattern ' + n + ' of 10');
  }
  await expect(target.locator('#next')).toBeDisabled();
  await target.locator('#reset').click();
  await expect(target.locator('#label')).toContainText('Ready');
});
