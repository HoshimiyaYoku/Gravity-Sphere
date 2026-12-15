// Original engravings for the cabinet. All canvases are painted once at startup.
const turn = 2 * Math.PI;
export const PANEL_WIDTH = 1024;
export const PANEL_HEIGHT = 576;

function surface(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d')!;
}

function circle(c: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  c.beginPath();
  c.arc(x, y, radius, 0, turn);
  c.stroke();
}

function star(c: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = i * turn / 8;
    const r = i % 2 ? radius * 0.23 : radius;
    c.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
  }
  c.closePath();
  c.fill();
}

// A punched brass plate, with the same solar seal used on the glass.
export function castBrass(): HTMLCanvasElement {
  const c = surface(128, 128);
  c.fillStyle = '#dcc396';
  c.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const grain = (x * 127 + y * 179 + (x ^ y) * 61) % 97;
      if (grain > 72) {
        c.fillStyle = grain % 6 ? '#554c3d25' : '#44736a4d';
        c.fillRect(x, y, grain % 4 + 1, 1);
      }
    }
  }
  return c.canvas;
}

export function returnTrackPlate(): HTMLCanvasElement {
  const c = surface(256, 512);
  c.fillStyle = '#bb9967';
  c.fillRect(0, 0, 256, 512);
  const enamel = c.createLinearGradient(0, 0, 256, 512);
  enamel.addColorStop(0, '#48706a');
  enamel.addColorStop(1, '#294348');
  c.fillStyle = enamel;
  c.fillRect(7, 7, 242, 498);
  c.strokeStyle = '#b9ad82';
  c.lineWidth = 4;
  circle(c, 128, 124, 92);
  circle(c, 128, 124, 78);
  c.fillStyle = '#e1c38b';
  star(c, 128, 124, 43);
  for (const y of [326, 380, 434]) {
    c.beginPath();
    c.moveTo(88, y);
    c.lineTo(128, y + 18);
    c.lineTo(168, y);
    c.stroke();
  }
  return c.canvas;
}

export function observatoryPlate(): HTMLCanvasElement {
  const c = surface(1024, 100);
  c.fillStyle = '#152f33';
  c.fillRect(0, 0, 1024, 100);
  c.strokeStyle = '#c9ad78';
  c.lineWidth = 2;
  c.strokeRect(3, 4, 1018, 92);
  c.save();
  c.translate(84, 50);
  circle(c, 0, 0, 34);
  circle(c, 0, 0, 28);
  c.fillStyle = '#f1ce84';
  star(c, 0, 0, 24);
  c.restore();
  c.fillStyle = '#ffedc5';
  c.font = 'bold 69px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('GRAVITY SPHERE', 535, 53);
  c.fillStyle = '#8bd7c5';
  for (let i = 0; i < 3; i++) c.fillRect(897 + i * 18, 38 + i * 4, 9, 24 - i * 8);
  return c.canvas;
}

// Twin comets and the rays of the instrument's rotating corona.
export function coronaPlate(): HTMLCanvasElement {
  const c = surface(512, 512);
  c.translate(256, 256);
  const halo = c.createRadialGradient(0, 0, 20, 0, 0, 252);
  halo.addColorStop(0, '#ffffff28');
  halo.addColorStop(0.64, '#ffffff05');
  halo.addColorStop(0.81, '#ffffff49');
  halo.addColorStop(1, '#ffffff00');
  c.fillStyle = halo;
  c.fillRect(-256, -256, 512, 512);
  for (let i = 0; i < 48; i++) {
    c.fillStyle = i % 4 === 0 ? '#ffffff99' : '#ffffff48';
    c.beginPath();
    c.moveTo(184, -3);
    c.lineTo(i % 4 === 0 ? 248 : 219, 0);
    c.lineTo(184, 3);
    c.fill();
    c.rotate(turn / 48);
  }
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 48; j++) {
      c.strokeStyle = 'rgba(255,255,255,' + (1 - j / 48) + ')';
      c.lineWidth = 6 - j / 10;
      c.beginPath();
      c.arc(0, 0, 212, j * 0.05, j * 0.05 + 0.055);
      c.stroke();
    }
    c.shadowColor = '#fff';
    c.shadowBlur = 13;
    c.fillStyle = '#fff';
    star(c, 212, 0, 26);
    c.shadowBlur = 0;
    c.rotate(Math.PI);
  }
  return c.canvas;
}

