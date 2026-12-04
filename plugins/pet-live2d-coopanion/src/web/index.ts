/**
 * The web module of @penguinharness/pet-live2d-coopanion: registers the Coopanion figure
 * driver on `PetWebModule.drivers`.
 */
import { Bind, Module } from "@prismshadow/penguin-core/kernel";
import { createFigure } from "./figure.js";

export { createFigure, CoopanionFigure } from "./figure.js";
export type { PetFigureConfig, PetStage } from "./figure.js";

export const COOPANION_DRIVER_ID = "@penguinharness/pet-live2d-coopanion";

@Module({
  contributes: {
    "PetWebModule.drivers": [
      {
        id: "pet-live2d-coopanion.driver",
        driver: "@penguinharness/pet-live2d-coopanion",
      },
    ],
  },
})
export class PetCoopanionWebModule {
  @Bind("pet-live2d-coopanion.driver") driver = createFigure;
}

export default { modules: [PetCoopanionWebModule] } as const;
