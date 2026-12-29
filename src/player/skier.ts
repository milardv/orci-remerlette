import * as THREE from 'three';
import type { HeightField } from '../world/data';
import { RIDES, type Rig } from './rides';
import { Wing } from './wing';

export type Cause = 'hard' | 'cross' | 'hit' | null;
/** `aim` : direction demandée, avant lissage. */
export interface SkiInput { steer: number; aim: number; tuck: boolean; brake: boolean; jumpHeld: boolean; push: boolean; }

export interface SkiEnv {
  takeoff?(from: THREE.Vector3, position: THREE.Vector3, velocity: THREE.Vector3): boolean;
  /** Lèvre d'un tremplin juste devant : c'est elle qui donnera l'impulsion. */
  lip?(position: THREE.Vector3, velocity: THREE.Vector3): boolean;
  hf: HeightField;
  snow?(x: number, z: number): number;             // épaisseur de la couche et de ses bosses sous les skis (m)
  /** Réception préparée : tolérance multipliée. */
  soft?(x: number, z: number): number;
  deep?(x: number, z: number): number;             // neige profonde qui retient, 0..1
  loose?(): number;                              // épaisseur de la poudreuse (m)
  slick?(x: number, z: number): number;          // plaque de glace, 0..1
  groomed(x: number, z: number): number;           // 0 hors piste (poudreuse) .. 1 damé
  obstacle(p: THREE.Vector3, r: number): THREE.Vector3 | null; // normale de sortie si collision
  aloft?(p: THREE.Vector3, r: number): THREE.Vector3 | null;   // idem en vol : arbres et bâtiments à cette hauteur
}

const G = 9.81, RHO = 0.98;
const DEEP = 0.0075;           // résistance de la neige profonde (1/m)
const AHEAD = 0.4, LEGS = 0.6;  // rupture de pente : temps observé devant soi (s), creux que les jambes absorbent (m)
const SHARP = 2;               // le relief relevé d'avion arrondit les ruptures de pente : on les accentue
const BUMP = 1.5;              // longueur sur laquelle les skis moyennent une bosse (m)
const COYOTE = 0.18;           // une bosse nous a devancés : l'impulsion lâchée dans ce délai compte encore (s)
const EDGE_MAX = 1.08;         // ~62°

/** Physique du skieur : masse ponctuelle au gabarit de la personne sur le relief, skis orientés, carving / dérapage, traînée de l'air. */
export class Skier {
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  heading = 0;                 // direction des skis : (sin h, 0, cos h)
  edge = 0;                    // angle de prise de carre, > 0 = virage à droite
  crouch = 0.3;
  airborne = false;
  airTime = 0;
  shift = 0;                   // passage de la neige au vol et retour : hauteur à reprendre par l'affichage (m)
  lifted = false;              // vol donné par le relief, sans saut ni tremplin
  fallen = 0;                  // > 0 pendant une chute
  cause: Cause = null;         // ce qui l'a provoquée, quand c'est la glisse
  normal = new THREE.Vector3(0, 1, 0);
  // télémétrie pour le son et l'animation
  slick = 0;                   // glace sous les skis (0..1)
  carveLoad = 0; skid = 0; speed = 0; powder = 0; landed = 0; brakeSide = 1; poling = 0;
  tuckAmt = 0;                 // 0 debout .. 1 position œuf
  polePhase = -1;              // cycle de poussée sur les bâtons (0..1), -1 au repos
  slope = 0;                   // inclinaison de la pente (rad)
  /** Courage donné par la bière, 0..1 : on saute plus fort et on se fatigue moins. */
  nerve = 0;
  jumpCharge = 0;              // 0..1 tant qu'Espace est maintenu
  stamina = 1;                 // énergie pour pousser sur les bâtons
  stride = 0;
  stepAngle = 0; stepping = false; cadence = 5;   // pas glissés : phase et vitesse de phase (rad/s)
  period = 0.85;               // durée d'une poussée sur les bâtons (s)
  slip = 0;                    // glissement latéral (m/s), > 0 vers la gauche des skis
  clearance = 0;               // hauteur au-dessus de la neige en vol
  airLeft = 0;                 // temps de vol restant estimé (s)
  impact = 0;                  // force de la dernière réception (0..1)
  popped = 0;                  // impulsion de saut récente (animation)
  felt = 1;                    // poids ressenti (g) : 0 en vol, davantage dans une compression
  readonly touch = new THREE.Vector3();   // point de réception prévu
  maxSpeed = 0; distance = 0; drop = 0;
  /** Longueur du saut, à plat (m). */
  far = 0; private off = { x: 0, z: 0 };
  /** Comportement de ce qu'on a sous les pieds. */
  rig: Rig = RIDES[0].rig;
  /** Voile du speed riding ; rangée, elle ne change rien. */
  readonly wing = new Wing();
  hold = 0;                    // freinage imposé, hors du tracé d'une course (1/s)

