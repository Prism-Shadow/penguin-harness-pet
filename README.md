# Live2D and Pet for PenguinHarness

Live2D is an application-independent figure service. Pet supplies the companion UI, CLI,
state and behaviour; it is **not** required to render a figure.

| Package                                                        | Responsibility                                                                            |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [`@penguinharness/live2d`](plugins/live2d)                     | Figure contract, per-host registry and Penguin browser service. No renderer, model or UI. |
| [`@penguinharness/live2d-cubism`](plugins/live2d-cubism)       | Cubism Web SDK, physics, expressions, WebGL and model reader.                             |
| [`@penguinharness/live2d-coopanion`](plugins/live2d-coopanion) | Adapter for trusted, administrator-installed Coopanion API 2 packs.                       |
| [`@penguinharness/pet`](plugins/pet)                           | Optional consumer: companion layer, `/pet`, settings, CLI, state and model picker.        |

## Install or upgrade

In Penguin, install the **Live2D** host first, then one or both drivers. Install Pet
only if you want its companion UI. The new Pet web module requires the Live2D host,
even if you do not enable a renderer. No driver installs Pet.

- Replace `@penguinharness/pet-live2d-{cubism,coopanion}` with
  `@penguinharness/live2d-{cubism,coopanion}`. Saved Pet figure IDs resolve to the
  new drivers. The old Pet-only extension slot remains available to custom extensions.
- The new settings groups are `live2d-cubism` and `live2d-coopanion`. Select the
  model/pack directory once under **Live2D** on the serving machine. Existing private
  directories are not copied to shared settings. Pet cleanup only resets its old keys.
- Applications using asset routes directly must change the plugin prefix too:
  `/api/plugins/@penguinharness/live2d-cubism/{vendor,model}/` and
  `/api/plugins/@penguinharness/live2d-coopanion/pack/`.
- The Cubism SDK is fetched and built at build time. Models are supplied separately.
  Coopanion packs contain executable modules: use only administrator-trusted installations,
  never a user-uploaded script.

## Use without Pet

Penguin web drivers contribute a factory to `Live2DWebModule.drivers`.
The provided interface exposes `listLive2D()` and `resolveLive2D(id)`. For an example
of consuming those methods via `@Use`, see [Pet's module](plugins/pet/src/web/module.ts).
Each container gets a fresh registry.

A workbench can instead bundle the SDK and just the chosen browser adapter.
These entries do not import Pet, the web shell, or server code. The matching driver
must serve the runtime resources on the same Penguin origin.

```ts
import { createRegistry, type FigureStage } from "@penguinharness/live2d/sdk";
import { CUBISM_DRIVER_ID, createFigure } from "@penguinharness/live2d-cubism/web";

export async function mount(stage: FigureStage) {
  const registry = createRegistry();
  registry.register(CUBISM_DRIVER_ID, createFigure);
  const figure = await registry.create(CUBISM_DRIVER_ID, stage, {
    figure: { framing: "bust", heightRatio: 0.9 },
  });
  // The host owns the clock, resize notifications and teardown.
  return figure;
}
```

Call `figure.step(dtSeconds)` for each frame, `figure.resize?.()` on resize, and
`figure.dispose?.()` on teardown. Drive lip sync with `figure.setMouth?.(level)`
in the range 0–1; pass `null` to release control. To use a caller-owned model instead
of the configured Cubism directory, pass `model: { settings, read }` alongside
`figure`. Supply a parsed model manifest and an allowlisted reader returning
`Promise<ArrayBuffer>` for each referenced file. No local-model failure falls back
to a server pack. The SDK runtime still comes from the driver's vendor route.

For Coopanion use `COOPANION_DRIVER_ID` and `createFigure` from
`@penguinharness/live2d-coopanion/web`, with `figure: { pack: "your-pack" }`.

## Development

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm test:live2d
```

The build generates the module tables (`ifaces.json`) and browser bundles.
`test:live2d` boots both drivers in the Penguin kernel without Pet, then checks
Pet can resolve the same factories. The desktop and published-release E2Es are
separate opt-in runs. Releases pack each directory in `plugins/` as a tarball.

## License

Apache-2.0. Third-party runtime and model terms are separate.
