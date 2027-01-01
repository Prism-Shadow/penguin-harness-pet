# Changelog

All notable changes to the packages in this repository are documented here.
The packages version together: one version, one release on GitHub, one
entry here, with the changes per package under it.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### `@penguinharness/pet`
- Read lifetime token counts from project model totals, retaining small increments across syncs.
- Earn shared levels from cumulative token usage and daily check-ins. Keep earned XP through missed days and receive a bonus every seventh consecutive check-in.
- See growth, food and fullness on the dashboard or click a desktop pet to check in, feed it and chat from one anchored panel.
- Settle check-ins and feeding against the latest shared inventory. Show pending actions, refresh daily rewards at local midnight and keep usage history on demand.
- Show the selected pet and its desktop visibility up front, with per-pet visibility controls in the sidebar.
- Create pets from a keyboard-accessible gallery with local previews and clear download requirements.
- Confirm deletion by name, reconcile interrupted responses without resubmitting, and reject late stage writes for deleted pets.
- Keep a conversation on the same session, wait for the reply stream before sending, and recover missed replies without resending messages.
- Switch pets from a list on the left and create a pet from the top of the list, with a compact selector for narrow workbenches.
- Give the built-in penguin alternating steps, weight shifts, flipper and scarf motion, and reactions to speech and touch.
- Share one animation loop across pets, suspend idle penguins and hidden stages, and avoid reloading neighbors or repeatedly fetching the same workbench data.
- Load the usage graph on demand in the Usage tab to keep the overview lightweight and the graph above the pets.
- Start with the built-in penguin without downloading a model, or choose a Live2D character during setup.
- Fetch Coopanion models directly from GitHub’s archive host and verify the pinned checksum before extraction.
- Chat, feed, show, hide and resize pets from the overview. The context menu also adjusts size per pet on this device.
- Keep the composer beside the pet, recover missed pointer releases and prevent drag gestures from triggering a chat.

## [0.1.0] - 2026-12-05

### `@penguinharness/pet`
- First-class desktop pet `WebAppModule` (`PetStageLayer`, `/pet` dashboard, `/pet/embed` bare workbench) with unified `pet` Agent workbench.
- Weak-bound multi-pet state (`{ shared, pets, activePetId }`): multiple pets with independent names, appearances, fullness, visibility, positions, and optional chat Agent bindings, sharing coins, food pantry, daily check-in, model library, and default habits.
- Server-side atomic wallet operations (`mineTokens`, `buyFood`) and cooldown-gated hunger decay (`decayFullness`), plus scoped Danger Zone cleanup.
- Unified built-in character catalog and `ModelPicker` supporting on-demand downloads and local folder inspection, plus `penguin pet feed|name|say|status` CLI commands.

### `@penguinharness/pet-live2d-coopanion`
- Coopanion figure driver with WebGL rendering, pack asset routes with symlink/path-containment checks, and flat `PluginConfig` lookup.

### `@penguinharness/pet-live2d-cubism`
- Live2D Cubism 5 figure driver with bust portrait framing, parallel asset loading, WebGL shader/Core/Framework vendoring via `scripts/fetch-cubism.ts`, and path-contained model serving.
