# Changelog

All notable changes to the packages in this repository are documented here.
The packages version together: one version, one release on GitHub, one
entry here, with the changes per package under it.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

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
