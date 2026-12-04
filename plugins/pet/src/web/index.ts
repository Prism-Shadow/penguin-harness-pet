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
  PetMenu,
  ShopCard,
  StatusCard,
  UsageCard,
  UsageGraph,
} from "./panel.js";
export { FolderPickerModal } from "./folder-picker.js";
export { CreatePetModal, PetCreatorForm } from "./pet-creator.js";
export {
  AppearanceCard,
  DangerZoneCard,
  PetIdentityCard,
  SharedHabitsCard,
} from "./settings-cards.js";
export { PetEmbedPage, PetPage, PetStageLayer } from "./stage-layer.js";
export {
  buildMultiPetPatch,
  createPetId,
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
export type { PanelState, PetLanguage, PetMenuCallbacks, RoamArea, TalkFreq } from "./types.js";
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
