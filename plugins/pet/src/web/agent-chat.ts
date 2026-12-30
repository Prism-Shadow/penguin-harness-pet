/**
 * Agent-driven dialogue for `@penguinharness/pet`.
 *
 * Keeps the desktop pet's conversation powered by a real PenguinHarness Agent session rather
 * than hardcoded canned lines, and resets the session automatically whenever the user switches
 * the pet's model/character (e.g. DeepSeek Chan -> Little Gemini) so the agent immediately
 * adopts the active character's identity without stale persona history.
 */
import { findBuiltinCharacter } from "./builtin-characters.js";
import type { PetLanguage } from "./types.js";

const PROJECTS_API = "/api/projects";
const DEFAULT_TIMEOUT_MS = 35_000;

export interface PetChatFigure {
  driver?: string;
  modelId?: string;
  pack?: string;
  characterName?: string;
  characterNameZh?: string;
  characterAbout?: string;
  [key: string]: unknown;
}

export interface PetChatDoc {
  pet?: {
    name?: string;
    figureNames?: Record<string, string>;
    fullness?: number;
    food?: number;
    projectId?: string;
    agentId?: string;
    chatSessionId?: string;
    chatFigureKey?: string;
    figure?: PetChatFigure;
  };
  mood?: {
    doing?: string;
  };
}

export interface ActiveCharacterInfo {
  name: string;
  nameZh: string;
  about: string;
}

/** Resolves the active character's display name and description from stored figure metadata. */
export function describeActiveCharacter(
  doc: PetChatDoc,
  lang: PetLanguage = "en",
): ActiveCharacterInfo & { displayName: string } {
  const fig = doc.pet?.figure ?? {};
  const explicitName = typeof fig.characterName === "string" ? fig.characterName.trim() : "";
  const explicitNameZh = typeof fig.characterNameZh === "string" ? fig.characterNameZh.trim() : "";
  const explicitAbout = typeof fig.characterAbout === "string" ? fig.characterAbout.trim() : "";
  const modelId = typeof fig.modelId === "string" ? fig.modelId.trim() : "";
  const pack = typeof fig.pack === "string" ? fig.pack.trim() : "";
  const known = findBuiltinCharacter(modelId, pack);

  const pick = (info: ActiveCharacterInfo) => ({
    ...info,
    displayName: lang === "zh" ? info.nameZh || info.name : info.name,
  });

  if (explicitName || explicitNameZh) {
    const name = explicitName || known?.name || explicitNameZh;
    const nameZh = explicitNameZh || known?.nameZh || name;
    return pick({
      name,
      nameZh,
      about: explicitAbout || known?.about || "a desktop companion character",
    });
  }
  if (known) return pick(known);
  if (pack) {
    return pick({ name: pack, nameZh: pack, about: "a custom desktop companion character" });
  }
  const petName =
    typeof doc.pet?.name === "string" && doc.pet.name.trim()
      ? doc.pet.name.trim()
      : lang === "zh"
        ? "宠物"
        : "Pet";
  return pick({ name: petName, nameZh: petName, about: "a desktop companion" });
}

/** Stable storage key for a figure's own name (`modelId`, else `driver[:pack]`, else `"none"`). */
export function figureNameKey(figure?: PetChatFigure): string {
  if (!figure) return "none";
  const modelId = typeof figure.modelId === "string" ? figure.modelId.trim() : "";
  if (modelId) return modelId;
  const driver = typeof figure.driver === "string" ? figure.driver.trim() : "";
  const pack = typeof figure.pack === "string" ? figure.pack.trim() : "";
  if (!driver || driver === "none") return "none";
  return pack ? `${driver}:${pack}` : driver;
}

/** Resolves the display name for `figure`: its saved per-figure nickname, else its own localized character name. */
export function resolveFigureName(
  doc: PetChatDoc,
  figure?: PetChatFigure,
  lang: PetLanguage = "en",
): string {
  const fig = figure ?? doc.pet?.figure;
  const key = figureNameKey(fig);
  const saved = doc.pet?.figureNames?.[key];
  if (typeof saved === "string" && saved.trim()) return saved.trim();
  return describeActiveCharacter({ pet: { figure: fig } }, lang).displayName;
}

/**
 * Stable identity key for the active pet persona. Any change to the model, pack, character, or
 * pet name produces a new key so the next turn starts a clean Agent session with the new persona.
 */
