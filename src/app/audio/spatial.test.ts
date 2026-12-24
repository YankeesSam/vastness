import { describe, expect, it, vi } from "vitest";
import { createReadout, readouts } from "../../core/readouts";
import { AU_KM } from "../../core/constants";
import { createSound, type AudioLike } from "./sound";
import { createSpeaker, localVoice, spokenPlace } from "./speak";
import { heard, MAX_HEARD, pan, toneHz, whereText, type Bearing } from "./spatial";

const DEG = Math.PI / 180;
/** An object `right` degrees right of ahead and `up` degrees up, in the camera's axes (x right, y up, -z ahead). */
const at = (id: number, right: number, up = 0, extra: Partial<Bearing> = {}): Bearing => ({
  id,
  kind: "body",
  x: 5e8 * Math.sin(right * DEG) * Math.cos(up * DEG),
  y: 5e8 * Math.sin(up * DEG),
  z: -5e8 * Math.cos(right * DEG) * Math.cos(up * DEG),
  priority: 1,
  selected: false,
  ...extra,
});

describe("spatial audio", () => {
  it("VN-ACC-005: pan from direction: the panner's place is the object's direction, whatever its distance", () => {
    const right = pan(at(1, 30));
    expect(right.x).toBeCloseTo(0.5, 9);
    expect(right.y).toBeCloseTo(0, 9);
    expect(right.z).toBeCloseTo(-Math.sqrt(3) / 2, 9); // Web Audio's listener faces -z
    expect(pan(at(1, -30)).x).toBeCloseTo(-0.5, 9);
    expect(pan(at(1, 0, 90)).y).toBeCloseTo(1, 9);
    expect(pan({ ...at(1, 0), x: 0, y: 0, z: 0 })).toEqual({ x: 0, y: 0, z: -1 });
  });

  it("VN-ACC-005: only objects near the view direction sound, left to right", () => {
    const list = heard([at(1, 40), at(2, -20), at(3, 5), at(4, 80), at(5, 180), at(6, 0, -75)]);
    expect(list.map((b) => b.id)).toEqual([2, 3, 1]);
  });

  it("VN-ACC-005: with too many, the most important are kept; the selected object always sounds, even behind", () => {
    const many = Array.from({ length: 20 }, (_, i) => at(i, i - 10, 0, { priority: i }));
    const list = heard([...many, at(99, 170, 0, { priority: -5, selected: true })]);
    expect(list).toHaveLength(MAX_HEARD);
    expect(list.at(-1)!.id).toBe(99);
    expect(list[0]!.id).toBe(20 - (MAX_HEARD - 1));
  });

  it("VN-ACC-005: directions in words", () => {
    expect(whereText(at(1, 1))).toBe("ahead");
    expect(whereText(at(1, 24))).toBe("24° right");
    expect(whereText(at(1, -24, 12))).toBe("24° left, 12° up");
    expect(whereText(at(1, 170))).toBe("behind");
  });

  it("VN-ACC-005: each sweep plays every object once from its direction, the selected one twice; quiet when stopped", () => {
    const beats: { hz: number; at: number; x: number | undefined }[] = [];
    const clock = { now: 0 };
    const open = (): AudioLike => ({
      now: () => clock.now,
      beat: (hz, when, from) => void beats.push({ hz, at: when, x: from?.x }),
      tone: () => {},
      close: () => {},
    });
    let objects = [at(10, -30), at(-31, 30, 0, { kind: "spacecraft", selected: true })];
    const s = createSound({ open, wind: () => null, around: () => heard(objects) });
    s.play("around");
    expect(beats.map((b) => b.hz)).toEqual([
      toneHz({ id: 10, kind: "body" }),
      toneHz({ id: -31, kind: "spacecraft" }),
      toneHz({ id: -31, kind: "spacecraft" }),
    ]);
    expect(beats.map((b) => Math.sign(b.x!))).toEqual([-1, 1, 1]);
    expect(beats[1]!.at).toBeGreaterThan(beats[0]!.at);
    s.pump(); // the sweep is not over: nothing more yet
    expect(beats).toHaveLength(3);
    objects = [at(399, 0)]; // the view turned: the next sweep plays what is there then
    for (; clock.now < 2.6; clock.now += 0.1) s.pump();
    expect(beats).toHaveLength(4);
    expect(beats[3]!.x).toBeCloseTo(0, 9);
    s.stop();
    clock.now = 20;
    s.pump();
    expect(beats).toHaveLength(4);
  });
});

