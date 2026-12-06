import { type DragEvent, useRef, useState } from "react";
import { errorMessage } from "../../api/client";
import { useDeleteAsset, useUploadAsset } from "../../api/projects";
import type { Asset } from "../../api/types";
import { Button, cx } from "../../components/ui";
import { formatBytes } from "../../lib/format";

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
  const del = useDeleteAsset(projectId);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);

  function addFiles(files: FileList | null) {
    for (const file of Array.from(files ?? [])) {
      const id = nextId.current++;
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

  function onDelete(asset: Asset) {
    if (!window.confirm(`Delete "${asset.filename}"? Markers using it will be cleared.`)) return;
    del.mutate(asset.id, { onSuccess: () => onDeleted(asset.id) });
  }

  return (
    <section aria-labelledby="assets-heading">
      <h2
        id="assets-heading"
        className="text-xs font-semibold tracking-wide text-zinc-500 uppercase"
      >
        Models
      </h2>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cx(
          "mt-2 flex w-full flex-col items-center rounded-lg border-2 border-dashed px-3 py-4 text-center text-sm transition-colors",
          dragging ? "border-brand-500 bg-brand-50" : "border-zinc-300 hover:border-zinc-400",
        )}
      >
        <span className="font-medium text-zinc-700">Drop .glb files or browse</span>
        <span className="text-xs text-zinc-500">Binary glTF models</span>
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

      <ul className="mt-3 space-y-1">
        {uploads.map((u) => (
          <li key={u.id} className="rounded-md bg-zinc-50 px-2 py-1.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">{u.name}</span>
              {u.error && (
                <button
                  type="button"
                  className="text-xs text-zinc-500 hover:text-zinc-800"
                  onClick={() => setUploads((x) => x.filter((y) => y.id !== u.id))}
                >
                  Dismiss
                </button>
              )}
            </div>
            {u.error ? (
              <p className="text-xs text-red-600">{u.error}</p>
            ) : (
              <div className="mt-1 h-1 overflow-hidden rounded bg-zinc-200">
                <div
                  className="h-full bg-brand-500 transition-all"
                  style={{ width: `${u.progress * 100}%` }}
                />
              </div>
            )}
          </li>
        ))}
        {assets.map((a) => (
          <li
            key={a.id}
            className="group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-zinc-50"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-zinc-800" title={a.filename}>
                {a.filename}
              </p>
              <p className="text-xs text-zinc-500">{formatBytes(a.sizeBytes)}</p>
            </div>
            {onPlace && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onPlace(a.id)}
                title="Place on the next free marker"
              >
                Place
              </Button>
            )}
            <button
              type="button"
              aria-label={`Delete ${a.filename}`}
              className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600"
              onClick={() => onDelete(a)}
            >
              <TrashIcon />
            </button>
          </li>
        ))}
      </ul>
      {assets.length === 0 && uploads.length === 0 && (
        <p className="mt-2 text-xs text-zinc-500">Upload a model to get started.</p>
      )}
      {del.isError && <p className="mt-2 text-xs text-red-600">{errorMessage(del.error)}</p>}
    </section>
  );
}

export function TrashIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M8.75 1A2.75 2.75 0 0 0 6 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 1 0 .23 1.482l.149-.022.841 10.518A2.75 2.75 0 0 0 7.596 19h4.807a2.75 2.75 0 0 0 2.742-2.53l.841-10.52.149.023a.75.75 0 0 0 .23-1.482A41.03 41.03 0 0 0 14 4.193V3.75A2.75 2.75 0 0 0 11.25 1h-2.5ZM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4ZM8.58 7.72a.75.75 0 0 0-1.5.06l.3 7.5a.75.75 0 1 0 1.5-.06l-.3-7.5Zm4.34.06a.75.75 0 1 0-1.5-.06l-.3 7.5a.75.75 0 1 0 1.5.06l.3-7.5Z"
        clipRule="evenodd"
      />
    </svg>
  );
}
