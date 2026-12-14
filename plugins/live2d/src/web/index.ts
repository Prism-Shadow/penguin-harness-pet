import {
  Interface,
  Module,
  Provide,
  type ClassCtx,
  type Slot,
} from "@prismshadow/penguin-core/kernel";
import { createRegistry, type CreateFigure, type FigureDriverContribution } from "./sdk.js";
export * from "./sdk.js";

export interface Live2DDriversSlots {
  drivers: Slot<FigureDriverContribution, CreateFigure>;
}

@Interface()
export abstract class Live2DDrivers {
  abstract listLive2D(): readonly string[];
  abstract resolveLive2D(id: string): CreateFigure | undefined;
}

@Module({})
export class Live2DWebModule {
  @Provide() drivers!: Live2DDrivers;
  setup({ contributions }: ClassCtx) {
    const registry = createRegistry();
    for (const entry of contributions.drivers ?? []) {
      const data = entry.data as unknown as FigureDriverContribution;
      if (typeof data?.driver === "string" && typeof entry.code === "function") {
        registry.register(data.driver, entry.code as CreateFigure);
      }
    }
    this.drivers = { listLive2D: registry.list, resolveLive2D: registry.resolve };
  }
}
export default { modules: [Live2DWebModule] } as const;
