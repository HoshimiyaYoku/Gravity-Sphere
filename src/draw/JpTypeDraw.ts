export const JP_TYPES = [
  { id: 'ember', label: '余烬 JP', machine: '钉板', payout: 120 },
  { id: 'star', label: '星轨 JP', machine: '摆板', payout: 160 },
] as const;

export type JpType = (typeof JP_TYPES)[number];
export type JpId = JpType['id'];

/** The two physical semicircles share one hole. The screen displays the measured result. */
export function jpTypeAtCrossing(x: number): JpType {
  return x >= 0 ? JP_TYPES[0] : JP_TYPES[1];
}
