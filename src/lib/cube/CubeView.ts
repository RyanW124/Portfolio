/**
 * Three.js view of an N x N x N cube in the kit's style: navy-ink cubie bodies
 * with flat kit-coloured stickers, orbit to look around, eased layer turns.
 *
 * The view is state-driven: stickers stay at fixed positions and show state[i].
 * A move turns the cubies and stickers of its layer by dir * 90 degrees about
 * +axis (the exporter checks this rotation equals the move's permutation), then
 * puts them back and recolours from the new state.
 *
 * All cubie bodies are one instanced mesh and all stickers another, so every size
 * takes two draw calls; 11x11x11 has 602 bodies and 726 stickers.
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Cube } from "./sim";

/** Face colours by face id (0:+x R, 1:-x L, 2:+y U, 3:-y D, 4:+z F, 5:-z B). */
export const FACE_COLOURS = ["#ff5a47", "#ff9a3c", "#fbfaf4", "#ffc93c", "#3dbe8b", "#2457e0"];
export const FACE_NAMES = ["red", "orange", "white", "yellow", "green", "blue"];
const INK = "#1b2440";

function roundedSquare(size: number, radius: number): THREE.ShapeGeometry {
  const s = size / 2, r = radius;
  const shape = new THREE.Shape();
  shape.moveTo(-s + r, -s);
  shape.lineTo(s - r, -s);
  shape.quadraticCurveTo(s, -s, s, -s + r);
  shape.lineTo(s, s - r);
  shape.quadraticCurveTo(s, s, s - r, s);
  shape.lineTo(-s + r, s);
  shape.quadraticCurveTo(-s, s, -s, s - r);
  shape.lineTo(-s, -s + r);
  shape.quadraticCurveTo(-s, -s, -s + r, -s);
  return new THREE.ShapeGeometry(shape, 6);
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class CubeView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private bodies!: THREE.InstancedMesh;
  private stickers!: THREE.InstancedMesh;
  private bodyHome: { at: THREE.Matrix4; pos: number[] }[] = [];
  private stickerHome: THREE.Matrix4[] = [];
  private palette = FACE_COLOURS.map((c) => new THREE.Color(c));
  private raf = 0;
  private running = false;
  private frameQueued = false;
  private anim: { bodies: number[]; stickers: number[]; axis: THREE.Vector3; angle: number; t0: number; ms: number; next: Uint8Array; resolve: () => void } | null = null;
  private resizeObserver: ResizeObserver;
  private disposed = false;

  constructor(private host: HTMLElement, private cube: Cube) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const canvas = this.renderer.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = "none";
    canvas.style.cursor = "grab";
    host.appendChild(canvas);

    const N = cube.N;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    const dir = new THREE.Vector3(1, 0.82, 1.3).normalize();
    this.camera.position.copy(dir.multiplyScalar(N * 3.35 + 2.2));

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.rotateSpeed = 0.8;
    this.controls.minDistance = N * 2.2 + 1.5;
    this.controls.maxDistance = N * 6 + 4;
    this.controls.addEventListener("start", () => (canvas.style.cursor = "grabbing"));
    this.controls.addEventListener("end", () => (canvas.style.cursor = "grab"));
    this.controls.addEventListener("change", () => this.requestFrame());

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xdfe3ee, 2.1));
    const key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(4, 7, 5);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.45);
    fill.position.set(-5, -2, -4);
    this.scene.add(fill);

    this.build();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }

  private build() {
    const { N, pos, normal, solved } = this.cube;
    const front = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(1, 1, 1);
    const seen = new Set<string>();
    pos.forEach((p, i) => {
      const at = new THREE.Vector3(p[0] / 2, p[1] / 2, p[2] / 2);
      const key = p.join(",");
      if (!seen.has(key)) {
        seen.add(key);
        this.bodyHome.push({ at: new THREE.Matrix4().setPosition(at), pos: p });
      }
      const n = new THREE.Vector3(normal[i][0], normal[i][1], normal[i][2]);
      this.stickerHome[i] = new THREE.Matrix4().compose(at.addScaledVector(n, 0.4865), new THREE.Quaternion().setFromUnitVectors(front, n), one);
    });
    // The many small cubies of the largest sizes get simpler corners: 11x11x11 draws about as many triangles as 8x8x8.
    const body = new RoundedBoxGeometry(0.97, 0.97, 0.97, N > 8 ? 2 : 3, 0.11);
    this.bodies = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ color: INK, roughness: 0.6, metalness: 0 }), this.bodyHome.length);
    this.stickers = new THREE.InstancedMesh(roundedSquare(0.8, 0.13), new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0 }), this.stickerHome.length);
    this.bodyHome.forEach((b, i) => this.bodies.setMatrixAt(i, b.at));
    this.stickerHome.forEach((m, i) => this.stickers.setMatrixAt(i, m));
    this.recolour(solved);
    for (const mesh of [this.bodies, this.stickers]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    }
  }

  private bottomInset = 0;
  private topInset = { px: 0, belowWidth: Infinity };

  /** Reserves `px` at the bottom of the plot (an overlay), centring the cube in the rest. */
  setBottomInset(px: number) {
    if (px === this.bottomInset) return;
    this.bottomInset = px;
    this.resize();
  }

  /** Reserves `px` at the top of the plot, only while the plot is narrower than `belowWidth`. */
  setTopInset(px: number, belowWidth = Infinity) {
    this.topInset = { px, belowWidth };
    this.resize();
  }

  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    // Render a frame taller by both insets and show the window between them: the cube's centre
    // moves up by bottom / 2 and down by top / 2.
    const inset = Math.min(this.bottomInset, h * 0.3);
    const top = w < this.topInset.belowWidth ? Math.min(this.topInset.px, h * 0.2) : 0;
    const fullH = h + inset + top;
    this.camera.aspect = w / fullH;
    // Keep the whole cube in view on narrow (portrait) and short plots.
    this.camera.fov = (w < fullH ? 30 * Math.min(1.6, fullH / w) : 30) * (h < 300 ? 1.45 : h < 380 ? 1.15 : 1);
    if (inset > 0 || top > 0) this.camera.setViewOffset(w, fullH, 0, inset, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.renderOnce();
  }

  setState(state: Uint8Array) {
    this.recolour(state);
    this.renderOnce();
  }

  private recolour(state: ArrayLike<number>) {
    for (let i = 0; i < state.length; i++) this.stickers.setColorAt(i, this.palette[state[i]]);
    this.stickers.instanceColor!.needsUpdate = true;
  }

  /** Animates move `m`; resolves after the layer is back in place and `next` is shown. With `from`, the cube jumps to that state first. */
  turn(m: number, next: Uint8Array, ms: number, from?: Uint8Array): Promise<void> {
    this.land();
    // No frames will come while the view is paused (hidden or off screen) or disposed, so a
    // turn then lands at once; waiting for an animation would never resolve.
    if (ms <= 0 || !this.running || this.disposed) {
      this.setState(next);
      return Promise.resolve();
    }
    if (from) this.recolour(from);
    const { axis, layer, dir } = this.cube.moves;
    const a = axis[m], coordinate = 2 * layer[m] - (this.cube.N - 1);
    const inLayer = (p: number[]) => p[a] === coordinate;
    return new Promise((resolve) => {
      this.anim = {
        bodies: this.bodyHome.flatMap((b, i) => (inLayer(b.pos) ? [i] : [])),
        stickers: this.cube.pos.flatMap((p, i) => (inLayer(p) ? [i] : [])),
        axis: new THREE.Vector3(a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0),
        angle: (dir[m] * Math.PI) / 2,
        t0: performance.now(),
        ms,
        next,
        resolve,
      };
      this.requestFrame();
    });
  }

  /** Shows the layer of the turn in progress at `angle` from its home position. */
  private rotateLayer(angle: number) {
    if (!this.anim) return;
    const turned = new THREE.Matrix4().makeRotationAxis(this.anim.axis, angle), at = new THREE.Matrix4();
    for (const i of this.anim.bodies) this.bodies.setMatrixAt(i, at.multiplyMatrices(turned, this.bodyHome[i].at));
    for (const i of this.anim.stickers) this.stickers.setMatrixAt(i, at.multiplyMatrices(turned, this.stickerHome[i]));
    this.bodies.instanceMatrix.needsUpdate = this.stickers.instanceMatrix.needsUpdate = true;
  }

  /** Ends the turn in progress: layer back home, new colours. Leaves the drawing to the caller. */
  private land(): boolean {
    if (!this.anim) return false;
    const { next, resolve } = this.anim;
    this.rotateLayer(0);
    this.anim = null;
    this.recolour(next);
    resolve();
    return true;
  }

  /** Jumps an animation in progress to its end. */
  finish() {
    if (this.land()) this.renderOnce();
  }

  /** Points the camera back at the default three-face view. */
  resetView() {
    const N = this.cube.N;
    const dir = new THREE.Vector3(1, 0.82, 1.3).normalize();
    this.camera.position.copy(dir.multiplyScalar(N * 3.35 + 2.2));
    this.camera.up.set(0, 1, 0);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.renderOnce();
  }

  /**
   * Draws on demand: a frame is scheduled only while something moves (a turn, an orbit drag or
   * its damping). Between those the GPU is idle, which matters on phones, where the network's
   * WebGPU compute shares the GPU with this view; a 60 fps loop during a search starved it.
   */
  private requestFrame() {
    if (this.disposed || !this.running || this.frameQueued) return;
    this.frameQueued = true;
    this.raf = requestAnimationFrame((now) => {
      this.frameQueued = false;
      let more = false;
      if (this.anim) {
        const t = Math.min(1, (now - this.anim.t0) / this.anim.ms);
        if (t >= 1) this.land();
        else {
          this.rotateLayer(this.anim.angle * easeInOut(t));
          more = true;
        }
      }
      if (this.controls.update()) more = true; // still damping
      this.renderer.render(this.scene, this.camera);
      if (more) this.requestFrame();
    });
  }

  /** Allows drawing (the view is on screen). */
  start() {
    if (this.disposed) return;
    this.running = true;
    this.requestFrame();
  }

  /** Stops drawing while off screen; a turn in progress jumps to its end. */
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.frameQueued = false;
    this.finish();
  }

  renderOnce() {
    if (!this.disposed) this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        o.dispose();
        o.geometry.dispose();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
      }
    });
    this.renderer.dispose();
    // Release the WebGL context now: browsers cap live contexts (phones at a handful) and a
    // disposed renderer otherwise keeps its context until garbage collection.
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
