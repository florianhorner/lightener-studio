# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed

- Changing the group's brightness no longer sends a command to a light that already has the brightness its curve asks for, for example a light that is full from 70% while the room goes from 80% to 90%. Asking for the same room brightness again still sends to every light, and so does anything beyond brightness and transition, such as a color. A light in the middle of a slow fade gets its command when that ends the fade sooner (`test_light.py`: "test_turn_on_skips_lights_that_are_already_there", "test_turn_on_resends_when_a_newer_command_is_on_its_way", "test_turn_on_resends_everything_for_the_same_level", "test_turn_on_resends_everything_while_one_light_lags", "test_turn_on_never_skips_a_member_that_is_a_group", "test_turn_on_sends_to_every_light_when_more_than_brightness_changes", "test_turn_on_sends_to_a_light_changed_from_outside", "test_turn_on_ends_a_running_fade_sooner", "test_turn_on_skips_a_light_whose_fade_ends_in_time", "test_turn_on_resends_the_same_level_after_a_color", "test_turn_on_forgets_commands_that_were_cancelled").

## [2.18.2] - 2026-12-17

Every change since 2.18.1. Saved shapes and the WebSocket commands are unchanged; the backend changed only one message, below.

### Added

- An **Animations** switch in the editor's **⋮** menu turns off the editor's motion for the signed-in Home Assistant user in this browser, in the sidebar editor and on dashboard cards, for viewers too. The Joy moments, Undo and Cancel, the loading shimmer, the first-run shape preview and **Show me how**'s motion then stay still, as with reduced motion in the operating system. **Show me how** shows held steps, and switching off while it plays holds it where it is. The switch never turns a moment back on that a `joy` key turned off and never overrides reduced motion. Toggling starts no new light commands; switching off mid-Undo completes the Undo already requested, including the refresh of the previewed lights. When on, the switch's track is blue (`#2563EB`) like Save (`lightener-curve-card.toolbar.test.ts`: "sits in ⋮ under Show me how for %s", "switches in place, with the menu left open and focus on the switch"; `lightener-curve-card.motion.test.ts`: "keeps each signed-in user to their own choice", "switching off mid-Undo while watching refreshes the lights once"; `first-use-invitation.test.ts`: "holds discrete frames when the card asks for stillness", "freezes when the card asks for stillness mid-playback"; `motion.test.ts`: "never plays a moment whose flag is off", "never plays under reduced motion"; `editor-modes.spec.ts`: "the Animations switch is Save's blue when on, never the theme's cyan").
- Each item in the editor's **⋮** menu shows its Home Assistant icon before its name, as in Home Assistant's own menus (`editor-modes.spec.ts`: "leads each item with a Home Assistant icon, aligned in one column").

### Changed

- **Edit lights** in the editor's **⋮** menu is now **Add or remove lights**, with a light-group icon instead of a pencil, so it no longer reads like the **Edit** button. Its dialog heading and messages use the same name, and the backend's message for a disabled light says to reopen this dialog instead of naming Edit lights (`editor-modes.spec.ts`: "lists Show me how, Animations, Suggest shapes, Add or remove lights, New group and Delete group; Add or remove lights opens the membership dialog").
- On devices whose main pointer is touch, **Add or remove lights** opens with focus on its heading instead of the search field, also after loading another group, so the on-screen keyboard no longer covers the list. Other devices still start in search (`light-membership-dialog.test.ts`: "focuses the heading instead of search when it opens on a touch screen").
- Undo and Cancel land at once under reduced motion in the operating system. Reduced motion starting mid-effect also ends the first-run shape preview (`_animateCurvesTo` in `lightener-curve-card.ts`; `lightener-curve-card.motion.test.ts`: "lands at the next frame when reduced motion starts mid-Undo", "OS reduced motion starting stops the shimmer and lands Undo at once").
- The guide says that an empty card title keeps the default heading.
- The demo page explains itself in one screen. Its headline and intro say what Lightener Studio does and that it is free for Home Assistant, on phones too, and a labelled blue line shows which part of the page is the card. Preview on lights starts by itself once the card has loaded, so the four demo lamps follow each light's line, and three small graphs explain the shapes, one of them with a handle you can drag. Its text stays readable under the lit lamps, its glow and highlights are blue, its How it works section starts from a normal light group, the GitHub button opens the repository, and it points Home Assistant versions before 2026.11 to HACS. Its GoatCounter analytics also count four named events: Preview on lights turned on and off, a Room brightness drag and a drag in the shape example; they carry the event name only, no brightness values or entity IDs (`docs-demo-wrapper.spec.ts`: "keeps the first-screen priorities in view at 1440×900", "marks the card with a labelled outline that clears the hint at 320px", "keeps the social image and uses one sticky Install and GitHub action", "keeps the visible copy in the demo vocabulary").

### For contributors

- The light list no longer re-measures itself when a light is hovered; the fade that shows more lights below stays in place (`curve-legend.test.ts`: "fades the edge of a scrolling list with %i lights"). The editor behaves as before.
- The card's 44px touch target and 56px compact Room height come from one constant each (`breakpoints.test.ts`: "keeps 44px targets and the 56px Room height out of component styles as literals").
- Frontend build tooling is updated for security advisories, and Dependabot groups its updates and caps open version pull requests.
- The old demo GIF (`lightener-curve-editor-demo.gif`) is retired: the release workflow no longer checks its freshness, and the Demo refresh workflow and `scripts/demo-freshness-check` are removed. The file stays because READMEs of earlier releases load it (`scripts/test-release-guards`: all cases pass).

## [2.18.2-rc.1] - 2026-12-17

### Added

- An **Animations** switch in the editor's **⋮** menu turns off the editor's motion for the signed-in Home Assistant user in this browser, in the sidebar editor and on dashboard cards, for viewers too. The Joy moments, Undo and Cancel, the loading shimmer, the first-run shape preview and **Show me how**'s motion then stay still, as with reduced motion in the operating system. **Show me how** shows held steps, and switching off while it plays holds it where it is. The switch never turns a moment back on that a `joy` key turned off and never overrides reduced motion. Toggling starts no new light commands; switching off mid-Undo completes the Undo already requested, including the refresh of the previewed lights (`lightener-curve-card.toolbar.test.ts`: "sits in ⋮ under Show me how for %s", "switches in place, with the menu left open and focus on the switch"; `lightener-curve-card.motion.test.ts`: "keeps each signed-in user to their own choice", "switching off mid-Undo while watching refreshes the lights once"; `first-use-invitation.test.ts`: "holds discrete frames when the card asks for stillness", "freezes when the card asks for stillness mid-playback"; `motion.test.ts`: "never plays a moment whose flag is off", "never plays under reduced motion").
- Each item in the editor's **⋮** menu shows its Home Assistant icon before its name, as in Home Assistant's own menus (`editor-modes.spec.ts`: "leads each item with a Home Assistant icon, aligned in one column").

### Changed

- **Edit lights** in the editor's **⋮** menu is now **Add or remove lights**, with a light-group icon instead of a pencil, so it no longer reads like the **Edit** button; its dialog heading and messages use the same name (`editor-modes.spec.ts`: "lists Show me how, Animations, Suggest shapes, Add or remove lights, New group and Delete group; Add or remove lights opens the membership dialog").
- Undo and Cancel now land at once under reduced motion in the operating system. Reduced motion starting mid-effect also ends the first-run shape preview (`_animateCurvesTo` in `lightener-curve-card.ts`; `lightener-curve-card.motion.test.ts`: "lands at the next frame when reduced motion starts mid-Undo", "OS reduced motion starting stops the shimmer and lands Undo at once").
- The guide says that an empty card title keeps the default heading.
- The demo page's new headline and intro say what Lightener Studio does and that it is free for Home Assistant, on phones too, and a labelled blue line shows which part of the page is the card. Its text stays readable under the lit demo lamps, its teal glow and highlights are blue, its How it works section starts from a normal light group, the GitHub button opens the repository, and it points Home Assistant versions before 2026.11 to HACS (`docs-demo-wrapper.spec.ts`: "keeps the first-screen priorities in view at 1440×900", "marks the card with a labelled outline that clears the hint at 320px", "keeps the social image and uses one sticky Install and GitHub action", "keeps the visible copy in the demo vocabulary").

### For contributors

- The light list no longer re-measures itself when a light is hovered; the fade that shows more lights below stays in place (`curve-legend.test.ts`: "fades the edge of a scrolling list with %i lights"). Editor behavior is preserved.
- The card's 44px touch target and 56px compact Room height come from one constant each (`breakpoints.test.ts`: "keeps 44px targets and the 56px Room height out of component styles as literals").

## [2.18.1] - 2026-12-05

Every change since 2.18.0. The 2.18.1-rc sections below record the order in which they landed. Saved shapes, the backend and the WebSocket commands are unchanged.

### Added

- **Suggest shapes** says why it is unavailable in a line under the menu item: fewer than two lights, lights that all suggest the same shape, shapes that already match, shapes still loading, editing unavailable, a suggestion already showing or a draft offered for recovery.

### Changed

- **Sidebar editor at phone width.** At 500px of sidebar width and below, the Home Assistant menu, the curve mark, the group switcher and the editor commands share one line with 44px targets; Cancel and Save keep their words and Edit shows only its icon. In View the header holds no room for Cancel and Save, so the group name uses it. The light list takes the visible height left under its controls and scrolls inside. The graph is capped at 32% of the visible viewport, its tick and axis text keeps at least 11px, and the Room brightness caption sits below the x labels. The shape row asks to select a light while none is selected, and the chip names are 12px.
- **Phone on its side.** On landscape screens 500px tall or shorter the sidebar graph is sized from the visible height, so the whole graph and Room brightness fit on the first screen.
- **Touch targets on tablets.** On a touch screen of any width, **Preview on lights**, **All lights**, the header's exit button, **⋮**, Cancel, Save and Undo are 44px tall. Mouse-driven windows keep their compact sizes.
- A dashboard card's heading defaults to the group's Home Assistant name. A custom title shows the group name below it, and on a phone a short title stays on the same row as Edit and **⋮**.
- While suggested shapes show, the graph past Room brightness dims to 50% instead of 80%. Where the suggestion's two buttons cannot share the row, they stack with **Keep saved shapes** above.
- The **⋮** menu labels **Edit lights**, **New group** and **Delete group** drop their ellipses.
- Only one light's graph points are Tab stops: the selected light's, the example's while Show me how runs, or the first light's while nothing is selected.
- The sidebar's bottom padding includes the device's safe-area inset.

### Fixed

- The card bundle waits for Home Assistant's `home-assistant` element to be defined before it registers its own elements.

## [2.18.1-rc.2] - 2026-12-04

### Fixed

- **Phone graph labels.** On short phone screens the graph's tick and axis text keeps at least 11px; the y labels take their extra room from the plot, so the graph keeps its size, and a dashboard card's x-axis title keeps its own size below the larger labels. The compact Room brightness caption now starts below the x labels instead of on them, measured from where the labels end (`editor-modes.spec.ts`: "the Room caption clears readable x labels" at 390x844, 390x664, 360x640 and 320x568).
- **Phone on its side.** On landscape screens 500px tall or shorter the sidebar graph is sized from the visible height, so the whole graph and Room brightness fit on the first screen; the Room caption names the axis there instead of the graph's title, and turning the phone remeasures the visible height (`editor-modes.spec.ts`: "a phone on its side shows the whole graph and Room on the first screen" at 750x342 and 667x375; taller windows keep the 520px graph).
- **Suggestion buttons on narrow phones.** The suggestion's two buttons keep at least 6px beside their labels; where a label cannot share the row, the pair stacks with **Keep saved shapes** above (`editor-modes.spec.ts`: "suggestion labels keep their padding" at 320, 360 and 390px).
- **Touch targets on tablets.** On a touch screen of any width, **Preview on lights**, **All lights**, the header's exit button, **⋮**, and Cancel, Save and Undo under the graph are 44px tall; Edit and Done keep their words. Mouse-driven windows keep their compact sizes (`editor-modes.spec.ts`: "a touch tablet at 768px keeps 44px targets with their words").
- **Shape chip names on phones** are 12px instead of 10px (`editor-modes.spec.ts`: "phone shape chips show their names at 12px without cutting them").
- **Dashboard card header on phones.** A narrow card keeps a short title on the same row as Edit and the menu button; a title too long for that row still wraps them below, and the header keeps one layout across View and Edit (`lightener-curve-card-long-name.spec.ts`: "a narrow dashboard card keeps a short title beside Edit").
- **Group name in the phone header.** In View the sidebar header no longer holds room for Cancel and Save, so the group name gets about 50px more: "Living room" shows in full from 360px. Entering Edit leaves it in place; it shortens only while Cancel and Save (or Replay and Done) show (`editor-modes.spec.ts`: "at 360px the group name shows in full in View and keeps its place entering Edit").
- **Suggested shapes past Room.** While suggested shapes show, the part of the graph past Room brightness dims to 50% instead of 80%, so the shapes being judged stay readable, also in dark themes; the usual dim returns once the suggestion is answered (`editor-modes.spec.ts`: "suggested shapes stay readable past Room").
- **Keyboard: one light's points in the Tab order.** A 20-light group put all 80 graph points in the Tab order before the light list. Now only the selected light's points are Tab stops (the example's while Show me how runs, the first light's while nothing is selected); select another light in the list to reach its points (`curve-graph.test.ts`: "puts one light of a large group in the Tab order").

## [2.18.1-rc.1] - 2026-12-01

### Added

- **Suggest shapes** says why it is unavailable in a line under the menu item: fewer than two lights, lights that all suggest the same shape, shapes that already match, shapes still loading, editing unavailable, a suggestion already showing or a draft offered for recovery (`lightener-curve-card.modes.test.ts`: "Suggest shapes explains why it is disabled" pins the first three).

### Changed

- **Sidebar editor at phone width.** At 500px of sidebar width and below, the Home Assistant menu, the curve mark, the group switcher and the editor commands share one line with 44px targets; Cancel and Save keep their words and Edit shows only its icon. The light list takes the visible height left under its controls and scrolls inside, leaving room for messages below it; the page scrolls normally when not one whole row fits. The graph is capped at 32% of the visible viewport. Room brightness shows its value in a caption above a 56px strip, and the shape row asks to select a light while none is selected (`editor-modes.spec.ts`, `lightener-curve-card-long-name.spec.ts`, `toolbar-containment.spec.ts`).
- A dashboard card's heading defaults to the group's Home Assistant name. A custom title shows the group name below it.
- The **⋮** menu labels **Edit lights**, **New group** and **Delete group** drop their ellipses.
- The sidebar's bottom padding includes the device's safe-area inset, and the list beside the graph leaves room for it.

### Fixed

- The card bundle waits for Home Assistant's `home-assistant` element to be defined before it registers its own elements, so it registers after Home Assistant's startup code has run (`toolbar-containment.spec.ts`: "the dashboard bundle waits for the Home Assistant shell on an early import").

## [2.18.0] - 2026-11-17

Every change since 2.17.3. The 2.18.0-rc and 2.18.0-beta sections below record the order in which they landed.

### Added

