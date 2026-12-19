import { addAfterEffect, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { exportSize, stampCredits } from "../app/share/frame";

// VN-WEB-006 (T-260): the scene's side of export. CaptureProbe registers a Capture while the canvas lives:
// - picture: renders one frame at `multiple` times the window's pixel size and copies it out in the same task (the
//   drawing buffer is not preserved, so the copy has to come before the browser composites), then restores the size;
// - record: copies every rendered frame, with the credits, onto a 2D canvas whose stream MediaRecorder records.

export interface Shot {
  blob: Blob;
  width: number;
  height: number;
}

export interface Recording {
  /** Stops and returns the video. */
  stop(): Promise<Blob>;
  /** Stops and drops it. */
  cancel(): void;
}

export interface Capture {
  picture(multiple: number, credits: readonly string[]): Promise<Shot>;
  record(type: string, credits: () => readonly string[]): Recording;
}

let current: Capture | null = null;

/** The live scene's capture, or null when no 3D view runs. */
export function getCapture(): Capture | null {
  return current;
}

const FPS = 30;
/** D-042: how long Stop waits for the encoder's first chunk. */
const FIRST_DATA_MS = 10_000;

export function CaptureProbe() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  useEffect(() => {
    const canvas = gl.domElement;
    const ctx = gl.getContext();
    // the largest drawing buffer this GPU takes, and no canvas past 16384 px a side (browser limits)
    const dims = ctx.getParameter(ctx.MAX_VIEWPORT_DIMS) as Int32Array;
    const maxSide = Math.min(16384, ctx.getParameter(ctx.MAX_RENDERBUFFER_SIZE) as number, dims[0]!, dims[1]!);

    const capture: Capture = {
      picture(multiple, credits) {
        const ratio = gl.getPixelRatio();
        const { scale } = exportSize(size.width, size.height, multiple, maxSide);
        const out = document.createElement("canvas");
        try {
          gl.setPixelRatio(scale);
          gl.render(scene, camera);
          out.width = canvas.width;
          out.height = canvas.height;
          out.getContext("2d")!.drawImage(canvas, 0, 0);
        } finally {
          gl.setPixelRatio(ratio);
          gl.render(scene, camera);
        }
        stampCredits(out.getContext("2d")!, credits, scale);
        return new Promise((resolve, reject) =>
          out.toBlob((blob) => {
            if (blob) resolve({ blob, width: out.width, height: out.height });
            else reject(new Error("toBlob gave nothing"));
          }, "image/png"),
        );
      },

      record(type, credits) {
        const out = document.createElement("canvas");
        const ctx2d = out.getContext("2d")!;
        const draw = () => {
          if (out.width !== canvas.width || out.height !== canvas.height) {
            out.width = canvas.width;
            out.height = canvas.height;
          }
          ctx2d.drawImage(canvas, 0, 0);
          stampCredits(ctx2d, credits(), canvas.width / Math.max(1, canvas.clientWidth));
          frame();
        };
        // D-042: frames are pushed by hand (captureStream(0) + requestFrame), after each render and on a timer that
        // repeats the last one, so a paused or slow scene (SwiftShader on CI) still yields a video, never an empty file
        const stream = out.captureStream(0);
        const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
        const frame = () => track?.requestFrame?.();
        draw();
        const unsubscribe = addAfterEffect(draw); // right after each render, while the buffer still holds the frame
        const tick = setInterval(frame, 1000 / FPS);
        const recorder = new MediaRecorder(stream, { mimeType: type });
        const chunks: Blob[] = [];
        let firstData: (() => void) | null = null;
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
          if (chunks.length > 0) firstData?.();
        };
        recorder.start(250);
        const end = () => {
          clearInterval(tick);
          unsubscribe();
          for (const track of stream.getTracks()) track.stop();
        };
        return {
          stop: async () => {
            // D-042: the encoder starts asynchronously; on a loaded machine a stop before its first chunk gives an
            // empty file, so wait for that chunk (at most FIRST_DATA_MS) before stopping
            if (chunks.length === 0)
              await new Promise<void>((resolve) => {
                const timer = setTimeout(resolve, FIRST_DATA_MS);
                firstData = () => {
                  clearTimeout(timer);
                  resolve();
                };
              });
            firstData = null;
            return new Promise<Blob>((resolve) => {
              recorder.onstop = () => {
                end();
                resolve(new Blob(chunks, { type: type.split(";")[0] ?? type }));
              };
              recorder.stop();
            });
          },
          cancel: () => {
            if (recorder.state !== "inactive") recorder.stop();
            end();
          },
        };
      },
    };
    current = capture;
    return () => {
      if (current === capture) current = null;
    };
  }, [gl, scene, camera, size]);
  return null;
}
