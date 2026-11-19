# penguin-harness-pet

Pet plugins for [PenguinHarness](https://github.com/Prism-Shadow/penguin-harness): the pet host
plugin and its Live2D figure drivers. They are external plugins: each is an npm package a Project
installs from the **Plugins** page.

| Plugin                                                                 | What it does                                                                                                                                                                                                  |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@penguinharness/pet`](plugins/pet)                                   | The pet host: `penguin pet` CLI commands, a Web UI Module (`PetWebModule`) that mounts the companion stage layer and `/pet` page, and its state kept in the server's shared store.                            |
| [`@penguinharness/pet-live2d-cubism`](plugins/pet-live2d-cubism)       | A figure driver (`PetLive2dCubism` + `PetCubismWebModule`) that renders Live2D Cubism models. The Cubism SDK is fetched and compiled into `vendor/cubism/` at build time; models are supplied by the user.    |
| [`@penguinharness/pet-live2d-coopanion`](plugins/pet-live2d-coopanion) | A figure driver (`PetLive2dCoopanion` + `PetCoopanionWebModule`) that loads trusted Coopanion figure packs (ES modules and assets) from an administrator-controlled local installation directory at run time. |

## How it works

Each package exports both `./server` (platform modules for CLI commands, configuration groups, and
HTTP routes) and `./web` (first-class Web UI `@Module`s that contribute directly to
`WebAppModule.layers`, `WebAppModule.pages`, and `PetWebModule.drivers`). The pet's state is read
and written over HTTP and stored by the server in its shared store, so the CLI and the web app see
the same pet.

## Development

The plugins compile against `@prismshadow/penguin-core` and `@prismshadow/penguin-ui`, which the
harness lends at run time (peer dependencies):

```sh
pnpm install
pnpm test && pnpm build
```

Point the workspace at a harness checkout that has its `core` and `ui` packages built:

```sh
pnpm add -w link:../penguin-harness/packages/core link:../penguin-harness/packages/ui
```

A build also generates `plugins/*/ifaces.json` (the module table the server checks a plugin
against), so the plugin's manifest must already compile:
`PENGUIN_HARNESS=$PWD/../penguin-harness pnpm gen:ifaces`.

## License

Apache-2.0.
