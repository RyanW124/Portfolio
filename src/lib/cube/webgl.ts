/**
 * Whether this browser can create the WebGL 2 context the 3D cube needs (three.js r163+ is
 * WebGL 2 only). Some browsers have WebGL turned off or blocked: hardware acceleration off, a
 * blocklisted GPU driver, strict privacy modes, iOS Lockdown Mode. There the cube demo is
 * disabled instead of crashing. The test context is released at once, since browsers cap live
 * contexts. `?nowebgl` forces the no-WebGL path for testing.
 */
let cached: boolean | undefined;

export const NO_WEBGL_MESSAGE = "3D view needs WebGL, which is off in this browser.";

export function hasWebGL2(): boolean {
  if (new URLSearchParams(location.search).has("nowebgl")) return false;
  if (cached !== undefined) return cached;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    cached = gl !== null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    cached = false;
  }
  return cached;
}
