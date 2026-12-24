/**
 * - When two transports deliver interleaved writes, each subscriber sees each write once.
 * - With no channel, same-origin window updates still work and foreign messages are ignored.
 * - When a new update arrives mid-read, subscribers share a fresh read even if the old one ends.
 * - After an ambiguous write failure, a retry must not reuse a pre-write read.
 */
import { afterEach, expect, it, vi } from "vitest";
import {
  fetchPetDoc,
  notifyPetStateUpdated,
  patchPetDoc,
  subscribePetStateUpdated,
} from "../src/web/model-client.js";

afterEach(() => vi.unstubAllGlobals());

function stubWindow() {
  const origin = "https://pet.test";
  const target = Object.assign(new EventTarget(), {
    location: { origin },
    postMessage: vi.fn(),
  });
  vi.stubGlobal("window", target);
  return (data: unknown, from = origin) =>
    target.dispatchEvent(new MessageEvent("message", { data, origin: from }));
}

it("delivers interleaved writes once each across both transports", () => {
  const deliver = stubWindow();
  const messages: unknown[] = [];
  let broadcast!: (data: unknown) => void;
  vi.stubGlobal(
    "BroadcastChannel",
    class {
      set onmessage(receive: (event: MessageEvent) => void) {
        broadcast = (data) => receive(new MessageEvent("message", { data }));
      }
      postMessage(data: unknown) {
        messages.push(data);
      }
      close() {}
    },
  );
  const stage = vi.fn();
  const dashboard = vi.fn();
  const stopStage = subscribePetStateUpdated(stage);
  const stop = subscribePetStateUpdated(dashboard);
  const first = notifyPetStateUpdated({ catalogChanged: false });
  const second = notifyPetStateUpdated();
  broadcast(messages[0]);
  deliver(vi.mocked(window.postMessage).mock.calls[1]![0]);
  deliver(vi.mocked(window.postMessage).mock.calls[0]![0]);
  broadcast(messages[1]);
  expect(dashboard).toHaveBeenCalledTimes(2);
  expect(dashboard).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({ id: first, catalogChanged: false }),
  );
  expect(dashboard).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({ id: second, catalogChanged: true }),
  );
  stop();
  deliver({ type: "pet:state-updated" });
  stopStage();
  expect(stage).toHaveBeenCalledTimes(3);
  expect(dashboard).toHaveBeenCalledTimes(2);
});

it("accepts same-origin updates without a channel and ignores unrelated messages", () => {
  const deliver = stubWindow();
  vi.stubGlobal("BroadcastChannel", undefined);
  const update = vi.fn();
  const stop = subscribePetStateUpdated(update);
  const message = { type: "pet:state-updated" };
  deliver(message, "https://other.test");
  deliver({ type: "other" });
  expect(update).not.toHaveBeenCalled();
  deliver(message);
  stop();
  deliver(message);
  expect(update).toHaveBeenCalledTimes(1);
});

it("shares a new read after a notification even when the older read finishes first", async () => {
  const deliver = stubWindow();
  vi.stubGlobal("BroadcastChannel", undefined);
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ state: { activePetId: "old" } }))
    .mockReturnValueOnce(pending);
  vi.stubGlobal("fetch", fetch);
  const old = fetchPetDoc();
  const reads: ReturnType<typeof fetchPetDoc>[] = [];
  const stop = subscribePetStateUpdated(() => reads.push(fetchPetDoc()));
  deliver({ type: "pet:state-updated" });
  stop();
  expect(await old).toEqual({ activePetId: "old" });
  reads.push(fetchPetDoc());
  finish(Response.json({ state: { activePetId: "new" } }));
  expect(await Promise.all(reads)).toEqual([{ activePetId: "new" }, { activePetId: "new" }]);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("retries with a fresh read after a lost write response", async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetch = vi
    .fn()
    .mockReturnValueOnce(pending)
    .mockRejectedValueOnce(new Error("lost response"))
    .mockResolvedValueOnce(Response.json({ state: { activePetId: "saved" } }));
  vi.stubGlobal("fetch", fetch);
  const previous = fetchPetDoc();
  expect(await patchPetDoc({ activePetId: "saved" })).toBeNull();
  const retry = fetchPetDoc();
  finish(Response.json({ state: {} }));
  expect(await retry).toEqual({ activePetId: "saved" });
  await previous;
});
