import * as THREE from 'three';
import type { CabinetShow } from './CabinetShow';

// All rising filaments, spark trails and the crown line share one transparent shell.
export function towerAura() {
  const time = { value: 0 }, strength = { value: 0 }, height = { value: 1 };
  const veil = new THREE.Mesh(new THREE.CylinderGeometry(0.88,1.02,1,40,1,true),
    new THREE.ShaderMaterial({
      uniforms:{ clock:time, power:strength, high:height },
      transparent:true, depthWrite:false, side:THREE.DoubleSide,
      blending:THREE.AdditiveBlending, toneMapped:false,
      vertexShader:`
        varying vec2 point;
        void main() {
          point = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader:`
        uniform float clock, power, high;
        varying vec2 point;
        void main() {
          float theta = point.x * 6.2831853;
          float h = point.y*high;
          float flow = 0.5 + 0.5*cos(theta*12.0 - clock*1.5);
          float ray = pow(flow, 9.0) * exp(-h*0.93);
          float helix = abs(fract(2.0*point.x + 0.48*h - 0.98*clock) - 0.5);
          float line = 1.0-smoothstep(0.0,0.028+fwidth(h)*0.23,helix);
          float trail = exp(-helix*16.0);
          float rise = fract(h*0.42 - clock*0.88 + floor(point.x*38.0)*0.618);
          float spark = smoothstep(0.37,0.49,abs(fract(point.x*38.0)-0.5))*pow(1.0-rise,13.0);
          float crown = 1.0-smoothstep(0.0,0.045,abs(high-h-0.19));
          float fade = smoothstep(0.0,0.16,high-h);
          float a = (0.48*ray + 0.34*line + 0.18*trail + 0.71*spark + 0.27*crown)*power*fade;
          gl_FragColor = vec4(mix(vec3(1.,0.46,0.04),vec3(1.,0.93,0.58),line+spark), min(a,0.9));
          #include <colorspace_fragment>
        }`,
    }));
  veil.material.forceSinglePass = true;
  veil.name = '升塔星辉';
  veil.visible = false;
  return {
    veil,
    update(show:CabinetShow, x:number, z:number, top:number) {
      veil.visible = top > 0.05 && !show.steady;
      if (!veil.visible) return;
      time.value = show.time;
      strength.value = show.lighting === 'soft' ? 0.26 : 0.82;
      height.value = top+0.23;
      veil.position.set(x, height.value/2, z);
      veil.scale.y = height.value;
    },
  };
}
