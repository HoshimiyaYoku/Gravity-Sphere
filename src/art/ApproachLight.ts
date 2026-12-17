import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Four open arcs, visually distinct from the solid ring reserved for a confirmed landing. */
export function approachLight(color: number) {
  const arcs = Array.from({ length:4 }, (_,i) =>
    new THREE.RingGeometry(1.08,1.21,12,1,i*Math.PI/2,Math.PI/3));
  const light = new THREE.Mesh(mergeGeometries(arcs).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({ color, transparent:true, blending:THREE.AdditiveBlending,
      depthWrite:false, toneMapped:false, fog:false }));
  for (const arc of arcs) arc.dispose();
  light.name = '孔沿弧光';
  light.visible = false;
  return light;
}

export function lightLip(light: ReturnType<typeof approachLight>, x: number, z: number, radius: number,
  distance: number, time: number, steady: boolean) {
  const strength = 1-distance/(1.68*radius);
  light.visible = !steady && strength > 0;
  if (!light.visible) return;
  light.position.set(x,0.028,z);
  light.scale.setScalar(radius*(1.22-0.22*strength));
  light.rotation.y = time*2.8;
  light.material.opacity = Math.min(1,strength*1.7);
}