  private s = new THREE.Vector3(); private l = new THREE.Vector3(); 
  private swing = 0;           // rotation du corps en vol (rad/s)
  private was = new THREE.Vector3();
  private a = new THREE.Vector3(); private tmp = new THREE.Vector3(); private from = new THREE.Vector3();

  constructor(readonly env: SkiEnv) {}

  place(x: number, z: number, heading: number) {
    this.pos.set(x, this.env.hf.height(x, z), z);
    this.stride = this.shift = 0; this.polePhase = -1;
    this.slip = this.skid = this.carveLoad = this.clearance = this.airLeft = 0; this.stepping = false;
    this.swing = 0; this.felt = 1;
    this.airTime = this.jumpCharge = this.landed = this.popped = this.speed = this.drop = this.far = 0;
    this.vel.set(0, 0, 0); this.heading = heading; this.edge = 0; this.airborne = false; this.fallen = 0; this.wing.reset();
  }

  /** Tassement de la neige sous les skis : on flotte dans la poudreuse avec la vitesse. */
  get press() { return 0.95 - 0.27 * this.powder * Math.min(1, this.speed / 14); }

  forward(out = new THREE.Vector3()) { return out.set(Math.sin(this.heading), 0, Math.cos(this.heading)); }

  update(dt: number, inp: SkiInput) {
    if (dt <= 0) return;
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    this.landed = Math.max(0, this.landed - dt);
    this.popped = Math.max(0, this.popped - dt);
    if (this.polePhase < 0) this.stamina = Math.min(1, this.stamina + dt * (this.speed < 1 ? 0.16 : 0.1));
    const flew = this.airborne, was = this.was.copy(this.vel);
    for (let i = 0; i < steps; i++) this.step(h, inp);
    const felt = this.fallen > 0 ? 1 : this.airborne ? this.wing.flying ? this.wing.load : 0 : flew ? 1 + 3 * this.impact : was.sub(this.vel).dot(this.normal) / -dt / G + this.normal.y;
    this.felt += (THREE.MathUtils.clamp(felt, 0, 3.5) - this.felt) * (1 - Math.exp(-dt * (this.airborne ? 9 : 14)));
    this.airLeft = this.airborne ? this.flightLeft() : 0;
    this.speed = this.vel.length(); if (this.fallen > 0) return;
    this.maxSpeed = Math.max(this.maxSpeed, this.speed);
  }

  /** Suit la trajectoire jusqu'à la neige. */
  private flightLeft() {
    if (this.wing.flying) return this.glideLeft();
    const { hf } = this.env, h = 0.04, k = 0.5 * RHO * this.rig.drag * THREE.MathUtils.lerp(0.55, 0.26, this.tuckAmt) / this.rig.mass;
    let { x, y, z } = this.pos, { x: u, y: v, z: w } = this.vel, above = y - hf.height(x, z);
    for (let t = 0; t < 6; t += h) {
      const drag = 1 - k * Math.hypot(u, v, w) * h;
      v -= G * h; u *= drag; v *= drag; w *= drag;
      x += u * h; y += v * h; z += w * h;
      let d = y - hf.height(x, z);
      if (d < 0.8) d -= this.snow(x, z);
      if (d <= 0) { this.touch.set(x, y - d, z); return t + h * above / Math.max(1e-4, above - d); }
      above = d;
    }
    this.touch.set(x, y, z);
    return 6;
  }

