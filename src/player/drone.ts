import * as THREE from 'three';
import type { Input } from '../input';
import type { Buildings } from '../world/buildings';
import type { HeightField } from '../world/data';

export class Drone {
  readonly model = new THREE.Group();
  readonly velocity = new THREE.Vector3();
  private rotors: THREE.Mesh[] = [];
  private forward = new THREE.Vector3();
  private target = new THREE.Vector3();
  private origin = new THREE.Vector3();
  private pitch = -0.3;
  private elapsed = 0;
  yaw = 0;
  chase = false;
  get pos() { return this.model.position; }
  get launching() { return this.elapsed < 1.65; }

  constructor() {
    const shell = new THREE.MeshStandardMaterial({ color: 0xf3f5fa });
    const carbon = new THREE.MeshStandardMaterial({ color: 0x18202d });
    const light = new THREE.MeshBasicMaterial({ color: 0xff5322 });
    this.model.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.075, 0.23), shell));
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 8), carbon);
    lens.position.set(0, -0.03, 0.105);
    this.model.add(lens);
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.025, 0.035), carbon);
      beam.rotation.y = side * Math.PI / 4;
      this.model.add(beam);
      for (const end of [-1, 1]) {
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.025, 0.05, 8), end < 0 ? light : shell);
        hub.position.set(side * 0.19, 0.02, end * 0.19);
        const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.008, 0.024), carbon);
        rotor.position.copy(hub.position).y += 0.035;
        this.rotors.push(rotor);
        this.model.add(hub, rotor);
      }
    }
    this.model.visible = false;
  }

  launch(heading: number) {
    this.yaw = heading;
    this.pitch = -0.3;
    this.elapsed = 0;
    this.velocity.set(0, 0, 0);
    this.chase = false;
    this.model.visible = true;
  }

  update(dt: number, input: Input, hand: THREE.Vector3, camera: THREE.PerspectiveCamera, terrain: HeightField, buildings: Buildings) {
    this.elapsed += dt;
    if (input.hit('camera')) this.chase = !this.chase;
    if (!this.launching) {
      this.yaw += input.orbitX - input.steer * dt * 1.65;
      this.pitch = THREE.MathUtils.clamp(this.pitch - input.orbitY - input.zoom * 0.09, -1.53, 1.1);
      if (input.hit('camReset')) this.pitch = -0.3;
    }
    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    if (this.launching) {
      if (this.elapsed < 0.6 || this.elapsed - dt < 0.6) this.origin.copy(hand);
      const lift = THREE.MathUtils.smoothstep(this.elapsed, 0.6, 1.65);
      this.pos.copy(this.origin).addScaledVector(this.forward, lift * 0.8);
      this.pos.y += 0.09 + lift * 2.5;
    } else {
      const speed = input.fast ? 45 : 14;
      this.target.copy(this.forward).multiplyScalar((Number(input.push) - Number(input.brake)) * speed);
      this.target.y = (Number(input.jumpHeld) - Number(input.tuck)) * speed * 0.65;
      this.velocity.lerp(this.target, 1 - Math.exp(-5 * dt));
      const steps = Math.max(1, Math.ceil(this.velocity.length() * dt / 0.4));
      for (let step = 0; step < steps; step++) {
        this.pos.addScaledVector(this.velocity, dt / steps);
        const limit = terrain.half - 5;
        this.pos.x = THREE.MathUtils.clamp(this.pos.x, -limit, limit);
        this.pos.z = THREE.MathUtils.clamp(this.pos.z, -limit, limit);
        const normal = buildings.collide(this.pos, 0.5);
        if (normal) this.velocity.addScaledVector(normal, -Math.min(0, this.velocity.dot(normal)));
        const floor = terrain.height(this.pos.x, this.pos.z) + 1;
        if (this.pos.y < floor || this.pos.y > 4200) this.velocity.y = 0;
        this.pos.y = THREE.MathUtils.clamp(this.pos.y, floor, 4200);
      }
    }
    this.model.rotation.set(this.velocity.dot(this.forward) * 0.004, this.yaw, input.steer * 0.12, 'YXZ');
    this.rotors.forEach((rotor, index) => rotor.rotation.y += dt * (index % 2 ? 85 : -85));
    this.model.visible = this.launching || this.chase;
    camera.position.copy(this.pos);
    if (this.launching) {
      camera.position.copy(this.origin).addScaledVector(this.forward, 0.9);
      camera.position.x -= this.forward.z * 2.45;
      camera.position.z += this.forward.x * 2.45;
      camera.position.y += 0.85;
    } else {
      this.forward.multiplyScalar(Math.cos(this.pitch)).setY(Math.sin(this.pitch));
      if (this.chase) {
        camera.position.addScaledVector(this.forward, -2.3);
        camera.position.y += 0.5;
      }
    }
    if (this.model.visible) {
      buildings.collide(camera.position, 0.35);
      camera.position.y = Math.max(camera.position.y, terrain.height(camera.position.x, camera.position.z) + 0.55);
      camera.lookAt(this.pos);
    } else camera.lookAt(this.target.copy(this.pos).add(this.forward));
    camera.fov = 70;
    camera.updateProjectionMatrix();
  }
}
