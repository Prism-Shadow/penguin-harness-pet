export type {
  FigureConfig,
  FigureStage,
  FigureInstance,
  ModelSource,
} from "@penguinharness/live2d/sdk";
export { createFigure, CubismFigure } from "./figure.js";
export const CUBISM_DRIVER_ID = "@penguinharness/live2d-cubism";
export { CubismFigureModel } from "./cubism-model.js";
export type { MotionValues, CubismFigureModelOptions } from "./cubism-model.js";
