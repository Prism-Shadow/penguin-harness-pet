import { describe, expect, it, vi } from "vitest";
import {
  askPetAgent,
  buildPetPrompt,
  describeActiveCharacter,
  figureIdentityKey,
  figureNameKey,
  formatPetChatError,
  PetAgentError,
  resolveFigureName,
  resolvePetAgent,
  type PetChatDoc,
} from "../src/web/agent-chat.js";

describe("pet agent-chat persona & identity", () => {
  it("resolves Little Gemini vs DeepSeek Chan character identity cleanly", () => {
    const geminiDoc: PetChatDoc = {
      pet: {
        name: "Mochi",
        figure: {
          driver: "@penguinharness/pet-live2d-coopanion",
          modelId: "coopanion-little-gemini",
          pack: "little-gemini",
        },
      },
    };
    const whaleDoc: PetChatDoc = {
      pet: {
        name: "Mochi",
        figure: {
          driver: "@penguinharness/pet-live2d-coopanion",
          modelId: "coopanion-whale",
          pack: "whale",
        },
      },
    };

    const gemini = describeActiveCharacter(geminiDoc);
    expect(gemini.name).toBe("Little Gemini");
    expect(gemini.about).toContain("cat girl");
    expect(gemini.about).not.toContain("whale");

    // modelId takes precedence over a stale pack field, and bare pack aliases work as modelId.
    expect(
      describeActiveCharacter({ pet: { figure: { modelId: "cubism-haru", pack: "whale" } } }).name,
    ).toBe("Haru");
    expect(describeActiveCharacter({ pet: { figure: { modelId: "whale" } } }).name).toBe("Sakana");

    expect(figureIdentityKey(geminiDoc)).not.toBe(figureIdentityKey(whaleDoc));

    const prompt = buildPetPrompt({
      doc: geminiDoc,
      userMessage: "你好呀",
      lang: "zh",
      isFirstTurn: true,
    });
    expect(prompt).toContain("Little Gemini");
    expect(prompt).toContain("Mochi");
    expect(prompt).not.toContain("鱼");
    expect(prompt).toContain("你好呀");

    const followUp = buildPetPrompt({
      doc: geminiDoc,
      userMessage: "今天怎么样",
      lang: "zh",
      isFirstTurn: false,
    });
    expect(followUp).toBe("今天怎么样");
  });

  it("requires an explicit agentId binding and refuses to guess unrelated agents", async () => {
    const saved = await resolvePetAgent({
      pet: { projectId: "proj_1", agentId: "pet" },
    });
    expect(saved).toEqual({ projectId: "proj_1", agentId: "pet" });

    let caught: unknown;
    try {
      await resolvePetAgent({});
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(PetAgentError);
    expect((caught as PetAgentError).code).toBe("no_agent");
    expect(formatPetChatError(caught, "zh")).toContain("Agent");
    expect(formatPetChatError(caught, "en")).toContain("agent");
  });

  it("starts a fresh agent session when figure changes and streams assistant reply", async () => {
    const postedPrompts: string[] = [];
    const createdSessions: string[] = [];
    const listeners = new Map<string, (ev: MessageEvent<string>) => void>();
    let onMessage: ((ev: MessageEvent<string>) => void) | null = null;

    const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/projects/default_project/agents/pet/sessions" && init?.method === "POST") {
        const sid = `sess_${createdSessions.length + 1}`;
        createdSessions.push(sid);
        return new Response(JSON.stringify({ session: { sessionId: sid } }), { status: 201 });
      }
      if (url.endsWith("/tasks") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { input: Array<{ text: string }> };
        postedPrompts.push(body.input[0]!.text);
        queueMicrotask(() => {
          listeners.get("server_event")?.(
            new MessageEvent("server_event", {
              data: JSON.stringify({ type: "task_state", state: "running" }),
            }),
          );
          onMessage?.(
            new MessageEvent("message", {
              data: JSON.stringify({
                type: "model_msg",
                payload: {
                  type: "partial_text",
                  role: "assistant",
                  event_type: "start",
                  text: "喵~ ",
                },
              }),
            }),
          );
          onMessage?.(
            new MessageEvent("message", {
              data: JSON.stringify({
                type: "model_msg",
                payload: {
                  type: "partial_text",
                  role: "assistant",
                  event_type: "delta",
                  text: "我是小哈基米！",
                },
              }),
            }),
          );
          onMessage?.(
            new MessageEvent("message", {
              data: JSON.stringify({
                type: "model_msg",
                payload: {
                  type: "text",
                  role: "assistant",
                  text: "喵~ 我是小哈基米！",
                },
              }),
            }),
          );
          onMessage?.(
            new MessageEvent("message", {
              data: JSON.stringify({
                type: "event_msg",
                payload: { type: "task_end" },
              }),
            }),
          );
        });
        return new Response(JSON.stringify({ sessionId: "sess_1" }), { status: 202 });
      }
      return new Response("not found", { status: 404 });
    });

    const createES = () => ({
      get onmessage() {
        return onMessage;
      },
      set onmessage(fn) {
        onMessage = fn;
      },
      onerror: null,
      addEventListener(type: string, fn: (ev: MessageEvent<string>) => void) {
        listeners.set(type, fn);
      },
      close: vi.fn(),
    });

    const deltas: string[] = [];
    const sessionsReady: Array<[string, string]> = [];

    const doc: PetChatDoc = {
      pet: {
        name: "Gemini",
        projectId: "default_project",
        agentId: "pet",
        // Stale whale session must NOT be reused after switching to Little Gemini
        chatSessionId: "old_whale_session",
        chatFigureKey: "@penguinharness/pet-live2d-coopanion|coopanion-whale|whale|DeepSeek Chan|Pingu",
        figure: {
          driver: "@penguinharness/pet-live2d-coopanion",
          modelId: "coopanion-little-gemini",
          pack: "little-gemini",
          characterName: "Little Gemini",
          characterAbout: "Chibi cat girl",
        },
      },
    };

    const result = await askPetAgent({
      doc,
      userMessage: "你是谁？",
      lang: "zh",
      onDelta: (t) => deltas.push(t),
      onSessionReady: (sid, key) => sessionsReady.push([sid, key]),
      fetchImpl: fakeFetch as unknown as typeof fetch,
      createEventSource: createES,
    });

    expect(createdSessions).toEqual(["sess_1"]);
    expect(sessionsReady).toHaveLength(1);
    expect(sessionsReady[0]![0]).toBe("sess_1");
    expect(postedPrompts[0]).toContain("Little Gemini");
    expect(postedPrompts[0]).toContain("你是谁？");
    expect(deltas).toContain("喵~");
    expect(result.text).toBe("喵~ 我是小哈基米！");
  });

  it("surfaces no_default_model session errors with a clear localized message", async () => {
    const fakeFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "no_default_model",
            message: "This Project has no default model.",
          },
        }),
        { status: 400 },
      ),
    );

    let caught: unknown;
    try {
      await askPetAgent({
        doc: { pet: { projectId: "default_project", agentId: "pet" } },
        userMessage: "hi",
        lang: "zh",
        fetchImpl: fakeFetch as unknown as typeof fetch,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(PetAgentError);
    expect((caught as PetAgentError).code).toBe("no_default_model");
    expect((caught as PetAgentError).status).toBe(400);
    expect(formatPetChatError(caught, "zh")).toContain("默认模型");
    expect(formatPetChatError(caught, "en")).toContain("default model");
  });

  it("gives each figure its own default name and respects per-figure nicknames", () => {
    const whale = {
      driver: "@penguinharness/pet-live2d-coopanion",
      modelId: "coopanion-whale",
      pack: "whale",
    };
    const gemini = {
      driver: "@penguinharness/pet-live2d-coopanion",
      modelId: "coopanion-little-gemini",
      pack: "little-gemini",
    };
    const haru = {
      driver: "@penguinharness/pet-live2d-cubism",
      modelId: "cubism-haru",
    };

    expect(figureNameKey(whale)).toBe("coopanion-whale");
    expect(figureNameKey(gemini)).toBe("coopanion-little-gemini");
    expect(resolveFigureName({}, whale, "en")).toBe("Sakana");
    expect(resolveFigureName({}, whale, "zh")).toBe("大肥鱼");
    expect(resolveFigureName({}, gemini, "en")).toBe("Little Gemini");
    expect(resolveFigureName({}, gemini, "zh")).toBe("小哈基米");
    expect(resolveFigureName({}, haru, "en")).toBe("Haru");
    expect(resolveFigureName({}, haru, "zh")).toBe("小春");

    const docWithCustom: PetChatDoc = {
      pet: {
        name: "Sakana",
        figureNames: { "coopanion-little-gemini": "米米" },
        figure: whale,
      },
    };
    expect(resolveFigureName(docWithCustom, gemini, "zh")).toBe("米米");
    expect(resolveFigureName(docWithCustom, haru, "zh")).toBe("小春");
  });
});
