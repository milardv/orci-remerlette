import * as THREE from 'three';
import type { HeightField } from './data';

export class Snowpark {
  readonly group = new THREE.Group();
  readonly start = new THREE.Vector3(1856, 0, -1986);
  readonly heading = -Math.PI / 2 + 0.03;
  private lips: { x: number; height: number }[] = [];
  readonly markers = new THREE.Vector4();

  constructor(field: HeightField) {
    const blue = new THREE.MeshStandardMaterial({ color: 0x0080d8, roughness: 0.9 });
    const orange = new THREE.MeshStandardMaterial({ color: 0xff5010 });
    const grid = (value: number) => Math.round((value + field.half) / field.cell);
    const world = (index: number) => index * field.cell - field.half;
    const row = grid(this.start.z);
    this.start.z = world(row);
    this.start.y = field.height(this.start.x, this.start.z);
    for (const [location, height] of [[1812, 2.6], [1748, 3.6], [1672, 4.5]]) {
      const column = grid(location);
      this.lips.push({ x: world(column), height });
      for (let along = -4; along <= 6; along++) {
        const profile = along < 0 ? THREE.MathUtils.smoothstep(along, -4, 0) : (1 - along / 6) ** 2;
        for (let side = -5; side <= 5; side++) {
          const blend = 1 - THREE.MathUtils.smoothstep(Math.abs(side), 3, 5);
          field.data[(row + side) * field.n + column + along] += height * profile * blend;
        }
      }
      const line = new THREE.BoxGeometry(0.42, 0.05, field.cell + 0.02);
      for (let segment = -3; segment < 3; segment++) {
        const left = field.height(world(column), world(row + segment));
        const right = field.height(world(column), world(row + segment + 1));
        const stripe = new THREE.Mesh(line, blue);
        stripe.position.set(world(column), (left + right) / 2 + 0.035, world(row + segment + 0.5));
        stripe.rotation.x = -Math.atan2(right - left, field.cell);
        this.group.add(stripe);
      }
      for (const side of [-1, 1]) {
        const edge = world(row + side * 3);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.09, 3, 8), orange);
        post.position.set(world(column), field.height(world(column), edge) + 1.4, edge);
        const flag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.25, 0.7), blue);
        flag.position.copy(post.position);
        flag.position.z += side * 0.38;
        flag.position.y += 0.35;
        this.group.add(post, flag);
      }
    }
    this.markers.set(this.lips[0].x, this.lips[1].x, this.lips[2].x, this.start.z);
  }

  contains(x: number, z: number) {
    return x > 1620 && x < 1870 && Math.abs(z - this.start.z) < 12;
  }

  lip(position: THREE.Vector3, velocity: THREE.Vector3) {
    return velocity.x < -5 && Math.abs(position.z - this.start.z) < 7.3 && this.lips.some(l => position.x > l.x && position.x < l.x + 6);
  }

  takeoff({ x: previousX }: THREE.Vector3, position: THREE.Vector3, velocity: THREE.Vector3) {
    if (velocity.x > -5 || Math.abs(position.z - this.start.z) > 7.3) return false;
    for (const lip of this.lips) {
      if (previousX > lip.x && position.x <= lip.x) {
        const speed = velocity.length();
        const launch = Math.min(3.2, speed * (0.18 + lip.height * 0.045));
        velocity.setY(0).setLength(Math.sqrt(speed * speed - launch * launch)).setY(launch);
        return true;
      }
    }
    return false;
  }
}
