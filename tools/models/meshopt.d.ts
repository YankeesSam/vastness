// The one function of three.js's bundled meshoptimizer simplifier (no types ship with it) that tools/models uses.
declare module "three/examples/jsm/libs/meshopt_simplifier.module.js" {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    simplify(
      indices: Uint32Array,
      positions: Float32Array,
      stride: number,
      targetIndexCount: number,
      targetError: number,
      flags?: string[],
    ): [Uint32Array, number];
    simplifySloppy(
      indices: Uint32Array,
      positions: Float32Array,
      stride: number,
      vertexLock: Uint8Array | null,
      targetIndexCount: number,
      targetError: number,
    ): [Uint32Array, number];
  };
}
