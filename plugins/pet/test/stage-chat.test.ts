/**
 * - Given a first reply, when the second turn completes without deltas, show its final text.
 * - Given a streaming reply, when a timer fires and the request fails, retain the partial text
 *   and the user's next draft.
 * - Given a failed follow-up without text, restore the original draft and previous reply.
 * - Given a touch turn, when the user changes character, keep the draft and ignore late deltas.
 */
import { describe, expect, it } from "vitest";
import { chatBubble, emptyChat, stageChat } from "../src/web/stage-chat.js";

function submit(text: string, state = emptyChat) {
  return stageChat(stageChat(state, { type: "edit", text }), { type: "start", fromComposer: true });
}

describe("pet stage chat", () => {
  it("displays consecutive final replies even without streaming deltas", () => {
    const first = stageChat(submit("hello"), { type: "success", text: "Hi" });
    expect(chatBubble(first)).toBe("Hi");
    const next = submit("again", first);
    expect(chatBubble(next)).not.toBe("Hi");
    const second = stageChat(next, { type: "success", text: "Welcome back" });
    expect(chatBubble(second)).toBe("Welcome back");
    expect(chatBubble(stageChat(second, { type: "expire" }))).toBeNull();
  });

  it("preserves partial output and a newer draft across expiry and failure", () => {
    const stream = stageChat(submit("hello"), { type: "delta", text: "Hi there" });
    const typing = stageChat(stream, { type: "edit", text: "new draft" });
    const lateTimer = stageChat(typing, { type: "expire" });
    expect(chatBubble(lateTimer)).toBe("Hi there");
    const failed = stageChat(lateTimer, { type: "failure", text: "Offline" });
    expect(chatBubble(failed)).toBe("Hi there");
    expect(failed.draft).toBe("new draft");
    expect(failed.error).toBe("Offline");
    expect(stageChat(failed, { type: "dismissError" }).error).toBeNull();
  });

  it("restores the unsent follow-up and previous reply after an early failure", () => {
    const first = stageChat(submit("hello"), { type: "success", text: "Hi" });
    const failed = stageChat(submit("again", first), { type: "failure", text: "Offline" });
    expect(failed.draft).toBe("again");
    expect(chatBubble(failed)).toBe("Hi");
    expect(submit("retry", failed).error).toBeNull();
  });

  it("leaves the composer intact when a touch turn is cancelled by a character change", () => {
    const draft = stageChat(emptyChat, { type: "edit", text: "unfinished" });
    const touch = stageChat(draft, { type: "start", fromComposer: false });
    const reset = stageChat(touch, { type: "reset" });
    expect(reset.draft).toBe("unfinished");
    expect(chatBubble(stageChat(reset, { type: "delta", text: "late" }))).toBeNull();
  });
});
