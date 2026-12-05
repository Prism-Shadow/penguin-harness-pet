/**
 * Single source of truth for built-in character display names and persona summaries,
 * shared by the server model catalog (`src/server/model-catalog.ts`) and web chat persona
 * resolution (`src/web/agent-chat.ts`).
 */
export interface BuiltinCharacterMeta {
  id: string;
  pack?: string;
  sampleDir?: string;
  name: string;
  nameZh: string;
  /** Short catalog description shown in the model picker. */
  summary: string;
  /** Concise persona blurb used when seeding a pet's chat session. */
  about: string;
}

const CUBISM_ABOUT = "an expressive Live2D character companion";

export const BUILTIN_CHARACTERS: readonly BuiltinCharacterMeta[] = [
  {
    id: "coopanion-whale",
    pack: "whale",
    name: "Sakana",
    nameZh: "大肥鱼",
    summary: "Chibi whale girl",
    about: "a cheerful chibi whale girl desktop companion",
  },
  {
    id: "coopanion-little-gemini",
    pack: "little-gemini",
    name: "Little Gemini",
    nameZh: "小哈基米",
    summary: "Chibi cat girl",
    about: "a lively chibi cat girl with star hairpins and fluffy cat ears",
  },
  {
    id: "coopanion-coo",
    pack: "coo",
    name: "Coo",
    nameZh: "Coo",
    summary: "Minimalist C-shaped pet",
    about: "a minimalist C-shaped desktop pet",
  },
  {
    id: "cubism-haru",
    sampleDir: "Haru",
    name: "Haru",
    nameZh: "小春",
    summary: "Live2D official sample",
    about: CUBISM_ABOUT,
  },
  {
    id: "cubism-hiyori",
    sampleDir: "Hiyori",
    name: "Hiyori",
    nameZh: "日和",
    summary: "Live2D official sample",
    about: CUBISM_ABOUT,
  },
  {
    id: "cubism-mao",
    sampleDir: "Mao",
    name: "Mao",
    nameZh: "真央",
    summary: "Live2D official sample",
    about: CUBISM_ABOUT,
  },
];

export function findBuiltinCharacter(
  modelId: string,
  pack: string,
): BuiltinCharacterMeta | undefined {
  if (modelId !== "") {
    const byModelId = BUILTIN_CHARACTERS.find((c) => c.id === modelId || c.pack === modelId);
    if (byModelId) return byModelId;
  }
  if (pack !== "") {
    return BUILTIN_CHARACTERS.find((c) => c.pack === pack || c.id === pack);
  }
  return undefined;
}
