import { Box, CloudUpload, Trash2, X } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { useDeleteAsset, useUploadAsset, useUsage } from "@/api/projects";
import type { Asset } from "@/api/types";
import { ConfirmDialog } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PanelSection } from "./PanelSection";

interface Upload {
  id: number;
  name: string;
  progress: number;
  error?: string;
}

interface AssetLibraryProps {
  projectId: string;
  assets: Asset[];
  /** Places the asset on the next free marker; undefined when every marker is used. */
  onPlace?: (assetId: string) => void;
  onDeleted: (assetId: string) => void;
}

/** Upload, list and delete the project's 3D models. */
export function AssetLibrary({ projectId, assets, onPlace, onDeleted }: AssetLibraryProps) {
  const upload = useUploadAsset(projectId);
  const { data: usage } = useUsage();
  const del = useDeleteAsset(projectId);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);

  function addFiles(files: FileList | null) {
    for (const file of Array.from(files ?? [])) {
      const id = nextId.current++;
      // Fail fast on the client; the server enforces the same limits.
      const tooBig =
        usage && file.size > usage.maxUploadBytes
          ? `Too large: models can be up to ${formatBytes(usage.maxUploadBytes)}.`
          : usage && usage.storageBytes + file.size > usage.maxStorageBytes
            ? `Not enough storage left: ${formatBytes(usage.storageBytes)} of ${formatBytes(usage.maxStorageBytes)} used.`
            : undefined;
      if (tooBig) {
        setUploads((u) => [...u, { id, name: file.name, progress: 0, error: tooBig }]);
        continue;
      }
      setUploads((u) => [...u, { id, name: file.name, progress: 0 }]);
      const patch = (p: Partial<Upload>) =>
        setUploads((u) => u.map((x) => (x.id === id ? { ...x, ...p } : x)));
      upload.mutate(
        { file, onProgress: (progress) => patch({ progress }) },
        {
          onSuccess: () => setUploads((u) => u.filter((x) => x.id !== id)),
          onError: (err) => patch({ error: errorMessage(err) }),
        },
      );
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  }

  return (
    <PanelSection title="Models">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex w-full flex-col items-center gap-1 rounded-lg border border-dashed px-3 py-5 text-center transition-colors",
          dragging
            ? "border-brand-primary bg-muted"
            : "hover:border-foreground/30 hover:bg-muted/50",
        )}
      >
        <CloudUpload className="mb-1 size-5 text-muted-foreground" />
        <span className="text-sm font-medium">Drop .glb files or browse</span>
        <span className="text-xs text-muted-foreground">
          Binary glTF{usage && `, up to ${formatBytes(usage.maxUploadBytes)}`}
        </span>
        {usage && (
          <span className="font-mono text-[11px] text-muted-foreground">
            {formatBytes(usage.storageBytes)} of {formatBytes(usage.maxStorageBytes)} used ·{" "}
            {assets.length}/{usage.maxModelsPerProject} models
          </span>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".glb,model/gltf-binary"
        multiple
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <ul className="mt-3 flex flex-col gap-0.5">
        {uploads.map((u) => (
          <li key={u.id} className="rounded-md px-2 py-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">{u.name}</span>
              {u.error && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Dismiss"
                  onClick={() => setUploads((x) => x.filter((y) => y.id !== u.id))}
                >
                  <X />
                </Button>
              )}
            </div>
            {u.error ? (
              <p className="mt-0.5 text-xs text-destructive">{u.error}</p>
            ) : (
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-brand-primary transition-all"
                  style={{ width: `${u.progress * 100}%` }}
                />
              </div>
            )}
          </li>
        ))}
        {assets.map((a) => (
          <li
            key={a.id}
            className="group flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted/60"
          >
            <div className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-background text-muted-foreground">
              <Box className="size-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={a.filename}>
                {a.filename}
              </p>
              <p className="text-xs text-muted-foreground">{formatBytes(a.sizeBytes)}</p>
            </div>
            {onPlace && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="sm" variant="outline" onClick={() => onPlace(a.id)}>
                    Place
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Pin to the next free marker</TooltipContent>
              </Tooltip>
            )}
            <ConfirmDialog
              title={`Delete "${a.filename}"?`}
              description="Any markers using this model will be cleared. This can't be undone."
              confirmLabel="Delete model"
              onConfirm={() =>
                del.mutate(a.id, {
                  onSuccess: () => onDeleted(a.id),
                  onError: (err) => toast.error(errorMessage(err)),
                })
              }
              trigger={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete ${a.filename}`}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 />
                </Button>
              }
            />
          </li>
        ))}
      </ul>
      {assets.length === 0 && uploads.length === 0 && (
        <p className="mt-2 text-xs text-muted-foreground">Upload a model to get started.</p>
      )}
    </PanelSection>
  );
}
