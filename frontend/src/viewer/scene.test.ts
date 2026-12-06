import { describe, expect, it } from "vitest";
import type { PublicProject } from "../api/types";
import { buildScene, slugFromLocation } from "./scene";

const project: PublicProject = {
  title: "Demo",
  slug: "abc123",
  trackingMode: "marker",
  anchors: [
    {
      id: "n1",
      marker: "hiro",
      patternUrl: "/markers/hiro.patt",
      assetUrl: "/api/assets/a1/content",
      position: { x: 0, y: 0.5, z: 0 },
      rotation: { x: 0, y: 90, z: 0 },
      scale: { x: 2, y: 2, z: 2 },
    },
  ],
};

describe("buildScene", () => {
  it("creates one pattern marker per anchor with the model transform", () => {
    const scene = buildScene(document, project);
    expect(scene.tagName.toLowerCase()).toBe("a-scene");
    expect(scene.getAttribute("arjs")).toContain("sourceType: webcam");

    const markers = scene.querySelectorAll("a-marker");
    expect(markers).toHaveLength(1);
    expect(markers[0]?.getAttribute("type")).toBe("pattern");
    expect(markers[0]?.getAttribute("url")).toBe("/markers/hiro.patt");

    const model = markers[0]?.querySelector("a-entity");
    expect(model?.getAttribute("gltf-model")).toBe("url(/api/assets/a1/content)");
    expect(model?.getAttribute("position")).toBe("0 0.5 0");
    expect(model?.getAttribute("rotation")).toBe("0 90 0");
    expect(model?.getAttribute("scale")).toBe("2 2 2");
    expect(scene.querySelector("[camera]")).not.toBeNull();
  });
});

describe("slugFromLocation", () => {
  it("reads /v/:slug and ?p=", () => {
    expect(slugFromLocation({ pathname: "/v/abc123", search: "" })).toBe("abc123");
    expect(slugFromLocation({ pathname: "/v/abc123/", search: "" })).toBe("abc123");
    expect(slugFromLocation({ pathname: "/viewer.html", search: "?p=xyz" })).toBe("xyz");
    expect(slugFromLocation({ pathname: "/v/../etc", search: "" })).toBeNull();
  });
});
