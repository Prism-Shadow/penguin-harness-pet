/**
 * The web module of @penguinharness/live2d-cubism: registers the official Cubism
 * figure driver on `Live2DWebModule.drivers`.
 */
import { Bind, Module } from "@prismshadow/penguin-core/kernel";
import { createFigure } from "./figure.js";
export * from "./driver.js";

@Module({
  contributes: {
    "Live2DWebModule.drivers": [
      {
        id: "live2d-cubism.driver",
        driver: "@penguinharness/live2d-cubism",
      },
    ],
  },
})
export class Live2DCubismWebModule {
  @Bind("live2d-cubism.driver") driver = createFigure;
}

export default { modules: [Live2DCubismWebModule] } as const;
