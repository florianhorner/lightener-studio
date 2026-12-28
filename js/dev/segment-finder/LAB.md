# Lightener Studio · Find a segment

Which part of a 10 m strip is above the chair? Point a camera at the
strip, tap the spot and open the matching brightness shape. This experiment
supports 15 or 16 segments. It lives outside the shipped integration.

## Try it without hardware

Run `python3 -m http.server 8765 --bind 127.0.0.1` from the repository root.
Open [Find a segment](http://127.0.0.1:8765/js/dev/segment-finder/optical-fixture.html).
The checked-in editor and in-memory group need no build or account.

1. Choose **Left end** and **Scan demo**. With the direction reversed, the
   upper left is the highest ID. Each number is derived from image pixels.
2. **Add view** switches to **Bend**. Scan again. Overlap counts once.
   Pick an ID below the image to open a view that contains it.
3. **Edit shape** selects the light in the existing Lightener Studio card.
   Group size locks when the editor opens. Reload to discard all demo edits.
4. For a camera trial, display **Open test strip** on another screen.
   Match the count and keep the camera fixed. **Use camera** → **Freeze view**
   with every segment lit. Show each numbered pattern, wait for the exposure
   to settle, then capture that pattern. Repeat through 10.

The demo reads four bits and even parity as five complementary pairs.
Each pair needs a luminance difference of 24/255. The live experiment below
uses individual pulses instead. Both paths require 75% agreement in an 11×11
patch around a tap. Each view retains one still and a one-byte-per-pixel
map in browser memory. Up to six views are linked by ID. They are separate
pictures, not a reconstructed panorama. **Clear scan** or leaving the page
discards them. No camera data goes to Home Assistant.

## Optional live experiment

Use a test installation. The experimental card and companion component
can control real lights. There is no need to change the normal Lightener
Studio integration. Do not install the experiment as an update to it.

### Requirements

- Home Assistant with Lightener Studio and Govee2MQTT. Use an administrator
  account and HTTPS or localhost for camera access.
- One dedicated Lightener Studio group containing all 15 or 16 individually
  dimmable MQTT segments of one strip. Exclude its master light. The group
  order and display names do not matter. The server verifies consecutive
  Govee2MQTT unique IDs starting at zero and displays them starting at one.
- Check independent segment brightness first. Govee2MQTT exposes optimistic
  states. A reported value is not proof of a physical change. Some devices
  link segment and master brightness. See the [bridge implementation](https://github.com/florianhorner/govee2mqtt-extended/blob/219fda05638f3d377efea5a26d993a5b681de900/src/hass_mqtt/light.rs#L181-L186)
  and its [segment limitations](https://github.com/florianhorner/govee2mqtt-extended/blob/219fda05638f3d377efea5a26d993a5b681de900/docs/FAQ.md#why-is-my-control-over-a-segment-limited).
- Use a steady test setting with each segment on and brightness at least
  128/255. Turn off effects, competing automations and **Preview on lights**
  in every editor. Keep the camera stationary. The card checks its own
  preview state. Other clients are not locked out.

### Install

From the repository root, use the project's Node version and run:

```sh
npm ci --prefix js
node js/dev/segment-finder/build-lab.mjs
```

1. Copy only `.context/segment-install/custom_components/lightener_segment_lab`
   to Home Assistant's `config/custom_components/` and
   `.context/segment-install/www/lightener-segment-lab.js` to `config/www/`.
   The test bundle contains these two paths already.
2. Add the following to `configuration.yaml`, substituting your group entity.
   Validate the configuration and restart Home Assistant.

   ```yaml
   lightener_segment_lab:
     group: light.my_strip_group
   ```

3. Register `/local/lightener-segment-lab.js` as a JavaScript module in
   dashboard resources. Lightener Studio already loads its own card.
   Add a manual dashboard card with this configuration.

   ```yaml
   type: custom:lightener-segment-lab
   ```

4. **Check Home Assistant group** only reads the group. **Use camera** only
   opens the camera. **Test segment 1** starts one real pulse. Confirm that
   just that section dims and returns. Stop if the entire strip reacts.
5. For a single spot, tap it in the live picture and use **Dim to find this
   spot**. The first matching pulse ends the search. For a complete view
   use **Dim and scan**. Expect at least 64–68 seconds and 30–32 brightness
   commands per full view. Each additional view starts a new scan. Check
   the result before editing. The editor uses the actual group and its
   normal Save action. Scanning never saves a curve.

### Limits and removal

The server holds a single segment at 48/255 for about three seconds.
It attempts restoration independently of the browser and skips a changed
state. Cancel or hiding the tab stops further pulses. A failed restore stops
the scan. Check the strip manually after any interruption. A Home Assistant
restart, late network delivery or optimistic state can defeat restoration.
A successful response only confirms Home Assistant's reported state.
The optical check requires a drop of 32/255 and recovery within 18/255.
Movement, reflections, camera exposure, narrow strips and cloud lag can
cause misses or false matches. No physical model has been validated.

To remove, allow any pulse to finish, remove the dashboard card, resource
and YAML block, then delete only the two experiment paths and restart.

## Checks

From `js/` with dependencies and Playwright Chromium installed:

```sh
npx vitest run dev/segment-finder
npx playwright test segment-finder
python dev/segment-finder/check_ha.py
```

The Python check uses a Python 3.13 environment with Home Assistant 2026.2.3.
It runs real state, service and websocket handling with in-memory stand-ins
for the entity registry, group and physical lights. The browser checks use
canvas video and a simulated Home Assistant connection.
