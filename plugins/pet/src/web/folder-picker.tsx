/**
 * Native React server-side directory browser backed by PenguinHarness's
 * `/api/projects/:projectId/dirs?places=1`, shared by `PetCreatorForm` and `AppearanceCard`.
 */
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Checkbox, Input, Modal } from "@prismshadow/penguin-ui";
import { PROJECTS_API, resolveDefaultProjectId } from "./model-client.js";
import type { PetLanguage } from "./types.js";

interface DirEntry {
  name: string;
  kind: "dir" | "file";
  hidden?: boolean;
}

interface PlaceEntry {
  label: string;
  path: string;
}

const COPY = {
  zh: {
    title: "选择模型目录",
    up: "上级",
    go: "前往",
    home: "主目录",
    loading: "加载中…",
    empty: "当前目录下没有子文件夹",
    modelFile: "模型文件",
    showHidden: "显示隐藏文件",
    cancel: "取消",
    select: "选择此目录",
    pathPlaceholder: "输入目录路径",
  },
  en: {
    title: "Choose model folder",
    up: "Up",
    go: "Go",
    home: "Home",
    loading: "Loading…",
    empty: "No subfolders here",
    modelFile: "Model file",
    showHidden: "Show hidden",
    cancel: "Cancel",
    select: "Select folder",
    pathPlaceholder: "Enter folder path",
  },
} as const;

function joinServerPath(base: string, name: string, platform: string): string {
  const sep = platform === "win32" ? "\\" : "/";
  if (!base) return name;
  return base.endsWith("/") || base.endsWith("\\") ? `${base}${name}` : `${base}${sep}${name}`;
}

