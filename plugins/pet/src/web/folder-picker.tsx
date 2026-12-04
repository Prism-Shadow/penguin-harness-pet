/**
 * Native React server-side directory browser backed by PenguinHarness's
 * `/api/projects/:projectId/dirs?places=1`, built with `@prismshadow/penguin-ui`
 * (`Modal`, `SettingsList`, `ListRow`, `GlyphIcon`, `Notice`, `Pill`, `Waiting`, `SettingsEmpty`).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  Checkbox,
  GlyphIcon,
  ICONS,
  Input,
  ListRow,
  Modal,
  Notice,
  Pill,
  SettingsList,
  Text,
} from "@prismshadow/penguin-ui";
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
    empty: "当前目录下没有子文件夹",
    modelFile: "模型文件",
    showHidden: "显示隐藏文件",
    cancel: "取消",
    select: "选择此目录",
    pathPlaceholder: "输入目录路径",
    listLabel: "目录列表",
  },
  en: {
    title: "Choose model folder",
    up: "Up",
    go: "Go",
    home: "Home",
    empty: "No subfolders here",
    modelFile: "Model file",
    showHidden: "Show hidden",
    cancel: "Cancel",
    select: "Select folder",
    pathPlaceholder: "Enter folder path",
    listLabel: "Folders",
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
  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const navSeqRef = useRef(0);

  const loadDir = useCallback(
    async (requestedPath: string, withPlaces: boolean, projIdOverride?: string): Promise<boolean> => {
      const seq = ++navSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const pid = projIdOverride || resolvedProjectId || (await resolveDefaultProjectId(projectId));
        if (seq !== navSeqRef.current) return false;
        if (pid !== resolvedProjectId) setResolvedProjectId(pid);
        const qs = new URLSearchParams();
        if (requestedPath) qs.set("path", requestedPath);
        if (withPlaces && !requestedPath) qs.set("places", "1");
        const res = await fetch(
          `${PROJECTS_API}/${encodeURIComponent(pid)}/dirs?${qs.toString()}`,
          { credentials: "same-origin" },
        );
        if (seq !== navSeqRef.current) return false;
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
        if (seq !== navSeqRef.current) return false;
        if (!res.ok) {
          throw new Error(data.error?.message || data.message || `HTTP ${res.status}`);
        }
        const nextPath = typeof data.path === "string" ? data.path : requestedPath;
        setCurrentPath(nextPath);
        setLoadedPath(nextPath);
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
        return true;
      } catch (err) {
        if (seq !== navSeqRef.current) return false;
        setError(err instanceof Error ? err.message : String(err));
        setLoadedPath(null);
        setEntries([]);
        return false;
      } finally {
        if (seq === navSeqRef.current) setLoading(false);
      }
    },
    [copy.home, projectId, resolvedProjectId],
  );

  useEffect(() => {
    if (!open) {
      navSeqRef.current += 1;
      setLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const pid = await resolveDefaultProjectId(projectId);
      if (cancelled) return;
      setResolvedProjectId(pid);
      const ok = await loadDir("", true, pid);
      const trimmed = initialPath?.trim() ?? "";
      if (!cancelled && ok && trimmed) {
        await loadDir(trimmed, false, pid);
      }
    })();
    return () => {
      cancelled = true;
      navSeqRef.current += 1;
    };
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
    <Modal
      open={open}
      onClose={onClose}
      title={copy.title}
      widthClass="sm:max-w-2xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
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
              disabled={!loadedPath || loading || error !== null}
              onClick={() => {
                if (!loadedPath) return;
                onSelect(loadedPath);
                onClose();
              }}
            >
              {copy.select}
            </Button>
          </div>
        </div>
      }
    >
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
          className="flex items-center gap-2"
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
            leading={<GlyphIcon d={ICONS.arrowUp} size={13} />}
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

        {error && <Notice tone="danger">{error}</Notice>}

        <div className="overflow-y-auto" style={{ maxHeight: "320px" }}>
          <SettingsList label={copy.listLabel} loading={loading} empty={copy.empty}>
            {modelFiles.map((file) => (
              <ListRow
                key={`file:${file.name}`}
                as="li"
                leading={<GlyphIcon d={ICONS.file} size={14} className="text-fg-muted" />}
                title={<Text variant="mono">{file.name}</Text>}
                trailing={<Pill tone="info">{copy.modelFile}</Pill>}
              />
            ))}
            {dirs.map((dir) => (
              <ListRow
                key={`dir:${dir.name}`}
                as="li"
                leading={<GlyphIcon d={ICONS.folder} size={14} className="text-fg-muted" />}
                title={dir.name}
                trailing={<GlyphIcon d={ICONS.chevronRight} size={14} className="text-fg-subtle" />}
                onClick={() =>
                  void loadDir(joinServerPath(currentPath, dir.name, platform), false)
                }
              />
            ))}
          </SettingsList>
        </div>
      </div>
    </Modal>
  );
}
