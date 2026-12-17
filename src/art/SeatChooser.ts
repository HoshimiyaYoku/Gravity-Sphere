import { REGULAR_BALL_TOWER } from '../config/ballTower';
import { openingRow, type OpeningRack } from '../experiment/OpeningRack';

export function hallSeed(params: URLSearchParams) {
  const value = params.get('hall');
  return value !== null && /^\d{1,10}$/.test(value) && Number(value) <= 0xffffffff
    ? Number(value) : crypto.getRandomValues(new Uint32Array(1))[0]!;
}

// A selector for one live table. Inactive seats keep their original coordinates,
// never a second physics world or an independent copy of the player's wallet.
export class SeatChooser {
  private readonly bar = document.getElementById('seat-row')!;
  private readonly tiles = [...this.bar.querySelectorAll<HTMLButtonElement>('[data-seat]')];
  private readonly record = document.getElementById('seat-record')!;
  private racks: OpeningRack[] = [];
  private seed = 0;
  private selected = -1;
  get browsing() { return this.racks.length > 0; }
  get number() { return '0' + (this.selected+1); }

  constructor(private readonly onPreview: (rack: OpeningRack) => void) {
    this.tiles.forEach((tile,i)=>tile.addEventListener('click',()=>this.select(i)));
    document.getElementById('next-row')!.addEventListener('click',()=>this.deal());
  }

  deal(seed = crypto.getRandomValues(new Uint32Array(1))[0]!, seat = 0) {
    this.seed = seed;
    this.racks = openingRow(seed);
    this.selected = -1;
    for (const [i,rack] of this.racks.entries()) {
      const tile = this.tiles[i]!;
      const total = rack.balls.length + rack.targets.length;
      const orange = rack.targets.length - 1;
      const feature = rack.tower ? '金塔 ' + REGULAR_BALL_TOWER.payout : orange ? '橙球 ×' + orange : '满铺散球';
      tile.dataset.kind = rack.tower ? 'tower' : orange ? 'orange' : 'stock';
      tile.querySelector('b')!.textContent = total + ' 球';
      tile.querySelector('small')!.textContent = feature;
      tile.setAttribute('aria-label', (i+1) + ' 号台，' + total + ' 球，' + feature);
    }
    this.bar.hidden = false;
    this.select(this.racks[seat] ? seat : 0);
  }

  private select(i: number) {
    const rack = this.racks[i];
    if (!rack || this.selected === i) return;
    this.selected = i;
    this.tiles.forEach((tile,index)=>tile.setAttribute('aria-pressed',String(i===index)));
    this.record.textContent = `选台编号 ${this.number} · 开局种子 ${this.seed}`;
    this.onPreview(rack);
  }

  show(visible: boolean) { this.bar.hidden = !visible || !this.browsing; }

  close(reset = false) {
    this.racks = [];
    this.bar.hidden = true;
    if (reset) this.record.textContent = '';
  }
}
