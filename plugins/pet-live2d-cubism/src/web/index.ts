/**
 * The web module of @penguinharness/pet-live2d-cubism: registers the official Cubism
 * figure driver on `PetWebModule.drivers`.
 */
import { Bind, Module } from "@prismshadow/penguin-core/kernel";
import { createFigure, CubismPet } from "./figure.js";
import { PetModel } from "./pet-model.js";

export { createFigure, CubismPet } from "./figure.js";
export type { PetFigureConfig, PetStage } from "./figure.js";
export { PetModel } from "./pet-model.js";
export type { MotionValues, PetModelOptions } from "./pet-model.js";

export const CUBISM_DRIVER_ID = "@penguinharness/pet-live2d-cubism";

@Module({
  contributes: {
    "PetWebModule.drivers": [
      {
        id: "pet-live2d-cubism.driver",
        driver: "@penguinharness/pet-live2d-cubism",
      },
    ],
  },
})
export class PetCubismWebModule {
  @Bind("pet-live2d-cubism.driver") driver = createFigure;
}

export default { modules: [PetCubismWebModule] } as const;
