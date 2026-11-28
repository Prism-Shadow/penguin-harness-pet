# Pet Headful Electron E2E Tests

End-to-end headful Electron verification for `@penguinharness/pet`,
`@penguinharness/pet-live2d-coopanion`, and `@penguinharness/pet-live2d-cubism`.

## Prerequisites

- A built `penguin-harness` checkout (set `PENGUIN_HARNESS_ROOT`, defaults to `../penguin-harness`)
  with `@penguinharness/penguin-testing-electron`, `@prismshadow/penguin-server`,
  `@prismshadow/penguin-web`, and `@prismshadow/penguin-desktop` built.
- Built plugins in this repository (`plugins/pet`, `plugins/pet-live2d-coopanion`,
  `plugins/pet-live2d-cubism` including `vendor/cubism/`).
- Optional fixture environment variables:
  - `PENGUIN_COOPANION_PACK_DIR` — path to Coopanion `web/` directory (default `<harness>/.data/fixtures/coopanion-web`)
  - `PENGUIN_CUBISM_MODEL_DIR` — path to Cubism 3/5 model directory containing `pet.model3.json` (default `<harness>/.data/fixtures/haru-model`)
