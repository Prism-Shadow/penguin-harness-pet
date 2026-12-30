import { describe, expect, it, vi } from "vitest";
import { cleanPetData } from "../src/web/cleanup.js";
import { STATE_API } from "../src/web/model-client.js";

const request = {
  petId: "pip",
  petState: true,
  chatSession: false,
  sharedState: false,
  driverConfigs: false,
  downloadedModels: false,
};
const remaining = { pets: { other: { name: "Sakana" } } };

describe("scoped pet cleanup", () => {
  it("reconciles a lost response against fresh state without repeating the deletion", async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("", { status: 502 }))
      .mockResolvedValueOnce(Response.json({ state: remaining }));
    expect(await cleanPetData(request, send)).toEqual(remaining);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0]?.[1]?.body).toBe(JSON.stringify(request));
    expect(send).toHaveBeenLastCalledWith(STATE_API, {
      credentials: "same-origin",
      cache: "no-store",
    });
  });
  it("does not report success if the pet still exists or state is unavailable", async () => {
    for (const body of [
      { state: { pets: { pip: { name: "Pip" } } } },
      {},
      { state: { pets: [] } },
    ]) {
      const send = vi
        .fn<typeof fetch>()
        .mockRejectedValueOnce(new TypeError("offline"))
        .mockResolvedValueOnce(Response.json(body));
      expect(await cleanPetData(request, send)).toBeNull();
    }
  });
  it("never treats a missing pet as confirmation of a destructive batch or denied request", async () => {
    for (const update of [
      { sharedState: true },
      { driverConfigs: true },
      { downloadedModels: true },
      {},
    ]) {
      const send = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response("", { status: Object.keys(update).length ? 502 : 403 }),
        );
      expect(await cleanPetData({ ...request, ...update }, send)).toBeNull();
      expect(send).toHaveBeenCalledTimes(1);
    }
  });
  it("accepts a confirmed deletion of the last pet without another request", async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ state: { shared: { food: 1 } } }));
    expect(await cleanPetData(request, send)).toEqual({ shared: { food: 1 } });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
