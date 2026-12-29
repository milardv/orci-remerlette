import * as THREE from 'three';
import { TRACK_SIZE } from '../world/snow';

const RES = 2048;            // 5 cm par texel
const TILES = 16, TILE = TRACK_SIZE / TILES;
const REACH = 7;             // tuiles tenues à jour autour du joueur ; la 16e sert de marge
const BATCH = 2048;
const STRIDE = 8;            // x, z, dx, dz, demi-longueur, demi-largeur, tassement, bourrelet
const MEMORY = 60000;        // empreintes gardées pour la session
const SIDE = 0.55;           // largeur dessinée de chaque côté de l'empreinte (m)

/** Neige tassée par les skis : texture qui suit le joueur, redessinée depuis l'historique quand on revient. */
export class SnowTracks {
  readonly target = new THREE.WebGLRenderTarget(RES, RES, { depthBuffer: false, generateMipmaps: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  readonly center = new THREE.Vector2(1e6, 1e6);
  private prints = new Float32Array(MEMORY * STRIDE);
  private count = 0;
  private tiles = new Map<string, number[]>();
  private queue: number[] = [];
  private tx = 1e6; private tz = 1e6;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera();
  private geo = new THREE.InstancedBufferGeometry();
  private place = new THREE.InstancedBufferAttribute(new Float32Array(BATCH * 4), 4);
  private shape = new THREE.InstancedBufferAttribute(new Float32Array(BATCH * 4), 4);
  private stampMat: THREE.ShaderMaterial;
  private clearMat: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('aPlace', this.place.setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aShape', this.shape.setUsage(THREE.DynamicDrawUsage));
    const vertexShader = `attribute vec4 aPlace, aShape; varying vec2 vQ; varying vec4 vS;
      void main() {
        vQ = position.xy; vS = aShape;
        vec2 p = aPlace.xy + aPlace.zw * position.y * aShape.x + vec2(aPlace.w, -aPlace.z) * position.x * aShape.y;
        gl_Position = vec4(p / ${(TRACK_SIZE / 2).toFixed(1)} - 1.0, 0.0, 1.0);
      }`;
    const common = { vertexShader, depthTest: false, depthWrite: false, side: THREE.DoubleSide };
    this.stampMat = new THREE.ShaderMaterial({
      ...common, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      // au centre la neige est tassée, sur les côtés elle est repoussée en bourrelet
      fragmentShader: `varying vec2 vQ; varying vec4 vS;
        void main() {
          float across = max(0.0, abs(vQ.x) * vS.y - (vS.y - ${SIDE}));
          float ends = 1.0 - smoothstep(0.82, 1.0, abs(vQ.y));
          float press = 1.0 - smoothstep(0.0, vS.w < 0.0 ? 0.5 : 0.055, across);
          float berm = smoothstep(0.02, 0.07, across) * (1.0 - smoothstep(0.08, 0.16, across));
          gl_FragColor = vec4(vS.z * press * ends, max(0.0, vS.w) * berm * ends, vS.z * (1.0 - smoothstep(0.0, 0.5, across)) * step(${SIDE + 0.045}, vS.y) * ends, 1.0);
        }`,
    });
    this.clearMat = new THREE.ShaderMaterial({ ...common, blending: THREE.NoBlending, fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }' });
    this.mesh = new THREE.Mesh(this.geo, this.stampMat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  /** Empreinte allongée dans l'axe (dx, dz) ; `width` est la demi-largeur tassée ; un `berm` négatif adoucit le bord. */
  stamp(x: number, z: number, dx: number, dz: number, length: number, width: number, press: number, berm: number) {
    const id = this.count++ % MEMORY, o = id * STRIDE;
    this.prints.set([x, z, dx, dz, length, width + SIDE, press, berm], o);
    const r = length + 0.6;
    for (let tz = Math.floor((z - r) / TILE); tz <= Math.floor((z + r) / TILE); tz++) for (let tx = Math.floor((x - r) / TILE); tx <= Math.floor((x + r) / TILE); tx++) {
      const key = `${tx},${tz}`;
      const list = this.tiles.get(key);
      if (list) list.push(id); else this.tiles.set(key, [id]);
    }
    this.queue.push(id);
  }

  update(focus: THREE.Vector3) {
    const tx = Math.floor(focus.x / TILE), tz = Math.floor(focus.z / TILE);
    const wipe: number[] = [];
    if (tx !== this.tx || tz !== this.tz) {
      for (let z = tz - REACH; z <= tz + REACH; z++) for (let x = tx - REACH; x <= tx + REACH; x++) {
        if (Math.abs(x - this.tx) <= REACH && Math.abs(z - this.tz) <= REACH) continue;
        wipe.push((x + 0.5) * TILE, (z + 0.5) * TILE, 0, 1, TILE / 2, TILE / 2, 0, 0);
        const seen = this.tiles.get(`${x},${z}`);
        // l'historique est circulaire : ignorer les numéros réattribués ailleurs
        if (seen) for (const id of seen) if (Math.abs(this.prints[id * STRIDE] - (x + 0.5) * TILE) < TILE && Math.abs(this.prints[id * STRIDE + 1] - (z + 0.5) * TILE) < TILE) this.queue.push(id);
      }
      this.tx = tx; this.tz = tz;
      this.center.set((tx + 0.5) * TILE, (tz + 0.5) * TILE);
    }
    if (!wipe.length && !this.queue.length) return;
    const previous = this.renderer.getRenderTarget(), auto = this.renderer.autoClear;
    this.renderer.autoClear = false;
    this.renderer.setRenderTarget(this.target);
    this.draw(this.clearMat, wipe.length / STRIDE, i => i * STRIDE, wipe);
    this.draw(this.stampMat, this.queue.length, i => this.queue[i] * STRIDE, this.prints);
    this.queue.length = 0;
    this.renderer.setRenderTarget(previous);
    this.renderer.autoClear = auto;
  }

  private draw(material: THREE.ShaderMaterial, total: number, offset: (i: number) => number, data: ArrayLike<number>) {
    const a = this.place.array as Float32Array, b = this.shape.array as Float32Array;
    let n = 0;
    const flush = () => {
      if (!n) return;
      this.place.needsUpdate = this.shape.needsUpdate = true;
      this.geo.instanceCount = n;
      this.mesh.material = material;
      this.renderer.render(this.scene, this.camera);
      n = 0;
    };
    for (let i = 0; i < total; i++) {
      const o = offset(i), x = data[o], z = data[o + 1], r = material === this.clearMat ? 0 : data[o + 4] + data[o + 5];
      const mx = x - Math.floor(x / TRACK_SIZE) * TRACK_SIZE, mz = z - Math.floor(z / TRACK_SIZE) * TRACK_SIZE;
      // une empreinte à cheval sur la couture est dessinée des deux côtés
      for (let sz = -1; sz <= 1; sz++) for (let sx = -1; sx <= 1; sx++) {
        const px = mx + sx * TRACK_SIZE, pz = mz + sz * TRACK_SIZE;
        if ((sx || sz) && (px + r <= 0 || px - r >= TRACK_SIZE || pz + r <= 0 || pz - r >= TRACK_SIZE)) continue;
        if (n === BATCH) flush();
        a.set([px, pz, data[o + 2], data[o + 3]], n * 4);
        b.set([data[o + 4], data[o + 5], data[o + 6], data[o + 7]], n * 4);
        n++;
      }
    }
    flush();
  }
}
