import { describe, expect, it } from "vitest";
import type { Anchor, Marker, ProjectDetail } from "../../api/types";
import {
  editorReducer,
  initEditorState,
  isDirty,
  nextFreeMarker,
  selectedAnchor,
  toSaveRequest,
} from "./editorState";

const baseAnchor: Anchor = {
  id: "n1",
  assetId: "a1",
  marker: "hiro",
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
};

const project: ProjectDetail = {
  id: "p1",
  title: "Demo",
  slug: "abc",
  trackingMode: "marker",
  published: false,
  shareUrl: "http://x/v/abc",
  thumbnailUrl: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  assets: [
    {
      id: "a1",
      filename: "one.glb",
      contentType: "model/gltf-binary",
      sizeBytes: 1,
      url: "/u1",
      createdAt: "",
    },
    {
      id: "a2",
      filename: "two.glb",
      contentType: "model/gltf-binary",
      sizeBytes: 1,
      url: "/u2",
      createdAt: "",
    },
  ],
  anchors: [
    {
      id: "n1",
      assetId: "a1",
      marker: "hiro",
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    },
  ],
};

const markers: Marker[] = [
  { id: "hiro", name: "Hiro", patternUrl: "/markers/hiro.patt" },
  { id: "a", name: "A", patternUrl: "/markers/a.patt" },
];

describe("editorReducer", () => {
  it("starts clean with the first anchor selected", () => {
    const s = initEditorState(project);
    expect(isDirty(s)).toBe(false);
    expect(s.selectedKey).toBe("n1");
  });

  it("tracks dirtiness and reverts to clean when edits are undone", () => {
    let s = initEditorState(project);
    s = editorReducer(s, { type: "setTitle", title: "Changed" });
    expect(isDirty(s)).toBe(true);
    s = editorReducer(s, { type: "setTitle", title: "Demo" });
    expect(isDirty(s)).toBe(false);
  });

  it("adds anchors with temporary keys that are not sent as IDs", () => {
    let s = initEditorState(project);
    s = editorReducer(s, { type: "addAnchor", assetId: "a2", marker: "a" });
    const added = selectedAnchor(s);
    expect(added?.key).toMatch(/^new-/);
    expect(added?.needsFit).toBe(true);
    const req = toSaveRequest(s.doc);
    expect(req.anchors[0]?.id).toBe("n1");
    expect(req.anchors[1]).not.toHaveProperty("id");
    expect(req.anchors[1]).not.toHaveProperty("needsFit");
  });

  it("keeps the selection on the same marker after a save reload", () => {
    let s = initEditorState(project);
    s = editorReducer(s, { type: "addAnchor", assetId: "a2", marker: "a" });
    const saved: ProjectDetail = {
      ...project,
      anchors: [...project.anchors, { ...baseAnchor, id: "n2", assetId: "a2", marker: "a" }],
    };
    s = editorReducer(s, { type: "load", project: saved });
    expect(s.selectedKey).toBe("n2");
    expect(isDirty(s)).toBe(false);
  });

  it("removes anchors and moves the selection", () => {
    let s = initEditorState(project);
    s = editorReducer(s, { type: "removeAnchor", key: "n1" });
    expect(s.doc.anchors).toHaveLength(0);
    expect(s.selectedKey).toBeNull();
  });

  it("drops anchors of a deleted asset from both the draft and the saved copy", () => {
    let s = initEditorState(project);
    s = editorReducer(s, { type: "assetDeleted", assetId: "a1" });
    expect(s.doc.anchors).toHaveLength(0);
    expect(isDirty(s)).toBe(false);
  });

  it("finds the next free marker", () => {
    const s = initEditorState(project);
    expect(nextFreeMarker(s.doc, markers)?.id).toBe("a");
    const full = editorReducer(s, { type: "addAnchor", assetId: "a2", marker: "a" });
    expect(nextFreeMarker(full.doc, markers)).toBeUndefined();
  });
});
