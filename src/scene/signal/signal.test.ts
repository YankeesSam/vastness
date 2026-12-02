import { describe, expect, it } from "vitest";
import { AU_KM, C_KM_S } from "../../core/constants";
import { exchange, exchangeFor, signalAt, type PositionAt } from "./signal";

// T-088 (VN-EXT-004): a command sent from Earth to a spacecraft and its reply, each crossing at the speed of light.

const still =
  (x: number, y = 0, z = 0): PositionAt =>
  (_t, out) => {
    out[0] = x;
    out[1] = y;
    out[2] = z;
    return true;
  };

/** Moving along +x at v km/s from x0 at t = 0. */
const moving =
  (x0: number, v: number): PositionAt =>
  (t, out) => {
    out[0] = x0 + v * t;
    out[1] = 0;
    out[2] = 0;
    return true;
  };

describe("command light-time", () => {
  it("VN-EXT-004: to a still spacecraft 1 AU away the command takes 499.004784 s each way", () => {
    const x = exchange(still(0), still(AU_KM), 1000)!;
    expect(x.up - 1000).toBeCloseTo(499.004784, 6);
    expect(x.down - x.up).toBeCloseTo(499.004784, 6);
    expect(Array.from(x.from)).toEqual([0, 0, 0]);
    expect(Array.from(x.craft)).toEqual([AU_KM, 0, 0]);
    expect(Array.from(x.back)).toEqual([0, 0, 0]);
  });

  it("VN-EXT-004: a receding spacecraft is caught where it is when the command arrives, not where it was sent", () => {
    // Earth still at the origin, the craft 100 AU out receding at 17 km/s (about Voyager 1): the command must chase
    // it, so the uplink takes D / (c - v) and the downlink starts from the farther point, (D + v up) / c.
    const d = 100 * AU_KM;
    const v = 17;
    const x = exchange(still(0), moving(d, v), 0)!;
    const up = d / (C_KM_S - v);
    expect(x.up).toBeCloseTo(up, 4);
    expect(x.craft[0]).toBeCloseTo(d + v * up, 0);
    expect(x.down - x.up).toBeCloseTo((d + v * up) / C_KM_S, 4);
    // more than the light-time at the moment it was sent
    expect(x.up).toBeGreaterThan(d / C_KM_S + 1);
  });

  it("VN-EXT-004: the reply lands where Earth is when it arrives", () => {
    // Earth moving at 30 km/s along +x, the craft still at 1 AU on +x: Earth runs towards the reply.
    const x = exchange(moving(0, 30), still(AU_KM), 0)!;
    const down = (AU_KM - 30 * x.up) / (C_KM_S + 30); // Earth at 30 (up + s) meets light from AU_KM after s
    expect(x.down - x.up).toBeCloseTo(down, 4);
    expect(x.back[0]).toBeCloseTo(30 * x.down, 0);
  });

  it("VN-EXT-004: no exchange where a position is missing", () => {
    const none: PositionAt = () => false;
    expect(exchange(none, still(AU_KM), 0)).toBeNull();
    expect(exchange(still(0), none, 0)).toBeNull();
  });

  it("VN-EXT-004: the signal is on the straight path between emission and reception, at the speed of light", () => {
    const x = exchange(still(0), still(AU_KM, 0, 0), 0)!;
    const p = new Float64Array(3);
    expect(signalAt(x, -1, p)).toBe("before");
    expect(signalAt(x, 0, p)).toBe("up");
    expect(p[0]).toBe(0);
    expect(signalAt(x, 100, p)).toBe("up");
    expect(p[0]).toBeCloseTo(100 * C_KM_S, 3);
    expect(signalAt(x, x.up, p)).toBe("down");
    expect(p[0]).toBeCloseTo(AU_KM, 3);
    expect(signalAt(x, x.up + 100, p)).toBe("down");
    expect(p[0]).toBeCloseTo(AU_KM - 100 * C_KM_S, 3);
    expect(signalAt(x, x.down, p)).toBe("done");
  });
});

describe("command light-time from the ephemeris", () => {
  const fake = (status: (id: number) => "ok" | "loading" | "outside") => ({
    state(id: number, _t: number, out: Float64Array) {
      out.fill(0);
      if (id !== 399) out[0] = AU_KM;
      return status(id);
    },
  });

  it("VN-EXT-004: Earth (399) to the spacecraft, both from the ephemeris", () => {
    const x = exchangeFor(
      fake(() => "ok"),
      { craft: -31, sent: 0 },
    );
    expect(x).not.toBeNull();
    expect((x as { up: number }).up).toBeCloseTo(499.004784, 6);
  });

  it("VN-EXT-004: loading while a chunk is on its way, null where the spacecraft has no position", () => {
    expect(
      exchangeFor(
        fake((id) => (id === -31 ? "loading" : "ok")),
        { craft: -31, sent: 0 },
      ),
    ).toBe("loading");
    expect(
      exchangeFor(
        fake((id) => (id === -31 ? "outside" : "ok")),
        { craft: -31, sent: 0 },
      ),
    ).toBeNull();
  });
});
