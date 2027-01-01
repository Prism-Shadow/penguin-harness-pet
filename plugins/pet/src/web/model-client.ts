/**
 * Shared browser API helpers for model catalog, driver enablement, and Project/Agent discovery,
 * reused by `PetCreatorForm`, `AppearanceCard`, `PetIdentityCard`, and `FolderPickerModal`.
 */
import type { StoredPetDoc } from "./multi-pet.js";

export const STATE_API = "/api/plugins/@penguinharness/pet/state";
export const MODELS_API = "/api/plugins/@penguinharness/pet/models";
export const CONTRIBUTIONS_API = "/api/contributions";
export const PLUGIN_CONFIG_API = "/api/admin/plugin-config";
export const PROJECTS_API = "/api/projects";

export interface CatalogModel {
  id: string;
  name: string;
  nameZh?: string;
  description: string;
  engine: "Coopanion" | "Live2D Cubism 5";
  engineId: "coopanion" | "cubism";
  driver: string;
  pack?: string;
  installed: boolean;
  hasLocalThumb: boolean;
  localDir: string;
  sourceLabel?: string;
  licenseNote?: string;
  previewPageUrl?: string;
  sourceUrl?: string;
}

export interface DiscoveredChar {
  id: string;
  name: string;
  nameZh?: string;
  description: string;
  hasLocalThumb: boolean;
}

export interface AgentOption {
  agentId: string;
  name: string;
}

export const ENGINE_META = {
  coopanion: {
    driver: "@penguinharness/pet-live2d-coopanion",
    serverModule: "PetLive2dCoopanion",
    configGroup: "pet-live2d-coopanion",
    dirKey: "packDir",
  },
  cubism: {
    driver: "@penguinharness/pet-live2d-cubism",
    serverModule: "PetLive2dCubism",
    configGroup: "pet-live2d-cubism",
    dirKey: "modelDir",
  },
} as const;

const PET_STATE_CHANNEL = "penguin:pet-state";

interface PetStateUpdate {
  id?: string;
  catalogChanged?: boolean;
}

let pendingDoc: Promise<StoredPetDoc | null> | undefined;
const subscribers = new Set<(update: PetStateUpdate) => void>();
const recentUpdates = new Set<string>();
let channel: BroadcastChannel | null = null;

export function notifyPetStateUpdated({ catalogChanged = true } = {}): string {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  const message = { type: "pet:state-updated", id, catalogChanged };
  if (typeof window === "undefined") return id;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(PET_STATE_CHANNEL);
      ch.postMessage(message);
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel restrictions
  }
  try {
    window.postMessage(message, window.location.origin);
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(message, window.location.origin);
    }
  } catch {
    // ignore cross-origin framing
  }
  return id;
}

function receiveUpdate({ data }: MessageEvent) {
  if (data?.type !== "pet:state-updated") return;
  // Both transports may deliver the same write, even after another write has arrived.
  if (typeof data.id === "string") {
    if (recentUpdates.has(data.id)) return;
    recentUpdates.add(data.id);
    if (recentUpdates.size > 64) recentUpdates.delete(recentUpdates.values().next().value!);
  }
  pendingDoc = undefined;
  for (const subscriber of subscribers) subscriber(data);
}

function receiveWindowMessage(event: MessageEvent) {
  if (event.origin === window.location.origin) receiveUpdate(event);
}

/** Subscribes to same-origin updates across parent, iframes and tabs. */
export function subscribePetStateUpdated(onUpdate: (update: PetStateUpdate) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  if (!subscribers.size) {
    window.addEventListener("message", receiveWindowMessage);
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel(PET_STATE_CHANNEL);
        channel.onmessage = receiveUpdate;
      }
    } catch {
      channel = null;
    }
  }
  subscribers.add(onUpdate);
  return () => {
    subscribers.delete(onUpdate);
    if (subscribers.size) return;
    window.removeEventListener("message", receiveWindowMessage);
    channel?.close();
    channel = null;
    recentUpdates.clear();
  };
}