export function FolderPickerModal({
  open,
  language,
  initialPath,
  projectId,
  onClose,
  onSelect,
}: {
  open: boolean;
  language: PetLanguage;
  initialPath?: string;
  projectId?: string;
  onClose(): void;
  onSelect(dir: string): void;
}) {
  const copy = COPY[language] ?? COPY.zh;
  const [resolvedProjectId, setResolvedProjectId] = useState(projectId ?? "");
  const [currentPath, setCurrentPath] = useState(initialPath ?? "");
  const [pathDraft, setPathDraft] = useState(initialPath ?? "");
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [platform, setPlatform] = useState("posix");
  const [entries, setEntries] = useState<DirEntry[]>([]);
  const [places, setPlaces] = useState<PlaceEntry[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDir = useCallback(
    async (requestedPath: string, withPlaces: boolean, projIdOverride?: string) => {
      setLoading(true);
      setError(null);
      try {
        const pid = projIdOverride || resolvedProjectId || (await resolveDefaultProjectId(projectId));
        if (pid !== resolvedProjectId) setResolvedProjectId(pid);
        const qs = new URLSearchParams();
        if (requestedPath) qs.set("path", requestedPath);
        if (withPlaces && !requestedPath) qs.set("places", "1");
        const res = await fetch(
          `${PROJECTS_API}/${encodeURIComponent(pid)}/dirs?${qs.toString()}`,
          { credentials: "same-origin" },
        );
        const data = (await res.json().catch(() => ({}))) as {
          path?: string;
          parent?: string | null;
          platform?: string;
          entries?: DirEntry[];
          standardFolders?: Array<{ name?: string; path?: string }>;
          locations?: Array<{ label?: string; path?: string }>;
          error?: { message?: string };
          message?: string;
        };
        if (!res.ok) {
          throw new Error(data.error?.message || data.message || `HTTP ${res.status}`);
        }
        const nextPath = typeof data.path === "string" ? data.path : requestedPath;
        setCurrentPath(nextPath);
        setPathDraft(nextPath);
        setParentPath(typeof data.parent === "string" ? data.parent : null);
        setPlatform(typeof data.platform === "string" ? data.platform : "posix");
        setEntries(Array.isArray(data.entries) ? data.entries : []);

        if (withPlaces) {
          const list: PlaceEntry[] = [];
          if (nextPath) list.push({ label: copy.home, path: nextPath });
          for (const f of data.standardFolders ?? []) {
            if (f?.name && f?.path) list.push({ label: f.name, path: f.path });
          }
          for (const loc of data.locations ?? []) {
            if (loc?.path) list.push({ label: loc.label || loc.path, path: loc.path });
          }
          const seen = new Set<string>();
          setPlaces(
            list.filter((item) => {
              if (seen.has(item.path)) return false;
              seen.add(item.path);
              return true;
            }),
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setEntries([]);
      } finally {
        setLoading(false);
      }
    },
    [copy.home, projectId, resolvedProjectId],
  );

  useEffect(() => {
    if (!open) return;
    void (async () => {
      const pid = await resolveDefaultProjectId(projectId);
      setResolvedProjectId(pid);
      await loadDir("", true, pid);
      const trimmed = initialPath?.trim() ?? "";
      if (trimmed) {
        await loadDir(trimmed, false, pid);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialize when opened
  }, [open]);

  const visibleEntries = entries.filter(
    (entry) => showHidden || (!entry.hidden && !entry.name.startsWith(".")),
  );
  const dirs = visibleEntries.filter((e) => e.kind === "dir");
  const modelFiles = visibleEntries.filter(
    (e) =>
      e.kind === "file" &&
      (e.name === "figure.json" || e.name.toLowerCase().endsWith(".model3.json")),
  );

  return (
    <Modal open={open} onClose={onClose} title={copy.title} widthClass="sm:max-w-2xl">
      <div className="space-y-3" data-pet-folder-picker>
        {places.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {places.map((p) => (
              <Button
                key={p.path}
                size="xs"
                variant={currentPath === p.path ? "primary" : "secondary"}
                title={p.path}
                onClick={() => void loadDir(p.path, false)}
              >
                {p.label}
              </Button>
            ))}
          </div>
        )}

        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            const next = pathDraft.trim();
            if (next) void loadDir(next, false);
          }}
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!parentPath || loading}
            onClick={() => {
              if (parentPath) void loadDir(parentPath, false);
            }}
          >
            {copy.up}
          </Button>
          <div className="min-w-0 flex-1">
            <Input
              size="sm"
              value={pathDraft}
              placeholder={copy.pathPlaceholder}
              onChange={(e) => setPathDraft(e.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary" size="sm" disabled={loading}>
            {copy.go}
          </Button>
        </form>

        {error && (
          <p
            role="alert"
            className="text-xs"
            style={{ color: "var(--ui-tone-danger-fg, #dc2626)" }}
          >
            {error}
          </p>
        )}

        <div
          className="divide-y divide-line-muted overflow-y-auto rounded-md border border-line"
          style={{ maxHeight: "300px", backgroundColor: "var(--ui-inset)" }}
        >
          {loading ? (
            <div className="p-3 text-center text-xs text-fg-muted">{copy.loading}</div>
          ) : dirs.length === 0 && modelFiles.length === 0 ? (
            <div className="p-3 text-center text-xs text-fg-muted">{copy.empty}</div>
          ) : (
            <>
              {modelFiles.map((file) => (
                <div
                  key={`file:${file.name}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-fg"
                >
                  <span className="truncate font-mono">{file.name}</span>
                  <Badge tone="info">{copy.modelFile}</Badge>
                </div>
              ))}
              {dirs.map((dir) => (
                <button
                  key={`dir:${dir.name}`}
                  type="button"
                  className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs text-fg hover:bg-control-hover"
                  onClick={() =>
                    void loadDir(joinServerPath(currentPath, dir.name, platform), false)
                  }
                >
                  <span className="truncate font-medium">{dir.name}/</span>
                  <span className="text-fg-muted">›</span>
                </button>
              ))}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-muted pt-3">
          <Checkbox
            size="sm"
            checked={showHidden}
            onChange={setShowHidden}
            label={copy.showHidden}
          />
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              {copy.cancel}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!currentPath || loading}
              onClick={() => {
                onSelect(currentPath);
                onClose();
              }}
            >
              {copy.select}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
