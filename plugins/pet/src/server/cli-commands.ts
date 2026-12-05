/**
 * The pet's CLI commands (`penguin pet feed|name|say|status`). Reads and writes the active pet
 * and shared pantry through the same `PetStateChannel` the web UI uses, staying in sync for both
 * legacy `{ pet, mood }` and multi-pet `{ shared, pets, activePetId }` documents.
 */
import type { Command } from "commander";
import type { CliCommandProgram } from "@prismshadow/penguin-core/cli";
import type { PetInstanceState, PetState } from "./pet-state.js";
import type { PetStateChannel } from "./settings.js";

const DEFAULT_NAME = { en: "the pet", zh: "宠物" } as const;
const FULLNESS_PER_PORTION = 20;

/** Resolves the active pet id & entry plus shared pantry fields from a stored state document. */
function resolveActive(doc: PetState): {
  activeId: string | null;
  active: PetInstanceState;
  food: number;
  coins: number;
  hasMulti: boolean;
  hasPet: boolean;
} {
  const hasMulti =
    doc.pets !== undefined &&
    doc.pets !== null &&
    typeof doc.pets === "object" &&
    !Array.isArray(doc.pets);
  const entries = hasMulti
    ? Object.entries(doc.pets!).filter(([, v]) => v && typeof v === "object")
    : [];
  let activeId: string | null = null;
  let active: PetInstanceState = {};
  let hasPet = false;
  if (hasMulti) {
    if (entries.length > 0) {
      const match =
        (doc.activePetId && doc.pets?.[doc.activePetId]
          ? ([doc.activePetId, doc.pets[doc.activePetId]!] as const)
          : undefined) ?? entries[0]!;
      activeId = match[0];
      active = match[1];
      hasPet = true;
    }
  } else if (doc.pet) {
    active = {
      ...(doc.pet.name !== undefined ? { name: doc.pet.name } : {}),
      ...(doc.pet.fullness !== undefined ? { fullness: doc.pet.fullness } : {}),
      ...(doc.mood ? { mood: doc.mood } : {}),
    };
    hasPet = true;
  }
  const food = doc.shared?.food ?? doc.pet?.food ?? 0;
  const coins = doc.shared?.coins ?? doc.pet?.coins ?? 0;
  return { activeId, active, food, coins, hasMulti, hasPet };
}

function nameOf(doc: PetState, language: "en" | "zh"): string {
  const { active, hasMulti } = resolveActive(doc);
  return (hasMulti ? active.name : (active.name ?? doc.pet?.name)) ?? DEFAULT_NAME[language];
}

function statusLine(doc: PetState, language: "en" | "zh"): string {
  const { active, food, coins, hasMulti } = resolveActive(doc);
  const name = (hasMulti ? active.name : (active.name ?? doc.pet?.name)) ?? DEFAULT_NAME[language];
  const fullness = (hasMulti ? active.fullness : (active.fullness ?? doc.pet?.fullness)) ?? 0;
  const doing = hasMulti ? active.mood?.doing : (active.mood?.doing ?? doc.mood?.doing);
  if (language === "zh") {
    const mood = doing ? `，现在${doing}` : "";
    return `${name}：饱食度 ${fullness}/100，食物 ${food} 份，币 ${coins.toFixed(1)}${mood}`;
  }
  const mood = doing ? `, currently ${doing}` : "";
  return `${name}: fullness ${fullness}/100, food ${food}, coins ${coins.toFixed(1)}${mood}`;
}

/**
 * Fills `program` (the node the key `pet` locates) with the subcommands.
 */
