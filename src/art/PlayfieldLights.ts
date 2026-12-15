import * as THREE from 'three';
import { EXPERIMENT_CONFIG } from '../config/experiment';
import { CATCH_FLOOR_Y, FRONT_CATCH_TRAY, PUSHER_BOX, TABLE_BOXES, TRAY_FRONT_Z } from '../experiment/tableLayout';
import type { CabinetShow } from './CabinetShow';
import { SCREEN_MOUNT, STATION_SHELVES } from './ObservatoryCabinet';

const { table } = EXPERIMENT_CONFIG;
const halfWidth = table.width / 2;
const frontOffset = PUSHER_BOX.size[2] / 2;

// Both the visible filament and the light it casts use the same travelling crest.
// gsLight = linear RGB + power, gsFlow = phase, sweep strength, two moving front edges.
const lighting = `
uniform vec4 gsLight;
uniform vec4 gsFlow;
float gsCrest(float z) {
  float phase = (z - ${table.upper.rearZ.toFixed(3)}) / ${(table.lower.frontZ - table.upper.rearZ).toFixed(3)};
  float distanceToPeak = abs(fract(phase - gsFlow.x + 0.5) - 0.5);
  return gsFlow.y * (1.0 - smoothstep(0.0, 0.19, distanceToPeak));
}
`;

// Approximate long light sources only on the playfield materials. View-space
// positions already include the instance transform, even on sleeping balls.
const illumination = `
  vec3 gsPos = (-vViewPosition - viewMatrix[3].xyz) * mat3(viewMatrix);
  vec3 gsNormal = normal * mat3(viewMatrix);
  float gsWave = gsCrest(gsPos.z);
  float gsSide = abs(abs(gsPos.x) - ${halfWidth.toFixed(3)});
  float gsTop = gsPos.z < ${table.upper.frontZ.toFixed(3)} ? ${table.upper.topY.toFixed(3)} : ${table.lower.topY.toFixed(3)};
  float gsY = gsPos.y - gsTop;
  float gsHeight = gsY - 0.62;
  float gsRail = 1.0 / (1.0 + gsSide * gsSide * 1.55 + gsHeight * gsHeight * 1.8);
  float gsFace = max(0.0, gsNormal.x * sign(gsPos.x) * 0.82 + gsNormal.y * 0.56);
  float gsFront = gsPos.z - (gsPos.z < ${table.upper.frontZ.toFixed(3)} ? gsFlow.z : gsFlow.w);
  float gsBlade = 1.0 / (1.0 + 8.0 * gsFront * gsFront + 7.0 * (gsY - 0.24) * (gsY - 0.24));
  float gsUnder = max(0.0, gsNormal.y * 0.62 - gsNormal.z * 0.78);
  float gsTray = smoothstep(${table.lower.frontZ.toFixed(3)}, ${(table.lower.frontZ + 0.36).toFixed(3)}, gsPos.z);
  float gsPool = mix(gsRail * (0.30 + gsFace) + gsBlade * (0.23 + gsUnder), 0.18 + 0.60 / (1.0 + 3.0 * gsSide * gsSide), gsTray);
  float gsPower = gsLight.a * (gsPool + 0.54 * gsWave * (0.2 + max(gsNormal.y, 0.0)));
  outgoingLight += gsLight.rgb * gsPower * (vec3(0.26) + diffuseColor.rgb * 0.68);
`;

type Facing = 'along' | 'across' | 'front' | 'upright' | 'wall';
const rotations = {
  along: new THREE.Matrix4().makeRotationX(-Math.PI / 2),
  across: new THREE.Matrix4().makeRotationX(-Math.PI / 2).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)),
  front: new THREE.Matrix4().makeRotationZ(Math.PI / 2),
  upright: new THREE.Matrix4(),
  wall: new THREE.Matrix4().makeRotationY(Math.PI / 2).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)),
};