  /** Sous voile, la trajectoire est presque droite. */
  private glideLeft() {
    const { hf } = this.env, { x, y, z } = this.pos, { x: u, y: v, z: w } = this.vel;
    for (let t = 0.1, above = y - hf.height(x, z); t < 3; t += 0.1) {
      const X = x + u * t, Z = z + w * t, d = y + v * t - this.top(X, Z);
      if (d <= 0) { const back = 0.1 * -d / Math.max(1e-4, above - d); this.touch.set(X - u * back, y + v * (t - back), Z - w * back); return t - back; }
      above = d;
    }
    this.touch.set(x + u * 3, y + v * 3, z + w * 3); return 3;
  }

  /** Le sol se dérobe-t-il plus vite que la chute libre ? Plus on va vite, plus une bosse douce suffit. */
  private leaves() {
    const { hf } = this.env, p = this.pos, v = this.vel, flat = Math.max(1, Math.hypot(v.x, v.z)), under = this.snow(p.x, p.z);
    const back = (d: number, y: (x: number, z: number) => number) => (y(p.x, p.z) - y(p.x - v.x / flat * d, p.z - v.z / flat * d)) / d * flat;
    // une bosse de neige renvoie vers le haut à la mesure de la vitesse ; les jambes en amortissent une partie
    const kick = Math.max(0, back(BUMP, (x, z) => this.snow(x, z))) * 0.2, rise = Math.max(v.y, back(2.5, (x, z) => hf.smooth(x, z)));
    let above = 0, gap = 0;
    for (let t = AHEAD / 5; t < AHEAD + 0.01; t += AHEAD / 5) {
      gap = p.y + rise * t - hf.height(p.x + v.x * t, p.z + v.z * t);
      above = under + (SHARP * Math.max(0, gap) + Math.min(0, gap)) + kick * t - 0.5 * G * t * t - this.snow(p.x + v.x * t, p.z + v.z * t);
      if (above < -0.06) return false;
    }
    if (above < LEGS + 0.1 * this.tuckAmt) return false;
    // au bord d'une barre le sol manque de plusieurs mètres : l'élan reste celui d'une bosse
    v.y = rise + kick + Math.min(2.5, (SHARP - 1) * Math.max(0, gap) / AHEAD);
    return true;
  }

  private snow(x: number, z: number) { return this.env.snow?.(x, z) ?? 0; }
  private top(x: number, z: number) { return this.env.hf.height(x, z) + this.snow(x, z); }

  /** Quitte la neige : le vol part du dessus de la couche. */
  private launch(lifted: boolean) {
    const up = this.snow(this.pos.x, this.pos.z);
    this.pos.y += up; this.shift -= up;
    this.airborne = true; this.lifted = lifted; this.airTime = this.drop = this.far = 0; this.off.x = this.pos.x; this.off.z = this.pos.z; this.polePhase = -1;
    if (!lifted) this.popped = 0.3;
  }

  /** Détente des jambes : sur place on saute bas, lancé on part loin. */
  private spring() {
    const pop = (1.9 + (2.5 + 1.5 * THREE.MathUtils.smoothstep(this.vel.length(), 4, 16)) * this.jumpCharge) * this.rig.pop * (1 + 0.2 * this.nerve);
    this.jumpCharge = 0; return pop;
  }

  /** Heurte ce qui dépasse : on y rebondit, ou on tombe. */
  private bump(hit: THREE.Vector3 | null) {
    if (!hit) return;
    const vn = this.vel.dot(hit); if (vn >= 0) return;
    if (-vn > 6) this.crash('hit');
    this.vel.addScaledVector(hit, -vn * 1.3);
  }

