import { describe, expect, it } from "vitest";

import { computeGlide } from "@/lib/intro/glide";

describe("computeGlide (intro word -> login card title)", () => {
  it("moves the word's center onto the title's center and shrinks it by the font ratio", () => {
    const glide = computeGlide(
      { left: 280, top: 335, width: 720, height: 130 },
      { left: 502, top: 128, width: 276, height: 54 },
      117,
      44.85,
    );
    expect(glide).not.toBeNull();
    expect(glide!.dx).toBeCloseTo(640 - 640);
    expect(glide!.dy).toBeCloseTo(155 - 400);
    expect(glide!.scale).toBeCloseTo(0.3833, 4);
  });

  it("works when the title sits to the side (narrow or wide screens)", () => {
    const glide = computeGlide(
      { left: 0, top: 0, width: 100, height: 20 },
      { left: 300, top: 500, width: 50, height: 10 },
      40,
      20,
    );
    expect(glide).toEqual({ dx: 275, dy: 495, scale: 0.5 });
  });

  it("returns null for unusable measurements instead of a broken transform", () => {
    const box = { left: 0, top: 0, width: 10, height: 10 };
    expect(computeGlide(box, box, 0, 10)).toBeNull();
    expect(computeGlide(box, box, 10, Number.NaN)).toBeNull();
    expect(computeGlide({ ...box, left: Number.POSITIVE_INFINITY }, box, 10, 10)).toBeNull();
  });
});
