import * as THREE from 'three';
import { SeededRandom } from '../core/SeededRandom';

const turn = Math.PI * 2;
type Ink = CanvasRenderingContext2D;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d')!;
}

function map(c: Ink) {
  const texture = new THREE.CanvasTexture(c.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function gleam(c: Ink, x: number, y: number, radius: number) {
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = i * turn / 8;
    const r = radius * (i % 2 ? 0.21 : 1);
    c.lineTo(x + r * Math.cos(angle), y + r * Math.sin(angle));
  }
  c.closePath();
  c.fill();
}

function astrolabe(c: Ink, x: number, y: number, scale: number) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.strokeStyle = '#d39c5a';
  c.fillStyle = '#efbf74';
  for (const r of [18, 56, 63, 126, 132, 189, 217, 222, 321, 518]) {
    c.lineWidth = r === 217 ? 4 : 1.6;
    c.beginPath();
    c.arc(0, 0, r, 0, turn);
    c.stroke();
  }
  for (let j = 0; j < 96; j++) {
    c.rotate(turn / 96);
    c.fillRect(0, 190, 2, j % 8 ? 9 : 24);
    if (j % 8) continue;
    gleam(c, 0, 158, 11);
    c.beginPath();
    c.moveTo(0, 20);
    c.lineTo(0, 144);
    c.stroke();
    c.beginPath();
    c.ellipse(0, 0, 69, 319, 0, 0, turn);
    c.strokeStyle = '#5dc9d780';
    c.stroke();
    c.strokeStyle = '#d39c5a';
  }
  gleam(c, 0, 0, 51);
  c.restore();
}

/** Original, seeded enamel artwork. No draw-time random numbers or texture uploads. */
export function atlasMap() {
  const c = canvas(1024, 768);
  const random = new SeededRandom(35182);
  const sky = c.createLinearGradient(0, 0, 0, 768);
  sky.addColorStop(0, '#040f21');
  sky.addColorStop(0.42, '#123452');
  sky.addColorStop(0.86, '#0b1c31');
  sky.addColorStop(1, '#271c30');
  c.fillStyle = sky;
  c.fillRect(0, 0, 1024, 768);
  for (let i = 0; i < 46; i++) {
    const x = random.range(0, 1024), y = 570 - x * 0.4 + random.range(-90, 90);
    const nebula = c.createRadialGradient(x, y, 0, x, y, 140);
    nebula.addColorStop(0, i % 2 ? '#41dfe021' : '#9274ff1c');
    nebula.addColorStop(1, '#17385900');
    c.fillStyle = nebula;
    c.fillRect(x - 140, y - 140, 280, 280);
  }
  c.globalAlpha = 0.63;
  astrolabe(c, 277, 397, 1.49);
  astrolabe(c, 875, 212, 0.83);
  for (let i = 0; i < 1050; i++) {
    c.globalAlpha = random.range(0.38, 1);
    c.fillStyle = i % 3 ? '#ddf9ff' : '#ffdf9a';
    const x = random.range(0,1024), y = random.range(0,768);
    if (i % 16) c.fillRect(x,y,1.5,1.5);
    else gleam(c, x, y, random.range(3, 10));
  }
  c.globalAlpha = 1;
  const shade = c.createLinearGradient(0,0,0,768);
  shade.addColorStop(0,'#030b1ac9');
  shade.addColorStop(0.27,'#04152600');
  shade.addColorStop(0.68,'#04152600');
  shade.addColorStop(1,'#020d18ec');
  c.fillStyle = shade;
  c.fillRect(0,0,1024,768);
  return map(c);
}

// A painted light tent for the steel and pearl finishes, filtered once by Three.
// No real-time cube camera or individual lights per lamp.
export function cabinetReflections() {
  const c = canvas(512,256);
  const shade = c.createLinearGradient(0,0,0,256);
  for (const [n,color] of [[0,'#475b72'],[0.34,'#93abb4'],[0.5,'#122334'],[0.68,'#0c192b'],[1,'#4a2c1b']] as const) {
    shade.addColorStop(n,color);
  }
  c.fillStyle = shade;
  c.fillRect(0,0,512,256);
  for (const x of [0,128,256,384]) {
    c.fillStyle = x % 256 ? '#fff1ce' : '#b7ffff';
    c.fillRect(x + 9,50,68,21);
    c.fillRect(x + 4,70,5,91);
    c.fillRect(x + 80,75,9,63);
    c.fillRect(x + 17,133,55,3);
  }
  const texture = map(c);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return texture;
}

export function pusherInlay() {
  const c = canvas(512,256);
  c.fillStyle = '#244859';
  c.fillRect(0,0,512,256);
  c.fillStyle = '#dcb16b';
  c.strokeStyle = '#dcb16b';
  c.lineWidth = 3;
  c.strokeRect(5,5,502,246);
  c.strokeRect(12,12,488,232);
  for (let x=20; x<=492; x+=12) {
    const h = x % 48 === 20 ? 16 : 6;
    c.fillRect(x,17,1.8,h);
    c.fillRect(x,239-h,1.8,h);
  }
  for (const x of [65,447]) gleam(c,x,128,24);
  c.globalAlpha = 0.8;
  astrolabe(c,256,128,0.39);
  return map(c);
}
