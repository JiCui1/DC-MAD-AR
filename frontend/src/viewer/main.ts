// AR viewer entry (viewer.html). Loads a published project and hands the
// scene to A-Frame + AR.js, which are loaded as classic scripts in viewer.html.

import { ApiError, api } from "../api/client";
import type { PublicProject } from "../api/types";
import { buildScene, slugFromLocation } from "./scene";
import "@fontsource-variable/plus-jakarta-sans";
import "./viewer.css";

const overlay = document.getElementById("overlay") as HTMLElement;
const status = document.getElementById("status") as HTMLElement;
const hint = document.getElementById("hint") as HTMLElement;

function show(message: string) {
  status.textContent = message;
  overlay.hidden = false;
}

async function main() {
  if (!("AFRAME" in window)) {
    show("The AR engine failed to load. Check your connection and reload.");
    return;
  }
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    show(
      "AR needs camera access, which requires a secure (https) connection and a modern browser.",
    );
    return;
  }
  const slug = slugFromLocation(window.location);
  if (!slug) {
    show("This link is missing a project.");
    return;
  }

  let project: PublicProject;
  try {
    project = await api<PublicProject>(`/public/projects/${slug}`);
  } catch (err) {
    show(
      err instanceof ApiError && err.status === 404
        ? "This project doesn't exist or isn't published."
        : "Couldn't load this project. Check your connection and reload.",
    );
    return;
  }
  document.title = `${project.title} · Reflect AR`;
  if (project.anchors.length === 0) {
    show("This project has nothing to show yet.");
    return;
  }

  show("Allow camera access to start…");
  window.addEventListener("camera-error", () =>
    show("Camera access was blocked. Allow it in your browser settings and reload."),
  );
  window.addEventListener("arjs-video-loaded", () => {
    overlay.hidden = true;
    hint.hidden = false;
  });

  const scene = buildScene(document, project);
  let visible = 0;
  scene.addEventListener("markerFound", () => {
    visible++;
    hint.hidden = true;
  });
  scene.addEventListener("markerLost", () => {
    visible = Math.max(0, visible - 1);
    if (visible === 0) hint.hidden = false;
  });
  document.body.appendChild(scene);
}

void main();
