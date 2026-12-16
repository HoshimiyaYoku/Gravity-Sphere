import { bridgePosition, expeditionSample, GOLD_SHARE, tripCells, type Trip } from '../draw/Expedition';
import { MINI_DRAW_CHARGE } from '../draw/miniGameDraw';

type Ink = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
const tau = 2 * Math.PI;
const gold = '#ffdf88';
const deep = '#321e24';

function shape(c: Ink, fill: Paint, points: number[], edge?: string, width = 2) {
  c.beginPath();
  c.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (edge) { c.lineWidth = width; c.strokeStyle = edge; c.stroke(); }
}

function band(c: Ink, top: number, bottom: number, colors: string[]) {
  const g = c.createLinearGradient(0, top, 0, bottom);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

function dot(c: Ink, x: number, y: number, r: number, fill: Paint) {
  c.fillStyle = fill;
  c.beginPath(); c.arc(x, y, r, 0, tau); c.fill();
}

function circle(c: Ink, radius: number, stroke: Paint, width: number) {
  c.strokeStyle = stroke; c.lineWidth = width;
  c.beginPath(); c.arc(0, 0, radius, 0, tau); c.stroke();
}

function halo(c: Ink, x: number, y: number, r: number, tint: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, tint); g.addColorStop(1, tint + '00');
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}

function flare(c: Ink, x: number, y: number, size: number, fill = '#fffce1') {
  const a = size * 0.21;
  shape(c, fill, [x,y-size*1.35, x+a,y-a, x+size,y, x+a,y+a, x,y+size*1.35, x-a,y+a, x-size,y, x-a,y-a]);
}

export function jewel(c: Ink, x: number, y: number, r: number, tint: string) {
  const color = c.createRadialGradient(x - r * 0.35, y - r * 0.48, r * 0.04, x, y, r);
  color.addColorStop(0, '#ffffff'); color.addColorStop(0.22, '#fff9df');
  color.addColorStop(0.54, tint); color.addColorStop(0.91, '#362951'); color.addColorStop(1, tint);
  dot(c, x, y, r + 1.6, '#fff2b5'); dot(c, x, y, r, color);
  flare(c, x - r * 0.45, y - r * 0.57, r * 0.24);
}

export function gear(c: Ink, r: number, t: number, teeth: number) {
  c.save(); c.rotate(t);
  c.fillStyle = '#ae743a';
  for (let i = 0; i < teeth; i++) {
    c.fillRect(-5, -r - 10, 10, 14); c.rotate(tau / teeth);
  }
  circle(c, r, '#744531', 10);
  circle(c, r - 4, '#ffda83', 3);
  circle(c, r + 3, '#e6b164', 1);
  for (let i = 0; i < 6; i++) {
    c.rotate(tau / 6);
    dot(c, 0, -r, 3, '#fff3b0');
  }
  c.restore();
}

function fan(c: Ink, t: number, strength: number) {
  c.save();
  c.rotate(t * 0.36);
  c.globalAlpha *= strength;
  const light = band(c, -185, 0, ['#ffdd7800', '#ffcd5e77', '#ffffd9']);
  for (let i = 0; i < 18; i++) {
    const length = i % 2 ? 168 : 204;
    shape(c, light, [0,0, -12,-length, 12,-length]);
    c.rotate(tau / 18);
  }
  c.restore();
}

