/**
 * `PetWebModule` — the pet plugin's Web UI Module.
 *
 * Contributes the persistent pet stage overlay to `WebAppModule.layers` and the `/pet`
 * dashboard page to `WebAppModule.pages`, and collects figure drivers contributed by
 * companion modules (`@penguinharness/pet-live2d-cubism`, `@penguinharness/pet-live2d-coopanion`)
 * on `PetWebModule.drivers`.
 */
import type { ComponentType } from "react";
import {
  Bind,
  Module,
  Provide,
  type ClassCtx,
} from "@prismshadow/penguin-core/plugin";
import {
  listPetFigureDrivers,
  PetFigureDrivers,
  registerPetFigureDriver,
  resolvePetFigureDriver,
  type CreatePetFigure,
  type PetFigureDriverContribution,
} from "./contract.js";
import { PetPage, PetStageLayer } from "./stage-layer.js";

@Module({
  contributes: {
    "WebAppModule.layers": [{ id: "pet.layer", order: 30 }],
    "WebAppModule.pages": [
      {
        id: "pet.page",
        key: "pet",
        path: "/pet",
        frame: "shell",
        nav: "none",
        admin: false,
        released: true,
        order: 95,
        title: "Pet",
        titleZh: "宠物",
      },
    ],
  },
})
export class PetWebModule {
  @Provide() drivers!: PetFigureDrivers;
  @Bind("pet.layer") layer: ComponentType = PetStageLayer;
  @Bind("pet.page") page: ComponentType = PetPage;

  setup({ contributions }: ClassCtx) {
    for (const entry of contributions.drivers ?? []) {
      const data = entry.data as unknown as PetFigureDriverContribution;
      const code = entry.code as CreatePetFigure | undefined;
      if (typeof data?.driver === "string" && typeof code === "function") {
        registerPetFigureDriver(data.driver, code);
      }
    }
    this.drivers = {
      resolve: (driver: string) => resolvePetFigureDriver(driver),
      list: () => listPetFigureDrivers(),
    };
  }
}

export default PetWebModule;