- **Suggested shapes.** The sidebar's first open of a group whose lights all hold the default shape draws one shape per light, for administrators. The guess reads the light's name, then its entity ID (`js/src/utils/shape-suggestion.ts`): Late for ceiling lights, Early for floor, table, desk, reading and bedside lamps, Dim for accents, Equal otherwise; a fan is always Equal. It needs at least two lights and two distinct shapes. The suggestion is a rendering: no draft, no Undo entry, no save, no light command before the user adopts it. **Save these shapes** saves through the guarded path, **Keep all lights equal** (**Keep saved shapes** on a group with saved shapes) and Escape decline, any edit entry adopts it as an unsaved draft with one Undo step back. The answer is stored per user, config entry and browser. Room brightness draws at 30% while it shows (`first-use-invitation.spec.ts`: "the first paint of a sidebar first open draws the suggested shapes", "Save these shapes persists", "Keep all lights equal and Escape decline; the tip follows; nothing returns after reload"; `shape-suggestion.test.ts`: "guesses a shape from the name, then the entity ID"; `draft-recovery.spec.ts`: "leaving with a suggestion showing leaves no draft, and it shows again on return").
- **Suggest shapes** in the **⋮** menu shows the suggestion on demand, in the sidebar and on dashboard cards. On a group with saved shapes the button reads **Edit suggested shapes** and only opens an unsaved draft (`lightener-curve-card.test.ts`: "Edit suggested shapes opens an unsaved draft and never saves; Cancel returns the saved shapes"; `lightener-curve-card.modes.test.ts`: "Suggest shapes refuses a draft").
- **View and Edit modes.** The editor opens in View with no edit controls. **Edit**, a light-row tap, a point or bar drag, arrow keys on either, adding or removing a point, a starting shape or **Show me how** enter Edit for an administrator. Room brightness, hover and the group switcher stay in View. So does the preview switch, except that turning it on while suggested shapes show first adopts them and enters Edit. Entering Edit or selecting a light moves no layout (`editor-modes.spec.ts`: the 15 tests named "a light tap enters Edit and moves nothing: … lights at …px").
- **Guarded saves.** `lightener/save_curves` requires `expected_revision`, and the editor sends only the lights it edited. A stale revision returns `conflict` and writes nothing; the editor keeps the draft and Undo and opens **Review latest** (**Keep my shape** / **Use saved shape** per light). When no receipt arrives within the 8-second wait, the editor keeps the draft and requires **Check saved state** before another save; 2.17.3 reported a save error after the same wait.
- **Draft recovery.** Unsaved shapes and Undo history survive navigation inside Home Assistant; a returning editor offers **Recover draft** or **Discard draft**. Drafts live in document memory, per user, group and surface. A full refresh, a closed tab or a lost browser process drops them. Recovery saves nothing and starts no preview.
- **Room brightness on the graph.** An edge line on the plot with a grip under the x-axis replaces the slider. The plot right of the edge dims by 80%; the axes stay visible. The value reads **Off** at zero. A fresh editor starts Room brightness at 100% (was 50%). A line under it counts the lights that are on at that position.
- **Brightness bars in the light list.** Each row shows the full Home Assistant name and a bar. A horizontal drag on the bar edits that light at the current Room brightness, one Undo step per drag. Hover emphasises the light's shape without changing the selection, Undo or the lights. The entity ID shows on hover, focus and selection. Rows read **Off** at zero and **<1%** below 1%.
- **Early starter** (`early_starter`), which takes Night's place among the four starting shapes.
- **Show me how** in the **⋮** menu, in the sidebar and on dashboard cards: an example on the user's own graph that picks a shape, moves a point, sweeps Room brightness, then adds and removes a point, with captions for mouse, touch or keyboard. It starts only from the menu, saves nothing, commands no light and restores shapes, selection and Room brightness (`lightener-curve-card.test.ts`: "never starts Show me how by itself"; `first-use-invitation.spec.ts`: "a dashboard card plays Show me how with its chips under Room at 700px").
- **Motion moments**, on by default in the sidebar and on dashboard cards: settle, diagonal (guide, flash, snapping), ripple, draw-in and the preview's list motion. Per-card opt-out under `joy:` (`settle`, `diagonal`, `ripple`, `draw_in`, `watch`). Reduced motion turns settle, ripple, draw-in, the flash and the preview flicker off.
- **Two lanes from 1000px of editor width**: graph and Room brightness left, one column of lights right. Up to eight lights show in full; longer lists scroll with a fade at the bottom edge. Below 1000px the layout stacks (`editor-modes.spec.ts`: "switches exactly at the threshold, with Room as wide as the graph lane", "up to eight lights show in full beside the graph; more scroll with a fade").
- **Visit** on a group's device page and **Configure** on the integration page open that group's editor through `?config_entry=`. The parameter picks the first group and does not filter the switcher.
- `docs/GUIDE.md` (editor reference) and `docs/API.md` (WebSocket reference).

### Changed

- **Watch room react is now Preview on lights**, a switch at the end of the line under Room brightness, or in the header of a sidebar panel at least 1100px wide. It previews every light in the group (`curve-scrubber.test.ts`: "shows \"Preview on lights\" button when canPreview=true and not active").
- **Preview restoration is silent and best-effort.** Ending a preview (switch, Save, Cancel, group switch, leaving the editor) sends each changed light one command back to its brightness from before. No dialog, no check of the physical light. A command locks its light for at most 10 seconds. A rejected command stops further preview brightness for that light; an unauthorized rejection ends the preview and sends nothing back. A lost connection, user change, refresh or closed tab can leave preview brightness (`preview-controller.test.ts`: "a rejection drops queued brightness; only authorization ends Watch").
- **One header exit slot** holds **Edit**, **Done**, or **Cancel** and **Save**, then **Saved** after a confirmed save, which returns to View. A failed, stale or conflicting save stays in Edit. Escape closes help or the menu, then clears the selection, then leaves a clean Edit; it never discards a changed draft.
- **One ⋮ menu** holds **Show me how**, **Suggest shapes**, **Edit lights…**, **New group…** (administrators, sidebar only) and **Delete group…**.
- **Shape chips and Undo** sit in one row under Room brightness in Edit. From 640px of panel header width Undo moves into the header; from 1100px the chips and the preview switch follow. A dashboard card beside its lights shows chips and Undo in its own header.
- **Sidebar panel header**: the Lightener Studio mark and the group name as the headline, with a switcher that lists every group. **New group…** moved into the **⋮** menu.
- **Starting shapes.** Late starter is off through 40% room brightness, then rises (was: 1% until 45%). Dim accent reaches 30% at 50% and holds (was: 45% at 100%). Equal brightness gains a point at 50%, and new groups and added lights start with the same three points (1%, 50%, 100%; was 1% and 100%). Saved shapes are not rewritten; `night_mode` shapes and the legacy preset ID stay supported.
- **Points** keep 3% clear of their neighbours without moving the 1% low-end anchor. A last point at 100% room brightness stays at 100% and cannot be removed. Tooltips read `room% → light%`. While a point is hovered, focused or dragged, the graph outside its reach dims and a bar marks the reach on the x-axis. A dragged point that comes within 9.2px of the diagonal, 0% or 100% lands on that line (motion moment `diagonal`; `joy: { diagonal: false }` turns it off).
- **Graph** grows with the editor up to 520px tall. Unselected lines draw at 35% opacity. The graph sits in a shaded well with a 1px frame that turns warm during a preview.
- **Light lists** scroll after eight lights.
- **Setup** ends in Home Assistant's own dialogs; the success dialog no longer links to the editor. Its text is rewritten in all four setup languages. `lightener/resolve_handoff` stays for links from older versions.
- **First-run guidance.** Setup no longer starts the prompts and shape shimmer of 2.17; they show only when the sidebar editor is opened from a setup link of an older version. An untouched group gets suggested shapes, or a one-time "Dim a bright light" tip when its names give no suggestion.
- **The card's address carries the version.** Dashboards and the sidebar panel load the card from its stable route with the version as a query, `/lightener/lightener-curve-card.js?v=<version>`; the route ignores the query. After an update and restart the address is new, so a normal page reload brings the new card. In 2.17.3 the address never changed and a dashboard could keep showing the old card until a hard reload. A page that stayed open across the update still needs one reload (`test_init.py`: `test_async_setup_registers_card_extra_module_with_registered_url`, `test_card_address_matches_the_panel_for_every_version_shape`; `lightener-panel.test.ts`: "builds the card address the way the integration does").
- `firstRun: true` in a dashboard card's YAML is ignored (`lightener-curve-card.test.ts`: "ignores firstRun from dashboard YAML: no tip, no shimmer, no selected light").
- The README is a short front page with pictures and loops recorded from the editor. Install text in the README, the guide, troubleshooting, the Open Room Lab page, the contributing guide and the bug report template names the Home Assistant Marketplace first and HACS for Home Assistant 2026.10 or older. The demo page's install button reads **Open in Home Assistant**.

### Removed

- The Room brightness slider under the graph.
- The Save, Undo and Cancel action bar.
- The per-light eye button and the hidden state. Hiding was never saved.
- **Night** as a starting-shape chip.
- The editor link in the setup success dialog.
- The **Group** select and the **New group** button in the sidebar panel header.

### Fixed

- A preview switches off far fewer lights that the saved shape leaves on. The card rounded a sampled brightness to a whole percent before converting it, which put "off" at 0.5% instead of 0.196%. Measured over 303,000 shape and position pairs against the backend's brightness map, the cases where card and backend disagree about off fall from 10,230 to 597; the rest sit at targets of 1% to 2%.
- Saving shapes and changing a group's lights now run one after the other. A light change that fails and rolls back no longer undoes a save made while it ran, and no longer restores a group that was removed or replaced meanwhile.
- Double-tap adds a point with touch and pen: the target renders as an SVG rectangle with a usable hit box.
- The square, diamond, triangle and bar markers grow on hover, focus and drag, as the round one did.
- Keyboard focus stays on the point that selected a light.
- Save, Undo and Escape shortcuts work when the editor is nested inside Home Assistant panels.
- A long press to remove a point tolerates small finger movement.
- Clearing the entity or the title in the card editor removes the key from the card configuration.
- Group loading and setup errors use the full Lightener Studio name in all four setup languages.

### Upgrade

- Requires Home Assistant 2024.8.0 or newer, as before.
- Restart Home Assistant after updating; the backend changed. Groups and saved shapes use the existing storage format and are not rewritten.
- Reload every Home Assistant page that was open before the update. An older editor's save is refused with `precondition_required`; there is no unguarded fallback and no automatic reload, and its unsaved work may not survive the reload.
- API clients: `lightener/save_curves` without `expected_revision` is refused. Read `revision` from `lightener/get_curves`, which returns it with `config_entry_id` and `capabilities.guarded_curve_save` to administrators.

### Known limits

- Preview restoration misses lights after a refresh, a closed tab or a lost connection, and can overwrite a change from another tab, an automation or a physical control.
- Starting a preview again before Home Assistant reports the restored state records the preview brightness as the value to restore.
- A failed **Edit lights…** or **Delete group…** request keeps the group locked until reload.
- On narrow screens **Cancel** and **Save** scroll out of view with the header.
- In a card under a translated, scaled or filtered ancestor, the membership dialog can leave controls outside the viewport.
- The editor is English only. Shapes set brightness targets and do not calibrate a light's physical range.

### Thanks

