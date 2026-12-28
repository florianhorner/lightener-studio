# Lightener Studio · Find a segment

Which of the 15 or 16 segments on a 10 m Govee strip is above the chair?
This development experiment maps a point in a still image to a segment and
opens its brightness shape in the existing Lightener Studio card. The card
uses the in-memory Home Assistant fixture. No device credentials, light
commands, uploads, production bundle changes or persistent camera storage.

## Try it locally

From the repository root, run `python3 -m http.server 8765 --bind 127.0.0.1`
and open [the finder](http://127.0.0.1:8765/js/dev/segment-finder/).
The checked-in card bundle is sufficient.

1. Choose 15 or 16 segments. Tap a spot on the strip, then **Scan demo**.
   The demo renders ten patterns offscreen and decodes their pixels.
2. With the strip reversed, the upper left should be the highest ID.
   Tap another marker, then **Edit shape**. The matching row should be
   selected. The group size locks once the editor opens to preserve drafts.
   Reloading resets the demo, including any edits.
3. For a camera trial use **Open test strip** on a second screen. Open
   the finder on a device with a camera using HTTPS or localhost. Set the
   same count. Use **Use camera**, keep the camera fixed, fill the view
   with the strip and **Freeze view** while the entire strip is lit.
4. Advance the test strip one pattern at a time. Wait for the image to
   settle and capture the matching number in the finder. Repeat through 10.
   Keep the finder in the foreground. Hiding it cancels live capture.
   **Clear scan** discards the frames. A cropped view is fine.

## What this measures

Each ID from 1 to 16 encodes its zero-based index in four bits plus even
parity. Each bit gets two complementary brightness patterns. The decoder
compares luminance at the same pixel in each pair, rejects differences
below 24 on an 8-bit scale and requires a 75% majority around a tap.
A coarse grid supplies candidate labels independently of strip geometry.
The thresholds are experimental. A thin or distant strip may need a closer
view. Reflections, movement and even numbers of bit errors can fool the
decoder. One view at a time. No stitching or physical length estimation.

## Before connecting a real strip

Confirm the exact model and the integration's segment IDs, indexing,
supported brightness or color commands, update rate and state readback.
A color zone is not necessarily a dimmable Home Assistant light.
Validate with known segments at both ends, a bend and a boundary.
Automatic playback needs explicit opt-in, coordination with Preview on
lights, and server-side restoration on cancellation or disconnect that
respects intervening manual changes. This experiment drives no hardware.

## Checks

From `js/` with the locked dependencies and Playwright Chromium installed:

```sh
npx vitest run dev/segment-finder
npx playwright test segment-finder
```

The camera test uses a canvas-backed video stream with a hand-coded signal.
It needs no physical camera or Govee device.
