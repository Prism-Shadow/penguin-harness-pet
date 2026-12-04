/**
 * @penguinharness/pet — the pet plugin's server half.
 *
 * Contributes the Plugins page card, the `penguin pet` CLI command group, and the HTTP
 * state routes (`GET`/`PATCH /api/plugins/@penguinharness/pet/state`). The web UI — both
 * the persistent stage layer (`WebAppModule.layers`) and the `/pet` page
 * (`WebAppModule.pages`) — lives in `./web` (`PetWebModule`) as first-class Web UI Modules.
 */
import { Bind, Component, Use } from "@prismshadow/penguin-core/plugin";
import type { Plugin } from "@prismshadow/penguin-core/plugin";
import type { CliCommandCode } from "@prismshadow/penguin-core/cli";
import type { Hono } from "hono";
import { registerPetCommands } from "./cli-commands.js";
import { clearDownloadedModels } from "./model-catalog.js";
import { petModelRoutes } from "./model-routes.js";
import { SettingsStore, clearPetDriverConfigs, petStateChannel } from "./settings.js";
import { petStateRoutes } from "./state-routes.js";

export { registerPetCommands } from "./cli-commands.js";
export {
  BUILTIN_MODEL_RECIPES,
  clearDownloadedModels,
  defaultModelsRoot,
  downloadBuiltinModel,
  inspectLocalModelDir,
  listModelCatalog,
} from "./model-catalog.js";
export type {
  DiscoveredCharacter,
  ModelDirInspection,
  PetEngineId,
  PetModelRecipe,
  PetModelStatus,
} from "./model-catalog.js";
export { petModelRoutes } from "./model-routes.js";
export { mergePetState, petIdOf } from "./pet-state.js";
export type { PetInstanceState, PetState, SharedPetConfig } from "./pet-state.js";
export {
  PET_DRIVER_CONFIG_KEYS,
  SettingsStore,
  clearPetDriverConfigs,
  petStateChannel,
  petStateKey,
} from "./settings.js";
export type { PetStateChannel } from "./settings.js";
export { petStateRoutes } from "./state-routes.js";
export type { PetCleanupRequest, PetStateRouteDeps } from "./state-routes.js";

/** The package's own name: the key its state lives under in the server's settings store. */
export const PET_PACKAGE = "@penguinharness/pet";

@Component({
  contributes: {
    "PluginLibraryModule.cards": [
      {
        id: "pet.card",
        title: "Pet",
        titleZh: "宠物",
        descriptionZh:
          "Web App 里的小同伴，以一等公民 Web UI 模块挂载舞台层与页面，自带 `penguin pet` 命令行（喂食、起名、说话、看状态），状态保存在服务器的共享存储中。",
        shortDescription:
          "A small companion in the web app, with `penguin pet` commands and shared state.",
        shortDescriptionZh: "Web App 里的小同伴，带 `penguin pet` 命令与共享状态。",
        category: "pet",
        icon: "icon.svg",
        preinstall: false,
        onboarding: "pet-onboarding",
      },
    ],
    "PluginLibraryModule.workbenches": [
      {
        id: "pet.workbench.pet",
        name: "pet",
        path: "workbenches/pet",
      },
      {
        id: "pet.workbench.pet-onboarding",
        name: "pet-onboarding",
        path: "workbenches/pet-onboarding",
      },
    ],
    "PluginCliCommandsProvider.commands": [
      {
        id: "pet.cmd",
        key: "pet",
        summary: {
          en: "Interact with the pet: feed it, name it, make it speak, or check on it",
          zh: "与宠物互动：喂它、给它起名、让它说话，或看看它现在怎么样",
        },
      },
    ],
    "HttpModule.routes": [
      {
        id: "PetStateRoutes.routes",
        prefix: "/api/plugins/@penguinharness/pet/state",
        auth: "user",
        order: 69,
      },
      {
        id: "PetModelRoutes.routes",
        prefix: "/api/plugins/@penguinharness/pet/models",
        auth: "user",
        order: 69,
      },
    ],
  },
})
export class Pet {
  /** The code half of `pet.cmd`, called per invocation on a fresh commander tree. */
  @Bind("pet.cmd") pet!: CliCommandCode;
  /** The pet's own state routes: GET and PATCH on `/api/plugins/@penguinharness/pet/state`. */
  @Bind("PetStateRoutes.routes") routes!: Hono;
  /** The pet's model catalog, local inspection, and on-demand download routes. */
  @Bind("PetModelRoutes.routes") modelRoutes!: Hono;
  /** The server's settings store, resolved by interface shape. */
  @Use() private readonly settings!: SettingsStore;

  setup() {
    const state = petStateChannel(this.settings, PET_PACKAGE);
    this.pet = {
      register: (program, { messages }) =>
        registerPetCommands(program, state, messages.language === "zh" ? "zh" : "en"),
    };
    this.routes = petStateRoutes({
      state,
      clearDriverConfigs: () => clearPetDriverConfigs(this.settings),
      clearDownloadedModels: () => clearDownloadedModels(),
    });
    this.modelRoutes = petModelRoutes();
  }
}

export { Pet as PetServerModule };

const plugin: Plugin = { modules: [Pet] };
export default plugin;
