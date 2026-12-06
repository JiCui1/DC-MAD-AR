import { ArrowLeft, Globe, Move, Rotate3d, Scale3d, Share2 } from "lucide-react";
import { type ComponentType, useCallback, useEffect, useReducer, useRef, useState } from "react";
import { Link, useBlocker, useParams } from "react-router";
import { toast } from "sonner";
import { useMe } from "@/api/auth";
import { ApiError, errorMessage } from "@/api/client";
import { useMarkers, useProject, useSaveProject } from "@/api/projects";
import type { Marker, ProjectDetail } from "@/api/types";
import { AccountMenu, CenteredMessage, VerifyEmailBanner } from "@/app/layout";
import { FullPageSpinner } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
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
import { useProjectThumbnail } from "./thumbnail";

export function EditorPage() {
  const { id = "" } = useParams();
  const project = useProject(id);
  const markers = useMarkers();

  if (project.isPending || markers.isPending) return <FullPageSpinner />;
  if (project.error || markers.error) {
    const notFound = project.error instanceof ApiError && project.error.status === 404;
    return (
      <CenteredMessage title={notFound ? "Project not found" : "Couldn't load the project"}>
        {!notFound && (
          <p className="text-sm text-muted-foreground">
            {errorMessage(project.error ?? markers.error)}
          </p>
        )}
        <Button asChild variant="outline" className="mt-2">
          <Link to="/projects">Back to projects</Link>
        </Button>
      </CenteredMessage>
    );
  }
  // Keyed by ID so switching projects resets all editor state.
  return <Editor key={id} project={project.data} markers={markers.data} />;
}

function Editor({ project, markers }: { project: ProjectDetail; markers: Marker[] }) {
  const [state, dispatch] = useReducer(editorReducer, project, initEditorState);
  const [mode, setMode] = useState<GizmoMode>("translate");
  const save = useSaveProject(project.id);
  useProjectThumbnail(project, markers);
  const { data: user } = useMe();
  const dirty = isDirty(state);
  const anchor = selectedAnchor(state);
  const freeMarker = nextFreeMarker(state.doc, markers);

  const doSave = useCallback(
    (published = state.doc.published) => {
      if (save.isPending) return;
      const publishChanged = published !== state.saved.published;
      save.mutate(
        { ...toSaveRequest(state.doc), published },
        {
          onSuccess: (p) => {
            dispatch({ type: "load", project: p });
            if (publishChanged)
              toast.success(p.published ? "Project published" : "Project unpublished");
          },
          onError: (err) => toast.error(errorMessage(err)),
        },
      );
    },
    [save, state.doc, state.saved.published],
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
  const published = state.saved.published;

  return (
    <div className="flex h-full flex-col">
      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button asChild variant="ghost" size="icon" aria-label="Back to projects">
              <Link to="/projects">
                <ArrowLeft />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Back to projects</TooltipContent>
        </Tooltip>
        <Separator
          orientation="vertical"
          className="mx-1 self-center data-[orientation=vertical]:h-5"
        />
        <input
          aria-label="Project title"
          value={state.doc.title}
          maxLength={100}
          onChange={(e) => dispatch({ type: "setTitle", title: e.target.value })}
          className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm font-medium outline-none hover:border-input focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:max-w-xs"
        />
        <SaveStatus saving={save.isPending} dirty={dirty} />

        <div className="ml-auto flex items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline">
                {published ? (
                  <Globe className="text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Share2 />
                )}
                {published ? "Published" : "Share"}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80">
              <SharePanel
                shareUrl={project.shareUrl}
                published={published}
                hasAnchors={state.saved.anchors.length > 0}
                publishing={save.isPending}
                onPublishChange={(p) => doSave(p)}
              />
            </PopoverContent>
          </Popover>
          <Tooltip>
            <TooltipTrigger asChild>
              {/* Wrapper keeps the tooltip working while the button is disabled. */}
              <span>
                <Button onClick={() => doSave()} disabled={!dirty || save.isPending}>
                  {save.isPending && <Spinner />}
                  Save
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              Save <Kbd>⌘S</Kbd>
            </TooltipContent>
          </Tooltip>
          {user && (
            <div className="hidden sm:block">
              <AccountMenu email={user.email} />
            </div>
          )}
        </div>
      </header>
      <VerifyEmailBanner />

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Left: models and placements */}
        <aside className="flex max-h-72 shrink-0 flex-col gap-6 overflow-y-auto border-b bg-background p-4 md:max-h-none md:w-72 md:border-r md:border-b-0">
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
        </aside>

        {/* Centre: 3D view */}
        <section className="relative min-h-80 flex-1 bg-muted/40" aria-label="3D preview">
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
              <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border bg-background/90 px-3 py-1 text-xs text-muted-foreground shadow-sm backdrop-blur">
                <span className="font-medium text-foreground">{marker?.name}</span> · drag to orbit
                · scroll to zoom
              </p>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
              <p className="font-medium">
                {project.assets.length === 0
                  ? "Start by uploading a model"
                  : "Pin a model to a marker"}
              </p>
              <p className="max-w-xs text-sm text-muted-foreground">
                {project.assets.length === 0
                  ? "Drop a .glb file into the Models panel on the left."
                  : 'Choose "Place" next to a model to put it on the next free marker.'}
              </p>
            </div>
          )}
        </section>

        {/* Right: inspector */}
        {anchor && (
          <aside className="shrink-0 overflow-y-auto border-t bg-background p-4 md:w-72 md:border-t-0 md:border-l">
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

function SaveStatus({ saving, dirty }: { saving: boolean; dirty: boolean }) {
  const label = saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved";
  return (
    <span
      className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"
      aria-live="polite"
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          saving ? "animate-pulse bg-muted-foreground" : dirty ? "bg-amber-500" : "bg-emerald-500",
        )}
      />
      {label}
    </span>
  );
}

const modes: Array<{ mode: GizmoMode; label: string; key: string; icon: ComponentType }> = [
  { mode: "translate", label: "Move", key: "W", icon: Move },
  { mode: "rotate", label: "Rotate", key: "E", icon: Rotate3d },
  { mode: "scale", label: "Scale", key: "R", icon: Scale3d },
];

function GizmoToolbar({
  mode,
  onModeChange,
}: {
  mode: GizmoMode;
  onModeChange: (m: GizmoMode) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      value={mode}
      onValueChange={(v) => v && onModeChange(v as GizmoMode)}
      className="absolute top-3 left-3 rounded-lg border bg-background p-1 shadow-sm"
      aria-label="Transform tool"
    >
      {modes.map((m) => (
        <Tooltip key={m.mode}>
          <TooltipTrigger asChild>
            <ToggleGroupItem value={m.mode} aria-label={m.label} size="sm">
              <m.icon />
            </ToggleGroupItem>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {m.label} <Kbd>{m.key}</Kbd>
          </TooltipContent>
        </Tooltip>
      ))}
    </ToggleGroup>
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
      ) {
        return;
      }
      const m = modes.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (m) setMode(m.mode);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setMode]);
}
