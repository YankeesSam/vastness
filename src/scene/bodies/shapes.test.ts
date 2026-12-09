import { BufferAttribute, BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { withLonLatUv } from "./shapes";

/** An octahedron in mesh axes (x prime meridian, y north pole, z toward 90 degrees west), outward triangles. */
function octahedron(): BufferGeometry {
  const g = new BufferGeometry();
  // +x, -x, +y (north), -y, +z (lon -90), -z (lon +90)
  const p = [1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1];
  g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(p), 3));
  g.setIndex([0, 5, 2, 5, 1, 2, 1, 4, 2, 4, 0, 2, 5, 0, 3, 1, 5, 3, 4, 1, 3, 0, 4, 3]);
  g.userData.km = 7;
  return g;
}

describe("shape texture coordinates (T-188)", () => {
  it("VN-EXT-023, VN-EXT-024: a shape gets the equirectangular u, v of each corner's planetocentric longitude and latitude", () => {
    const g = withLonLatUv(octahedron());
    expect(g.index).toBeNull();
    expect(g.userData.km).toBe(7);
    const pos = g.getAttribute("position");
    const uv = g.getAttribute("uv");
    expect(pos.count).toBe(24);
    expect(uv.count).toBe(24);
    for (let i = 0; i < pos.count; i++) {
      const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      const [u, v] = [uv.getX(i), uv.getY(i)];
      if (Math.abs(y) === 1)
        expect(v).toBeCloseTo(y > 0 ? 1 : 0, 6); // the poles
      else expect(v).toBeCloseTo(0.5, 6);
      if (x === 1) expect(u).toBeCloseTo(0.5, 6); // the prime meridian
      if (z === -1) expect(u).toBeCloseTo(0.75, 6); // 90 E
      if (z === 1) expect(u).toBeCloseTo(0.25, 6); // 90 W
      if (x === -1) expect([0, 1]).toContainEqual(Math.round(u * 1e6) / 1e6); // 180: 0 or 1 by its triangle
    }
    // no triangle spans more than half the map (the seam), and a pole corner takes its triangle's middle u
    for (let t = 0; t < 8; t++) {
      const us = [0, 1, 2].map((k) => uv.getX(3 * t + k));
      expect(Math.max(...us) - Math.min(...us)).toBeLessThanOrEqual(0.25 + 1e-6);
      for (let k = 0; k < 3; k++)
        if (Math.abs(pos.getY(3 * t + k)) === 1) {
          const others = us.filter((_, j) => j !== k);
          expect(us[k]).toBeCloseTo((others[0]! + others[1]!) / 2, 6);
        }
    }
  });
});
