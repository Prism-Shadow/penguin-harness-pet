import { STATE_API } from "./model-client.js";
import type { StoredPetDoc } from "./multi-pet.js";

export interface CleanupRequest {
  petId: string;
  petState: boolean;
  chatSession: boolean;
  sharedState: boolean;
  driverConfigs: boolean;
  downloadedModels: boolean;
}

async function snapshot(res: Response): Promise<StoredPetDoc | null> {
  if (!res.ok) return null;
  const body = await res.json();
  const doc = body?.state;
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return null;
  if ("pets" in doc && (!doc.pets || typeof doc.pets !== "object" || Array.isArray(doc.pets)))
    return null;
  return doc;
}

/** A lost acknowledgement must never replay a destructive request. */
export async function cleanPetData(request: CleanupRequest, send: typeof fetch = fetch) {
  const canVerifyRemoval =
    request.petState && !request.sharedState && !request.driverConfigs && !request.downloadedModels;
  const removed = (doc: StoredPetDoc) => !Object.hasOwn(doc.pets ?? {}, request.petId);
  try {
    const res = await send(`${STATE_API}/cleanup`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
    if (!res.ok && res.status < 500) return null;
    const doc = await snapshot(res);
    if (doc && (!request.petState || removed(doc))) return doc;
  } catch {
    // Recheck the specific pet below. Never infer the result of a driver or file cleanup.
  }
  if (!canVerifyRemoval) return null;
  try {
    const current = await snapshot(
      await send(STATE_API, { credentials: "same-origin", cache: "no-store" }),
    );
    return current && removed(current) ? current : null;
  } catch {
    return null;
  }
}