- [@LennardPlay](https://github.com/LennardPlay) wrote in [discussion #177](https://github.com/florianhorner/lightener-studio/discussions/177) that adding and deleting points on the graph was hard to find. **Show me how** now shows both gestures and names them.

## [2.18.0-rc.2] - 2026-11-17

### Changed

- On a group with saved shapes, the two buttons under suggested shapes read **Keep saved shapes** and **Edit suggested shapes** (were **Keep current shapes** and **Edit these shapes**). "Current" could be read as the suggestion on screen (`lightener-curve-card.test.ts`: "reads Keep saved shapes and Edit suggested shapes").
- Dashboards and the sidebar panel load the card from its stable route with the version as a query, `/lightener/lightener-curve-card.js?v=<version>`. After an update and restart the address is new, so the browser's cache and Home Assistant's service worker cannot hand out the previous release's card; before, the address never changed and a dashboard could keep showing the old card until a hard reload. A page that stayed open across the update still needs one reload (`test_init.py`: `test_async_setup_registers_card_extra_module_with_registered_url`; `lightener-panel.test.ts`: "imports the card from the stable route with its version as a query, as dashboards load it").

### Fixed

- A dashboard card renders in Home Assistant dashboards again. Since 2.18.0-beta.4 a dashboard showed "Configuration error" in the card's place: Home Assistant passes its own edit state to every dashboard card, and the card rejected it. The sidebar editor was not affected. Checked in a local Home Assistant 2026.2 in a sections view, a classic view and a panel view at 1440px and 390px (`lightener-curve-card.test.ts`: "takes the layout, preview and editMode that Home Assistant's card host assigns", "loads in the order a dashboard uses: host properties, config, attach, then hass", "renders again after a dashboard tab switch that changed the host state and hass", "defines no public read-only property that a card host assigns").

## [2.18.0-rc.1] - 2026-11-17

### Added

- **A new group opens with suggested shapes.** When you open a group whose lights all still have the default shape, the sidebar editor draws a suggestion on the graph, Room brightness and the light list, guessed from each light's name: Late for ceiling lights, Early for floor, table, desk, reading and bedside lamps, Dim for accents, Equal for everything else. Under Room brightness it says "Suggested shapes" over "Not saved. Nothing sent to your lights.", and the list is labelled "Lights · suggested". **Save these shapes** saves them and confirms it in the same place; **Keep all lights equal** leaves the lights as they are; editing a light or a point keeps the suggestion as your unsaved draft, with one Undo step back. It shows for administrators, on each open until you choose one of the two buttons or press Escape (remembered per user and browser for each group), and only when the names give at least two different shapes. Dashboard cards do not show it by themselves, and nothing plays by itself: **Show me how** starts only from the **⋮** menu (`first-use-invitation.spec.ts`: "the first paint of a sidebar first open draws the suggested shapes", "Save these shapes persists", "Keep all lights equal and Escape decline; the tip follows; nothing returns after reload", "does not show by itself: the dashboard card"; `draft-recovery.spec.ts`: "leaving with a suggestion showing leaves no draft, and it shows again on return"; `lightener-curve-card.test.ts`: "never starts Show me how by itself", "the list says it is a suggestion until it is adopted, declined or saved", "Save these shapes saves through the guarded path"; `shape-suggestion.test.ts`: "guesses a shape from the name, then the entity ID").
- **Suggest shapes** in the **⋮** menu shows the same suggestion on demand, in the sidebar editor and on dashboard cards, also for groups that already have saved shapes. There the blue button reads **Edit suggested shapes** and only opens the suggestion as an unsaved draft, so one click never replaces saved shapes; **Keep saved shapes** leaves them alone (`lightener-curve-card.modes.test.ts`: "Suggest shapes refuses a draft", "Suggest shapes shows it again after an answer was recorded and records nothing by itself"; `lightener-curve-card.test.ts`: "Edit suggested shapes opens an unsaved draft and never saves; Cancel returns the saved shapes").

### Changed

- **Watch room react is now Preview on lights.** The switch names where the change happens: your real lights follow Room brightness and your unsaved shapes while it is on. Its status reads "Previewing unsaved changes · Save keeps the shapes.", and the one-time note says what the switch does and that Save, Cancel or switching it off tries to put the lights back (`curve-scrubber.test.ts`: "shows \"Preview on lights\" button when canPreview=true and not active").
- **On wide screens the lights sit beside the graph.** From 1000px of editor width the graph and Room brightness take the left side and the lights one column on the right, instead of in columns under the graph. Groups of up to 8 lights show in full. Longer lists scroll inside: on a dashboard the list is as tall as the graph, and in the sidebar it reaches the bottom of the screen without scrolling the page. A fade at the bottom edge shows that more lights follow. On a wide dashboard card the shape chips and Undo move into the card's header (`editor-modes.spec.ts`: "switches exactly at the threshold, with Room as wide as the graph lane", "up to eight lights show in full beside the graph; more scroll with a fade"; `lightener-curve-card.toolbar.test.ts`: "keeps the title and toolbar together when no panel toolbar is supplied").
- **Dashboard cards offer Show me how.** The **⋮** menu on a dashboard card now plays the same example as the sidebar editor, instead of opening **Brightness tips**. It never plays by itself, saves nothing and changes no light (`first-use-invitation.spec.ts`: "a dashboard card plays Show me how with its chips under Room at 700px", "… in the card header at 1440px"). The Room grip nudge that **Brightness tips** played is removed; `joy: { grip_hint: … }` is still accepted and ignored, so existing cards load.
- `firstRun: true` in a dashboard card's YAML no longer turns on the older first-run tip, shape shimmer and automatic light selection; first-run guidance comes only from the sidebar editor (`lightener-curve-card.test.ts`: "ignores firstRun from dashboard YAML: no tip, no shimmer, no selected light").
- **Show me how** makes its last two steps readable. The pointer now travels from the moved point to the Room grip, on to where it clicks, and stays there while the point appears and goes; before, it snapped back onto the old line when the point was added and vanished after the removal. The captions name the gesture ("Double-click to add a point", "Right-click to remove it"; double-tap and hold on touch; Enter, then Tab and Delete with the keyboard), each click sends out a ring, a small mouse marks the button, and a touch hold fills the ring (`first-use-invitation.test.ts`: "travels from the Room grip to the click instead of jumping there", "keeps the pointer where it clicked while the point appears and while it goes").
- **All lights** now sits at the end of the **Lights** label in Edit, with a check while it is pressed, instead of taking a row above the lights.
- The README is now a short front page: what Lightener Studio does, how to install it, the first group and the first shape. The editor reference, the dashboard card options, updating and removing moved to `docs/GUIDE.md`, and the WebSocket API reference to `docs/API.md`. The install steps name the Home Assistant Marketplace first and HACS for Home Assistant 2026.10 or older. The header image is new, and pictures and short loops of the editor replace the earlier demo GIF on the page. `scripts/check-onboarding-docs` passes on the new README.

### Fixed

- Selecting a light no longer moves the graph, the light list or the page. Before, Edit added a row for the shape chips under Room brightness and a row for **All lights** above the lights, which pushed the list down and could make the page scroll. An administrator's editor now keeps the chips' place under Room brightness, empty until a light is selected. Checked at 390, 820, 1280, 1366 and 1440px with 2, 8 and 20 lights (`editor-modes.spec.ts`: the 15 tests named "a light tap enters Edit and moves nothing: … lights at …px").

## [2.18.0-beta.5] - 2026-11-11

### Fixed

- The editor and dashboard card load again when Home Assistant is opened over plain HTTP, such as a LAN address. Beta 4 failed there with `crypto.randomUUID is not a function`, because browsers provide that function only on HTTPS or localhost (`lightener-curve-card.test.ts`: "renders over plain HTTP, where crypto.randomUUID does not exist").

## [2.18.0-beta.4] - 2026-11-11

### Changed

- The editor has two modes. It opens in **View**: the graph, Room brightness and the lights, with no edit controls. Only an administrator can enter **Edit**, by choosing **Edit** in the header, tapping a light, dragging a point or a light's bar, using arrow keys on either, adding or removing a point, applying a starting shape or starting **Show me how**. Room brightness, Watch, hover and the group switcher stay in View. A recovered draft opens in Edit.
- One exit slot in the header holds **Edit** in View, **Done** in a clean Edit, and **Cancel** and **Save** once something changed. After a confirmed save it shows **Saved** briefly, clears the light selection and returns to View. A failed, stale or conflicting save stays in Edit with the draft and Undo intact. **Done** keeps Watch running; Save and Cancel end it. Escape closes help or the menu, then clears the selection, then leaves a clean Edit; it never discards a changed draft. Viewers get an empty exit slot.
- A **⋮** menu, last in the header, holds **Show me how**, **Edit lights…**, **New group…** (administrators, sidebar panel only) and **Delete group…**. It replaces the **?** help button and the **Manage** menu above the light list. Delete group still confirms inline above the list.
- In Edit, the shape chips and Undo sit in one row under Room brightness, and guidance, save and Watch messages, and recovered drafts share one line below it that exists only while it has something to say. From 640px of panel header width Undo moves into the header; from 1100px the chips and Watch follow. The action row, its viewport pin and the line above the graph are gone, so nothing above the graph moves when you select a light or enter Edit. **All lights** is now the first row of the light list in Edit rather than a chip above the graph.
- **Watch room react** sits at the end of the line under Room brightness, or in the header of a sidebar panel at least 1100px wide, and the watching status (a dot and "Your room follows", or "Watching unsaved changes · Save keeps the shapes.") shares that line. On narrow cards the one-time note is a snackbar under Room brightness that closes after 6 seconds.
- The sidebar panel header shows the curve mark and the group name as the headline, with a switcher that lists every group. It replaces the wordmark text, the **Group** select and the **New group** button; **New group…** moved into the **⋮** menu. A `?config_entry=` link (device-page **Visit**, **Configure**) now only picks which group opens first and no longer filters the list or hides **New group…**; switching groups writes `config_entry` back to the URL. Below 560px the header takes two rows.
- The per-light eye button and the hidden-light state are removed, so every light draws and **Watch room react** includes every light in the group. Hiding was never saved, so saved shapes are unchanged. The group-brightness line under Room counts every light.
- New surfaces make state readable without colour: the graph sits in a lightly shaded well with a 1px frame, the header takes a shaded bed with a blue rule in Edit, and the graph well and frame warm while Watch is on. Section labels use sentence case at 12px instead of uppercase tracked text.
- The one-time **Watch room react** note shows its text without the bold title line. Unselected curves draw at 35% opacity instead of 20%, so they read more clearly beside the selected one.
- In **Show me how**, the added point now lands above or below the line instead of on it, so the curve visibly bends when the point appears. With the keyboard the point still lands on the line, as Enter does.
- The editor no longer repeats light counts: the line over the graph ("6 lights, 4 brightness shapes") and the list header ("6 lights showing") are gone.
- A last point at 100% room brightness stays there: drag it up or down to set the light at full room brightness. It can no longer slide left or be removed. A last point below 100 keeps its reach, and a drag that reaches 100 can still take it back until it is released.
- Turning **Watch room react** off, Save, Cancel, switching groups or leaving the editor attempts one command per changed light back to its brightness from before Watch, silently and best-effort. There is no restoration review dialog. Connection, user, permission or runtime-barrier loss prevents further commands; refresh, tab close and browser loss can leave Watch brightness. A command's lock lasts at most 10 seconds; timeout does not cancel an issued command. Same-page editors coordinate overlapping lights, but restoration may overwrite changes from other tabs, automations or physical controls.

- **Watch room react** is a switch that stays on while your room follows the editor. While it is on, each lit light in the list carries a warm halo that grows with its brightness, the lights wake one after another, and after each finished change only the lights whose brightness moved flicker once. A one-time note explains that Save, Cancel or turning Watch off tries to put your lights back. Disable the motion with `joy: { watch: false }`; reduced motion turns the wake and flicker off and keeps the halos.

- **Room brightness** is the light edge on the graph instead of a separate bar. Drag the edge line or its grip under the x-axis; everything to its right dims by 80% while the axes stay visible, and the edge turns warm while Watch room react is on. The grip keeps keyboard input, a 48px touch target and vertical touch scrolling, shows its value beside it (Off at zero), and aligns with the plot at every width.

- Points keep 3% clear of their neighbours when dragged or moved with the arrow keys, without moving the 1% low-end anchor of a starting shape. While a point is hovered, focused or dragged, the graph outside its reach dims and a bar in the theme's primary color marks the reach on the x-axis. Point tooltips read `room% → light%`, a pill on the y-axis shows the light brightness while dragging, and the last point you touched keeps a faint ring.

- **Show me how** now chooses a starting shape, moves one existing point, sweeps Room brightness, then adds and removes a point. Outcome captions accompany each gesture, including Room brightness, with continuous motion in the existing graph presentation. Each step uses the graph you edit; the tutorial restores your shapes, selection and Room value without saving or commanding lights. Reduced motion shows held steps.
- Opening **Brightness tips** nudges the Room grip once and pulses its ring, so it reads as draggable. It never plays on its own, changes no brightness and sends no light command. Disable it with `joy: { grip_hint: false }`; reduced motion keeps it still.

- A line under Room brightness counts the lights that are on at that position, such as "18 of 20 lights on", and reads "Your room follows · …" while Watch room react is on. With unsaved changes, the watching status and the note about what Save keeps share one line.

- The light list moves under the graph at every width and flows into up to six columns, each at least 320px wide, so long names keep their room.
- On wide screens the graph grows with the card instead of stopping at about 750px, up to three times as wide as it is tall. Its height stays capped at 520px, labels keep their size, and the Room grip stays close under the x labels instead of 30px further down.

- Late starter stays off through 40% room brightness, then rises progressively; Dim accent holds near 30% from halfway. Existing saved shapes stay unchanged unless a starting shape is applied again.

- New saved-shape reviews reopen when needed and clear choices from the previous review.

- Shorter canvas help keeps the graph in place on phones with wider Home Assistant fonts.

- Keep unsaved shapes and Undo history through editor replacement during same-page navigation. Returning editors offer explicit Recover draft or Discard draft, and changed saved shapes use the existing review. Drafts stay in document memory; full refresh, tab close and browser loss are outside recovery.

- Saving a shape now checks the complete saved group so another editor's changes cannot be overwritten silently. Conflicts keep the draft and Undo history for explicit review; accepted recovery starts Undo from the latest saved shapes, without saving automatically. Only edited lights' shapes are written, preserving untouched saved records.

- Home Assistant toolbar controls stay reachable while embedded cards scroll beneath them. The card header stacks below fixed Home Assistant chrome, so the open **⋮** menu stays under it, including translated, scaled and filtered dashboard layouts.

- The graph grows to up to 520px tall while its labels and visible handles keep their desktop size. Handle hit areas and hover/drag growth remain unchanged. Grid lines are quieter, and unselected curves draw with a finer line than the selected one.
- Light rows show the name and brightness above a slim rail that takes the light's graph color on hover and while selected; the selected row has a light tint. Hovering a light picks out its shape on the graph without changing the selection, Undo history or the lights.
- Room brightness reads **Off** at zero.
- Graph axes stay visible across the full Room brightness range in light and dark themes.
- New lights and the Equal starting shape include a draggable midpoint at 50% brightness, keeping the low-end anchor and existing saved shapes.
- Clicking or dragging a hovered light keeps the other rows muted until the pointer leaves.
- Hovering a light in the list fills the area under its curve, as selecting it does. The selected light keeps a faint fill while another light is hovered.
- Hovering a shape chip moves its dashed preview from the shape shown before it. The dashes drift gently while the preview is active, respecting reduced motion.
- A dragged point that comes close to the diagonal, 0% or 100% snaps onto that line, with a 15% wider capture range. Snapping follows `joy.diagonal` and stays on with reduced motion.
- Added lights start drawing in 200ms after the graph is in view. Removed lights fade out instead of vanishing.
- Light lists scroll after eight lights, and every group size uses the same row height.
- The sidebar panel header shows the Lightener Studio logo mark. On phones the header takes two rows (the mark and the editor's controls, then the group name); the editor stacks the graph, Room brightness, the chips and Undo row and the lights.

### Fixed

- Keyboard focus stays with the editor after Edit, Done, Save and Cancel, without pulling focus back after you move elsewhere.
- Watch stops sending queued brightness changes when Home Assistant rejects a command as unauthorized. Delayed restoration checks the original group's runtime state after you switch groups.
- When Home Assistant rejects any Watch command, that light gets no further Watch brightness until Watch ends; ending Watch still sends its one command back unless the rejection was unauthorized (`preview-controller.test.ts`: "a rejection drops queued brightness; only authorization ends Watch").
- A point gesture that changes nothing, such as removing an end point, no longer switches View to Edit (`lightener-curve-card.modes.test.ts`: "a rejected or no-op point gesture stays in View").
- The editor no longer opens View with a selected light: only first-run guidance restores a stored selection on load, and adding lights with **Edit lights…** enters Edit with the first added light selected (`lightener-curve-card.test.ts`: "initial hydration respects stored selection", "selects the first newly added light from a confirmed batch response").
- Percentage-based graph height limits no longer flatten the graph by being read as pixel values.
- All lights keeps one accessible name; its pressed state alone tells screen readers whether it is active.

- Turning Watch room react on and quickly off no longer leaves it blocked. On/off-only lights and lights whose new state reached the editor after Home Assistant's reply were wrongly counted as changed elsewhere (`preview-controller.test.ts`: "quick on→off with HA state arriving after the reply does not block Watch", "an on/off-only light is switched back without blocking Watch").
- Show me how does less work per frame: held beats no longer redraw the editor. Phase and caption changes still render; a viewport resize still updates control alignment (`first-use-invitation.test.ts`: "hands the card only frames that change the picture").
- Failed group updates no longer restore removed or replaced groups, or make a consumed setup link usable again. Rollback restores the saved light membership and shapes while preserving current setup metadata.

### Upgrade

- Refresh cached editors after updating the backend before saving. Older editors are refused with `precondition_required`; there is no unguarded fallback or automatic refresh, and unsaved work in an older editor is not guaranteed to survive refreshing. Updated editors require a backend that supports guarded saves.

## [2.18.0-beta.3] - 2026-10-23

Adjust each light from its brightness bar, with compact controls that leave more
room for the graph. Joy moments now play by default, and Early and Late starting
shapes bring a light up sooner or keep it off until later.

### Changed

- Wide editors bring group selection, Watch room react and save actions into a compact top toolbar, leaving more room for the graph and lights. Save feedback stays beside Save; narrow editors keep their bottom controls.
- Full light bars show the light's name and brightness. Tap a bar to focus its curve, or drag horizontally to edit that light at the current room position. Each drag creates one Undo step. Selection stays on the marker and visibility on the eye.
- Room brightness aligns with the graph on wide cards and stays reachable in a compact bottom dock on narrow cards. Each layout shows its label once; moving the Room bar explores existing shapes without editing them.
- Joy moments are enabled by default, including in the sidebar editor. Existing per-moment opt-outs and reduced-motion preferences remain respected.
- New viewing sessions start at 100% room brightness; a saved session keeps its chosen level. The slider follows input immediately, and a chosen shape's quiet target remains visible until the curve reaches it.
- Early starter brings one light up sooner, replacing Night mode in the four starting shapes. Two extra points keep its response close to the drawn shape. Existing Night shapes and older clients remain supported.
- Late starter keeps its light off through 60% room brightness, then rises progressively. Existing saved shapes stay unchanged unless a starting shape is applied again.

### Fixed

- Arrow-key adjustments while a graph point is held stay in that drag's Undo step, whichever point they move. Adding or removing a point, or choosing a starting shape, ends the drag before it can move a different point, and Enter keeps focus on the original point.
- Light bars can set a positive target below 1% to Off with a drag or keyboard input, with one Undo step.
- Preview and save-failure labels wrap within their toolbar slots when the inherited font needs more space.
- Touch long-press removal tolerates small finger movements before a drag begins.
- Restored Room brightness uses one rounded position for the graph, light bars, edits and live preview.
- Small pointer movements during a graph tap no longer move a control point.
- Editing stays available after releasing a long press that cannot remove a point.
- Light rows say **Off** for a zero target and **<1%** for positive targets that round below 1%, so a dim light is not labeled off.
- Group loading and setup errors use the full Lightener Studio name, including all four setup languages.
- Setup completion guidance and the first-group guide fit the optional device details offered by each supported Home Assistant version.

[@florianhorner](https://github.com/florianhorner) provided feedback on preset visibility, the initial viewing brightness, and light-row selection and wording.

## [2.18.0-beta.2] - 2026-10-20

The first-group guide now takes you from the HACS download through Home
Assistant's setup to a first saved curve, and Visit and Configure in Home
Assistant open that group in the editor. Light rows keep their full names,
editor shortcuts work inside Home Assistant panels, curves fade cleanly at
the plot edges, and phone cards use tighter spacing.

### Changed

- The first-group guide now covers HACS download, native Home Assistant setup, and saving a Dim shape to soften an overpowering lamp. Watching the real lights is optional; saving keeps the shape and ends any temporary preview.
- The editor uses **Save** consistently, including during live preview, and explains that earlier light levels return when preview ends.
- First-curve tips now suggest a practical Dim shape, continue through saving, and can be reopened from the editor's help button. Moving a point and watching the room are optional.
- Setup instructions explain group dimming in plain language across the four existing languages. Editor hints clarify saving and restoring the lights, and setup-link errors describe what went wrong without internal terminology.
- Finish Home Assistant's setup, including optional device-name and area changes, before editing. **Visit** on the group's device page and **Configure** on the Lightener Studio integration page open that exact group in the editor; the success dialog no longer has a competing editor link.

### Fixed

- A slowly starting group keeps its editor destination through Retry, page reload and returning to the editor. Retry also reopens setup links after connection failures. If a group is unavailable, the recovery link works for both admin and non-admin users.
- Light rows keep their full Home Assistant names across groups. As in beta 1, their entity IDs appear on hover, keyboard focus, or selection and fade when the row is inactive. Duplicate names retain distinct keyboard and screen-reader controls.
- Brightness tips fit the graph column and keep the plot in place when opened, updated, or dismissed.
- Opening brightness tips keeps Cancel's existing selection behavior. Refreshing curves preserves the chosen light, including when opened from a setup link.
- The graph's summary and selection hint use the full header width when no light is selected, instead of being cut off beside the empty Shapes area.
- The New group button keeps its plus icon and even spacing on narrow phones. It stays hidden for non-admin users and when opening a specific group from Home Assistant settings.
- Save, Undo and Escape shortcuts work when the editor is nested inside Home Assistant panels.
- Curves beyond the room brightness slider now fade cleanly at the plot edges.
- Phone cards use tighter spacing and align the graph with the brightness slider. The sidebar keeps setup guidance visible when needed and hides repeated instructions once a group is ready.

[@florianhorner](https://github.com/florianhorner) reported these card rendering and spacing issues.

### For contributors

- Coaching phases, first-run animation and listener cleanup now live in a dedicated controller. The card stylesheet is separate, and the footer no longer receives unused preview state. Editor behavior is preserved.

## [2.18.0-beta.1] - 2026-10-17

Keyboard editing keeps focus on the point you select, and Save, Undo and Cancel
stay reachable in short editors. The sidebar picker leads with friendly names
and distinguishes groups whose labels would otherwise match.

### Added

- An interactive [Joy moments page](https://florianhorner.github.io/lightener-studio/joy.html) explains the four optional animations with slow-motion studies and an editable demo.

### Fixed

- The sidebar group picker and unsaved-switch message show friendly names. Entity IDs distinguish groups with the same name; unnamed groups use their IDs. Labels also stay distinct when a name matches another group's name and ID.
- Save, Undo and Cancel stay on screen after choosing a shape in a short sidebar viewport. The editor now brings partly hidden footers back into view.
- **Keyboard focus stays on the point you select.** Selecting a light through its graph points no longer drops focus, so you can keep editing with the arrow keys and move between points with Tab.

### For contributors

- Local browser runs rebuild the frontend and verify their server; the mutation harness checks that the selected regression fails after a deliberate code change.
- Frontend builds now check that both shipped card bundles retain Home Assistant card-picker registration.
- Backend color-mode annotations match Home Assistant's `ColorMode` types, so mypy checks pass with Home Assistant installed.

[@florianhorner](https://github.com/florianhorner) tracked these follow-ups in [#227](https://github.com/florianhorner/lightener-studio/issues/227), [#200](https://github.com/florianhorner/lightener-studio/issues/200) and [#205](https://github.com/florianhorner/lightener-studio/issues/205).

## [2.18.0-beta.0] - 2026-10-15

Four optional motion effects for the curve card, all off by default, and
fixes for lights that switched off while you watched the room, control
points that did not grow on most lights, touch and pen double-taps, cleared
card settings, and curve saves that overlap a change to the group's lights.

### Added

- **Optional motion: a released point settles.** With `joy: { settle: true }` in a card's YAML, a point you drag and release overshoots by about two pixels in the direction its brightness changed, then comes to rest within a quarter of a second. Off by default, and off whenever your system asks for reduced motion.
- **Optional motion: the diagonal catches your drag.** With `joy: { diagonal: true }`, the graph shows a faint diagonal guide. When a point you drag lands on the diagonal, the 0% line or the 100% line, that line flashes once, and phones and tablets that can vibrate give a short tap. Off by default. With reduced motion the guide and the tap stay, and nothing flashes.
- **Optional motion: a new shape ripples in.** With `joy: { ripple: true }`, choosing a shape redraws the light's curve into it point by point, from left to right, in under half a second. The new shape applies and can be undone at once, and the lights follow it while "Watch room react" is on, exactly as before; only the drawing moves. Choosing another shape for the same light, Undo or Cancel during the ripple continues from the curve on screen. Off by default, and off with reduced motion.
- **Optional motion: added lights draw into the graph.** With `joy: { draw_in: true }`, lights added through Edit lights wait until the graph is visible, then reveal the undimmed part of their curves over half a second. The portion past the scrubber stays dim. The selected light's points in the revealed span pop into view, and a hovered or focused shape resumes its preview afterward. The added lights are ready to edit at once; a press or key press anywhere in the card ends a running animation. Off by default, and off with reduced motion.

### Fixed

- **Saving curves and changing a group's lights no longer collide.** When one session saves curves while another changes which lights belong to the same group, the second request now waits for the first instead of running alongside it. A light change that fails and rolls back no longer undoes a curve save made while it ran.
- **Touch and pen double-taps reach the graph again.** The transparent target for adding a point now renders as an SVG rectangle with a usable hit box.
- **Clearing the entity or the title in the card editor now removes the field from the card configuration.** The cleared key used to stay in the configuration the editor hands to Home Assistant, as an entry with no value.
- **Watching the room no longer switches a light off that the saved shape leaves on.** While you scrub or drag, the card rounded a sampled brightness to a whole percent before converting it to the scale lights use, which put the point it called off at 0.5% instead of 0.196%. A light sampling between the two went off in the room, while the saved shape held it at the lowest step above off. Legend rows round to whole percent in their own right and still read `0%` there.
- **Control points on every light now grow when you reach for them.** Only the first light in a group uses a round marker, and only that marker grew on hover, focus and drag. The square, diamond, triangle and bar markers the other lights use never changed size, so on those curves the glow was the only thing that answered.

## [2.17.3] - 2026-08-25

A reliability release for the edit-lights flow and membership writes. Groups
carried over from older setups can be edited again, disabled entities are
blocked on add, and the picker recovers cleanly from slow or failed loads
without losing focus or masking a failed curve save.

### Changed

- **The minimum Home Assistant version is now correctly declared as 2024.8.0.** Lightener Studio's setup flow uses Home Assistant's form-section API, so HACS no longer offers the integration to older versions where setup cannot load.

### Added

- **Edit lights can now focus the list without hiding problems.** The picker keeps current members in a stable dialog-open group, adds `Current group only`, and puts hidden or disabled non-members behind an explicit disclosure. Hidden, disabled, missing, and unavailable states stay distinct, filters never change pending membership, and the dialog preserves work across retryable failures.

### Fixed

- **A group carried over from an older setup can be edited again.** If a group's saved members already include another Lightener group or a non-light entity, changing its lights no longer fails. Members it already holds are kept as they are, and only newly added lights are checked.
- **A disabled entity cannot be added through a stale or older client.** Candidate metadata is versioned and skew-safe, while the backend rechecks new members inside the membership lock and returns an actionable `disabled_entity` error without mutating the group. Existing disabled members remain retainable and removable.
- **Edit lights now recovers without losing focus or showing contradictory status.** Failed candidate loads wait for an explicit retry, disappearing or disabled-only results restore focus inside the dialog, and exceptional counts follow the active discovery view. Updating the lights in a group replaces an earlier "saved" message, but a shape save that failed stays on screen with its retry, so a light change can no longer make a failed save look like it worked.

## [2.17.2] - 2026-07-18

### Fixed

- **The editor no longer traps you when Home Assistant's sidebar is hidden.** On narrow screens or with the sidebar set to always hidden, Lightener Studio now provides Home Assistant's native menu control; kiosk mode remains unchanged.

## [2.17.1] - 2026-07-13

A polish release for the visual editor. You can now shape curves by touch on
phones and tablets, group setup and light-membership editing are smoother, and
deleting a group from the card works again. Frontend-only updates no longer need
a Home Assistant restart.

All changes since 2.17.0, consolidated from the 2.17.1-dev releases below.

### Added

- **Double-tap the graph on phones and tablets to add a point.** Desktop already supported adding a point with a double-click; touch and pen input now get the same gesture, tracked with a movement threshold and double-tap window so a single tap-tap creates one point without triggering a duplicate from the browser's synthetic `dblclick`.
- **New groups now move from Home Assistant setup into the exact Studio canvas they created.** Setup is two focused screens (group details, then native multi-light selection); the first group opens with its first light selected, a one-pass shimmer through three shaping ideas, and two short prompts that disappear as soon as the user starts shaping.
- **Light membership is now edited as one deliberate batch.** "Edit lights" opens a searchable, area-filterable dialog with an explicit "Update lights"/Cancel commit. Existing shapes are retained byte-for-byte, concurrent edits are rejected instead of overwritten, and failed reloads restore the previous saved membership.

### Fixed

- **Deleting a group from the card works again.** After the integration's domain was renamed, the card's delete check still looked for the old platform name and refused every real group with "Entity is not a Lightener group — cannot delete from this card." The card now recognizes the current platform, so "Delete this group" works.
- **Selecting or deselecting a light no longer nudges the graph.** The shape-chip row now reserves its height whether or not a light is selected, so the graph stays put instead of shifting a few pixels each time.
- **The editor uses widescreen space without breaking graph alignment.** The graph and scrubber share one capped width while the light list gets the remaining room for long names, and the save bar stays on the card rail — Save, Undo, and Cancel span the editor as a Home Assistant-style action bar instead of jumping into a viewport-fixed strip when a selected light's shape chips scroll into view.
- **Some non-English languages had blank or missing setup and repair text.** Localized setup descriptions that were previously blank are now filled in, and missing localized abort/repair strings have been added, bringing non-English locales back in line with English.

### Changed

- **Clearer new-group setup copy.** The setup dialog is titled "Set up Lightener Studio," and its screens use shorter, plainer descriptions. The brightness slider under the graph is now labeled "Room brightness."
- **Frontend-only updates no longer require a Home Assistant restart.** The editor panel and curve card are now served from stable URLs instead of per-release version-stamped paths (which only registered on restart, so a frontend update returned a 404 until Home Assistant was restarted). Update in HACS, then refresh the browser; a second refresh may be needed while Home Assistant's frontend swaps in the new bundle. Installs and any backend change still require a restart, and HACS still shows its restart prompt because Lightener Studio is a HACS integration.
- **Shape starters sit in the graph header as compact sparkline chips.** Once you pick a light, the four shape starters (`Equal`, `Dim`, `Late`, `Night`) appear as compact chips in the graph header instead of crowding the light list. Hovering or focusing a chip previews it on the graph and changes the header to `Trying …`; clicking applies it and brings back Save, Undo, and Cancel.

## [2.17.1-dev.3] - 2026-07-11

### Added

- **Double-tap the graph on phones and tablets to add a point.** Desktop already supported adding a point with a double-click; touch and pen input now get the same gesture, tracked with a movement threshold and double-tap window so a single tap-tap creates one point without triggering a duplicate from the browser's synthetic `dblclick`.

### Fixed

- **The editor save bar stays aligned in widescreen sidebar layouts.** When a selected light made the shape chips visible and the page scrolled, Save, Undo, and Cancel could jump into a viewport-fixed strip instead of staying on the card rail. The selected-light shape chips now stay inside the graph header, and the save bar keeps the same width as the editor.
- **Some non-English languages had blank or missing setup and repair text.** Localized setup descriptions that were previously blank are now filled in, and missing localized abort/repair strings have been added, bringing non-English locales back in line with English.

### Changed

- **Frontend-only updates no longer require a Home Assistant restart.** The editor panel and curve card are now served from stable URLs instead of per-release version-stamped paths (which only registered on restart, so a frontend update returned a 404 until Home Assistant was restarted). Update in HACS, then refresh the browser; a second refresh may be needed while Home Assistant's frontend swaps in the new bundle. Installs and any backend change still require a restart, and HACS still shows its restart prompt because Lightener Studio is a HACS integration.

## [2.17.1-dev.1] - 2026-07-05

### Fixed

- **The editor uses widescreen space without breaking graph alignment.** The graph and scrubber still share one capped width, while the light list gets the remaining room for long names and Save, Undo, and Cancel span the editor as a Home Assistant-style action bar.
- **Shape choices no longer crowd the light list.** Once you pick a light, the four shape starters sit in the graph header as compact sparkline chips (`Equal`, `Dim`, `Late`, `Night`). Hovering or focusing a chip still previews it on the graph and changes the header to `Trying …`; clicking applies it and brings back Save, Undo, and Cancel.

## [2.17.0] - 2026-07-02

All changes since 2.16.1, consolidated from the 2.17.0-dev releases below.

### Changed

- **BREAKING: the integration domain is now `lightener_studio` (was `lightener`).** Your lights, groups, saved shapes, and dashboards survive the move; one script does the migration. The old domain belongs to the upstream Lightener project, which blocked a HACS default-store submission. Home Assistant keys everything by domain and loads its registries before any integration code runs, so the migration runs as a script while Home Assistant is stopped:

  ```
  scripts/migrate-to-lightener-studio            # read-only plan (changes nothing)
  scripts/migrate-to-lightener-studio --apply    # remove old dir + deploy + migrate, with backup
  ```

  The script removes the old `custom_components/lightener/` directory, deploys `lightener_studio`, and re-keys `.storage`. Every `entity_id`, `unique_id`, config-entry id, and saved shape survives. It takes a timestamped backup first and can be re-run safely. The card type (`custom:lightener-curve-card`) and the editor route (`/lightener-editor`) are unchanged. Full guide in `docs/TROUBLESHOOTING.md`.
- **The graph is what you see; the machinery stays out of the way.** Populated graphs no longer show instruction overlays or editing labels, and the starting-shape picker stays in the side rail instead of pushing the graph down. Buttons name what happens in the room: "Watch room react" replaces "Preview".
- **Shapes apply to the light you picked, not the whole room.** Shape buttons appear once a light is selected. Hovering a shape sketches it on the graph without changing anything: no edit, no undo entry, nothing sent to your lights. Clicking it is the first real edit.
- **The editor says so when lights move together.** When several lights share one shape, it states it plainly ("20 lights match the group brightness") and offers picking one light to give it its own response.
- **The card lays out the same in a dashboard and the sidebar.** Two columns, with Save, Undo, and Cancel always in reach. The light list scrolls inside its own surface at every group size.
- **The light list works by keyboard and screen reader.** Each row is a button, shows when it is selected, and responds across its whole height. "Remove" is now "Remove a light" and stays neutral until used; red appears only on the per-light confirmation.
- **While a room's shapes load, the card previews the graph.** Layered shape outlines with pulsing points replace the flat loading bar. Honors `prefers-reduced-motion`.

### Added

- **Every light's points on the graph match its legend symbol.** Circle, square, diamond, triangle, or bar, so you can tell lights apart without color.
- **A leftover `custom_components/lightener/` folder now raises a Repair issue.** HACS caches the domain it first saw for a repository and keeps extracting updates into the old folder ([hacs/integration#931](https://github.com/hacs/integration/issues/931)), which can leave two copies of the integration on disk. The integration checks at startup and raises a Repair issue (Settings > System > Repairs) with the fix steps: critical when both folders claim the domain, a warning for a dormant leftover. Folders it cannot attribute to this project, such as upstream Lightener installed alongside, are never flagged.

### Fixed

- **First-run setup returns you to the editor.** The sidebar tells a failed group load apart from a home with no groups yet, offers a retry, and picks up groups that appear after it loaded.
- **"Loading groups" can no longer get stuck.** A slow load times out into the retry screen, and the group dropdown reopens after you select a group.
- **The hide toggle in the light list is visible again.**
- **The brightness slider sits exactly under the graph.** One position drives the slider, the line on the graph, and the per-light badges.
- **Tooltips on graph points no longer flicker as the cursor approaches.**
- **Hovering a shape no longer nudges the graph.**
- **Selecting a light by keyboard no longer cancels itself.**
- **Undo also returns your real lights to the earlier brightness while Watch room react is on.**

### For contributors

- CI reusable workflows are pinned by SHA against supply-chain injection.
- New user-facing card copy lives in `js/src/utils/strings.ts` behind a vocabulary guard (`scripts/lint-vocabulary`, CI and pre-commit) that enforces the "Lead with the light" principle from `DESIGN.md`.
- The demo-GIF freshness gate hard-blocks only the stable cut. Prereleases run it advisory.

## [2.17.0-dev.4] - 2026-07-02

### Fixed

- **A stray pre-rename `custom_components/lightener/` folder is now surfaced as a Repair issue.** HACS caches the integration domain it first derived for a repository and keeps extracting `zip_release` updates into that folder ([hacs/integration#931](https://github.com/hacs/integration/issues/931)), so installs added before the `lightener` → `lightener_studio` rename can fail updates with `No manifest.json file found 'custom_components/lightener/manifest.json'` and end up with two integration folders that both claim the `lightener_studio` domain — Home Assistant then loads one of them unpredictably. The integration now checks for the stray folder at startup and raises a Repair issue (Settings → System → Repairs) with the cleanup steps: critical when both folders claim the domain, a warning for a dormant pre-rename leftover. The check only flags folders attributable to this project — an unrelated integration legitimately installed at `custom_components/lightener` (such as upstream Lightener) is never flagged, and the collision issue is only raised when both folders exist. The full diagnosis and fix sequence is documented in `docs/TROUBLESHOOTING.md`.

## [2.17.0-dev.3] - 2026-07-02

### Fixed

- **The hide toggle in the light list is visible again.** The eye icon's shapes came from a nested `html` template inside the `<svg>`, which Lit parses in the HTML namespace — the elements existed in the DOM but never painted, which is why the earlier opacity bumps never helped. The shapes now render through Lit's `svg` template, the icon gets an explicit color instead of inherit-at-partial-opacity, and a resting chip makes it read as a control without needing hover (touch has none). An SVG-namespace regression test guards it.
- **Curve-point tooltips no longer flicker when the cursor approaches from above.** The tooltip sits above its point and intercepted the pointer, toggling hover state every frame; it now ignores pointer events.
- **Hovering a shape no longer pushes the graph around.** The summary band above the graph reserves its height in every state, and the shape-trial state can no longer unlock text wrapping that grew the band on each hover.
- **Save/Undo/Cancel stay reachable in long light lists — in the Lovelace card too.** The responsive layout (two-column workspace, sticky footer) was scoped to the sidebar panel (`embedded: true`) and keyed on viewport width, so a plain Lovelace card rendered one unstyled stack with the footer below the entire light list. Layout is now driven by container queries on the card's own width and applies identically in both contexts; on wide cards the footer sits under the graph column (sticky), and the light list scrolls inside its own surface at every group size, not only at 20+ lights.
- **The brightness slider lines up with the graph and always shows on it.** In wide panels the drawn graph letterboxed inside a full-width SVG while the slider kept stretching, so slider positions stopped corresponding to graph positions — the graph+scrubber stack is now width-capped and centered as one unit. The thumb also displayed 50% while the graph received no position and drew nothing; one effective position now drives the thumb, the graph indicator, and the per-light badges.
- **Sidebar panel: no more stuck "Loading groups", and the group dropdown reopens after selecting.** The group load gets a 10-second timeout into the existing error-and-retry UI, and one derived view state drives both the status line and the content box, so a populated selector can no longer sit above a "Loading groups" box. The dropdown's options are rebuilt only when the list actually changed and never during the change event — rebuilding a focused native `<select>` is what left it inert until you clicked elsewhere. The loading/empty/error boxes now match the group selector's box style.
- **Light rows are tappable across their whole visible height.** The row's select button stretches the full row, removing the dead zones above and below the text.

### Changed

- **"Remove" is now "Remove a light", neutral until used.** The toggle names what it removes, shares one row with "Add a light", and loses the red resting tint — red is reserved for the actual per-light confirmation, so the toggle no longer looks pre-armed or like a wrapped-button layout bug.
- **Shapes copy is shorter.** "Pick a starting shape, then fine-tune it on the graph." replaces the two-sentence explanation, the hover hint drops its reassurance tail, and the four preset descriptions are tightened. Preset names and descriptions moved into the guarded copy home (`js/src/utils/strings.ts`).

## [2.17.0-dev.2] - 2026-07-01

### Changed

- **BREAKING: the integration domain is renamed `lightener` → `lightener_studio`.** This frees the integration from the upstream-owned `lightener` domain so it can be submitted to the HACS default store. Home Assistant keys config entries and entities by domain, and it loads its registries before any integration code runs, so this cannot migrate automatically in-process — but it is one command. With Home Assistant **stopped**, run:

  ```
  scripts/migrate-to-lightener-studio            # read-only plan (changes nothing)
  scripts/migrate-to-lightener-studio --apply    # remove old dir + deploy + migrate, with backup
  ```

  It removes the colliding old `custom_components/lightener/` directory, deploys `lightener_studio`, and re-keys `.storage` (config entries, entity + device registries) so every `entity_id`, `unique_id`, config-entry id, and stored curve survives. A timestamped backup is taken automatically and it is idempotent. The Lovelace card type (`custom:lightener-curve-card`) and editor route (`/lightener-editor`) are unchanged, so existing dashboards keep working. The underlying storage migrator (`scripts/migrate_domain.py`) can also be run directly; continuity and the migrator's safety behavior are covered by `tests/components/lightener_studio/test_domain_migration.py`.
- **Shapes now target the selected light instead of the whole room.** The card keeps a compact Shapes slot in the side rail and shows shape buttons only after a light is selected. Hovering or focusing a shape draws a graph-only shimmer for that light without dirtying the card, changing the save payload, touching undo history, persisting selection, or sending live commands. Clicking a shape is the first real edit, and browser/scenecast coverage now guards the selected-light flow plus the reduced-motion preview marker.
- **The curve card's loading state now previews the graph instead of a flat shimmer.** While a room's brightness shapes load, the card shows a framed graph area with layered curve silhouettes (primary, warm, cool) and pulsing data points, rather than a single shimmer bar. It honors `prefers-reduced-motion` (animations off) and stays decorative (`aria-hidden`) behind the existing `role="status"` live region. The loading caption ("Loading brightness shapes…") moved into `js/src/utils/strings.ts`.

### Fixed

- **First-run onboarding now recovers cleanly after native setup.** The sidebar panel distinguishes a failed Lightener group load from a real no-groups state, offers a retry, refreshes an initially empty list after Home Assistant state changes, and uses HA's working `?brand=lightener_studio` add-integration route so the native setup path returns to the editor reliably.

## [2.17.0-dev.1] - 2026-06-27

### Security

- **CI reusable-workflow pins hardened against supply-chain injection.** The `commit-lint` workflow now pins `engineering-standards` at SHA `502b48e` (the commit that eliminated PR-title shell injection from the reusable). The `verify-claims` workflow now pins `gh-workflows` at SHA `ea347539` instead of the mutable `@v1.1` tag.

### Changed

- **Secondary editor surfaces now stay in the side rail.** Opening the starting-shape picker no longer inserts a full-width panel above the graph; it stays with the light list so the graph remains the primary editing surface. The light list now reports dense-room state such as "20 lights showing" and keeps raw light IDs as secondary context unless a row is focused, selected, hovered, or being managed.
- **The live-preview button now names what it does: "Watch room react".** The scrubber's preview control read "Preview" / "Preview on · Restore" and its status read "Preview is holding the lights here"; it now reads "Watch room react", "Watching · Put it back", and "Your room is showing this now · Save to keep it". The save button in live preview is sentence case ("Save this room"). Same behavior, clearer words.
- **User-facing card copy gets a guarded home.** New card display strings live in `js/src/utils/strings.ts`, guarded by a new `scripts/lint-vocabulary` check (CI + pre-commit) that enforces the project's "Lead with the light" principle (documented in `DESIGN.md`): the full banned list on `strings.ts`, and the universal-filler subset on component source and the demo site. Pre-existing inline card strings are migrated into `strings.ts` incrementally. No change to the shipped editing, preview, save, or management flows.

## [2.17.0-dev.0] - 2026-06-26

### Added

- **Curve-graph control points are shape-coded to match the legend.** Each light's markers on the graph now use the same shape as its legend entry (circle, square, diamond, triangle, bar), so curves stay distinguishable without relying on color.

### Changed

- **The graph now explains overlapping lights with real state.** When multiple lights share the same brightness shape, the editor says so directly (for example, "20 lights match the group brightness") and invites choosing a light to make it respond differently. Selecting a light changes the context to that light instead of adding graph overlays.

- **Editor copy is plainer and more action-focused.** Sidebar, card editor, scrubber, and light-list labels now use shorter user-facing language such as "Brightness shapes", "Try brightness", "Lights", and "Add a light" while preserving the same editing, preview, save, and management flows.

- **The curve editor puts the graph first.** Populated graphs no longer show persistent instruction overlays or editing labels, the try-brightness scrubber uses shorter copy, and the light list uses lighter row styling while keeping shape-coded markers, keyboard editing, live preview, and management controls intact.

- **The light list is keyboard- and screen-reader-accessible.** Each row is now a button inside a proper list and exposes its selected state, and the row action buttons have larger tap targets on desktop. "Add a light" reads as the primary action and "Remove" as the destructive one. Empty-state graph hint text now renders on a backing band so it stays legible over the curves.

- **Dev: the demo-GIF freshness gate only hard-blocks the stable cut.** The release freshness gate is now advisory (`scripts/demo-freshness-check --warn-only`) on prereleases (`-dev.N`/`-beta.N`) and the 2.16 maintenance line, and a hard gate only on a stable feature release — the one release that publishes the GIF to the public demo. The gate condition now mirrors the gh-pages deploy step exactly, so iterative dev cuts are no longer blocked by a stale GIF; it is refreshed once before the stable cut. Dev-only — no change to the shipped integration or card.

### Fixed

- **Selecting a light by keyboard no longer cancels itself.** Pressing Enter or Space on a light row activated the native button and a duplicate key handler, toggling the selection on then off. The row now selects once.

- **Undo now updates the real lights while Live Preview is on.** With Live Preview active, undoing a curve edit animated the on-screen curve back to its previous state but left the physical lights at the brightness from before the undo. Undo now sends a forced preview refresh once the restore animation lands, so each bulb returns to the brightness for the restored curve at the current scrubber position. This matches how applying a preset already behaved.

## [2.16.1] - 2026-06-22

### Added

- **Live preview in the card picker.** Picking the Lightener Studio card from Home Assistant's **Community** card selector now renders a live preview of the curve editor instead of a blank tile, so you can see the card before adding it.
- **Drag a point to preview one light.** While editing a curve, dragging a single light's point now live-previews just that light in real time, easing to the dragged brightness as you drag.

### Fixed

- **The card editor's entity dropdown now lists only Lightener groups.** Configuring a Lightener Studio card previously offered every light in the entity picker, so picking a normal light errored — the card can only target a Lightener group. The picker is now narrowed to Lightener groups. The in-card "Add light" picker for group members is unchanged; it still lists all lights, since members are ordinary lights.
- **Dragging the floor point previews the dimmed level.** Editing a curve's origin/floor point now previews the light at the dragged dim level instead of turning it off.

## [2.16.1-dev.1] - 2026-06-22

### Fixed

- **The card editor's entity dropdown now lists only Lightener groups.** Configuring a Lightener Studio card previously offered every light in the entity picker, so picking a normal light errored — the card can only target a Lightener group. The picker is now narrowed to Lightener groups. The in-card "Add light" picker for group members is unchanged; it still lists all lights, since members are ordinary lights.

### Changed

- **Dev: the release demo-GIF freshness gate no longer trips on editor-only changes.** `demo-meta.json` gains an optional `verified_through_sha`: an auditable maintainer ack that the committed GIF still matches the rendered card through a given commit, used as the gate's diff base in place of `source_sha`. This covers editor-only changes (the card and its config editor share `lightener-curve-card.ts`, and the editor's code rides in the same bundle), so they no longer force a redundant GIF re-capture — bump the field instead. A fresh `demo-refresh` capture clears it, resetting the base. The watched-path set is unchanged (the bundles stay watched — the gate diffs the committed tree and the capture renders the committed bundle). Dev-only — no change to the shipped integration or card.
- **Dev: the local Home Assistant test instance is now isolated and clean.** `config/configuration.yaml` no longer uses `default_config:` — that pulled in the discovery stack (zeroconf/ssdp/dhcp/usb/bluetooth), which scanned the local network and segfaulted on macOS CoreBluetooth at shutdown. It now loads an explicit minimal stack (`frontend`/`config`/`history`/`logbook`) that still gives the full UI and config flow with no discovery. `scripts/develop` gains a `--fresh` flag to wipe local HA state (`.storage`, recorder DB, logs) on demand while keeping `configuration.yaml`. A regression test guards the dev config against regrowing the discovery stack. Dev-only — no change to the shipped integration or card.

## [2.16.1-dev.0] - 2026-06-21

### Added

- **Live preview in the card picker.** Picking the Lightener Studio card from Home Assistant's **Community** card selector now renders a live preview of the curve editor instead of a blank tile, so you can see the card before adding it.
- **Drag a point to preview one light.** While editing a curve, dragging a single light's point now live-previews just that light in real time, easing to the dragged brightness as you drag.

### Fixed

- **Dragging the floor point previews the dimmed level.** Editing a curve's origin/floor point now previews the light at the dragged dim level instead of turning it off.

## [2.16.0] - 2026-06-20

### Added

- **Card picker integration (HA 2026.6+).** Lightener Studio now registers itself on `window.customCards` and suggests the curve card under the picker's **Community** section when you select a Lightener light — and only a Lightener light; ordinary lights are never suggested. The card script also loads automatically on every dashboard via Home Assistant's extra-module mechanism (`frontend.add_extra_js_url`), so a card added from the picker keeps working after a full page reload with no manually configured Lovelace resource — on storage-mode and YAML-mode dashboards alike. If you previously added the card resource by hand, remove it; the integration loads the card itself now.
- **Add a light without leaving the card.** The curve card has an inline **Add light** button that opens an entity picker plus a starting-curve preset chooser and adds the light to the group in place — the same experience in a dashboard and in the sidebar panel, with no navigation. An `<ha-area-picker>` room filter sits above the entity picker so you can narrow a large home down to the lights in one room before choosing. Removing lights (manage mode → trash) and deleting a group work as before.

### Changed

- **Building and managing a group now uses Home Assistant's native light picker.** Creating a group and adding lights to it open Home Assistant's own multi-entity selector — the same one the built-in Light Group helper uses — so you can search, multi-select, drag to reorder, and add several lights at once. "New group" opens the native add dialog (name, then room, then lights), and "Manage lights" opens its Configure dialog. The lights you add are written in a single atomic step, and curve editing is unchanged — it still lives in the Lightener Studio card alongside the inline **Add light** button.
- **Preview lights now fade instead of snapping.** When you scrub or edit a curve, member lights ease to their preview brightness over a short 0.25s transition — and ease back when the preview ends — matching how Home Assistant and Adaptive Lighting present smooth light changes. Preview-only: no backend, configuration, or runtime-behaviour change to the group itself.
- **Live demo overhauled.** The browser demo now lets you try the editor with 2, 3, or 20 lights and very long entity names, add and manage lights through a Home Assistant-style picker, and apply presets — with the light and dark preview cards staying in sync as you drag points, scrub brightness, preview, and undo. Touch targets and hints are tuned for phones, and a manual HACS install link sits next to the one-click "Add to my Home Assistant" button.
- **The card bundle now downloads once per upgrade.** The path-stamped card route is immutable for a given release and is served with cache headers, so the browser fetches the card bundle once after you upgrade instead of re-downloading it on every page load.

### Fixed

- **Save confirmation reflects what's actually on disk.** After a save, the card waits for Home Assistant to confirm the persisted curves before showing the "Saved" banner, and a slow re-fetch can no longer confirm a newer save over an older one. A stalled confirmation gives up after 8 seconds and surfaces a retryable error instead of leaving the controls frozen.
- **A double-loaded card is harmless.** If the card script ends up loaded twice (for example, a leftover manual Lovelace resource alongside the automatic loader), the second load no longer throws — its custom elements register defensively and the picker metadata always registers.

### For contributors

- **Custom elements register via a guarded `safeDefine`.** All of the card bundle's custom elements use a guarded define instead of bare `customElements.define`, so a double-load is safe and picker registration is never skipped.
- **`after_dependencies: ["frontend"]` added to the manifest.** Ensures the frontend integration is set up before Lightener registers its extra JS URL. No user-facing impact.
- **Save-confirmation logic extracted into a tested module.** The saved-banner gating, the post-save confirmation/timeout handling, and the save-generation fence on `<lightener-curve-card>` moved into `js/src/utils/save-confirm-guard.ts` with its own unit tests, continuing the curve-card god-file extraction (after `load-lifecycle`, `preview-controller`, `edit-operations`, and the `save-lifecycle` reducer). Behaviour is unchanged.
- **Native multi-light group building via the config flow.** Building a group and adding several lights at once go through Home Assistant's own Lightener config flow (name, then area, then a native multi-light selector), which writes the config entry and reloads in one atomic step. The inline **Add light** button uses the `lightener/add_light` command.
- **Adaptive Lighting contract pinned by test.** A regression test asserts the brightness-and-color behaviour Lightener presents to Adaptive Lighting, so future changes can't silently break that integration.
- **Deterministic hero-GIF pipeline.** The branded demo GIF is captured from choreography-as-code, and the release is freshness-gated so a stale GIF can't ship.

## [2.16.0-dev.4] - 2026-06-17

### Changed

- **Preview lights now fade instead of snapping.** When you scrub or edit a curve, member lights ease to their preview brightness over a short 0.25s transition — and ease back when the preview ends — matching how Home Assistant and Adaptive Lighting present smooth light changes. Preview-only: no backend, configuration, or runtime-behaviour change to the group itself.

## [2.16.0-dev.3] - 2026-06-14

### Fixed

- **"Manage lights" is no longer a dead end — adding lights happens in the card again.** Since 2.16.0-dev.0 the button navigated to Home Assistant's integration page: in a dashboard it did nothing, and from the sidebar panel it dumped you on the device list with no way to add a light to the group. The curve card now has an inline **Add light** button that opens an entity picker plus a starting-curve preset chooser and adds the light in place — the same experience in a dashboard and in the panel, with no navigation. Removing lights (manage mode → trash) and deleting a group are unchanged. Restores the `lightener/add_light` WebSocket command.

## [2.16.0-dev.2] - 2026-06-12

### Added

- **Card picker integration (HA 2026.6+).** Lightener Studio now registers itself on `window.customCards` and suggests the curve card under the picker's **Community** section when you select a Lightener light — and only a Lightener light; ordinary lights are never suggested. The card script also loads automatically on every dashboard via Home Assistant's extra-module mechanism (`frontend.add_extra_js_url`), so a card added from the picker keeps working after a full page reload with no manually configured Lovelace resource — on storage-mode and YAML-mode dashboards alike. If you had added the card resource by hand, remove it; the integration loads the card itself now.

### Changed

- **Custom elements register defensively.** All of the card bundle's custom elements now use a guarded `safeDefine` instead of bare `customElements.define`, so a double-load (for example a leftover manual resource alongside the automatic loader) is harmless and the picker metadata always registers.
- The path-stamped card route is now served with cache headers (it is immutable per release), so the card bundle downloads once per upgrade instead of on every page load.

## [2.16.0-dev.1] - 2026-06-01

### Changed

- **Live demo overhauled.** The browser demo now lets you try the editor with 2, 3, or 20 lights and very long entity names, add and manage lights through a Home Assistant-style picker, and apply presets — with the light and dark preview cards staying in sync as you drag points, scrub brightness, preview, and undo. Touch targets and hints are tuned for phones, and a manual HACS install link sits next to the one-click "Add to my Home Assistant" button. This is a demo-and-docs change only; the integration and card behavior are unchanged from 2.16.0-dev.0.
- **Save-confirmation logic extracted into a tested module.** The saved-banner gating, the post-save confirmation/timeout handling, and the save-generation fence on the `<lightener-curve-card>` moved out of the card into `js/src/utils/save-confirm-guard.ts`, with its own unit tests. Behavior is unchanged — this is internal structure for testability, continuing the curve-card god-file extraction (after `load-lifecycle`, `preview-controller`, `edit-operations`, and the `save-lifecycle` reducer).

## [2.16.0-dev.0] - 2026-05-31

### Changed

- **Light selection now uses Home Assistant's native picker.** Building a group and managing its lights now open Home Assistant's own multi-entity selector — the same one the built-in Light Group helper uses — so you can pick several lights at once, search, and drag to reorder them. "New group" opens the native add dialog (name, then room, then lights), and "Manage lights" on a group opens its Configure dialog. Curve editing is unchanged and still lives in the Lightener Studio card.

## [2.15.1] - 2026-05-30

### Changed

- **Renamed to Lightener Studio.** The project, repository (`lightener-studio`), HACS listing (`hacs.json`), GitHub Pages demo, and the in-app sidebar panel — its title, the config-flow onboarding copy, and the English/Slovak translations — are now "Lightener Studio". The sidebar route (`/lightener-editor`) is unchanged, so existing deep links keep working. The Home Assistant integration identity (`manifest.json` `name`) intentionally stays `Lightener` — it is unchanged on existing systems, so no integration entry is re-keyed. This is a name and positioning change only: behavior, entities, the WebSocket API, and the bundled upstream Lightener are untouched. Removing the integration still restores stock Lightener with devices and automations intact. The release title for the first preview is "v2.15.1 — Lightener Studio Preview" (superseding the earlier "Curve Editor Preview").

## [2.15.0-dev.11] - 2026-05-18

### Added

- **Room filter in the in-card add-lights form.** An `<ha-area-picker>` now appears above the entity picker when adding a light to a group. Selecting a room narrows the entity picker to only the eligible lights in that room; clearing the room restores the full list. Matches the room-filter step in the group onboarding wizard, so large homes are easy to navigate in both flows. Gracefully degrades — if `ha-area-picker` never loads, the form still works with all lights shown.

### Changed

- **Embedded mode uses default component sizing.** The `.card.embedded` style block no longer sets its own `--curve-graph-max-height`, `--curve-graph-min-height`, `--curve-legend-max-height`, or `--curve-scrubber-badges-max-height` overrides. Embedded (sidebar panel) mode now shares the same graph, legend, and scrubber sizing as the standalone card, so the curve graph caps at the standard 320px. The CSS custom properties themselves are unchanged and still honoured if set by a host. The compact embedded header, sticky-footer layout, and shadow suppression are unaffected.
- **Responsive breakpoint and demo guidance tightened.** Component mobile breakpoints now use shared constants, `DESIGN.md` documents the live `--secondary-text` token and breakpoint policy, and the GitHub Pages demo has clearer install, demo, and troubleshooting paths.
- **"Add to my Home Assistant" CTA.** The primary action button on the demo page now links to the HACS deep-link redirect (`my.home-assistant.io/redirect/hacs_repository/`) so users with HA installed can add the integration in one click.

### Fixed

- **Save confirmation can no longer freeze controls indefinitely.** A stalled post-save `get_curves` confirmation times out after 8 seconds and transitions from `confirming` to a retryable save error. A save generation token now fences late reloads, so a slow re-fetch from a timed-out save can no longer confirm a newer save, and `saveCurves()` waits for the backend to actually confirm before reporting success.

### For contributors

- **Browser regression guard for long light names.** Added Playwright coverage for the 20-light long-name fixture:
  - Surfaces: standalone, Lovelace card, sidebar panel
  - Viewport widths: 320 px, 500 px, 700 px, 1100 px
  - Assertions: card, graph, legend, legend rows, truncating labels, brightness badges, and graph affordances stay within viewport
  - Sidebar mode: validates `<lightener-editor-panel>` mounting, two-column workspace at wide widths, footer-before-side-rail order at narrow widths
- **Preview and edit operations extracted from the curve card.** Live-preview RAF/throttle/dedupe state now lives in `preview-controller`, and point/preset/undo edit mutations route through `edit-operations`, continuing the card god-file extraction after `load-lifecycle`.
- **GitHub Pages demo now uses the shared `fake-ha.js` harness.** The demo page previously inlined a minimal stub `hass` object. It now imports `createPreviewHass`, `scenarios`, and `definePreviewEntityPicker` from `fake-ha.js` — the same harness `js/dev.html` uses. Eliminates a second mock to keep in sync.
- **Build step copies `fake-ha.js` to `docs/`.** `npm run build` now runs `cp dev/fake-ha.js ../docs/fake-ha.js` after the Rollup bundle so the published demo always ships the latest harness.

## [2.15.0-dev.10] - 2026-05-16

### Changed

- **Curve-load lifecycle extracted into a pure, tested module.** The seven scattered load-state fields on `<lightener-curve-card>` (`_loaded`, `_loading`, `_loadError`, and the queued-reload entity IDs) are consolidated into a single `_load` state object driven by pure transition functions in `js/src/utils/load-lifecycle.ts` — the same pattern as `save-lifecycle.ts`. The linear-default preset-chooser decision moved to `presets.ts` as `shouldAutoOpenPresets`. Behaviour is preserved; this is internal structure for testability, on the way to bringing the card under the 400-line coverage threshold. (#106)

### Fixed

- **Malformed curve payloads during an unsaved edit now surface a load error.** A backend `get_curves` response missing its `entities` key while the user has unsaved local edits is no longer silently accepted as "loaded" — it fails loud into the load-error path, matching pre-refactor behaviour. The user's unsaved edits are preserved. (#106)

## [2.15.0-dev.9] - 2026-05-16

### Added

- **Session persistence for curve selection and scrubber position.** Selected curve and scrubber position now survive page reloads and HA navigation via `sessionStorage` (keyed per entity). `<curve-scrubber>` refactored into a fully controlled component; hydration guard prevents overwriting active user state on entity switch. (#102)

### Fixed

- **HA state push during active drag no longer clobbers mid-drag edits.** A `_dragActive` sentinel blocks `_tryLoadCurves()` while a curve point is being dragged. A deferred reload fires on `point-drop`/`point-remove` so the card never stays stale after the drag ends. `@pointercancel` wired to the SVG drag surface closes the mobile touch-cancel escape path. (#103)

- **Stress-fixture test suite for 20-light long-name scenarios.** `lightener-curve-card.stress.test.ts` mounts a full `<lightener-curve-card>` custom element with 20 entities, long friendly names (50+ chars), and a two-state matchMedia mock. Covers: DOM scale (20 legend rows + 20 SVG curve lines), CSS overflow contracts on `.name-block`, `.name`, `.entity-id`, and `.brightness-value`, desktop/mobile hint text and hit-circle radius, partial entity load (10 entities), and a negative guard ensuring `hass.states` friendly names are used — not stripped entity IDs.

### Changed

- **TypeScript strictness tightened.** `noUnusedLocals` and `noUnusedParameters` are now enforced in `js/tsconfig.json`. Three dead symbols were removed to clear the new flags: the unused `curve` parameter in `_renderTooltip`, the never-called `makeScrubber` test helper, and the immediately-overwritten `originalStop` variable.

### Fixed

- **Save banner now reflects confirmed backend state.** The "Saved" banner no longer appears the moment the `save_curves` RPC returns. The card enters a new `confirming` phase (controls still disabled) and triggers a follow-up `get_curves` round-trip. Only when the backend confirms the persisted curves does the card transition to `saved` and show the banner. A failed re-fetch surfaces a "Save failed. Check connection." error instead of leaving controls frozen. The `confirming` phase keeps the save button and undo controls disabled throughout via the existing `isSaving()` guard.
- **Graph hint text no longer overflows on first load.** The two-line "Select a light, then double-click its curve" hint was rendering as a single line that extended ~30px past the right edge of the graph area. It now splits cleanly into two centered lines with proper line spacing at all breakpoints (11px desktop, 14px mobile).
- **Curve editor preview is clearer and easier to read.** The tooltip now reads "Group X% → Light Y%" instead of "(X%, Y%)", making it immediately obvious which axis is which. A subtle plot-frame border now visually anchors the graph area. Hint text is slightly bolder and uses a text halo for better contrast on busy backgrounds. The scrubber heading splits into a title and helper line so you always know what the slider controls. ARIA labels updated to match ("Preview group brightness" instead of "Brightness scrubber").
- **SVG description correctly reports peak brightness for non-monotonic curves.** The graph's accessibility description used the final control point's target as the "max" brightness. For curves that peak before the last point (e.g. `0% → 90% → 40%`) this reported the wrong value. It now scans all control points and reports the highest finite target.

## [2.15.0-dev.7] - 2026-05-10

### Changed

- **Mobile labels and layout are clearer.** Improves the curve editor on
  narrow screens:
  - Unified terminology to "Lightener group" everywhere user-facing
    (panel subtitle, dropdown label, status messages, editor hints,
    fallback strings). Drops "light entity" / "group entity" / "Lightener
    entity" mismatches that left users guessing what they were editing.
  - Renamed chart Y-axis from "Light brightness" to "Per-light output".
    Disambiguates which light the chart is showing — there are many.
  - Reformatted the on-graph control-point tooltip from `51:0` to
    `(51%, 0%)`. The colon read as a time format before it read as
    coordinates.
  - Renamed the legend section from "Lights" to "Group lights" and
    dropped the tracked-uppercase styling on section headers so they
    no longer SHOUT at the surrounding sentence-case copy.
  - Removed the redundant "Group brightness" label above the slider —
    the chart's X-axis already names the same axis.
  - Dropped the decorative mini-curve icon next to the "Brightness
    Curves" heading — it competed with the Presets button for
    attention without earning its keep.
  - Dropped the faint dashed 1:1 reference line — too dim to read,
    too visible to ignore.
  - Prevented "+ New group" button label from wrapping to two lines
    on narrow viewports.

- **Curve-editor visual and interaction regressions covered.** Adds
  regression tests and fixes the behavior they cover:
  - Only the selected curve gets a filled area; unselected curves
    render line-only. Five stacked translucent fills no longer mush
    into a purple-pink soup.
  - Control-point dots past the scrubber fade with the curve segment
    they belong to. Saturated endpoints in the dimmed region were
    misleading the eye on the right side of the chart.
  - Touch-cancel events dismiss the on-graph readout chip on iOS.
    Previously a stuck "(51%, 0%)" tooltip persisted across slider
    moves because `pointerleave` doesn't always fire on cancel.
  - Per-row legend layout: bold discriminator on line 1, common
    prefix muted below, monospace `entity_id` as a third secondary
    line. Long shared prefixes (e.g. `Example Room - Fixture Group`)
    no longer eat the discriminating suffix.
  - Brightness-value badge reserves room for `100%` and ellipsizes
    instead of clipping or auto-shrinking.

### Fixed

- **Card "+ New group" no longer freezes HA on submit.** The lights picker
  in the create-group modal accepted other Lightener entities as
  controlled lights, creating a recursive `LightGroup` whose state
  listeners fed each other and deadlocked the HA event loop while the
  new entity registered and immediately received state events from
  itself. The form now enumerates Lightener-platform lights from the
  entity registry across every config entry and excludes them from the
  picker — schema validation rejects bypass attempts at the framework
  level. Adds per-step diagnostic logs (`_LOGGER.debug` /
  `console.debug`) so the next reproducible flow freeze pinpoints the
  offending step in seconds.
- **`curvesToWsPayload` drops non-finite or out-of-range control points
  before serialization.** Previously a `NaN` target would serialize as
  the string `"NaN"`, and a `NaN`/out-of-range lightener would become
  the object key `"NaN"`. The reader (`wsPayloadToCurves`) already
  guarded both axes; the writer now mirrors that contract.

## [2.15.0-dev.6] - 2026-05-08

### Fixed

- **Config flow area step no longer fails with "Unknown error".** The HA entity
  selector's `filter` schema rejects any area key (`PREVENT_EXTRA` allows only
  `integration`/`domain`/`device_class`/`supported_features`). Selecting an area
  in the flow caused a schema validation error that surfaced as a generic
  "Unknown error" toast. Fix resolves the area to a list of light entity_ids
  (entities directly in the area + entities of devices in the area) and passes
  them via `include_entities` instead. Falls back to no narrowing if the area
  resolves to zero lights.

### Changed

- **Native config flow drops the "Starting curve" radio.** Picking a preset by
  text label without seeing the curve was Excel-style number crunching. New
  groups default to a linear curve and the user is handed off to the Lightener
  Editor immediately after creation via a markdown CTA in the success page
  (`config.create_entry.open_editor`, links to `/lightener-editor`).
- **Curve card auto-opens the preset chooser on a freshly-created group's
  first appearance.** When the loaded curves are all at the linear default,
  the presets panel opens once so the user picks a starting curve visually
  against the live graph. One-shot per entity per card lifetime — dismissal
  sticks across navigation.
- **Options flow no longer asks for a starting preset for new lights.** Same
  thesis: the curve card is where presets are picked. New lights added via
  options flow start linear; users tune them in the editor.
- **In-panel "Create Lightener group" modal drops its preset selector.** The
  card's auto-opened preset chooser is now the single source of truth for
  picking a starting curve.

### Added

- **Curve editor golden path: full lifecycle ownership.** The card is now the
  single coherent surface for everything Lightener except the integration
  install itself. New affordances:
  - **Inline "Create group" form** opened from the panel's empty state and
    a "+ New group" button next to the entity selector (admins only). One
    screen for name + lights + optional area + starting curve preset, no
    more leaving the card to walk through HA's 3-step config flow. Drives
    the existing `config_flow.py` over WS, so backend validation is
    unchanged.
  - **Delete this group** in manage mode — two-step confirm that resolves
    the entity's `config_entry_id` and calls `config_entries/remove`. The
    panel auto-selects the next available group or returns to the empty
    state.
  - **Empty state visual** — SVG illustration of a curve graph above the
    "Create your first Lightener group" CTA so new users see what they're
    building toward.
- **Manage lights toggle** in the legend separates editing from setup. By
  default the legend shows just the curves and a quiet "Manage lights"
  button; clicking it reveals trash icons on each row and the "Add light"
  form. Auto-exits after a successful add so returning to the editor is
  one step. Admin-only.
- **Preset button grid in Add light** — replaces the `<select>` with a
  64×40 SVG thumbnail + label per preset. Same `presetPolylinePoints()`
  function used in the Presets panel, so visuals are guaranteed to match.
  2-column on desktop, 1-column on mobile, 44px touch targets.
- **First-time graph hint** — when no curve is selected, the hint reads
  "Select a light, then double-click its curve to add a control point" instead
  of the previous bare "Select a light to edit its curve". Dismisses on
  first interaction and resets per entity so each new group gets the
  guidance once.
- Card module writes a `window.LIGHTENER_CARD_VERSION` marker at load time so
  the panel can detect stale-card-class mismatches without a server round-trip.

### Fixed

- **Cache invalidation on group create/delete.** `lightener/list_entities`
  has a 5-second TTL cache that previously only invalidated on
  add_light / remove_light. Group create (config-entry import) and group
  delete left stale data in the cache, so the panel showed a missing or
  extra group until the TTL expired. `__init__.py` now invalidates the
  cache in both `async_setup_entry` and `async_unload_entry`.
- **Scoped-mode empty state CTA.** When the panel is opened with
  `?config_entry=...`, the empty-state CTA used to open the create-group
  modal — but a newly created entry has a different `config_entry_id`
  and gets filtered out, leaving the panel empty after "success." The
  scoped-mode empty state now links to HA Integrations instead, matching
  the gating already in place on the header `+ New group` button.
- **Stale config-entry flow on submit error.** If any `flow/configure`
  call failed mid-sequence, the orphaned flow_id was left dangling in
  HA. Submit now calls `config_entries/flow/abort` on the cleanup path
  so flows don't accumulate.
- **TOCTOU on Create group submit.** The `_createGroupSubmitting` flag
  was set after `await`, leaving a window where rapid double-clicks
  could fire two parallel `flow/init` calls. Flag is now set
  synchronously before any awaits.
- **Manage-mode trash icons hidden until hover.** Holdover from before
  manage mode existed — defeated the point of an explicit mode where
  affordances should be visible. Trash icons are now visible on
  non-selected rows in manage mode, hidden on the actively-edited row
  to avoid mis-tap on mobile and reduce clutter.
- **"Delete this group" tap target was 26px tall.** Below the 44px
  touch target floor for a destructive action. Bumped to `min-height: 44px`.
- **Selected light name truncated to "C.." on mobile** in manage mode
  because the editing chip + clear-X + trash icon all fit in one row.
  Trash icon hidden on selected row at all viewports.
- Non-zero origin points now save and reload end-to-end, preserving dim-floor
  curves created by dragging the 0% control point vertically.
- WebSocket curve saves now reject booleans, floats, missing brightness payloads,
  and out-of-range points before mutating config entry data.
- Options-flow updates now roll back config entry data when the follow-up reload
  fails.
- Read-only curve endpoints now filter entities through Home Assistant read
  permissions before returning data.
- After a HACS upgrade the browser no longer serves the old card from the ES
  module cache. The panel JS URL now carries `?v=<version>` so the browser
  fetches a fresh copy on every upgrade.
- If a stale card class was already registered in the browser's custom element
  registry before the fresh module loaded, the panel now detects the version
  mismatch and reloads the page once (gated via `sessionStorage`) to flush the
  old class and let the new bundle take over.
- Remove-confirmation card now wraps long light names instead of truncating them
  on narrow cards.
- Touch targets for Add/Cancel, remove, and edit-clear icons are now 44 px
  minimum on mobile, preventing accidental mis-taps on small screens.
- Badge text color now uses the actual rendered surface color to compute
  contrast, correcting an incorrect white-on-white appearance in dark mode.
- Entity-picker `Promise.race` chain now has a `.catch()` guard so a rejected
  `loadCardHelpers` promise no longer produces an unhandled rejection warning.
- Animated elements now respect `prefers-reduced-motion`: the live-preview dot
  pulse and scrubber animations are disabled when the OS requests reduced motion.
- `scripts/sync-version` now exits with a clear error message when the manifest
  is missing, the version key is absent, or the CARD_VERSION constant count is
  not exactly 1 in the bundle.

### Changed

- Restored the release-native curve editor model: the smooth curve graph and
  sampler are paired with the in-card add/remove light management surface.
- The local dev preview now uses a fake Home Assistant WebSocket backend so the
  card can exercise save, preview, add-light, and remove-light flows on a local
  server.
- Curve editing now shows an explicit "Editing" chip on the selected row so the
  active edit state is visible at a glance. A "Stop editing" button (×) dismisses
  it without navigating away.
- Add-light and Presets panels are now mutually exclusive — opening one
  automatically closes the other.
- The per-light brightness badges in the "Group brightness" scrubber have been
  removed. The scrubber now shows a clean track and position label only.
- The "Preview all lights" button has moved into the scrubber panel header,
  inline with the "Group brightness" label, saving vertical space and keeping
  the preview control contextually next to the scrubber it controls.
- The scrubber label is now "Group brightness" (was "At brightness") and the
  preview button now reads "Preview all lights" / "Previewing all lights" to
  make it unambiguous that the preview controls the entire group — not just a
  selected individual light.
- Control points in the curve graph now render above the scrubber's dim overlay
  so they remain fully visible and clickable regardless of scrubber position.
  Control points at 100% brightness no longer show a clipped arc at the top edge.
- Editing label increased from 10 px to 11 px on desktop; hidden on mobile to
  prevent truncation against narrow graph widths.
- `scripts/sync-version` now validates the new TypeScript source constant
  (`CARD_VERSION` in `js/src/lightener-curve-card.ts`) and the built bundle
  alongside the existing manifest/panel-JS check, ensuring all four sources
  stay in sync.

## [2.15.0] - 2026-04-25

### Added

- **In-card light management** — admin users can now add and remove lights from a
  Lightener group directly from the curve editor card. New manage panel with entity
  picker (or plain text fallback), preset selection, inline remove-confirm row, and
  pending-state guards. Uses new admin-gated WebSocket commands `add_light` /
  `remove_light`.
- Clicking any light badge in the "At brightness" scrubber now controls that
  individual light directly, setting it to the interpolated brightness at the current
  scrubber position.
- `getGridOptions()` implemented — the card declares its preferred grid size
  (12 columns × 9 rows, min 6 × 6) to HA's Sections dashboard so it auto-sizes
  correctly on first drop.

### Changed

- Curve rendering is now clipped to the graph plot area — curves and control points
  no longer bleed outside the graph boundary. Uses a per-instance unique `clipPath`
  ID to support multiple cards on one dashboard.
- Legend row hover and selected states now use the HA primary-color tint (matching
  sidebar hover) instead of a grey overlay.
- Selected legend row uses a filled background instead of an absolutely-positioned
  bottom line marker.
- Browser focus ring on legend rows suppressed; replaced with a rounded `box-shadow`
  ring that respects `border-radius`.
- Native browser tooltip (`title` attribute) removed from legend rows — it was
  appearing as a dark overlay on hover. Full name preserved via `aria-label` for
  screen readers.
- Curve endpoint control point is now removable: `Space`, `Delete`, and right-click
  work on the last point the same as on interior points. The minimum 2-point guard
  still applies.
- When a curve has no explicit 100 control point, the UI saves an explicit
  `(100, last_target)` entry so the curve flattens at the last configured level on
  reload.
- ARIA labels on graph points now use two categories — origin (Y-only, no remove)
  and all other points (free move + remove) — replacing the prior three-way
  distinction.

### Fixed

- `<ha-entity-picker>` now loads correctly in the card editor and the add-light
  form. HA lazy-registers this custom element; if the lightener card is the first
  on the page to reference it, the element was never defined and rendered blank.
  We now force registration via `loadCardHelpers()` / `hui-entities-card`, with a
  plain text fallback and a post-timeout upgrade subscription so a late registration
  is never permanently missed.
- Badge overflow count in the "At brightness" scrubber no longer shows "+N more"
  incorrectly on first render. Measurement is deferred to after first paint via
  `requestAnimationFrame`, and a `tallestBadge` floor prevents the container from
  collapsing during font-swap races.
- "At brightness" scrubber label casing corrected (was ALL CAPS).
- Badge pill background strengthened in light mode for better visibility.
- Badge click in scrubber correctly skips hidden (visibility-off) lights.
- Curve graph rendering and preview sampling now use the same piecewise-linear
  interpolation as the backend brightness map, so scrubber values, previewed
  brightness, and saved behavior no longer diverge.
- Preview restore correctly handles on/off-only lights (no brightness attribute):
  they are restored with `turn_on` without a brightness argument.
- Save-success timer is cleared before re-arming on rapid successive saves,
  preventing a status flap when saves complete inside the 2-second display window.

### Security

- Release workflow now validates the tag name against a strict semver regex before
  use and passes it via `strenv()` instead of shell interpolation, closing a CI
  script injection vector in the `yq` version-patching step.
- `ws_list_entities` access control decision documented: the endpoint intentionally
  omits `require_admin` so non-admin users can view curves in read-only mode via
  the sidebar panel. `config_entry_id` is intentionally included because the panel
  uses it for per-entry filtering.

## [2.14.0] - 2026-04-17

### Added

- **Preview toggle** — new "Preview" button in the card header lets you push the live brightness to all lights in the group while you shape the curve, without holding the scrubber. Lights restore automatically when preview is stopped, the card is navigated away from, or the entity changes
- **Origin point Y-drag** — the leftmost control point (brightness at 0% input) can now be dragged vertically to set a dim floor, with a dashed stroke and `ns-resize` cursor to indicate constrained movement
- **Badge overflow** — when the light-selector bar is too narrow to show all badges, excess ones collapse behind a "+N more" button with `aria-expanded` toggle

### Changed

- Save-lifecycle state machine extracted into a pure TypeScript reducer (`save-lifecycle.ts`) — three ad-hoc `@state` booleans collapsed into one `SaveState` + selectors, making save logic testable in isolation
- Brightness helpers extracted from `light.py` into a dedicated `brightness.py` module — identical behaviour, cleaner module boundaries
- Coverage gates hardened: Python floor raised to 90% (baseline 94.74%), JS thresholds set at 75/65/75/75 (baseline 82.52/73.76/83.47/80.52)

### Fixed

- Preview stops on `disconnectedCallback` — lights no longer stuck at preview brightness after navigating away
- Preview scrubber indicator now defaults to 50% when preview starts before the scrubber has been touched, so the graph stays in sync with what lights receive
- Preview throttle now fires a trailing-edge send so the final scrubber position always reaches lights, even after rapid movement
- Rapid preview toggle after an entity switch no longer sends stale brightness restore targets
- Origin control point is now protected from accidental long-press deletion on mobile
- Badge overflow measurement skipped while expanded, fixing an infinite expand/collapse flicker loop
- ARIA labels on keyboard-editable control points now correctly distinguish origin (Y-only) and all other points (free move + remove) — previously all said "Space removes"
- Focus-visible styles added to Preview, Presets, and preset-option buttons for keyboard accessibility
- Division by zero in `scaleRangedValue` when source range is degenerate — now returns target range start instead of `NaN`
- Floating promise anti-pattern in `curve-graph.ts`: `.updateComplete.then()` calls now guarded with `.catch(() => {})` to prevent unhandled rejections on disconnect
- Undo stack for old entity cleared on entity-switch bail path, preventing stale undo history from a previous entity being replayable after switch-back
- Config flow: `_area_filter` internal key regression test added

## [2.13.0] - 2026-04-12

### Added

- **Curve presets** — new "Presets" button in the card header opens a one-click picker with four named curves: Linear, Dim accent, Late starter, and Night mode. Each shows a miniature curve preview. Applies to the selected light only, or all lights if nothing is selected. Fully undoable with Ctrl+Z.

### Fixed

- Presets panel closes automatically when you drag a point, cancel edits, or switch entities — no orphaned panel after navigating away
- Clicking a preset while a save is already in flight is now ignored — previously the UI could fall out of sync with what was actually saved
- Clicking a preset before curves have loaded no longer creates a phantom undo entry
- Config flow: removed unsupported `description` field from curve preset select options, fixing a crash in pytest on HA 2024.11+

## [2.12.0] - 2026-04-12

### Added

- Config flow: area filter step between name and light picker — select a room first to narrow 100+ lights down to the relevant subset on mobile
- Config flow: mode descriptions on all four curve presets (Linear, Dim accent, Late starter, Night mode) shown as radio cards with plain-language explanations
- Brightness preview: "Previewing live — release to restore original brightness" notice shown in the status area while the scrubber is held
- Keyboard-accessible graph point editing: focus curve points, move them with arrow keys, add with `Enter`, remove with `Space`
- `DESIGN.md` documenting UI tokens, component patterns, and accessibility expectations for the editor

### Changed

- Scrubber preview throttle increased from ~16ms (60fps RAF) to 300ms minimum interval, capping at ~3 commands/sec per light to prevent Zigbee/Matter/MQTT command backlog buildup
- Graph hint text updated: "Select a light below — each gets its own curve" to clarify that curves are per-light
- Editor panel empty state now explains what Lightener is, how to create a group, and links straight to Home Assistant Integrations
- Embedded narrow-screen layout now keeps save and cancel actions in a sticky footer directly below the graph stack
- Curve loading now uses a graph-shaped skeleton instead of pulsing text

### Fixed

- SVG adds `user-select: none; -webkit-user-select: none` to prevent iOS from selecting text or triggering native gestures during long-press on control points
- Entity switching in the sidebar panel no longer drops dirty curve edits silently; it now requires inline save or discard confirmation
- Scrubber badge overflow now shows a `+N more` indicator instead of silently clipping extra values

## [2.11.0] - 2026-04-12

### Added

- Embedded workspace layout: 2-column grid (graph+scrubber | legend+footer) when the curve card is hosted in the editor panel, single-column stack on narrow screens
- "Lights" section label on the legend component for scannable hierarchy
- Dynamic SVG `<desc>` element for screen reader curve summary (e.g. "3 curves: Ceiling Light, Sofa Lamp, LED Strip")
- Design review TODOs (TODOS.md) with 10 tracked improvement items

### Changed

- Editor panel shell: wider max-width (1360px), styled control-row with gradient surface, responsive breakpoints at 900px
- Panel DOM construction is now one-time: `shadowRoot.innerHTML` only runs on first render, preventing card-mount wipe on hass updates
- Panel uses ES module import (`import()`) instead of script tag injection for curve card loading
- Entity picker filters by `config_entry_id` when deep-linked via `?config_entry=...` URL param
- Error retry buttons changed from "Tap to retry" to "Retry"
- CSS custom properties (`--curve-graph-max-height`, `--curve-legend-max-height`, `--curve-scrubber-badges-max-height`) for component sizing in embedded mode

### Fixed

- Card mount cleared when no entity is selected (previously showed stale card)
- Panel entity loading race condition with config_entry filtering

## [2.10.0] - 2026-04-12

### Added

- Structured observability layer (`observability.py`): every `turn_on`, `turn_off`, and WebSocket call now emits trace spans, counters, histograms, and structured log events that can be consumed by any log aggregator

### Changed

- `async_update_group_state` now uses an O(1) dict lookup (`_entities_by_id`) instead of a nested O(n) scan, with early exit once the common-level intersection empties — faster state convergence when controlling many lights
- Brightness map construction is now cached via `lru_cache`: lights sharing an identical curve config reuse precomputed maps instead of rebuilding them at startup
- Test dependency bumps: pytest 8→9, pytest-asyncio, pytest-homeassistant-custom-component (includes pycares constraint update)
- JS dev dependency bumps: `@rollup/plugin-terser` 0.4→1.0 (fixes high-severity CVEs in serialize-javascript), vitest 4.1.2→4.1.4 (fixes path-traversal and WebSocket file-read CVEs in vite)

### Fixed

- `async_update_group_state` early-exit no longer skips `is_lightener_change` context detection for unprocessed entities; brightness display after a Lightener-initiated change now correctly uses the preferred level even when levels intersection empties before all entities are visited

### Added

- Visual card configuration editor (`lightener-curve-card-editor`) with HA-native entity picker and optional custom title
- Live light preview: scrubbing the brightness slider pushes interpolated brightness to physical lights in real-time via `light.turn_on`/`turn_off`; brightness restores on release
- Card header now renders from `config.title` with "Brightness Curves" as default
- `DEFAULT_BRIGHTNESS` constant in `const.py` for consistent default curves across config flow and light platform
- Built-in config-flow curve presets (`linear`, `dim_accent`, `late_starter`, `night_mode`) for onboarding without manual curve authoring
- Dedicated Home Assistant sidebar panel (`/lightener-editor`) that hosts the curve editor without requiring manual dashboard card setup
- New `lightener/list_entities` websocket API for panel entity discovery
- Undo support for curve edits (footer undo button and Ctrl/Cmd+Z shortcut)
- Shared graph math module (`graph-math.ts`) with geometry/interpolation helpers reused by graph and scrubber
- 44 new Vitest unit tests (`card-logic.test.ts` and `graph-math.test.ts`) covering undo flow, interaction guards, and curve math
- Release workflow zip validation step that fails when a nested `custom_components/` path is present or `manifest.json` is missing at zip root

### Changed

- Config flow simplified: name your device, pick lights, done — no more text-based brightness mapping
- Options flow simplified: add or remove lights in one step; existing brightness curves are preserved
- Config and options flows now include a starter curve preset selector; selected preset is applied to newly added lights only
- Both flows now guide users to the Lightener Curve Editor card for visual curve editing
- Flow descriptions now point to both the sidebar panel and dashboard card for visual editing
- Config and options flow now show curve preset label ("Starting curve preset") in both setup and edit flows
- Scrubber now emits position events and stays in sync with the graph, including a vertical guide and per-curve value dots
- Curve legend shape markers now use shared constants from graph math utilities for consistent rendering
- Graph and scrubber now sample values through the same smooth-curve interpolation path for consistent badge and graph readouts

### Removed

- Text-based per-light brightness mapping step (replaced by visual curve editor card)

### Fixed

- Graph SVG reference now uses Lit `@query` decorator so drag and double-click work correctly if the graph panel unmounts and remounts during a loading cycle
- Removed a duplicated interpolation code path so graph and scrubber value sampling no longer drift from each other
- Mobile editing behavior now supports long-press point removal while preserving drag interactions
- Undo/cancel animations now preserve each curve's live visibility state instead of restoring stale visibility from snapshots
- Global keyboard shortcuts are now scoped to the card focus context, avoiding accidental save/undo/cancel when focus is outside the card
- WebSocket curve saves now reject unknown entities and malformed per-entity brightness payload shapes
- Release workflow now injects tag version via shell env expansion so manifest version updates resolve reliably
- Integration setup now tolerates sidebar panel registration failures without blocking startup
- Badge text contrast: yellow and orange curve badges now use darkened text to pass WCAG AA
- SVG axis labels and hints scale to 12px on mobile (was 9-10px)
- Control point hit circles use dynamic radius via `matchMedia` for reliable 44px+ touch targets on all mobile WebViews
- Hint text now reads "Dbl-click to add, Right-click or long-press to remove" (was touch-only phrasing)
- Success message fades in and out smoothly instead of disappearing abruptly
- `beforeunload` dialog now works in Firefox (added `returnValue`)
- Legend eye toggle now includes `aria-pressed` for screen reader toggle state
- Sidebar panel entity picker now uses DOM API instead of innerHTML, preventing XSS via crafted entity names
- GitHub Actions `hassfest` and `hacs/action` pinned to commit SHAs instead of mutable branch refs
- Sidebar panel curve editor no longer goes blank after entity list loads: the shadow DOM structure is now built once and updated in-place, so the card mount point is never wiped by subsequent `hass` updates
- `lightener/list_entities` WebSocket response now includes `config_entry_id` so the panel can filter entities by config entry when opened from the integration config flow
- 16 new Vitest unit tests for the sidebar panel (`lightener-panel.test.ts`) covering entity selection, card lifecycle, and config-entry filtering

## [2.9.0] - 2026-04-06

### Added

- "Layered Panels" card redesign: graph, scrubber, and legend each sit in their own tinted sub-panel with subtle depth
- Colorblind-safe curve palette: replaced green colors with indigo and brown
- Shape markers in legend (circle, square, diamond, triangle, bar) for color-independent identification
- Loading indicator with pulse animation while curves are being fetched
- "Editing: {name}" label in graph header showing which curve is selected
- Retry buttons on load and save errors with `role="alert"` for screen readers
- Keyboard support: arrow keys on scrubber slider, Enter/Space on legend items, Ctrl+S to save, Esc to cancel
- Live demo via GitHub Pages
- Scenario switcher in dev mode for testing 2-light, 3-light, 20-light, and long entity ID edge cases
- 32 unit tests covering data conversion and interpolation

### Changed

- Scrubber redesigned: gradient track, round thumb, inline value badges replace bar charts
- Legend selection uses accent underline instead of left border
- Card border radius 12px to 16px, refined layered shadow, padding 16px to 20px
- Save button uses consistent #2563EB blue across all themes
- Footer buttons rounded to 8px

### Fixed

- Right-click to remove control points now works (pointerdown was intercepting right-click button)
- Success status uses blue (#2563EB) with checkmark icon instead of green (colorblind-safe)
- Error/success regions use `role="status"`/`role="alert"` and `aria-live` for screen readers
- Retry affordances converted from spans to focusable buttons
- Value badges cap at 2 rows with overflow hidden (prevents layout explosion with 20+ lights)
- Badge names truncate at 80px with ellipsis for long entity IDs
- WebSocket handler validates curve payload types before accessing `.get()` (prevents crash on malformed messages)
- Legend items are keyboard-operable (tabindex, Enter/Space, ArrowUp/ArrowDown)
- Hint text moved inside graph area to avoid axis label overlap

## [2.8.1] - 2026-04-04

### Fixed

- Restored Lightener setup for migrated configurations
- Fixed brightness mapping migration handling to avoid double-wrapping
- Fixed the `configuration.yaml` setup path when using migrated config data

### Added

- Interactive brightness curve editor card (`custom:lightener-curve-card`)
  - Visual editing of per-light brightness curves directly in the HA dashboard
  - Smooth bezier curves with gradient fills
  - Colorblind-accessible dash patterns to distinguish curves
  - Brightness scrubber with real-time bar gauge readouts per light
  - Keyboard shortcuts: Ctrl+S to save, Esc to cancel
  - Unsaved-changes guard (browser prompt before navigating away)
  - Light and dark theme support via Home Assistant CSS custom properties
  - Mobile-responsive layout with touch-optimised controls
- WebSocket API (`lightener/get_curves`, `lightener/save_curves`) for reading and writing brightness configs from the frontend
  - Read access available to all authenticated users (for dashboard display)
  - Write access restricted to Home Assistant administrators

### Changed

- Renamed HACS display name to "Lightener Curve Editor" to avoid confusion with upstream

### Fixed

- Home Assistant 2026.x compatibility (`async_register_static_paths` API)
- Overlapping curves: selected curve now renders on top so all control points stay clickable
- Curve load race condition when Home Assistant sends rapid state updates
- Legend name truncation for long entity names
- Dirty-state indicator not clearing after save
- Small hit targets making control points hard to grab
- Timer leak when card is removed from the DOM

### Also includes

- Recent UI polish, theming, mobile, and release-readiness improvements validated in the release candidate

## [2.4.0] - Upstream

This version matches [fredck/lightener](https://github.com/fredck/lightener) v2.4.0,
from which this fork was created. All upstream functionality is included unchanged.
