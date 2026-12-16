/**
 * Three.js view of an N x N x N cube in the kit's style: navy-ink cubie bodies
 * with flat kit-coloured stickers, orbit to look around, eased layer turns.
 *
 * The view is state-driven: sticker meshes stay at fixed positions and show
 * state[i]. A move turns the cubies of its layer in a pivot group by
 * dir * 90 degrees about +axis (the exporter checks this rotation equals the
 * move's permutation), then puts them back and recolours from the new state.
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
  private cubies: { group: THREE.Group; home: THREE.Vector3; pos: number[] }[] = [];
  private stickerMats: THREE.MeshStandardMaterial[] = [];
  private palette = FACE_COLOURS.map((c) => new THREE.Color(c));
  private raf = 0;
  private running = false;
  private frameQueued = false;
  private anim: { pivot: THREE.Group; axis: THREE.Vector3; angle: number; t0: number; ms: number; done: () => void } | null = null;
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
    const { N } = this.cube;
    const body = new RoundedBoxGeometry(0.97, 0.97, 0.97, 3, 0.11);
    const bodyMat = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.6, metalness: 0 });
    const sticker = roundedSquare(0.8, 0.13);
    const byCubie = new Map<string, number>();
    this.cube.pos.forEach((p, i) => {
      const key = p.join(",");
      let c = byCubie.get(key);
      if (c === undefined) {
        const group = new THREE.Group();
        const home = new THREE.Vector3(p[0] / 2, p[1] / 2, p[2] / 2);
        group.position.copy(home);
        group.add(new THREE.Mesh(body, bodyMat));
        this.scene.add(group);
        c = this.cubies.push({ group, home, pos: p }) - 1;
        byCubie.set(key, c);
      }
      const n = this.cube.normal[i];
      const mat = new THREE.MeshStandardMaterial({ color: this.palette[this.cube.solved[i]], roughness: 0.45, metalness: 0 });
      this.stickerMats[i] = mat;
      const mesh = new THREE.Mesh(sticker, mat);
      const normal = new THREE.Vector3(n[0], n[1], n[2]);
      mesh.position.copy(normal.clone().multiplyScalar(0.4865));
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      this.cubies[c].group.add(mesh);
    });
    void N;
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
    for (let i = 0; i < state.length; i++) this.stickerMats[i].color.copy(this.palette[state[i]]);
    this.renderOnce();
  }

  /** Animates move `m`; resolves after the layer is back in place and `next` is shown. */
  turn(m: number, next: Uint8Array, ms: number): Promise<void> {
    this.finish();
    // No frames will come while the view is paused (hidden or off screen) or disposed, so a
    // turn then lands at once; waiting for an animation would never resolve.
    if (ms <= 0 || !this.running || this.disposed) {
      this.setState(next);
      return Promise.resolve();
    }
    const { axis, layer, dir } = this.cube.moves;
    const a = axis[m], coordinate = 2 * layer[m] - (this.cube.N - 1);
    const pivot = new THREE.Group();
    this.scene.add(pivot);
    for (const c of this.cubies) if (c.pos[a] === coordinate) pivot.attach(c.group);
    const unit = new THREE.Vector3(a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0);
    return new Promise((resolve) => {
      this.anim = {
        pivot,
        axis: unit,
        angle: (dir[m] * Math.PI) / 2,
        t0: performance.now(),
        ms,
        done: () => {
          for (const c of [...pivot.children]) {
            this.scene.attach(c);
            const cubie = this.cubies.find((x) => x.group === c)!;
            c.position.copy(cubie.home);
            c.quaternion.identity();
          }
          this.scene.remove(pivot);
          this.setState(next);
          resolve();
        },
      };
      this.requestFrame();
    });
  }

  /** Jumps an animation in progress to its end. */
  finish() {
    if (!this.anim) return;
    const a = this.anim;
    this.anim = null;
    a.done();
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
        this.anim.pivot.quaternion.setFromAxisAngle(this.anim.axis, this.anim.angle * easeInOut(t));
        if (t >= 1) this.finish();
        else more = true;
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
      if (o instanceof THREE.Mesh) {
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
