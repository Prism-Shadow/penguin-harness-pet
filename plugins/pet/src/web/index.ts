export {
  PetFigureDrivers,
  clearPetFigureDrivers,
  listPetFigureDrivers,
  registerPetFigureDriver,
  resolvePetFigureDriver,
} from "./contract.js";
export type {
  CreatePetFigure,
  FigureDriverModule,
  PetFigureConfig,
  PetFigureDriverContribution,
  PetFigureDriversSlots,
  PetFigureInstance,
  PetFigureLayout,
  PetStage,
} from "./contract.js";
import { PetWebModule } from "./module.js";
export { PetWebModule };
export {
  CheckInCard,
  HabitCard,
  PET_COPY,
  PetDialog,
  PetMenu,
  ShopCard,
  StatusCard,
  UsageCard,
  UsageGraph,
} from "./panel.js";
export { PetEmbedPage, PetPage, PetStageLayer } from "./stage-layer.js";
export {
  buildMultiPetPatch,
  defaultSlotX,
  normalizeMultiPet,
  petIdOf,
  resolveEffectiveHabits,
} from "./multi-pet.js";
export type {
  NormalizedPetPool,
  NormalizedShared,
  PetRecord,
  SharedPetDoc,
  StoredPetDoc,
} from "./multi-pet.js";
export type { PanelCallbacks, PanelState, PetLanguage, RoamArea, TalkFreq } from "./types.js";
export {
  addDays,
  dayWindow,
  formatTokens,
  heatLevel,
  localDay,
  readDailyUsage,
  weekStart,
} from "./usage.js";
export type { DayUsage } from "./usage.js";

export default { modules: [PetWebModule] } as const;