export function starChart(): HTMLCanvasElement {
  const c = surface(PANEL_WIDTH, PANEL_HEIGHT);
  const sky = c.createLinearGradient(0, 0, 920, 520);
  sky.addColorStop(0, '#101e31');
  sky.addColorStop(0.55, '#1d3549');
  sky.addColorStop(1, '#326166');
  c.fillStyle = sky;
  c.fillRect(0, 0, PANEL_WIDTH, PANEL_HEIGHT);
  const nebula = c.createRadialGradient(790, 183, 26, 790, 183, 308);
  nebula.addColorStop(0, '#42588b');
  nebula.addColorStop(0.55, '#126880aa');
  nebula.addColorStop(1, '#101e3100');
  c.fillStyle = nebula;
  c.fillRect(440, 0, 584, 382);
  c.strokeStyle = '#bdd7c611';
  c.lineWidth = 1;
  for (let x = 32; x < PANEL_WIDTH; x += 40) {
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, PANEL_HEIGHT); c.stroke();
  }
  for (let y = 24; y < PANEL_HEIGHT; y += 40) {
    c.beginPath(); c.moveTo(0, y); c.lineTo(PANEL_WIDTH, y); c.stroke();
  }
  for (let i = 0; i < 145; i++) {
    const x = (i * 137 + i * i * 7) % 1019;
    const y = (i * 97 + i * i * 3) % 377;
    c.fillStyle = i % 5 ? '#e4f4e68c' : '#ffe0a8';
    if (i % 13 === 0) star(c, x, y, 5);
    else c.fillRect(x, y, 2, 2);
  }
  // Surveyor's horizon: distant ridge, broken arcade and the observatory dome.
  for (let layer = 0; layer < 2; layer++) {
    c.beginPath();
    c.moveTo(0, 420);
    for (let x = 0; x <= PANEL_WIDTH; x += 16) {
      const ridge = 315 + layer * 33 + 15 * Math.sin(x / 79 + layer) + 7 * Math.cos(x / 23);
      c.lineTo(x, ridge);
    }
    c.lineTo(PANEL_WIDTH, 420); c.closePath();
    c.fillStyle = layer ? '#132b35' : '#34515a';
    c.fill();
  }
  c.fillStyle = '#0c212c';
  for (let i = 0; i < 9; i++) {
    const h = i % 4 === 2 ? 14 : 32;
    const x = 380 + i * 22;
    c.fillRect(x, 356 - h, 8, h);
    if (i % 4 !== 2) c.fillRect(x - 3, 354 - h, 17, 4);
  }
  c.beginPath(); c.arc(557, 330, 20, Math.PI, turn); c.fill();
  c.fillRect(534, 330, 46, 4); c.fillRect(541, 334, 32, 24); c.fillRect(556, 298, 2, 19);
  const fade = c.createLinearGradient(0, 0, 655, 0);
  fade.addColorStop(0, '#0b1929ed'); fade.addColorStop(0.7, '#0b1929bf'); fade.addColorStop(1, '#0b192900');
  c.fillStyle = fade; c.fillRect(0, 0, 655, 382);
  c.fillStyle = '#0d1c29'; c.fillRect(0, 382, PANEL_WIDTH, 194);
  c.strokeStyle = '#ae925f'; c.lineWidth = 2;
  c.strokeRect(9, 9, 1006, 558);
  c.fillStyle = '#d5b67a';
  for (const y of [13, 558]) for (const x of [13, 985]) c.fillRect(x, y, 26, 4);
  c.fillRect(20, 382, 984, 2);
  c.fillStyle = '#4b6268'; c.fillRect(38, 467, 948, 1);
  return c.canvas;
}

export const seals = ['core', 'flame', 'cool', 'tower', 'balance', 'ember', 'star', 'orbit'] as const;
export type Seal = typeof seals[number];

