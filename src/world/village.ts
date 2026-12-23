import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_GLSL, uGrit } from './noise';
import { CHALET } from './chalet';
import { reach } from './lighten';
import { fade } from './tiles';

function facade() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .77 });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uGrit = uGrit;
    shader.vertexShader = 'varying vec3 vVillage;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 site = vec4(transformed,1.);
      #ifdef USE_INSTANCING
        site = instanceMatrix * site;
      #endif
      vVillage = (modelMatrix * site).xyz;
      #include <project_vertex>
    `);
    shader.fragmentShader = 'varying vec3 vVillage;\n' + NOISE_GLSL + shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      vec3 base = diffuseColor.rgb;
      vec3 nw = inverseTransformDirection(normal,viewMatrix);
      vec2 uv = vec2(dot(vVillage.xz,vec2(nw.z,-nw.x)),vVillage.y);
      if(distance(base,vec3(.0369,.0976,.1878))<.006){
        vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        float horizon = .13+.055*sin(ray.x*12.)+.031*sin(ray.z*23.)+.04*noise(ray.xz*48.);
        float sky = smoothstep(horizon-.025,horizon+.025,ray.y);
        vec3 tint = mix(vec3(.038,.063,.095),vec3(.34,.45,.56),smoothstep(-.4,.15,ray.y));
        tint = mix(tint,vec3(.035,.12,.27),sky);
        tint *= .68+.32*hash12(floor(uv/vec2(2.,3.)));
        diffuseColor.rgb = tint*.44;
        totalEmissiveRadiance += tint*.32;
        roughnessFactor=.28;
      } else if(base.r>.93 && base.b<.3) {
        totalEmissiveRadiance += base*.88;
      } else if(base.r>base.b*1.7 && abs(nw.y)<.8){
        if(abs(base.r-.527)>.02) uv=uv.yx;
        float plank=uv.x*6.;
        float width=fwidth(plank);
        float seam=1.-smoothstep(.012,.036+width,abs(fract(plank+.5)-.5));
        float grain=noise(uv*vec2(51.,.74));
        diffuseColor.rgb*=1.+(.2*(grain-.5)+.19*(hash12(vec2(floor(plank),1.))-.5)-.56*seam)*(1.-smoothstep(.28,1.3,width));
      } else if(distance(base,vec3(.292,.242,.202))<.012){
        vec2 block=uv*vec2(1.7,3.8);
        block.x+=hash12(vec2(floor(block.y),0.));
        vec2 gap=abs(fract(block+.5)-.5);
        diffuseColor.rgb*=.69+.55*hash12(floor(block))+.23*(1.-smoothstep(.015,.05+fwidth(block.y),min(gap.x,gap.y)));
      }
    `);
  };
  return mat;
}

type Layout = [number,number,number,number,number,number];
type Sign = [string,...Layout];

function signs(rows: Sign[], group: THREE.Group) {
  const materials = new Map<string, THREE.MeshBasicMaterial>();
  for (const [title,x,y,z,a,w,h] of rows) {
    if (!materials.has(title)) {
      const canvas = document.createElement('canvas');
      canvas.width = 768; canvas.height = 96;
      const ctx = canvas.getContext('2d')!;
      if (title !== 'Belambra') {
        ctx.fillStyle = '#292427'; ctx.fillRect(0,0,768,96);
        ctx.fillStyle = '#dbaa64'; ctx.fillRect(0,89,768,4);
      }
      ctx.fillStyle = '#fff3da'; ctx.textAlign = 'center';
      ctx.font = title === 'Belambra' ? 'italic bold 90px serif' : 'bold 62px sans-serif';
      ctx.fillText(title,384,72,722);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      materials.set(title,new THREE.MeshBasicMaterial({ map, alphaTest: .35 }));
    }
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w,h),materials.get(title));
    panel.position.set(x,y,z);
    panel.rotation.y = -a;
    group.add(panel); fade(panel, panel.position, 0, h);
  }
}

/** Éléments de façade dont l'ombre ne se voit pas sur une carte d'ombre légère. */
const FLAT = ['Bay', 'Curtains', 'Tower', 'Loggia'];

export async function village(light = false) {
  const {scene} = await new GLTFLoader().loadAsync('data/village.glb');
  const group = new THREE.Group();
  const ids = new Set<number>();
  const shells = new Map<string, THREE.BufferGeometry[]>();
  const mat = facade();
  for (const obj of scene.children) {
    if (!(obj instanceof THREE.Mesh)) continue;
    if (obj.name.startsWith('IGN_')) {
      const id = Number(obj.name.slice(4));
      ids.add(id);
      if (id === CHALET) continue;             // modèle dédié : tools/rocherousse.py
      obj.geometry.computeBoundingBox();
      const {min} = obj.geometry.boundingBox!, sector = Math.floor(min.x/260)+','+Math.floor(min.z/260);
      if (!shells.has(sector)) shells.set(sector,[]);
      shells.get(sector)!.push(obj.geometry);
      continue;
    }
    if (obj.userData.signs) signs((JSON.parse(obj.userData.signs) as Sign[]).filter(([title]) => title !== 'ROCHEROUSSE'),group);
    const cells = new Map<string, THREE.Matrix4[]>();
    for (const [x,y,z,a,w,h] of JSON.parse(obj.userData.layout) as Layout[]) {
      const key = Math.floor(x/165)+','+Math.floor(z/165);
      if (!cells.has(key)) cells.set(key,[]);
      cells.get(key)!.push(new THREE.Matrix4().makeRotationY(-a).scale(new THREE.Vector3(w,h,1)).setPosition(x,y,z));
    }
    for (const transforms of cells.values()) {
      const mesh = new THREE.InstancedMesh(obj.geometry,mat,transforms.length);
      transforms.forEach((m,i)=>mesh.setMatrixAt(i,m));
      mesh.castShadow = !light || !FLAT.includes(obj.name); mesh.receiveShadow = true;
      mesh.computeBoundingSphere(); obj.geometry.computeBoundingSphere();
      const ball = mesh.boundingSphere!, size = obj.geometry.boundingSphere!.radius * Math.max(...transforms.map(m => m.getMaxScaleOnAxis()));
      if (obj.name==='Loggia' || obj.name==='Bay' || obj.name==='Curtains') {
        const center = ball.center;
        const lod = new THREE.LOD();
        lod.position.copy(center);
        mesh.position.copy(center).negate();
        const proxy = new THREE.InstancedMesh(new THREE.BoxGeometry(obj.name==='Loggia'?2.9:1.88,1.68,.22).translate(0,1.45,.12),
          new THREE.MeshStandardMaterial({color:0x394659}),transforms.length);
        proxy.instanceMatrix = mesh.instanceMatrix;
        proxy.position.copy(mesh.position);
        lod.addLevel(mesh,0);
        lod.addLevel(proxy,light?130:440*reach(),.08);
        group.add(lod); fade(lod, center, ball.radius, size);
      } else { group.add(mesh); fade(mesh, ball.center, ball.radius, size); }
    }
  }
  const walls = new THREE.Group();
  for (const list of shells.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(list)!,mat);
    mesh.castShadow = mesh.receiveShadow = true;
    walls.add(mesh);
  }
  group.add(walls);
  return {group,ids,walls};
}
