type Point = [number, number];

const STEP = 12, CELL = 40, NEAR = 26, FAR = 85;

/** Réseau des pistes : par où passer pour rejoindre un point du domaine sans couper dans les pentes. */
export class Paths {
  private xs: number[] = []; private zs: number[] = []; private ys: number[] = []; private links: [number, number][][] = [];
  private cells = new Map<number, number[]>(); private cost = new Float64Array(0); private next = new Int32Array(0); private goal = { x: NaN, z: NaN };

  constructor(lines: Point[][], height: (x: number, z: number) => number) {
    const trail: number[] = [];
    lines.forEach((pts, line) => {
      let last = -1, left = 0;
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az); let d = left;
        for (; d < l; d += STEP) last = this.add(ax + (bx - ax) * d / l, az + (bz - az) * d / l, height, last, trail, line);
        left = d - l;
      }
      const [x, z] = pts[pts.length - 1]; this.add(x, z, height, last, trail, line);
    });
    // les pistes qui se croisent ou se frôlent communiquent ; une piste qui finit à l'écart rejoint la plus proche
    for (let i = 0; i < this.xs.length; i++) for (const j of this.around(this.xs[i], this.zs[i], NEAR)) if (j > i && trail[i] !== trail[j]) this.join(i, j, 1.3);
    for (let i = 0; i < this.xs.length; i++) { if (this.links[i].length > 1) continue; for (const j of this.around(this.xs[i], this.zs[i], FAR)) if (trail[i] !== trail[j]) this.join(i, j, 2.2); }
  }

  private key(x: number, z: number) { return Math.floor((x + 8000) / CELL) * 1000 + Math.floor((z + 8000) / CELL); }
  private add(x: number, z: number, height: (x: number, z: number) => number, last: number, trail: number[], line: number) {
    const i = this.xs.length; this.xs.push(x); this.zs.push(z); this.ys.push(height(x, z)); this.links.push([]); trail.push(line);
    const k = this.key(x, z), list = this.cells.get(k); if (list) list.push(i); else this.cells.set(k, [i]);
    if (last >= 0) this.join(last, i, 1); return i;
  }
  private join(i: number, j: number, k: number) {
    const l = Math.hypot(this.xs[i] - this.xs[j], this.zs[i] - this.zs[j]) * k, up = this.ys[j] - this.ys[i];
    this.links[i].push([j, l + Math.max(0, up) * 1.5]); this.links[j].push([i, l + Math.max(0, -up) * 1.5]);
  }
  private around(x: number, z: number, r: number) {
    const out: number[] = [], n = Math.ceil(r / CELL);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const k of this.cells.get(this.key(x + i * CELL, z + j * CELL)) ?? []) if (Math.hypot(this.xs[k] - x, this.zs[k] - z) < r) out.push(k);
    return out;
  }

  /** Calcule une fois le chemin de tout le réseau vers `x, z`. */
  private aim(x: number, z: number) {
    if (this.goal.x === x && this.goal.z === z) return; this.goal = { x, z };
    const n = this.xs.length, cost = this.cost = new Float64Array(n).fill(Infinity), next = this.next = new Int32Array(n).fill(-1), heap: [number, number][] = [];
    const push = (c: number, i: number) => { let k = heap.length; heap.push([c, i]); while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], end = heap.pop()!; if (heap.length) { heap[0] = end; for (let k = 0; ;) { let m = k; for (const c of [2 * k + 1, 2 * k + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    let from: number[] = []; for (let r = 90; !from.length && r < 700; r *= 2) from = this.around(x, z, r);
    for (const i of from) { cost[i] = 1.6 * Math.hypot(this.xs[i] - x, this.zs[i] - z); push(cost[i], i); }
    while (heap.length) { const [c, i] = pop(); if (c > cost[i]) continue; for (const [j] of this.links[i]) { const w = this.links[j].find(l => l[0] === i)![1]; if (c + w < cost[j]) { cost[j] = c + w; next[j] = i; push(c + w, j); } } }
  }

  /** Point à suivre depuis `x, z` pour rejoindre le but, et chemin restant (m). */
  toward(x: number, z: number, gx: number, gz: number): { x: number; z: number; far: number } {
    const d = Math.hypot(gx - x, gz - z), straight = { x: gx, z: gz, far: d }; if (d < 110) return straight; this.aim(gx, gz);
    let best = -1, least = Infinity; for (let r = 60; best < 0 && r < 500; r *= 2) for (const i of this.around(x, z, r)) { const c = this.cost[i] + 1.8 * Math.hypot(this.xs[i] - x, this.zs[i] - z); if (c < least) { least = c; best = i; } }
    if (best < 0 || least === Infinity) return straight;
    let i = best, ahead = 0; const reach = 34; while (this.next[i] >= 0 && Math.hypot(this.xs[i] - x, this.zs[i] - z) < reach && ahead++ < 12) i = this.next[i];
    return this.next[i] < 0 && Math.hypot(this.xs[i] - x, this.zs[i] - z) < reach ? { ...straight, far: least } : { x: this.xs[i], z: this.zs[i], far: Math.max(d, least) };
  }
}