export function figureIdentityKey(doc: PetChatDoc): string {
  const pet = doc.pet ?? {};
  const fig = pet.figure ?? {};
  const character = describeActiveCharacter(doc);
  return [
    typeof fig.driver === "string" ? fig.driver.trim() : "",
    typeof fig.modelId === "string" ? fig.modelId.trim() : "",
    typeof fig.pack === "string" ? fig.pack.trim() : "",
    character.name,
    typeof pet.name === "string" ? pet.name.trim() : "",
  ].join("|");
}

/** Builds the message sent to the Agent, seeding character context on the first turn of a session. */
export function buildPetPrompt(opts: {
  doc: PetChatDoc;
  userMessage: string;
  lang: PetLanguage;
  isFirstTurn: boolean;
}): string {
  const trimmed = opts.userMessage.trim();
  if (!opts.isFirstTurn) return trimmed;

  const pet = opts.doc.pet ?? {};
  const character = describeActiveCharacter(opts.doc, opts.lang);
  const nickname =
    typeof pet.name === "string" && pet.name.trim() ? pet.name.trim() : character.displayName;
  const fullness = typeof pet.fullness === "number" ? Math.round(pet.fullness) : 80;
  const doing = typeof opts.doc.mood?.doing === "string" ? opts.doc.mood.doing : "idle";
  const replyLang = opts.lang === "zh" ? "Chinese" : "English";
  const charLabel =
    character.nameZh && character.nameZh !== character.name
      ? `${character.nameZh} / ${character.name}`
      : character.name;

  return [
    `[Desktop Pet Context]`,
    `You are currently speaking as the user's desktop companion.`,
    `- Pet name: ${nickname}`,
    `- Active character appearance: ${charLabel} (${character.about})`,
    `- Current status: fullness ${fullness}/100, mood ${doing}`,
    `- Stay strictly in character as ${charLabel} (do NOT claim to be any other character).`,
    `- Reply in ${replyLang} with 1-2 short, natural sentences suitable for a small speech bubble.`,
    `- Output plain text only (no markdown, no code blocks, no tool calls unless explicitly asked).`,
    ``,
    trimmed,
  ].join("\n");
}

export interface PetAgentTarget {
  projectId: string;
  agentId: string;
}

/**
 * Resolves which Project + Agent owns the pet's conversation from explicit binding only.
 * Throws `PetAgentError` (`code: "no_agent"`) when no chat Agent is bound so a pet never
 * silently sends messages to an unrelated Agent.
 */
export async function resolvePetAgent(
  doc: PetChatDoc,
  _fetchImpl: typeof fetch = fetch,
): Promise<PetAgentTarget> {
  const savedAgent =
    typeof doc.pet?.agentId === "string" && doc.pet.agentId.trim() ? doc.pet.agentId.trim() : null;
  if (!savedAgent) {
    throw new PetAgentError("No chat agent bound to this pet", { code: "no_agent" });
  }
  const savedProject =
    typeof doc.pet?.projectId === "string" && doc.pet.projectId.trim()
      ? doc.pet.projectId.trim()
      : "default_project";
  return { projectId: savedProject, agentId: savedAgent };
}

interface StreamLike {
  readonly readyState?: number;
  onmessage: ((ev: MessageEvent<string>) => void) | null;
  onerror: ((ev: Event) => void) | null;
  addEventListener(type: string, listener: (ev: MessageEvent<string>) => void): void;
  close(): void;
}

