import * as THREE from 'three';

import { createBowlMeshData, DRAW_LAYOUT, type SingleHolePhysics } from './SingleHolePhysics';

function bowlGeometry(): THREE.BufferGeometry {
  const { vertices, indices } = createBowlMeshData();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();

  const { innerRadius, outerRadius, innerY, outerY } = DRAW_LAYOUT;
  const colors = new Float32Array(vertices.length);
  const wellBottom = new THREE.Color(0x111d1d);
  const wellMouth = new THREE.Color(0x39504d);
  const trackInner = new THREE.Color(0x437b72);
  const trackOuter = new THREE.Color(0x294641);
  const railTop = new THREE.Color(0x4f6d66);
  const color = new THREE.Color();

  for (let offset = 0; offset < vertices.length; offset += 3) {
    const y = vertices[offset + 1]!;
    const radius = Math.hypot(vertices[offset]!, vertices[offset + 2]!);
    const acrossTrack = THREE.MathUtils.clamp((radius - innerRadius) / (outerRadius - innerRadius), 0, 1);
    if (y < innerY - 0.01) {
      const upWell = THREE.MathUtils.clamp((y - DRAW_LAYOUT.chuteBottomY) / (innerY - DRAW_LAYOUT.chuteBottomY), 0, 1);
      color.lerpColors(wellBottom, wellMouth, upWell);
    } else if (y > outerY + 0.02) {
      color.copy(railTop);
    } else {
      color.lerpColors(trackInner, trackOuter, acrossTrack);
    }
    color.toArray(colors, offset);
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export class SingleHoleView {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly observer: ResizeObserver;
  private readonly ball: THREE.Mesh;
  private width = 0;
  private height = 0;
  private hasFrame = false;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.15));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.background = new THREE.Color(0x07100e);

    const { innerRadius, outerRadius, innerY, wallTopY, ballRadius } = DRAW_LAYOUT;
    this.camera.near = 0.1;
    this.camera.far = outerRadius * 20;
    this.camera.position.set(outerRadius * 0.9, outerRadius * 2.75, outerRadius * 1.95);
    this.camera.lookAt(0, (innerY + wallTopY) * 0.4, 0);

    const key = new THREE.DirectionalLight(0xffdba7, 2.5);
    key.position.set(-4, 7, 4);
    const fill = new THREE.HemisphereLight(0xbcefe4, 0x171c17, 1.65);
    this.scene.add(fill, key);

    const bowl = new THREE.Mesh(bowlGeometry(), new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      metalness: 0.22,
      roughness: 0.67,
    }));
    this.scene.add(bowl);

    // Trim stays outside the actual opening and outer wall.
    const brass = new THREE.MeshStandardMaterial({ color: 0xb5834b, roughness: 0.38, metalness: 0.43 });
    const openingTrim = new THREE.Mesh(new THREE.TorusGeometry(innerRadius + 0.025, 0.012, 5, 48), brass);
    openingTrim.rotation.x = Math.PI / 2;
    openingTrim.position.y = innerY + 0.003;
    const outerTrim = new THREE.Mesh(new THREE.TorusGeometry(outerRadius + 0.025, 0.023, 5, 64), brass);
    outerTrim.rotation.x = Math.PI / 2;
    outerTrim.position.y = wallTopY - 0.018;
    this.scene.add(openingTrim, outerTrim);

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(ballRadius, 18, 12), new THREE.MeshStandardMaterial({
      color: 0xffd467,
      emissive: 0x81560d,
      emissiveIntensity: 0.48,
      metalness: 0.25,
      roughness: 0.3,
    }));
    this.scene.add(this.ball);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
  }

  render(physics: SingleHolePhysics): void {
    if (this.disposed || !this.width || !this.height) return;
    const ball = physics.ballPosition;
    this.ball.position.set(ball.x, ball.y, ball.z);
    this.renderer.render(this.scene, this.camera);
    this.hasFrame = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.observer.disconnect();
    const materials = new Set<THREE.Material>();
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const entries = Array.isArray(object.material) ? object.material : [object.material];
      entries.forEach((material) => materials.add(material));
    });
    materials.forEach((material) => material.dispose());
    this.renderer.dispose();
  }

  private resize(): void {
    if (this.disposed) return;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    if (!width || !height) return;

    this.renderer.setSize(width, height, false);
    const { outerRadius } = DRAW_LAYOUT;
    const aspect = width / height;
    const halfHeight = Math.max(outerRadius * 1.04, outerRadius * 1.13 / aspect);
    this.camera.left = -halfHeight * aspect;
    this.camera.right = halfHeight * aspect;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.updateProjectionMatrix();
    if (this.hasFrame) this.renderer.render(this.scene, this.camera);
  }
}
