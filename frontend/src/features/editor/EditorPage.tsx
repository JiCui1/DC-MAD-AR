import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { Link, useBlocker, useParams } from "react-router";
import { ApiError, errorMessage } from "../../api/client";
import { useMarkers, useProject, useSaveProject } from "../../api/projects";
import type { Marker, ProjectDetail } from "../../api/types";
import { VerifyEmailBanner } from "../../app/layout";
import { Button, buttonClass, cx, FullPageSpinner } from "../../components/ui";
import { AnchorList } from "./AnchorList";
import { AssetLibrary } from "./AssetLibrary";
import {
  editorReducer,
  initEditorState,
  isDirty,
  nextFreeMarker,
  selectedAnchor,
  type TransformPatch,
  toSaveRequest,
} from "./editorState";
import { Inspector } from "./Inspector";
import { type GizmoMode, Scene } from "./Scene";
import { SharePanel } from "./SharePanel";

export function EditorPage() {
  const { id = "" } = useParams();
  const project = useProject(id);
  const markers = useMarkers();

  if (project.isPending || markers.isPending) return <FullPageSpinner />;
  if (project.error || markers.error) {
    const notFound = project.error instanceof ApiError && project.error.status === 404;
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-xl font-semibold">
          {notFound ? "Project not found" : "Couldn't load the project"}
        </h1>
        {!notFound && (
          <p className="text-sm text-zinc-500">{errorMessage(project.error ?? markers.error)}</p>
        )}
        <Link to="/projects" className={buttonClass("secondary")}>
          Back to projects
        </Link>
      </div>
    );
  }
  // Keyed by ID so switching projects resets all editor state.
  return <Editor key={id} project={project.data} markers={markers.data} />;
}