/** Share a read across the stage and dashboard only until a write or notification. */
export function fetchPetDoc(): Promise<StoredPetDoc | null> {
  if (pendingDoc) return pendingDoc;
  const request = readPetDoc().finally(() => {
    if (pendingDoc === request) pendingDoc = undefined;
  });
  pendingDoc = request;
  return request;
}

async function readPetDoc(): Promise<StoredPetDoc | null> {
  try {
    const res = await fetch(STATE_API, {
      credentials: "same-origin",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { state?: StoredPetDoc };
    return body.state ?? {};
  } catch {
    return null;
  }
}

export async function patchPetDoc(update: Record<string, unknown>): Promise<StoredPetDoc | null> {
  try {
    const res = await fetch(STATE_API, {
      method: "PATCH",
      signal: AbortSignal.timeout(15000),
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(update),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { state?: StoredPetDoc };
    return body.state ?? null;
  } catch {
    return null;
  } finally {
    pendingDoc = undefined;
  }
}

export async function resolveDefaultProjectId(preferred?: string): Promise<string> {
  if (preferred && preferred.trim()) return preferred.trim();
  if (typeof document !== "undefined") {
    const attr = document.documentElement.getAttribute("data-project-id")?.trim();
    if (attr) return attr;
  }
  try {
    const res = await fetch(PROJECTS_API, { credentials: "same-origin" });
    if (!res.ok) return "default_project";
    const body = (await res.json()) as {
      projects?: Array<{ projectId?: string; id?: string }>;
    };
    const first = body.projects?.[0];
    return first?.projectId || first?.id || "default_project";
  } catch {
    return "default_project";
  }
}

export async function listProjectAgents(projectId: string): Promise<AgentOption[]> {
  try {
    const res = await fetch(`${PROJECTS_API}/${encodeURIComponent(projectId)}/agents`, {
      credentials: "same-origin",
    });
    if (!res.ok) return [];
    const body = (await res.json()) as {
      agents?: Array<{ agentId?: string; name?: string; system?: boolean }>;
    };
    return (body.agents ?? [])
      .filter(
        (a) =>
          typeof a.agentId === "string" &&
          a.agentId !== "" &&
          a.agentId !== "system_agent" &&
          !a.system,
      )
      .map((a) => ({
        agentId: a.agentId!,
        name: typeof a.name === "string" && a.name.trim() ? a.name.trim() : a.agentId!,
      }));
  } catch {
    return [];
  }
}

export async function ensureDriverAndDir(
  engineId: "coopanion" | "cubism",
  dir: string,
  runningModules: ReadonlySet<string>,
  preferredProjectId?: string,
): Promise<void> {
  const meta = ENGINE_META[engineId];
  if (!runningModules.has(meta.serverModule)) {
    const projectId = await resolveDefaultProjectId(preferredProjectId);
    const installedUrl = `${PROJECTS_API}/${encodeURIComponent(projectId)}/plugins/installed`;
    // Prefer POST (this server's own plugin table) so drivers can be uninstalled cleanly via UI.
    const postRes = await fetch(installedUrl, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ specifier: meta.driver }),
    });
    if (!postRes.ok) {
      const errBody = (await postRes.json().catch(() => ({}))) as {
        error?: { message?: string };
        message?: string;
      };
      throw new Error(
        errBody.error?.message ||
          errBody.message ||
          `Could not enable ${meta.driver} (${postRes.status})`,
      );
    }
  }
  if (dir) {
    const cfgRes = await fetch(PLUGIN_CONFIG_API, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: meta.configGroup, values: { [meta.dirKey]: dir } }),
    });
    if (!cfgRes.ok) {
      throw new Error(`Could not save model folder (${cfgRes.status})`);
    }
  }
}

/** Only disambiguate duplicate display names with an internal id. */
export function agentLabel(agent: AgentOption, options: AgentOption[]) {
  const label = agent.name || agent.agentId;
  return label !== agent.agentId &&
    options.some(
      (other) => other.agentId !== agent.agentId && (other.name || other.agentId) === label,
    )
    ? `${label} (${agent.agentId})`
    : label;
}