  private step(dt: number, inp: SkiInput) {
    const hf = this.env.hf, p = this.pos, v = this.vel, { rig, stepping, wing } = this;
    this.stepping = false;
    if (this.fallen > 0) {
      // le corps roule tout seul (Fall)
      return;
    }

    if (this.airborne) {
      const ground = this.top(p.x, p.z);
      this.stride = 0;
      this.airTime += dt;
      if (wing.flying) {
        wing.fly(dt, inp, v, p.y - ground); this.jumpCharge = 0; this.tuckAmt += (0 - this.tuckAmt) * Math.min(1, 5 * dt);
        if (Math.hypot(v.x, v.z) > 1.5) { const d = Math.atan2(v.x, v.z) - this.heading; this.heading += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-7 * dt)); }
      } else {
      if (this.jumpCharge > 0 && !inp.jumpHeld) {
        const late = this.lifted && this.airTime < COYOTE, pop = this.spring();
        if (late) { v.y += pop; this.lifted = false; this.popped = 0.3; }
      }
      v.y -= G * dt;
      const sp = v.length();
      this.tuckAmt += ((inp.tuck ? 1 : 0) - this.tuckAmt) * Math.min(1, 5 * dt);
      v.addScaledVector(v, -0.5 * RHO * rig.drag * THREE.MathUtils.lerp(0.55, 0.26, this.tuckAmt) / this.rig.mass * sp * dt);
      // en l'air : rotation volontaire, sinon les skis se réalignent doucement sur la trajectoire
      // la rotation a une inertie : elle se lance, puis se retient
      let want = 0;
      if (Math.abs(inp.steer) > 0.1) want = -inp.steer * (this.lifted ? 1.3 : 2.2);
      else if (Math.hypot(v.x, v.z) > 2) {
        const d = Math.atan2(v.x, v.z) - this.heading;
        want = THREE.MathUtils.clamp(8 * Math.atan2(Math.sin(d), Math.cos(d)), -1.2, 1.2);
      }
      this.swing += (want - this.swing) * Math.min(1, 9 * dt);
      this.heading += this.swing * dt;
      if (Math.abs(inp.steer) > 0.1) {
        // surpris par une bosse en plein virage, on garde les skis à peu près dans la trajectoire
        if (this.lifted && Math.hypot(v.x, v.z) > 2) {
          const way = Math.atan2(v.x, v.z), d = Math.atan2(Math.sin(this.heading - way), Math.cos(this.heading - way));
          this.heading = way + THREE.MathUtils.clamp(d, -0.5, 0.5);
        }
      }
      }
      // on se regroupe en l'air, on tend les jambes avant de toucher
      const extending = this.airTime > 0.25 && v.y < 0 && (this.airLeft < 0.3 || p.y - ground < 0.8);
      const targetFlex = this.airTime < 0.15 || extending ? 0.15 : wing.flying ? 0.34 : 0.55;
      this.crouch += (targetFlex - this.crouch) * (1 - Math.exp(-dt * (extending ? 14 : 7)));
      p.addScaledVector(v, dt); if (wing.flying) this.bound();
      this.bump(this.env.aloft?.(p, 0.35) ?? null); if (this.fallen > 0) return;
      const base = hf.height(p.x, p.z), g2 = base + this.snow(p.x, p.z);
      if (p.y <= g2) {
        this.shift += p.y - base; p.y = base;
        const n = hf.normal(p.x, p.z, this.normal);
        const vn = v.dot(n);
        const impact = -vn;
        v.addScaledVector(n, -vn);
        this.airborne = false;
        // réception : skis dans l'axe de la vitesse ?
        const f = this.forward(this.tmp); const vh = Math.hypot(v.x, v.z) || 1;
        const align = Math.abs((f.x * v.x + f.z * v.z) / vh);
        // la poudreuse amortit ; un saut qui retombe dans la pente est doux, sur le plat il est dur
        const tol = (1 + 0.4 * (1 - this.env.groomed(p.x, p.z))) * (this.env.soft?.(p.x, p.z) ?? 1) * rig.soft;
        this.impact = Math.min(1, impact / (9 * tol));
        if (this.airTime > 0.15) this.landed = 0.25 + this.impact * 0.3;
        // la voile sous les pieds, on ne se pose pas
        if (wing.roll > 0.08 && wing.roll < 0.88) this.crash('hard');
        else if (impact > 12.5 * tol || (vh > 7 && align < 0.68 && this.airTime > 0.3)) this.crash(impact > 12.5 * tol ? 'hard' : 'cross');
        // les jambes rendent presque tout dans la pente ; à plat, le choc coûte cher
        else v.multiplyScalar(1 - Math.min(0.3, 0.004 * impact + 0.0016 * impact * impact / tol));
        this.airTime = 0;
      }
      this.clearance = p.y - g2; hf.normal(p.x, p.z, this.normal);
      this.drop = Math.max(this.drop, p.y - g2); this.far = Math.hypot(p.x - this.off.x, p.z - this.off.z);
      return;
    }

    // ----- au sol
    const n = hf.normal(p.x, p.z, this.normal);
    // vitesse dans le plan tangent
    v.addScaledVector(n, -v.dot(n));
    const f = this.forward(this.tmp);
    const s = this.s.copy(f).addScaledVector(n, -f.dot(n)).normalize();
    const l = this.l.crossVectors(n, s).normalize();        // vers la gauche des skis
    const a = this.a.set(0, -G, 0).addScaledVector(n, G * n.y);   // gravité tangente
    const borne = wing.flying ? wing.tow(dt, inp, v, a) : 0;
    const N = Math.max(0.12 * G, G * n.y - borne);           // réaction normale par kg, voile déduite
    const speed = v.length();
    this.slope = Math.acos(Math.min(1, n.y));
    const groomed = this.env.groomed(p.x, p.z);
    this.powder = 1 - groomed;

    // prise de carre : suit la commande, limitée à basse vitesse
    // en dévers, le corps d'aplomb met déjà les skis sur leurs carres amont
    const uphill = Math.atan2(-l.y, n.y);                               // > 0 : amont à droite
    const edgeMax = rig.edge * Math.min(EDGE_MAX, 0.25 + speed / 10 + Math.max(0, uphill * inp.steer));
    const target = inp.steer * edgeMax;
    const releasing = this.edge * target <= 0 || Math.abs(target) < Math.abs(this.edge);
    const edgeStep = (releasing ? 6.4 : 4.5) * rig.roll * dt;
    this.edge += THREE.MathUtils.clamp(target - this.edge, -edgeStep, edgeStep);
    const vs = v.dot(s), vl = v.dot(l);

    // rotation des skis
    let omega = 0;
    const ae = Math.abs(this.edge), held = Math.abs(THREE.MathUtils.clamp(this.edge + uphill * 0.9, -EDGE_MAX, EDGE_MAX));
    const slick = this.env.slick?.(p.x, p.z) ?? 0; this.slick += (slick - this.slick) * Math.min(1, 14 * dt);
    const hold = rig.hold * (0.48 + 2.2 * Math.sin(held)) * N * (1 - 0.18 * this.powder) * (1 - 0.66 * slick), pull = -G * n.y * l.y;   // tenue des carres, pesanteur vers la gauche
    if (ae > 0.02 && Math.abs(vs) > 0.5) {
      const rGeo = rig.sidecut * Math.cos(ae) / Math.max(0.12, Math.sin(ae) * 1.6);
      const rBal = (vs * vs) / (G * Math.tan(ae));
      const R = Math.max(rGeo, rBal, 4);
      const bite = THREE.MathUtils.smoothstep(ae, 0.02, 0.16) * (1 - 0.23 * this.powder);
      omega = vs / R * Math.sign(this.edge) * bite;
      // les skis ne tournent pas plus vite que la neige ne peut dévier le skieur : la carre mord au lieu de déraper
      const most = Math.max(0.12, (hold * 0.86 - pull * Math.sign(this.edge)) / Math.abs(vs));
      omega = THREE.MathUtils.clamp(omega, -most, most);
      this.carveLoad += (Math.min(1, Math.abs(vs * omega) / (G * 1.2)) - this.carveLoad) * (1 - Math.exp(-14 * dt));
    } else this.carveLoad *= Math.exp(-10 * dt);
    // pivot (virages dérapés, basse vitesse)
    const pivot = (1 - THREE.MathUtils.smoothstep(speed, 2, 8)) * 1.7 * rig.pivot + 0.12;
    omega += inp.steer * pivot * (inp.brake ? 1.6 : 0.6);

    // dérapage freiné : skis en travers de la vitesse
    let skidding = false;
    if (inp.brake && speed > 2.5) {
      skidding = true;
      if (Math.abs(inp.steer) > 0.2) this.brakeSide = Math.sign(inp.steer);
      const velYaw = Math.atan2(v.x, v.z);
      const want = velYaw - this.brakeSide * 1.35;
      let d = want - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
      omega = -d * 6;
    }
    this.heading -= omega * dt;
    this.swing = THREE.MathUtils.clamp(-omega * 0.4, -0.9, 0.9);

    // forces
    const tuck = inp.tuck && !inp.brake && this.polePhase < 0;
    this.tuckAmt += ((tuck ? 1 : 0) - this.tuckAmt) * Math.min(1, 5 * dt);
    // saut : on se tasse tant qu'Espace est maintenu, détente au relâchement
    let pop = 0;
    if (wing.flying) this.jumpCharge = 0;
    else if (inp.jumpHeld) this.jumpCharge = Math.min(1, this.jumpCharge + dt / 0.75);
    else if (this.jumpCharge > 0) pop = this.spring();
    // debout par défaut ; on fléchit en virage (charge), en dérapage, à la réception et pour sauter
    const flex = 0.08 + ae * 0.22 + this.carveLoad * 0.3 + (skidding ? 0.25 : 0) + this.landed * (1 + this.impact * 2) + this.jumpCharge * 0.6;
    this.crouch += (Math.min(1, flex) - this.crouch) * Math.min(1, 7 * dt);
    // traînée : debout ~0,62 m², fléchi ~0,5, œuf ~0,26 (air à 2 000 m)
    const cda = rig.drag * THREE.MathUtils.lerp(0.62 - this.crouch * 0.12, 0.26, this.tuckAmt);
    a.addScaledVector(v, -0.5 * RHO * cda / this.rig.mass * speed);
    // frottement de glisse : neige damée ~0,04, croît un peu avec la vitesse ; carres et dérapage freinent
    let mu = 0.038 + rig.glide + 0.0006 * speed + (skidding ? 0.25 * rig.brake : 0) + ae * 0.012;
    // poudreuse : on s'enfonce à basse vitesse, on flotte en prenant de la vitesse
    mu *= 1 - 0.55 * slick;
    const loose = this.env.loose?.() ?? 0.3; mu += rig.float * this.powder * (0.03 * (0.7 + loose) + 0.09 * (0.85 + 0.5 * loose) * Math.max(0, 1 - speed / 15));
    if (Math.abs(vs) > 0.05) a.addScaledVector(s, -Math.sign(vs) * mu * N);
    else if (a.dot(s) * a.dot(s) < (0.06 * N) ** 2) a.addScaledVector(s, -a.dot(s));   // adhérence statique
    const thick = this.env.deep?.(p.x, p.z) ?? 0; if (thick > 0) a.addScaledVector(v, -DEEP * rig.float * thick * speed);
    // chasse-neige à basse vitesse
    if (inp.brake && speed <= 2.5) a.addScaledVector(v, -2.2 / Math.max(speed, 0.4));
    // poussée simultanée sur les bâtons : chaque poussée coûte de l'énergie ; fatigué, on pousse moins fort et moins vite
    const walking = inp.push && !inp.brake && s.y > -0.07 && s.y < 0.65 && speed < 4.5;
    const canPole = inp.push && !inp.brake && vs < 9 && this.stamina > 0.04 && !walking && !wing.fill;
    this.stepping = walking;
    if (walking) {
      this.polePhase = -1;
      const pace = (3.4 - 3.3 * Math.max(0, s.y)) * (1 - 0.22 * this.powder) * rig.push;
      // un pied qui pousse prend plus son temps que deux skis qui alternent
      this.cadence = rig.kick ? 4.9 + 0.5 * Math.min(3, speed) : 5 + Math.min(3, speed);
      if (rig.kick && !stepping) this.stepAngle = 0.76 * Math.PI * 2;
      this.stepAngle += dt * this.cadence;
      this.stride = Math.sin(this.stepAngle);
      let drive = (pace - vs) * 3 + 0.55 * Math.cos(this.stepAngle * 2);
      if (rig.kick) {
        // l'élan vient pendant l'appui, puis on glisse ; dans une montée, il faut tenir la pente
        const beat = this.stepAngle / (Math.PI * 2) % 1, bite = beat < 0.36 ? Math.sin(Math.PI * beat / 0.36) : 0;
        drive = THREE.MathUtils.lerp((pace + 0.05 - vs) * 6.5 * bite, drive, THREE.MathUtils.smoothstep(s.y, 0.03, 0.12));
      }
      a.addScaledVector(s, THREE.MathUtils.clamp(drive - a.dot(s), 0, 9.5));
    } else this.stride *= Math.exp(-12 * dt);
    if (this.polePhase >= 0 || canPole) {
      if (this.polePhase < 0) { this.polePhase = 0.12; this.stamina = Math.max(0, this.stamina - 0.07 * rig.tire); }
      this.period = 0.85 + (1 - this.stamina) * 0.45;
      this.polePhase += dt / this.period;
      const ph = this.polePhase;
      if (ph > 0.3 && ph < 0.8) a.addScaledVector(s, 7.5 * rig.push * (0.3 + 0.7 * this.stamina) * Math.sin(Math.PI * (ph - 0.3) / 0.5) * Math.max(0, 1 - Math.max(0, vs) / 10));
      if (ph >= 1) {
        if (canPole) { this.polePhase = ph - 1; this.stamina = Math.max(0, this.stamina - 0.07 * rig.tire); }
        else this.polePhase = -1;
      }
    }
    this.poling = this.polePhase >= 0 ? 1 : 0;

    // adhérence latérale
    const grip = skidding ? 0.55 * N * (1 - 0.18 * this.powder) * (1 - 0.6 * slick) : hold;
    const response = skidding ? 7 : (18 + 32 * Math.sin(Math.max(ae, held))) * (1 - 0.4 * this.powder);
    const need = -vl * (1 - Math.exp(-response * dt)) / dt - a.dot(l);
    const lat = grip * Math.tanh(need / Math.max(0.01, grip));
    a.addScaledVector(l, lat);
    this.slip = vl;
    this.skid = THREE.MathUtils.lerp(this.skid, Math.min(1, Math.abs(vl) / 6 + (skidding ? speed / 15 : 0)), 1 - Math.exp(-16 * dt));
    if (skidding) a.addScaledVector(v, -0.9 * rig.brake * (1 - 0.65 * slick) * G * Math.min(1, speed / 3) * 0.5 / Math.max(speed, 0.5));

    if (this.hold && speed > 4) a.addScaledVector(v, -this.hold * (1 - 4 / speed));
    v.addScaledVector(a, dt);
    // les deux poignées tirées, la voile porte plus que le poids
    if (borne > G * n.y && inp.jumpHeld) { v.addScaledVector(n, 2.4); this.launch(false); }
    if (pop > 0) {
      v.addScaledVector(n, pop * 0.8).y += pop * 0.2;
      this.launch(false);
    }
    const from = this.from.copy(p);
    p.addScaledVector(v, dt);
    this.distance += v.length() * dt;

    if (!this.airborne && this.env.takeoff?.(from, p, v)) {
      p.y = Math.max(p.y, hf.height(p.x, p.z) + 0.03);
      // jambes chargées, on se détend sur la lèvre : l'appel s'ajoute au tremplin
      if (this.jumpCharge > 0) v.y += (0.3 + 0.8 * this.jumpCharge) * rig.pop * (1 + 0.2 * this.nerve);
      this.launch(false); this.jumpCharge = 0;
    }
    const g2 = hf.height(p.x, p.z);
    if (!this.airborne) {
      const edge = p.y - g2 > 0.5;
      if (!edge) p.y = g2;
      if (edge || (speed > 3 && !this.env.lip?.(p, v) && this.leaves())) this.launch(true);
    }

    // obstacles
    this.bump(this.env.obstacle(p, 0.45));
    // limites de la carte
    this.bound();
  }

  /** On ne sort pas de la carte. */
  private bound() {
    const { pos: p, vel: v } = this, lim = this.env.hf.half - 60;
    if (Math.abs(p.x) > lim || Math.abs(p.z) > lim) {
      p.x = THREE.MathUtils.clamp(p.x, -lim, lim); p.z = THREE.MathUtils.clamp(p.z, -lim, lim); v.multiplyScalar(0.5);
    }
  }

  crash(cause: Cause = null) {
    if (this.fallen > 0) return;
    this.fallen = 9; this.cause = cause; this.airborne = false; this.airTime = this.jumpCharge = this.landed = 0; this.polePhase = -1; this.skid = this.carveLoad = this.tuckAmt = 0;
    this.vel.multiplyScalar(0.88);
  }
}