function Editor({ project, markers }: { project: ProjectDetail; markers: Marker[] }) {
  const [state, dispatch] = useReducer(editorReducer, project, initEditorState);
  const [mode, setMode] = useState<GizmoMode>("translate");
  const [shareOpen, setShareOpen] = useState(false);
  const save = useSaveProject(project.id);
  const dirty = isDirty(state);
  const anchor = selectedAnchor(state);
  const freeMarker = nextFreeMarker(state.doc, markers);

  const doSave = useCallback(
    (published = state.doc.published) => {
      if (save.isPending) return;
      save.mutate(
        { ...toSaveRequest(state.doc), published },
        { onSuccess: (p) => dispatch({ type: "load", project: p }) },
      );
    },
    [save, state.doc],
  );

  useUnsavedChangesGuard(dirty);
  useEditorShortcuts({ onSave: () => dirty && doSave(), setMode });

  const onAnchorChange = useCallback(
    (patch: TransformPatch) => {
      if (state.selectedKey) dispatch({ type: "updateAnchor", key: state.selectedKey, patch });
    },
    [state.selectedKey],
  );

  const asset = project.assets.find((a) => a.id === anchor?.assetId);
  const marker = markers.find((m) => m.id === anchor?.marker);

  return (
    <div className="flex h-full flex-col">
      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-3">
        <Link to="/projects" className={buttonClass("ghost", "sm")} aria-label="Back to projects">
          ←<span className="hidden sm:inline">Projects</span>
        </Link>
        <input
          aria-label="Project title"
          value={state.doc.title}
          maxLength={100}
          onChange={(e) => dispatch({ type: "setTitle", title: e.target.value })}
          className="h-9 min-w-0 flex-1 rounded-md border border-transparent px-2 font-semibold hover:border-zinc-200 focus:border-brand-500 focus:outline-none sm:max-w-xs"
        />
        <span className="hidden text-xs text-zinc-500 sm:inline" aria-live="polite">
          {save.isPending ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShareOpen((o) => !o)}
              aria-expanded={shareOpen}
            >
              {state.saved.published ? "Published" : "Share"}
            </Button>
            {shareOpen && (
              <div className="absolute right-0 z-20 mt-2 rounded-xl bg-white shadow-lg ring-1 ring-zinc-200">
                <SharePanel
                  shareUrl={project.shareUrl}
                  published={state.saved.published}
                  hasAnchors={state.saved.anchors.length > 0}
                  publishing={save.isPending}
                  onPublishChange={(published) => doSave(published)}
                />
              </div>
            )}
          </div>
          <Button size="sm" onClick={() => doSave()} disabled={!dirty} loading={save.isPending}>
            Save
          </Button>
        </div>
      </header>
      <VerifyEmailBanner />
      {save.isError && (
        <div
          className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800"
          role="alert"
        >
          {errorMessage(save.error)}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Left: models and placements */}
        <aside className="max-h-72 shrink-0 space-y-6 overflow-y-auto border-b border-zinc-200 bg-white p-4 md:max-h-none md:w-72 md:border-r md:border-b-0">
          <AssetLibrary
            projectId={project.id}
            assets={project.assets}
            onPlace={
              freeMarker
                ? (assetId) => dispatch({ type: "addAnchor", assetId, marker: freeMarker.id })
                : undefined
            }
            onDeleted={(assetId) => dispatch({ type: "assetDeleted", assetId })}
          />
          <AnchorList
            anchors={state.doc.anchors}
            assets={project.assets}
            markers={markers}
            selectedKey={state.selectedKey}
            onSelect={(key) => dispatch({ type: "select", key })}
            onRemove={(key) => dispatch({ type: "removeAnchor", key })}
          />
          {!freeMarker && <p className="text-xs text-zinc-500">All markers are in use.</p>}
        </aside>

        {/* Centre: 3D view */}
        <section className="relative min-h-80 flex-1" aria-label="3D preview">
          {anchor ? (
            <>
              <Scene
                modelUrl={asset?.url}
                patternUrl={marker?.patternUrl}
                position={anchor.position}
                rotation={anchor.rotation}
                scale={anchor.scale}
                needsFit={anchor.needsFit ?? false}
                mode={mode}
                onChange={onAnchorChange}
              />
              <GizmoToolbar mode={mode} onModeChange={setMode} />
              <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-white/80 px-3 py-1 text-xs text-zinc-600 shadow-sm">
                {marker?.name}: drag to orbit · scroll to zoom
              </p>
            </>
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-center text-sm text-zinc-500">
              {project.assets.length === 0
                ? "Upload a .glb model on the left to begin."
                : 'Choose "Place" next to a model to pin it to a marker.'}
            </div>
          )}
        </section>

        {/* Right: inspector */}
        {anchor && (
          <aside className="shrink-0 overflow-y-auto border-t border-zinc-200 bg-white p-4 md:w-72 md:border-t-0 md:border-l">
            <Inspector
              anchor={anchor}
              anchors={state.doc.anchors}
              assets={project.assets}
              markers={markers}
              onChange={onAnchorChange}
            />
          </aside>
        )}
      </div>
    </div>
  );
}

const modes: Array<{ mode: GizmoMode; label: string; key: string }> = [
  { mode: "translate", label: "Move", key: "W" },
  { mode: "rotate", label: "Rotate", key: "E" },
  { mode: "scale", label: "Scale", key: "R" },
];

function GizmoToolbar({
  mode,
  onModeChange,
}: {
  mode: GizmoMode;
  onModeChange: (m: GizmoMode) => void;
}) {
  return (
    <div
      className="absolute top-3 left-3 flex rounded-lg bg-white p-1 shadow-sm ring-1 ring-zinc-200"
      role="toolbar"
    >
      {modes.map((m) => (
        <button
          key={m.mode}
          type="button"
          aria-pressed={mode === m.mode}
          title={`${m.label} (${m.key})`}
          onClick={() => onModeChange(m.mode)}
          className={cx(
            "rounded-md px-3 py-1 text-sm font-medium",
            mode === m.mode ? "bg-brand-600 text-white" : "text-zinc-600 hover:bg-zinc-100",
          )}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

/** Warns before leaving the editor (in-app navigation or closing the tab) with unsaved changes. */
function useUnsavedChangesGuard(dirty: boolean) {
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm("You have unsaved changes. Leave without saving?")) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
}

/** Ctrl/Cmd+S saves; W/E/R switch gizmo mode (ignored while typing). */
function useEditorShortcuts({
  onSave,
  setMode,
}: {
  onSave: () => void;
  setMode: (m: GizmoMode) => void;
}) {
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        onSaveRef.current();
        return;
      }
      const target = e.target as HTMLElement;
      if (
        target.closest("input, textarea, select, [contenteditable]") ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      const m = modes.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (m) setMode(m.mode);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setMode]);
}