export interface AskPetAgentOptions {
  doc: PetChatDoc;
  userMessage: string;
  lang: PetLanguage;
  onDelta?: (text: string) => void;
  onSessionReady?: (sessionId: string, figureKey: string) => void;
  fetchImpl?: typeof fetch;
  createEventSource?: (url: string) => StreamLike;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface AskPetAgentResult {
  text: string;
  sessionId: string;
  figureKey: string;
}

export class PetAgentError extends Error {
  readonly status?: number;
  readonly code?: string;
  constructor(message: string, opts?: { status?: number; code?: string }) {
    super(message);
    this.name = "PetAgentError";
    if (opts?.status !== undefined) this.status = opts.status;
    if (opts?.code !== undefined) this.code = opts.code;
  }
}

/** Formats an Agent chat failure into a concise user-facing message. */
export function formatPetChatError(err: unknown, lang: PetLanguage): string {
  const code = err instanceof PetAgentError ? err.code : undefined;
  const status = err instanceof PetAgentError ? err.status : undefined;
  if (code === "no_agent") {
    return lang === "zh"
      ? "当前宠物尚未绑定对话 Agent，请先在设置中选择一个 Agent。"
      : "No chat agent is bound to this pet yet. Pick an agent in Settings first.";
  }
  if (code === "no_default_model") {
    return lang === "zh"
      ? "当前项目未配置默认模型，请先到「模型」页面配置默认模型。"
      : "No default model is configured for this project. Set a default model on the Models page first.";
  }
  if (code === "unauthorized" || status === 401) {
    return lang === "zh"
      ? "登录状态已失效，请重新登录。"
      : "Session expired. Please sign in again.";
  }
  const detail = err instanceof Error && err.message ? err.message : "";
  if (detail) {
    return lang === "zh" ? `对话失败：${detail}` : `Chat failed: ${detail}`;
  }
  return lang === "zh"
    ? "对话失败，请检查 Agent 与模型配置。"
    : "Chat failed. Check the agent and model configuration.";
}

async function createAgentSession(
  target: PetAgentTarget,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetchImpl(
    `${PROJECTS_API}/${encodeURIComponent(target.projectId)}/agents/${encodeURIComponent(target.agentId)}/sessions`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      ...(signal ? { signal } : {}),
      body: JSON.stringify({}),
    },
  );
  const body = (await res.json().catch(() => ({}))) as {
    session?: { sessionId?: string };
    error?: { code?: string; message?: string };
    message?: string;
  };
  if (!res.ok || !body.session?.sessionId) {
    throw new PetAgentError(
      body.error?.message || body.message || `Could not start agent session (${res.status})`,
      { status: res.status, code: body.error?.code },
    );
  }
  return body.session.sessionId;
}