// Eight transparent engravings share one GPU texture. The last cell is a
// graduated ring that can turn independently behind any of the seven seals.
export function sealAtlas(): HTMLCanvasElement {
  const c = surface(1024, 512);
  for (const [index, seal] of seals.entries()) {
    c.save();
    c.translate(index % 4 * 256 + 128, Math.floor(index / 4) * 256 + 128);
    c.lineWidth = 3;
    c.lineJoin = 'round';
    c.strokeStyle = '#e3bf7d';
    c.fillStyle = '#f9dc99';
    if (seal === 'orbit') {
      circle(c, 0, 0, 114); circle(c, 0, 0, 103);
      for (let i = 0; i < 72; i++) {
        c.fillRect(105, -1, i % 6 ? 4 : 10, 2);
        if (i % 18 === 0) star(c, 96, 0, 7);
        c.rotate(turn / 72);
      }
      c.restore();
      continue;
    }
    const warm = seal === 'flame' || seal === 'ember' || seal === 'tower';
    const halo = c.createRadialGradient(0, 0, 4, 0, 0, 105);
    halo.addColorStop(0, warm ? '#e08c3ab0' : '#62b8ac9c');
    halo.addColorStop(1, '#13223200');
    c.fillStyle = halo; c.fillRect(-106, -106, 212, 212);
    c.fillStyle = '#ffdea2';
    if (seal === 'core') {
      // A cut amber sphere suspended inside a tilted, fork-mounted armillary.
      c.fillStyle = '#c7a269';
      c.fillRect(-29, 61, 58, 5); c.fillRect(-19, 55, 38, 5);
      c.beginPath(); c.moveTo(-7, 54); c.lineTo(-33, 38);
      c.lineTo(-52, 5); c.lineTo(-47, 3); c.lineTo(-28, 32);
      c.lineTo(0, 45); c.lineTo(28, 32); c.lineTo(47, 3);
      c.lineTo(52, 5); c.lineTo(33, 38); c.lineTo(7, 54); c.closePath(); c.fill();
      c.save(); c.rotate(-0.47); c.strokeStyle = '#e8c888'; c.lineWidth = 3;
      c.beginPath(); c.ellipse(0, -8, 42, 57, 0, 0, turn); c.stroke();
      c.beginPath(); c.ellipse(0, -8, 37, 53, 0, 0, turn); c.stroke();
      c.restore();
      const sun = c.createRadialGradient(-10, -24, 2, 0, -9, 34);
      sun.addColorStop(0, '#fff9ce'); sun.addColorStop(0.45, '#ffe191');
      sun.addColorStop(0.78, '#dfa04f'); sun.addColorStop(1, '#966045');
      c.fillStyle = sun; c.beginPath(); c.arc(0, -8, 30, 0, turn); c.fill();
      c.strokeStyle = '#fbe7aa'; c.lineWidth = 2; circle(c, 0, -8, 30);
      c.strokeStyle = '#ffe4a4'; c.lineWidth = 4;
      c.beginPath(); c.ellipse(0, -8, 71, 18, -0.36, 0, turn); c.stroke();
      c.fillStyle = '#9fe5d3'; star(c, -65, 15, 9); star(c, 47, -42, 5);
    } else if (seal === 'star') {
      for (const tilt of [-0.62, 0.62]) {
        c.beginPath(); c.ellipse(0, 0, 78, 33, tilt, 0, turn); c.stroke();
      }
      circle(c, 0, 0, 42);
      c.fillStyle = '#8ad7c7'; star(c, -61, 43, 9);
      c.fillStyle = '#ffe0a2'; star(c, 0, 0, 47);
      star(c, 61, -42, 5);
    } else if (seal === 'flame' || seal === 'cool') {
      c.beginPath();
      c.moveTo(-32, 24); c.bezierCurveTo(-63, -13, -12, -30, -9, -70);
      c.bezierCurveTo(21, -47, 7, -19, 31, -34); c.bezierCurveTo(57, -4, 33, 31, 14, 35);
      c.bezierCurveTo(29, 4, -3, -1, 1, -25); c.bezierCurveTo(-26, -1, -9, 14, -16, 35);
      c.closePath(); c.fillStyle = seal === 'cool' ? '#7ca7b6' : '#ffb769'; c.fill(); c.stroke();
      c.fillStyle = '#dab783'; c.fillRect(-48, 41, 96, 6); c.fillRect(-31, 54, 62, 4);
    } else if (seal === 'tower') {
      for (let row = 0; row < 5; row++) {
        const y = 46 - row * 22;
        c.fillStyle = row % 2 ? '#c78b48' : '#f7cc82';
        c.beginPath(); c.ellipse(0, y, 43, 10, 0, 0, turn); c.fill(); c.stroke();
        c.fillRect(-43, y - 7, 86, 7);
        c.beginPath(); c.ellipse(0, y - 7, 43, 9, 0, 0, turn); c.stroke();
      }
    } else if (seal === 'balance') {
      c.fillRect(-3, -43, 6, 93); c.fillRect(-53, -36, 106, 5); c.fillRect(-30, 49, 60, 5);
      for (const x of [-48, 48]) {
        c.beginPath(); c.moveTo(x, -34); c.lineTo(x - 19, 12); c.lineTo(x + 19, 12); c.closePath(); c.stroke();
        c.beginPath(); c.arc(x, 12, 19, 0, Math.PI); c.fill();
      }
      star(c, 0, -41, 13);
    } else {
      for (let i = 0; i < 3; i++) {
        const r = 60 - i * 14;
        c.beginPath(); c.arc(0, 18, r, Math.PI, turn); c.stroke();
        c.fillRect(-r - 2, 18, 4, 30); c.fillRect(r - 2, 18, 4, 30);
      }
      star(c, 0, 5, 22);
    }
    c.restore();
  }
  return c.canvas;
}
