export const qualityProfiles = {
  low: { label: '流畅', pixelRatio: 0.8, segments: 8, rings: 6 },
  medium: { label: '均衡', pixelRatio: 1.25, segments: 12, rings: 8 },
  high: { label: '精细', pixelRatio: 2, segments: 20, rings: 14 },
} as const;

export type Quality = keyof typeof qualityProfiles;
export type Lighting = 'vivid' | 'soft' | 'steady';
export function isLighting(value: unknown): value is Lighting {
  return value === 'vivid' || value === 'soft' || value === 'steady';
}
export function isQuality(value: unknown): value is Quality {
  return value === 'low' || value === 'medium' || value === 'high';
}

const key = 'gravity-sphere.graphics.v1';
export class RenderQuality {
  preferred: Quality = 'medium';
  current: Quality = 'medium';
  automatic = true;
  lighting: Lighting = 'vivid';
  private elapsed = 0;
  private frames = 0;
  private slow = 0;
  private steady = 0;

  constructor(private readonly storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const saved = JSON.parse(storage?.getItem(key) ?? 'null');
      if (isQuality(saved?.preferred)) this.preferred = this.current = saved.preferred;
      if (typeof saved?.automatic === 'boolean') this.automatic = saved.automatic;
      if (isLighting(saved?.lighting)) this.lighting = saved.lighting;
    } catch { /* Unavailable or older preferences use the defaults. */ }
  }

  configure(preferred: Quality, automatic: boolean): void {
    this.preferred = this.current = preferred;
    this.automatic = automatic;
    this.resetSample();
    this.save();
  }

  setLighting(lighting: Lighting) {
    this.lighting = lighting;
    this.save();
  }

  private save() {
    const { preferred, automatic, lighting } = this;
    try { this.storage?.setItem(key, JSON.stringify({ preferred, automatic, lighting })); } catch { /* Session setting still applies. */ }
  }

  resetSample(): void {
    this.elapsed = this.frames = this.slow = this.steady = 0;
  }

  sample(seconds: number, count: number): void {
    if (!this.automatic || seconds <= 0) return;
    this.elapsed += seconds;
    this.frames++;
    if (this.elapsed < 1) return;
    const rate = this.frames / this.elapsed;
    this.slow = count >= 240 && rate < 40 ? this.slow + 1 : 0;
    this.steady = count < 220 && rate >= 52 ? this.steady + 1 : 0;
    this.elapsed = this.frames = 0;
    if (this.slow >= 3) {
      this.current = this.current === 'high' ? 'medium' : 'low';
      this.resetSample();
    } else if (this.steady >= 12 && this.current !== this.preferred) {
      this.current = this.current === 'low' ? 'medium' : 'high';
      this.resetSample();
    }
  }
}
