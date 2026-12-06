// Builds the A-Frame/AR.js scene for a published project. Pure DOM
// construction (no A-Frame dependency) so it can be unit tested in jsdom.
//
// Coordinate conventions match the editor (see features/editor/Scene.tsx):
// each <a-marker> is a 1×1 square, +Y is up out of the marker, and rotations
// are Euler XYZ degrees, which is exactly how A-Frame interprets these attributes.

import type { PublicProject, Vec3 } from "../api/types";

const vec = (v: Vec3) => `${v.x} ${v.y} ${v.z}`;

export function buildScene(doc: Document, project: PublicProject): HTMLElement {
  const scene = doc.createElement("a-scene");
  scene.setAttribute("embedded", "");
  scene.setAttribute("arjs", "sourceType: webcam; debugUIEnabled: false; detectionMode: mono;");
  scene.setAttribute("vr-mode-ui", "enabled: false");
  scene.setAttribute(
    "renderer",
    "logarithmicDepthBuffer: true; colorManagement: true; antialias: true",
  );
  scene.setAttribute("loading-screen", "enabled: false");

  for (const anchor of project.anchors) {
    const marker = doc.createElement("a-marker");
    marker.setAttribute("type", "pattern");
    marker.setAttribute("url", anchor.patternUrl);
    // Smooth out jitter from frame-to-frame pose estimation.
    marker.setAttribute("smooth", "true");
    marker.setAttribute("smoothCount", "5");
    marker.dataset.marker = anchor.marker;

    const model = doc.createElement("a-entity");
    model.setAttribute("gltf-model", `url(${anchor.assetUrl})`);
    model.setAttribute("position", vec(anchor.position));
    model.setAttribute("rotation", vec(anchor.rotation));
    model.setAttribute("scale", vec(anchor.scale));

    marker.appendChild(model);
    scene.appendChild(marker);
  }

  const camera = doc.createElement("a-entity");
  camera.setAttribute("camera", "");
  scene.appendChild(camera);
  return scene;
}

/** Extracts the project slug from /v/:slug (or ?p=slug as a fallback). */
export function slugFromLocation(loc: Pick<Location, "pathname" | "search">): string | null {
  const match = /^\/v\/([a-z0-9]+)\/?$/.exec(loc.pathname);
  if (match?.[1]) return match[1];
  return new URLSearchParams(loc.search).get("p");
}