export class PlayfieldLights {
  private readonly lamp = new THREE.Vector4();
  private readonly flow = new THREE.Vector4();
  private readonly uniforms = { gsLight: { value: this.lamp }, gsFlow: { value: this.flow } };
  private readonly bars = new THREE.ShaderMaterial({
    uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `
      varying vec3 vBar;
      varying float vLength;
      void main() {
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vBar = vec3(uv, world.z);
        vLength = length(instanceMatrix[1].xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: lighting + `
      varying vec3 vBar;
      varying float vLength;
      void main() {
        float x = abs(vBar.x * 2.0 - 1.0);
        float wave = gsCrest(vBar.z);
        float power = gsLight.a * (1.0 + wave);
        float aa = max(0.024, fwidth(x) * 0.5);
        float core = 1.0 - smoothstep(0.115 - aa, 0.16 + aa, x);
        float cell = vBar.y * max(1.0, floor(vLength * 2.8));
        float joint = smoothstep(0.0, 0.055, abs(fract(cell) - 0.5));
        float halo = (1.0 - x) * (1.0 - x);
        float opacity = min(1.0, (core * (0.36 + 0.64 * joint) + 0.42 * halo) * power);
        vec3 tint = mix(gsLight.rgb, vec3(1.0, 0.94, 0.75), core * min(0.74, 0.12 + power * 0.14));
        gl_FragColor = vec4(tint, opacity);
        #include <colorspace_fragment>
      }`,
  });
  private readonly poses: THREE.Matrix4[] = [];

  constructor() {
    this.bars.forceSinglePass = true;
  }

  illuminate(material: THREE.MeshStandardMaterial) {
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.fragmentShader = lighting + shader.fragmentShader.replace('#include <opaque_fragment>',
        illumination + '\n#include <opaque_fragment>');
    };
    return material;
  }

  update(show: CabinetShow, upperZ: number, lowerZ: number) {
    const { r, g, b } = show.tint;
    this.lamp.set(r, g, b, show.lightPower);
    this.flow.set(show.sweep % 1, show.chase, upperZ + frontOffset, lowerZ + frontOffset);
  }

  private strip(facing: Facing, x: number, y: number, z: number, length: number, width: number) {
    this.poses.push(rotations[facing].clone().scale(new THREE.Vector3(width, length, 1)).setPosition(x, y, z));
  }

  private batch(name: string) {
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(), this.bars, this.poses.length);
    mesh.name = name;
    this.poses.forEach((pose, i) => mesh.setMatrixAt(i, pose));
    this.poses.length = 0;
    return mesh;
  }

  pusher() {
    const [width, height, depth] = PUSHER_BOX.size;
    for (const side of [-1, 1]) {
      this.strip('along', side * (width / 2 - 0.11), height / 2 + 0.012, 0, depth - 0.20, 0.44);
      this.strip('front', side * width * 0.25, 0.016, depth / 2 + 0.016, width / 2 - 0.16, 0.58);
    }
    this.strip('across', 0, height / 2 + 0.012, depth / 2 - 0.10, width - 0.23, 0.42);
    return this.batch('推块前沿灯带');
  }

  cabinet() {
    for (const { x, end, top } of STATION_SHELVES) {
      this.strip('front', x, top - 0.082, end + 0.068, 3.46, 0.60);
    }
    this.strip('front', 0, 2.59, SCREEN_MOUNT.z + 0.43, 12.34, 0.84);
    for (const { material, box } of TABLE_BOXES) {
      if (material !== 'rail' || box.size[0] > 0.2) continue;
      const [x, y, z] = box.center;
      const top = y + box.size[1] / 2;
      this.strip('along', x, top + 0.018, z, box.size[2] - 0.04, 0.66);
      this.strip('wall', Math.sign(x) * (halfWidth - 0.012), top - 0.34, z, box.size[2] - 0.08, 0.50);
    }
    const tray = FRONT_CATCH_TRAY;
    for (const side of [-1, 1]) {
      this.strip('upright', side * 6.43, 5.16, SCREEN_MOUNT.z + 0.32, 4.56, 0.72);
      this.strip('along', side * (halfWidth - 0.09), CATCH_FLOOR_Y + 0.023, tray.center[2], tray.size[2] - 0.30, 0.72);
    }
    for (const stage of [table.upper, table.lower]) {
      this.strip('front', 0, stage.topY - 0.105, stage.frontZ + 0.016, table.width - 0.08, 0.42);
    }
    this.strip('front', 0, CATCH_FLOOR_Y - 0.12, TRAY_FRONT_Z + 0.14, 4.84, 0.68);
    return this.batch('台面与接球槽灯带');
  }
}
