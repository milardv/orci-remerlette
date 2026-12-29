import * as THREE from 'three';
import { Avatar } from '../player/avatar';
import { decode, DEFAULT, TITINE } from '../player/look';

const STEP = [{ x: 0, h: 0.95, c: '#ffc814' }, { x: -1.32, h: 0.62, c: '#dfe8ef' }, { x: 1.32, h: 0.38, c: '#d98a4e' }], WIDE = 1.28;

const drawn = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
const ridge = (g: CanvasRenderingContext2D, color: string, pts: number[]) => { g.fillStyle = color; g.beginPath(); g.moveTo(0, 256); pts.forEach((y, i) => g.lineTo(i / (pts.length - 1) * 768, y)); g.lineTo(768, 256); g.fill(); };

/** Photo des trois premiers sur les marches, dans leur tenue. */
export class Podium {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(20, 2, 0.1, 60);
  private trio: Avatar[] = [];

  constructor() {
    const { scene } = this, sun = new THREE.DirectionalLight(0xfff0dc, 4), rim = new THREE.DirectionalLight(0x7fc4ff, 2.6); sun.position.set(3, 5, 6); rim.position.set(-4, 3, -4);
    scene.add(new THREE.HemisphereLight(0xd4e4ff, 0x8796a8, 1.7), sun, rim);
    scene.background = drawn(768, 256, g => {
      const sky = g.createLinearGradient(0, 0, 0, 256); sky.addColorStop(0, '#2f78b4'); sky.addColorStop(1, '#b9dcf2'); g.fillStyle = sky; g.fillRect(0, 0, 768, 256);
      ridge(g, '#9dbdd8', [150, 112, 138, 84, 120, 66, 108, 92, 134, 78, 118, 100, 146]); ridge(g, '#dbe8f3', [196, 168, 182, 142, 176, 150, 188, 160, 178, 136, 170, 152, 190]);
    });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 40), new THREE.MeshStandardMaterial({ color: 0xf2f6fb, roughness: 1 })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
    STEP.forEach(({ x, h, c }, i) => {
      const side = new THREE.MeshStandardMaterial({ color: 0x15263a, roughness: 0.7 }), face = new THREE.MeshStandardMaterial({ roughness: 0.7, map: drawn(256, Math.round(256 * h / WIDE), g => {
        const { width: w, height: t } = g.canvas; g.fillStyle = '#15263a'; g.fillRect(0, 0, w, t); g.fillStyle = c; g.font = `800 ${Math.round(Math.min(t * 0.92, 170))}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), w / 2, t * 0.55);
      }) });
      const box = new THREE.Mesh(new THREE.BoxGeometry(WIDE, h, 1), [side, side, side, side, face, side]); box.position.set(x, h / 2, 0);
      const top = new THREE.Mesh(new THREE.BoxGeometry(WIDE + 0.03, 0.05, 1.04), new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 })); top.position.set(x, h, 0); scene.add(box, top);
    });
  }

  /** Habille une marche ; vide sans tenue. */
  seat(i: number, code: string | null) {
    const { x, h } = STEP[i]; let a = this.trio[i]; if (code === null) { if (a) a.root.visible = false; return; }
    let look = decode(code); if (look.body === TITINE) look = { ...DEFAULT, body: 1 };
    if (a) a.dress(look); else { a = this.trio[i] = new Avatar(look); this.scene.add(a.root); }
    a.root.visible = true; a.root.position.set(x, h + 0.025, 0.05); a.root.rotation.y = -x * 0.16;
    a.pose({ mode: 'walk', crouch: 0, lean: 0, tuck: 0, pole: 0, t: 0.4 + i * 0.35, joy: i ? 0 : 1, ...(i === 1 && { cheers: 1 }) });
  }
  /** Cadre les trois marches dans une image de proportion `ratio`, prise au milieu du dessin. */
  frame(width: number, height: number, ratio: number) {
    const cam = this.camera, part = Math.min(1, width / height / ratio), tall = 3.35; cam.aspect = width / height;
    cam.position.set(0, 1.9, 11); cam.fov = 2 * Math.atan(tall / 2 / part / 11) * 180 / Math.PI; cam.lookAt(0, tall / 2 - 0.12, 0); cam.updateProjectionMatrix();
  }
}