describe("spoken place", () => {
  const EARTH = [AU_KM, 0, 0, 0, 0, 0];
  const r = (x: number) => readouts([x, 0, 0, 0, 0, 0], EARTH, createReadout());
  it("VN-ACC-005: name, distance and light-time, in the chosen units", () => {
    expect(spokenPlace("Mars", 499, r(2.5 * AU_KM), "km")).toBe(
      "Mars. 224 million kilometres from Earth. Light takes 12 minutes 29 seconds.",
    );
    expect(spokenPlace("Mars", 499, r(2.5 * AU_KM), "au")).toContain("1.5 astronomical units from Earth");
    expect(spokenPlace("Mars", 499, r(2.5 * AU_KM), "mi")).toContain("139 million miles from Earth");
    expect(spokenPlace("Moon", 301, r(AU_KM + 384_400), "km")).toBe(
      "Moon. 384,000 kilometres from Earth. Light takes 1 second.",
    );
  });
  it("VN-ACC-005: Earth from the Sun; a star in light-years; nothing made up without a position", () => {
    expect(spokenPlace("Earth", 399, r(AU_KM), "km")).toBe(
      "Earth. 150 million kilometres from the Sun. Light takes 8 minutes 19 seconds.",
    );
    expect(spokenPlace("Proxima Centauri", 1, r(4.02e13), "km")).toBe(
      "Proxima Centauri. 4.25 light-years from Earth. Light takes 4.25 years.",
    );
    expect(spokenPlace("Cassini", -82, null, "km")).toBe("Cassini. No position at this time.");
  });

  it("VN-ACC-005, VN-GEN-002: only an English voice on the device speaks, never one that sends the text to a server", () => {
    const v = (lang: string, localService: boolean, isDefault = false) =>
      ({ lang, localService, default: isDefault }) as SpeechSynthesisVoice;
    expect(localVoice([v("en-US", false, true), v("de-DE", true)])).toBeUndefined();
    const own = v("en-GB", true);
    const mine = v("en-US", true, true);
    expect(localVoice([v("en-US", false), own])).toBe(own);
    expect(localVoice([own, mine])).toBe(mine);
  });

  it("VN-ACC-005: speech where there is a voice, the live region where there is none or it fails", async () => {
    class Utterance {
      lang = "";
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(readonly text: string) {}
    }
    vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
    const said: Utterance[] = [];
    const synth = (voices: number) =>
      ({
        getVoices: () => Array(voices).fill({ lang: "en-US", localService: true }),
        cancel: vi.fn(),
        speak: (u: Utterance) => void said.push(u),
      }) as unknown as SpeechSynthesis;
    const live = vi.fn();
    await createSpeaker(synth(1), live).say("Mars.");
    expect(said.map((u) => u.text)).toEqual(["Mars."]);
    expect(live).not.toHaveBeenCalled();
    said[0]!.onerror!({ error: "interrupted" }); // a newer message cut it short: not a failure
    expect(live).not.toHaveBeenCalled();
    said[0]!.onerror!({ error: "synthesis-failed" });
    expect(live).toHaveBeenLastCalledWith("Mars.");
    await createSpeaker(synth(0), live, 0).say("Venus.");
    expect(live).toHaveBeenLastCalledWith("Venus.");
    await createSpeaker(undefined, live).say("Io.");
    expect(live).toHaveBeenLastCalledWith("Io.");
    vi.unstubAllGlobals();
  });
});