function linkAbortAndTimeout(
  timeoutMs: number,
  outerSignal?: AbortSignal,
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const onOuterAbort = () => controller.abort();
  if (outerSignal?.aborted) {
    controller.abort();
  } else {
    outerSignal?.addEventListener("abort", onOuterAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return {
    controller,
    cleanup: () => {
      clearTimeout(timer);
      outerSignal?.removeEventListener("abort", onOuterAbort);
    },
  };
}

interface TracePosition {
  fileIndex: number;
  ordinal: number;
}

interface ChatRecord {
  tracePosition?: TracePosition;
  type?: string;
  origin?: unknown;
  payload?: {
    type?: string;
    role?: string;
    event_type?: string;
    text?: string;
    status?: string;
    error_code?: string;
    error_message?: string;
  };
}

function completedReply(
  records: ChatRecord[],
  prompt: string,
  after: TracePosition | null,
): string {
  let inTask = false;
  let matched = false;
  let text = "";
  for (const { type, payload, tracePosition } of records) {
    if (
      after &&
      (!tracePosition ||
        tracePosition.fileIndex < after.fileIndex ||
        (tracePosition.fileIndex === after.fileIndex && tracePosition.ordinal <= after.ordinal))
    )
      continue;
    if (type === "event_msg" && payload?.type === "task_begin") {
      inTask = true;
      matched = false;
      text = "";
    } else if (inTask && type === "model_msg" && payload?.type === "text") {
      if (payload.role === "user" && payload.text === prompt) matched = true;
      if (matched && payload.role === "assistant") text = payload.text?.trim() ?? "";
    } else if (type === "event_msg" && payload?.type === "task_end") {
      if (matched) return text;
      inTask = false;
    }
  }
  return "";
}

/**
 * Sends one turn to the pet's Agent session and streams the reply back in real time.
 * Starts a fresh session whenever the bound Agent or `figureIdentityKey(doc)` changes.
 */
export async function askPetAgent(opts: AskPetAgentOptions): Promise<AskPetAgentResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const createES =
    opts.createEventSource ?? ((url: string) => new EventSource(url, { withCredentials: true }));
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const target = await resolvePetAgent(opts.doc, fetchImpl);
  const figureKey = `${target.projectId}/${target.agentId}|${figureIdentityKey(opts.doc)}`;
  const savedSession =
    typeof opts.doc.pet?.chatSessionId === "string" && opts.doc.pet.chatSessionId.trim()
      ? opts.doc.pet.chatSessionId.trim()
      : null;
  const canReuse = savedSession !== null && opts.doc.pet?.chatFigureKey === figureKey;

  const createSessionWithTimeout = async (): Promise<string> => {
    const { controller, cleanup } = linkAbortAndTimeout(timeoutMs, opts.signal);
    try {
      return await createAgentSession(target, fetchImpl, controller.signal);
    } finally {
      cleanup();
    }
  };

  const sessionId = canReuse ? savedSession : await createSessionWithTimeout();

  const runTurn = async (
    sid: string,
    firstTurn: boolean,
  ): Promise<{ text: string; sessionId: string }> => {
    const prompt = buildPetPrompt({
      doc: opts.doc,
      userMessage: opts.userMessage,
      lang: opts.lang,
      isFirstTurn: firstTurn,
    });

    const turnController = new AbortController();
    const sessionUrl = `/api/sessions/${encodeURIComponent(sid)}`;
    const stream = createES(`${sessionUrl}/stream`);
    // Read only the most recent turns. A long conversation may exceed the full-history limit.
    const history = async (tailLimit: number): Promise<ChatRecord[]> => {
      const response = await fetchImpl(`${sessionUrl}/messages?tailLimit=${tailLimit}`, {
        credentials: "same-origin",
        signal: turnController.signal,
        cache: "no-store",
      });
      if (!response.ok) {
        throw new PetAgentError(`Could not read session (${response.status})`, {
          status: response.status,
        });
      }
      const body = (await response.json()) as { messages: ChatRecord[] };
      return body.messages.filter((rec) => !Array.isArray(rec.origin) || !rec.origin.length);
    };
    let partialText = "";
    let finalText = "";
    let errorMessage = "";
    let errorCode: string | undefined;
    let postSent = false;
    let markReady!: () => void;
    const ready = new Promise<void>((resolve) => {
      markReady = resolve;
    });
    let sawTurnStart = false;
    let taskAccepted = false;
    let taskEnded = false;
    let settled = false;

    let historyStart: TracePosition | null | undefined = null;
    let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
    let recovering = false;
    let recoveryDelay = 1500;

    let resolveDone!: (value: string) => void;
    let rejectDone!: (err: Error) => void;
    const donePromise = new Promise<string>((resolve, reject) => {
      resolveDone = resolve;
      rejectDone = reject;
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const teardown = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      clearTimeout(recoveryTimer);
      turnController.abort();
      opts.signal?.removeEventListener("abort", onAbort);
      stream.close();
    };
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      if (err) rejectDone(err);
      else resolveDone((finalText || partialText).trim());
    };
    // An accepted task can finish during a dropped stream. Never resend its input.
    const recover = async () => {
      if (settled || recovering || !taskAccepted) return;
      if (historyStart === undefined) {
        if (taskEnded) finish();
        return;
      }
      recovering = true;
      clearTimeout(recoveryTimer);
      try {
        const reply = completedReply(await history(2), prompt, historyStart);
        if (settled) return;
        if (reply) {
          finalText = reply;
          finish();
          return;
        }
      } catch {
        // A history failure after acceptance must never trigger a fresh session and POST.
      } finally {
        recovering = false;
      }
      if (settled) return;
      if (taskEnded) finish();
      else {
        recoveryDelay = Math.min(recoveryDelay * 2, 10_000);
        recoveryTimer = setTimeout(recover, recoveryDelay);
      }
    };
    const maybeComplete = () => {
      if (!taskAccepted || !taskEnded) return;
      if (finalText || errorMessage) finish();
      else void recover();
    };
    const onAbort = () => {
      turnController.abort();
      finish(new Error("aborted"));
    };

    if (opts.signal?.aborted) {
      teardown();
      throw new Error("aborted");
    }
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    timer = setTimeout(() => {
      turnController.abort();
      finish(
        taskAccepted && finalText ? undefined : new Error("Timed out waiting for agent reply"),
      );
    }, timeoutMs);

    // A fresh subscription starts with a snapshot. A prior task can still hold the
    // session after task_end, and running snapshots can repeat without a new task.
    stream.addEventListener("server_event", (ev: MessageEvent<string>) => {
      if (settled || taskEnded) return;
      let data: { type?: string; state?: string; queued?: number };
      try {
        data = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (data.type === "resync_required" && taskAccepted) void recover();
      if (data.type !== "task_state") return;
      if (!postSent) {
        if (data.state === "idle" && !data.queued) markReady();
      } else if (data.state === "running") {
        sawTurnStart = true;
      } else if (data.state === "idle" && sawTurnStart) {
        taskEnded = true;
        maybeComplete();
      }
    });

    stream.onmessage = (ev: MessageEvent<string>) => {
      if (!postSent || settled || taskEnded) return;
      let rec: ChatRecord;
      try {
        rec = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (Array.isArray(rec.origin) && rec.origin.length > 0) return;

      if (rec.type === "event_msg" && rec.payload?.type === "task_begin") {
        sawTurnStart = true;
      }
      if (!sawTurnStart) return;

      if (rec.type === "model_msg" && rec.payload?.role === "assistant") {
        if (rec.payload.type === "partial_text" && typeof rec.payload.text === "string") {
          if (rec.payload.event_type === "start") {
            partialText = rec.payload.text;
          } else if (rec.payload.event_type === "delta") {
            partialText += rec.payload.text;
          }
          if (partialText.trim()) opts.onDelta?.(partialText.trim());
        } else if (rec.payload.type === "text" && typeof rec.payload.text === "string") {
          finalText = rec.payload.text.trim();
          if (finalText) opts.onDelta?.(finalText);
        }
      } else if (rec.type === "event_msg") {
        if (rec.payload?.type === "request_end") {
          if (rec.payload.status === "fatal" || rec.payload.status === "retryable") {
            if (typeof rec.payload.error_message === "string") {
              errorMessage = rec.payload.error_message;
            }
            if (typeof rec.payload.error_code === "string") {
              errorCode = rec.payload.error_code;
            }
          }
        }
      }
    };

    stream.onerror = () => {
      if (stream.readyState === 2 && !postSent) markReady();
      if (taskAccepted) void recover();
    };

    try {
      await Promise.race([ready, donePromise]);
      // A repeated prompt must never match a reply from before this POST. Reading
      // here also preserves 404/410 recovery when EventSource hides the HTTP status.
      if (!firstTurn) {
        try {
          const last = (await history(1)).at(-1);
          historyStart = last ? last.tracePosition : null;
        } catch (err) {
          if (err instanceof PetAgentError && err.status !== 413) throw err;
          // Keep streaming when a baseline is unavailable. Never guess from older turns.
          historyStart = undefined;
        }
      }
      if (settled) return { text: await donePromise, sessionId: sid };
      if (stream.readyState === 2) throw new Error("Agent stream closed before ready");
      postSent = true;
      const postRes = await fetchImpl(`${sessionUrl}/tasks`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        signal: turnController.signal,
        body: JSON.stringify({
          input: [{ type: "text", text: prompt }],
        }),
      });

      if (!postRes.ok) {
        const errBody = (await postRes.json().catch(() => ({}))) as {
          error?: { code?: string; message?: string };
          message?: string;
        };
        throw new PetAgentError(
          errBody.error?.message || errBody.message || `Agent request failed (${postRes.status})`,
          { status: postRes.status, code: errBody.error?.code },
        );
      }

      const okBody = (await postRes.json().catch(() => ({}))) as { sessionId?: string };
      if (settled) return { text: await donePromise, sessionId: sid };
      const activeSid =
        typeof okBody.sessionId === "string" && okBody.sessionId.trim()
          ? okBody.sessionId.trim()
          : sid;
      if (firstTurn || activeSid !== sid) {
        opts.onSessionReady?.(activeSid, figureKey);
      }
      taskAccepted = true;
      recoveryTimer = setTimeout(recover, recoveryDelay);
      maybeComplete();

      const reply = await donePromise;
      if (!reply) {
        throw new PetAgentError(errorMessage || "Agent returned an empty reply", {
          code: errorCode,
        });
      }
      return { text: reply, sessionId: activeSid };
    } finally {
      settled = true;
      teardown();
    }
  };

  try {
    const out = await runTurn(sessionId, !canReuse);
    return { text: out.text, sessionId: out.sessionId, figureKey };
  } catch (err) {
    const status = (err as { status?: number } | null)?.status;
    if (canReuse && (status === 404 || status === 410)) {
      const out = await runTurn(await createSessionWithTimeout(), true);
      return { text: out.text, sessionId: out.sessionId, figureKey };
    }
    throw err;
  }
}
