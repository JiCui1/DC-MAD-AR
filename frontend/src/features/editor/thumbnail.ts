// Project preview images for the dashboard. The editor renders the project's
// first placed model standing on its marker (or, before anything is placed,
// the first uploaded model) off-screen with three.js and uploads a PNG.
// Rendering happens in the browser so the server never has to run WebGL.

import { useEffect, useRef } from "react";
import { useUpdateThumbnail } from "@/api/projects";
import type { Marker, ProjectDetail, Vec3 } from "@/api/types";

export interface ThumbnailSource {
  modelUrl: string;
  patternUrl?: string;
  /** Anchor transform; omitted to auto-fit the model to a unit square. */
  transform?: { position: Vec3; rotation: Vec3; scale: Vec3 };
}

/** What the preview should show for the saved project, or null if there is nothing to show. */
export function thumbnailSource(project: ProjectDetail, markers: Marker[]): ThumbnailSource | null {
  const anchor = project.anchors[0];
  if (anchor) {
    const asset = project.assets.find((a) => a.id === anchor.assetId);
    if (asset) {
      const { position, rotation, scale } = anchor;
      return {
        modelUrl: asset.url,
        patternUrl: markers.find((m) => m.id === anchor.marker)?.patternUrl,
        transform: { position, rotation, scale },
      };
    }
  }
  const first = project.assets[0];
  return first ? { modelUrl: first.url } : null;
}

/**
 * Keeps the project's preview image in sync with its saved state: whenever the
 * thing the preview shows changes, re-render and upload it (or remove it).
 */
export function useProjectThumbnail(project: ProjectDetail, markers: Marker[]) {
  const update = useUpdateThumbnail(project.id);
  const src = thumbnailSource(project, markers);
  const key = src ? JSON.stringify(src) : "";
  // The key the stored image was rendered from. On load an existing image is
  // assumed current; a project with content but no image gets one.
  const rendered = useRef<string | null>(project.thumbnailUrl || !src ? key : null);
  const latest = useRef(src);
  latest.current = src;
  const { mutate } = update;

  useEffect(() => {
    if (key === rendered.current) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const source = latest.current;
      try {
        const blob = source
          ? await (await import("./renderThumbnail")).renderThumbnail(source)
          : null;
        if (cancelled) return;
        rendered.current = key;
        mutate(blob);
      } catch (err) {
        rendered.current = key; // don't retry a model that can't render
        console.warn("thumbnail render failed", err);
      }
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, mutate]);
}