export function registerPetCommands(
  program: CliCommandProgram,
  state: PetStateChannel,
  language: "en" | "zh",
): void {
  const root = program as unknown as Command;
  const zh = language === "zh";

  root
    .command("feed")
    .description(
      zh
        ? "喂宠物：吃一份仓里的食物，饱食度 +20"
        : "Feed the pet: eats one portion from its pantry, fullness +20",
    )
    .option("--portions <n>", zh ? "吃几份" : "how many portions to eat", "1")
    .action((opts: { portions: string }) => {
      const doc = state.read() as PetState;
      const portions = Number(opts.portions);
      if (!Number.isInteger(portions) || portions < 1) {
        process.stderr.write(
          zh ? "份数必须是正整数\n" : "the portions must be a positive whole number\n",
        );
        process.exitCode = 1;
        return;
      }
      const { activeId, active, food, hasMulti, hasPet } = resolveActive(doc);
      if (!hasPet) {
        process.stderr.write(
          zh ? "当前没有可喂食的宠物\n" : "no active pet to feed\n",
        );
        process.exitCode = 1;
        return;
      }
      if (food < portions) {
        process.stderr.write(
          zh
            ? `食物不够：库存 ${food} 份，在宠物的页面上用币买一些\n`
            : `not enough food: ${food} portion(s) left — buy some with coins on the pet's page\n`,
        );
        process.exitCode = 1;
        return;
      }
      const stored = (hasMulti ? active.fullness : (active.fullness ?? doc.pet?.fullness)) ?? 0;
      const nextFullness = Math.min(100, Math.max(0, stored + FULLNESS_PER_PORTION * portions));
      const nextFood = food - portions;
      const patch: Record<string, unknown> =
        hasMulti && activeId !== null
          ? { shared: { food: nextFood }, pets: { [activeId]: { fullness: nextFullness } } }
          : {
              pet: { fullness: nextFullness, food: nextFood },
              ...(doc.shared ? { shared: { food: nextFood } } : {}),
            };
      const next = state.merge(patch) as PetState;
      const after = resolveActive(next);
      process.stdout.write(
        zh
          ? `${nameOf(next, "zh")} 吃饱了：饱食度 ${after.active.fullness ?? 0}/100，食物 ${after.food} 份\n`
          : `${nameOf(next, "en")} ate: fullness ${after.active.fullness ?? 0}/100, ${after.food} portion(s) left\n`,
      );
    });

  root
    .command("name")
    .description(zh ? "给宠物起名" : "Name the pet")
    .argument("<name>", zh ? "宠物的名字" : "the pet's name")
    .action((name: string) => {
      const doc = state.read() as PetState;
      const { activeId, hasMulti } = resolveActive(doc);
      if (hasMulti && activeId === null) {
        process.stderr.write(zh ? "当前没有活跃宠物\n" : "no active pet\n");
        process.exitCode = 1;
        return;
      }
      state.merge(
        hasMulti && activeId !== null ? { pets: { [activeId]: { name } } } : { pet: { name } },
      );
      process.stdout.write(zh ? `它现在叫 ${name}\n` : `It is now named ${name}\n`);
    });

  root
    .command("say")
    .description(zh ? "让宠物说一句话（气泡）" : "Make the pet say one line (its bubble)")
    .argument("<text>", zh ? "要说的话" : "the line to say")
    .action((text: string) => {
      const doc = state.read() as PetState;
      const { activeId, hasMulti } = resolveActive(doc);
      if (hasMulti && activeId === null) {
        process.stderr.write(zh ? "当前没有活跃宠物\n" : "no active pet\n");
        process.exitCode = 1;
        return;
      }
      state.merge(
        hasMulti && activeId !== null
          ? { pets: { [activeId]: { mood: { bubble: text, doing: "idle" } } } }
          : { mood: { bubble: text, doing: "idle" } },
      );
      process.stdout.write(zh ? `它说：${text}\n` : `It says: ${text}\n`);
    });

  root
    .command("status")
    .description(zh ? "看宠物现在怎么样" : "How the pet is doing")
    .action(() => {
      const doc = state.read() as PetState;
      process.stdout.write(`${statusLine(doc, language)}\n`);
    });
}