// Draw the coffer around the rear lid hinge. The open interior and the raised
// prize are behind the front wall, so the ball actually emerges from the box.
export function coffer(c: Ink, time: number, charge: number, open: number, rise: number, tint: string, impact = 0) {
  const metal = band(c, -45, 65, ['#fff5b7','#de8533','#ffdc76','#a54e27','#603023']);
  const enamel = band(c, -52, 60, ['#4bc6bb','#145968','#0b364b','#082233']);
  const bob = 4 * Math.sin(time * 2) + 7 * impact;
  c.save();
  c.translate(0, bob);
  halo(c, 0, -24, 168, '#157f8d');
  if (open > 0) fan(c, time, open);
  gear(c, 116, time * 0.09, 32);
  circle(c, 104, '#437a78', 2);
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1);
    for (let i = 0; i < 3; i++) {
      const y = -46 + 25 * i;
      const tip = 181 - i * 15;
      shape(c, metal, [81,y+19, tip,y-16, tip-16,y+13, 87,y+44], deep, 3);
      shape(c, '#175461', [93,y+22, tip-10,y-8, tip-20,y+6, 89,y+33]);
    }
    c.restore();
  }
  const lit = open > 0 ? MINI_DRAW_CHARGE : charge;
  for (let i = 0; i < MINI_DRAW_CHARGE; i++) {
    const a = -Math.PI + 0.14 + i * (Math.PI - 0.28) / (MINI_DRAW_CHARGE - 1);
    const x = Math.cos(a) * 135, y = Math.sin(a) * 135;
    if (i < lit) halo(c, x, y, 24, '#42ffd6');
    shape(c, i < lit ? '#81ffde' : '#16364a', [x,y-11,x+9,y,x,y+11,x-9,y], gold, 2);
    if (i < lit) flare(c, x, y, 5);
  }
  c.save();
  c.translate(0, -12 - open * 17);
  c.scale(1, 1 + open * 0.45);
  shape(c, metal, [-110,14,-109,-17,-98,-39,-79,-50,79,-50,98,-39,109,-17,110,14], deep, 5);
  shape(c, enamel, [-102,6,-101,-16,-90,-34,-76,-42,76,-42,90,-34,101,-16,102,6], gold);
  if (open > 0.15) {
    c.save(); c.globalAlpha *= open;
    shape(c, '#41263c', [-99,3,-96,-19,-81,-34,81,-34,96,-19,99,3], '#f19e51', 3);
    halo(c, 0, 0, 90, '#ffcb5d'); c.restore();
  }
  for (const x of [-80, 62]) {
    c.fillStyle = metal; c.fillRect(x, -45, 18, 53);
    c.fillStyle = '#fff5b3'; c.fillRect(x + 1, -42, 3, 48);
    dot(c, x + 9, -24, 3, deep);
  }
  c.restore();
  shape(c, '#492338', [-106,5,-100,-open*26,100,-open*26,106,5], gold, 4);
  if (open > 0) {
    c.save(); c.globalAlpha *= open;
    halo(c, 0, -18, 132, '#ffcf4a');
    for (let i = -4; i <= 4; i++) {
      const x = i * 23;
      shape(c, band(c, -150, 0, ['#fff2ab00','#fff9a9']), [x*0.55,8,x*1.4-10,-150,x*1.4+14,-150]);
    }
    const y = -98 * rise - 5;
    halo(c, 0, y, 76, tint);
    jewel(c, 0, y, 35, tint);
    c.beginPath(); c.ellipse(0, y, 52, 12, -0.35, 0, tau);
    c.strokeStyle = '#fff5b8'; c.lineWidth = 3; c.stroke();
    c.restore();
  }
  shape(c, metal, [-110,2,110,2,102,64,89,74,-89,74,-102,64], deep, 5);
  shape(c, enamel, [-100,12,100,12,92,59,84,65,-84,65,-92,59], '#f8c564');
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1);
    shape(c, metal, [65,5,83,5,78,68,61,68], '#723a28');
    for (const y of [19, 54]) dot(c, 72, y, 3, '#582621');
    shape(c, '#e39850', [18,38,55,20,50,32,31,40,50,48,55,59]);
    c.restore();
  }
  dot(c, 0, 27, 33, deep); dot(c, 0, 27, 29, metal); dot(c, 0, 27, 23, '#112942');
  halo(c, 0, 27, 25, open > 0 ? '#ff9745' : '#00ab99');
  flare(c, 0, 27, 15 + 2 * Math.sin(time * 2), open > 0 ? '#fff5a6' : '#87ffe9');
  c.restore();
  for (let i = 0; i < 16; i++) {
    const k = (time * 0.31 + i * 0.618) % 1;
    const x = (i % 2 ? 1 : -1) * (102 + 81 * Math.sin(i * 56.7) ** 2);
    flare(c, x, 112 - 260 * k, (open ? 7 : 4) * Math.sin(Math.PI * k), i % 3 ? gold : '#8affe7');
  }
}

/** Only a successful charge sends light back out from the star lock. */
export function catchSpark(c: Ink, age: number, cell: number) {
  c.save();
  if (age < 0.25) {
    const fall = age / 0.25;
    const x = Math.sin(cell * 2.4) * 66 * (1 - fall);
    const y = -159 + 186 * fall * fall;
    const tint = cell ? '#5effdf' : '#cddfe1';
    halo(c, x, y, 33, tint);
    jewel(c, x, y, cell ? 15 : 10, tint);
  } else if (cell) {
    const u = Math.min(1, (age - 0.25) / 0.48);
    c.translate(0, 27);
    c.globalAlpha = 1 - u;
    circle(c, 25 + 91 * u, '#8ffff0', 5 - u * 4);
    for (let i = 0; i < 9; i++) {
      c.rotate(tau / 9);
      flare(c, 0, 30 + 108 * u, 9 - 3 * u);
    }
  }
  c.restore();
}

