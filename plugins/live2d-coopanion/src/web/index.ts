/**
 * The web module of @penguinharness/live2d-coopanion: registers the Coopanion figure
 * driver on `Live2DWebModule.drivers`.
 */
import { Bind, Module } from "@prismshadow/penguin-core/kernel";
import { createFigure } from "./figure.js";
export * from "./driver.js";

@Module({
  contributes: {
    "Live2DWebModule.drivers": [
      {
        id: "live2d-coopanion.driver",
        driver: "@penguinharness/live2d-coopanion",
      },
    ],
  },
})
export class Live2DCoopanionWebModule {
  @Bind("live2d-coopanion.driver") driver = createFigure;
}

export default { modules: [Live2DCoopanionWebModule] } as const;
