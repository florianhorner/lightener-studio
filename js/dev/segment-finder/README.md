# Lightener Studio · Find a light by its signal

[Open the private camera experiment](https://lightener-studio-segment-finder.florian502733.chatgpt.site).
The site works on one phone. Nothing to install. **Demo starten** runs
the full sequence on a simulated strip. **Kamera öffnen** uses the rear
camera and Home Assistant. The simulation and the live path share the
same detector. No tapping or drawing before detection.

## Real lights

Use an HTTPS Home Assistant address reachable by the phone, an administrator
account and an existing Lightener Studio group of individually dimmable
lights or one Govee2MQTT strip with all 15 or 16 segment lights enabled.
The official Home Assistant client handles sign-in. Credentials are entered
at Home Assistant. The site holds the connection in memory. Camera images
are processed locally. The app does not upload recordings.

Set the lights steady above 50%, disable effects, competing automations and
Preview on lights, and steady the phone. Check the selected group. Only the
explicit scan action starts real brightness changes. Allow about a minute.
Keep the tab open. The browser attempts to restore each previous brightness
after a pulse and before the next one. It defers to intervening changes.
A disconnect, tab closure, optimistic state or delayed device action can
leave a light dim. Check the strip after an interruption.

## Detection

An entity receives a short dim pulse in its own time slot. The camera
compares its luminance before, during and after the pulse. Only areas that
darken and recover are candidates. Overlapping responses are rejected.
A tap reads the measured pixel map. Segment positions are never inferred
from the length, order or shape of the strip. Motion, reflections and lag
can still cause misses or false positives. A discovered entity can be
dimmed directly. A matching Lightener Studio group also offers the curve
editor. A simulated strip never uses a real connection.

## Development

From js/ with the locked development dependencies, run the normal Playwright
Vite server or `npx vite ..` and open `/js/dev/segment-finder/`.
Run `npx vitest run dev/segment-finder` and `npx playwright test segment-finder`.
The original optical fixture and experimental server-side restoration lab
are preserved for regression coverage only. Neither is required by the site.