function doubleSeal(c: Ink, angle: number) {
  c.save();
  c.translate(149, -118);
  halo(c, 0, 0, 62, '#ff631b');
  gear(c, 38, -angle * 0.3, 12);
  shape(c, band(c, -31, 31, ['#ffac46', '#b6382a', '#7f2038']),
    [-53,0,-32,-29,32,-29,53,0,32,29,-32,29], gold, 3);
  c.fillStyle = '#fff9cb'; c.font = '1000 41px system-ui'; c.fillText('×2', 0, 14);
  flare(c, -36, -24, 9);
  c.restore();
}

// Coordinates are centred on the 424 x 350 observatory window.
export function expeditionArt(c: Ink, trip: Trip, angle: number, locked: boolean, still: boolean) {
  const { value, index, next, gold: bullseye } = expeditionSample(trip, angle);
  const cells = tripCells(trip);
  const visible = !still || locked;
  c.save();
  c.textAlign = 'center';
  if (trip.game === 'bridge') {
    const x = (bridgePosition(angle) - 3.5) * 55;
    for (let i = 0; i < cells.length; i++) {
      const tile = cells[i]!;
      const dx = 55 * (i - 3), y = 20 + (i - 3) ** 2 * 5;
      const hit = i === index && visible;
      if (hit) halo(c, dx, y, 61, '#ffc144');
      const color = hit ? '#ffcf60' : tile.next ? '#63ffc9' : '#5098b5';
      shape(c, band(c, y, y + 90, [color,'#13253b','#13253b00']),
        [dx-24,y,dx+24,y,dx+16,y+69,dx,y+96,dx-16,y+69]);
      shape(c, hit ? '#ffdc75' : '#174555', [dx-25,y-26,dx+25,y-26,dx+25,y+20,dx,y+30,dx-25,y+20], color, 3);
      c.fillStyle = hit ? '#4a2230' : '#f5fcff'; c.font = '900 29px system-ui'; c.fillText(String(hit ? value : tile.value), dx, y+10, 45);
      if (tile.next) {
        shape(c, '#70ffcb', [dx-14,y+49,dx,y+36,dx+14,y+49,dx+14,y+59,dx,y+47,dx-14,y+59]);
      }
    }
    if (trip.round === 3) {
      const width = 55 * GOLD_SHARE;
      halo(c, 0, -14, 42, '#ffb329');
      c.fillStyle = '#fff394'; c.fillRect(-width / 2, -49, width, 42);
      flare(c, 0, -11, 10);
    }
    if (visible) {
      const y = -58 + 5 * (x / 55) ** 2;
      halo(c, x, y, 55, '#ffb12c');
      jewel(c, x, y, 20, '#fa9b4b');
      shape(c, gold, [x-8,y+27,x+8,y+27,x,y+38]);
    }
  } else {
    gear(c, 137, angle * 0.25, 36);
    circle(c, 118, '#ffa764', 2);
    // The target sectors ride with the orange star, so the inner star's
    // position against them is exactly the relative angle used by the draw.
    const step = tau / cells.length;
    for (let i = 0; i < cells.length; i++) {
      const center = i * step - angle - tau / 4;
      c.lineWidth = cells[i]!.next ? 12 : 6;
      c.strokeStyle = cells[i]!.next ? '#62efb4' : i === index && visible ? gold : '#5786a2';
      c.beginPath(); c.arc(0, 0, 93, center - step * 0.48, center + step * 0.48); c.stroke();
    }
    if (trip.round === 3) {
      const center = -angle - tau / 4, half = step * GOLD_SHARE / 2;
      c.lineWidth = 29; c.strokeStyle = '#fff394';
      c.beginPath(); c.arc(0, 0, 93, center - half, center + half); c.stroke();
    }
    if (visible) {
      const ax = 93 * Math.sin(angle), ay = -93 * Math.cos(angle);
      const bx = -118 * Math.sin(angle), by = -118 * Math.cos(angle);
      for (const [x, y, color] of [[ax,ay,'#56fadb'],[bx,by,'#ff9638']] as const) {
        halo(c, x, y, 49, color); jewel(c, x, y, 15, color);
      }
      if (index === 0) { halo(c, 0, 0, 95, '#fcb345'); fan(c, angle, 0.38); }
    }
  }
  if (trip.multiplier === 2) doubleSeal(c, angle);
  c.translate(0, trip.game === 'bridge' ? -135 : -13);
  c.fillStyle = locked ? gold : '#fff7dc'; c.font = '900 52px system-ui';
  c.fillText(visible ? String(value) : '？', 0, 15);
  if (visible) {
    c.fillStyle = next ? '#8bffd4' : gold; c.font = 'bold 24px system-ui';
    c.fillText(next ? '续抽' : bullseye ? '金线' : '结算', 0, 47);
  }
  c.restore();
}
