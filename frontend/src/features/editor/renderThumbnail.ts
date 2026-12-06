// Off-screen three.js renderer for project previews. Loaded on demand by
// thumbnail.ts so the extra glTF loader stays out of the editor chunk.

import {
  ACESFilmicToneMapping,
  Box3,
  CanvasTexture,
  DirectionalLight,
  Group,
  HemisphereLight,
  type Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Sphere,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { markerCanvas, parsePatt } from "@/lib/patt";
import { fitToMarker } from "./Scene";
import type { ThumbnailSource } from "./thumbnail";

const WIDTH = 800;
const HEIGHT = 450; // 16:9, matches the dashboard card

/** Renders a source to a transparent PNG. */
export async function renderThumbnail(src: ThumbnailSource): Promise<Blob> {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader(); // decoder files are bundled by three and fetched on demand
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);

  const scene = new Scene();
  scene.add(new HemisphereLight(0xffffff, 0xbbbbbb, 1.2));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 5, 2);
  scene.add(sun);

  const canvas = document.createElement("canvas");
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  try {
    const [gltf, marker] = await Promise.all([
      loader.loadAsync(src.modelUrl),
      src.patternUrl ? markerObject(src.patternUrl) : null,
    ]);
    if (marker) scene.add(marker);

    // Same placement as the editor (see the AR coordinate contract in AGENTS.md).
    const model = new Group();
    model.add(gltf.scene);
    gltf.scene.updateMatrixWorld(true);
    const t = src.transform ?? fullFit(new Box3().setFromObject(gltf.scene));
    model.position.set(t.position.x, t.position.y, t.position.z);
    model.rotation.set(
      MathUtils.degToRad(t.rotation.x),
      MathUtils.degToRad(t.rotation.y),
      MathUtils.degToRad(t.rotation.z),
    );
    model.scale.set(t.scale.x, t.scale.y, t.scale.z);
    scene.add(model);

    const camera = new PerspectiveCamera(30, WIDTH / HEIGHT, 0.01, 1000);
    frame(camera, scene);

    renderer.setPixelRatio(1);
    renderer.setSize(WIDTH, HEIGHT, false);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.render(scene, camera);

    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"),
    );
  } finally {
    disposeTree(scene);
    draco.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

function fullFit(bounds: Box3) {
  const fit = fitToMarker(bounds);
  return {
    position: fit.position ?? { x: 0, y: 0, z: 0 },
    rotation: fit.rotation ?? { x: 0, y: 0, z: 0 },
    scale: fit.scale ?? { x: 1, y: 1, z: 1 },
  };
}

/** The printed marker on its sheet of paper, as in the editor. */
async function markerObject(patternUrl: string): Promise<Object3D> {
  const res = await fetch(patternUrl);
  if (!res.ok) throw new Error(`pattern ${res.status}`);
  const texture = new CanvasTexture(markerCanvas(parsePatt(await res.text()), 512));
  texture.colorSpace = SRGBColorSpace;
  const group = new Group();
  group.rotation.x = -Math.PI / 2;
  const paper = new Mesh(new PlaneGeometry(1.5, 1.5), new MeshBasicMaterial({ color: 0xffffff }));
  paper.position.z = -0.001;
  group.add(paper, new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: texture })));
  return group;
}

/** Points the camera at everything in the scene from a three-quarter view. */
function frame(camera: PerspectiveCamera, scene: Scene) {
  scene.updateMatrixWorld(true);
  const sphere = new Box3().setFromObject(scene).getBoundingSphere(new Sphere());
  if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) sphere.radius = 1;
  const vFov = MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
  const dist = (sphere.radius / Math.sin(Math.min(vFov, hFov) / 2)) * 1.02;
  const dir = new Vector3(1.6, 1.25, 2.2).normalize();
  camera.position.copy(sphere.center).addScaledVector(dir, dist);
  camera.near = dist / 100;
  camera.far = dist * 10;
  camera.lookAt(sphere.center);
  camera.updateProjectionMatrix();
}

function disposeTree(root: Object3D) {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    const materials: Material[] = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of materials) {
      for (const v of Object.values(m)) {
        if (v && typeof v === "object" && "isTexture" in v) (v as { dispose(): void }).dispose();
      }
      m.dispose();
    }
  });
}
