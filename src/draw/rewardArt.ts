import ember from '../art/icons/ember.svg';
import starTrack from '../art/icons/astral.svg';
import maze from '../art/icons/tide.svg';
import waterfall from '../art/icons/cascade.svg';
import forge from '../art/icons/foundry.svg';
import ringUrl from '../art/icons/meridian-ring.svg';
import sphereUrl from '../art/icons/sphere.svg';
import tokenUrl from '../art/icons/token.svg';
import towerUrl from '../art/icons/tower.svg';
import starUrl from '../art/icons/jackpot-star.svg';
import { JP_TYPES } from './JpTypeDraw';
import { BALANCE_DRAW_OPTIONS, PURPLE_DIALS, type energyDraw, type Mechanism, type MiniDrawOption } from './miniGameDraw';

export const rewardIcons = { ember, starTrack, forge, maze, waterfall, sphere: sphereUrl, ring: ringUrl, token: tokenUrl, tower: towerUrl, star: starUrl };
export type RewardIcon = keyof typeof rewardIcons;
export type DialSector = { label: string; color: number; icon: RewardIcon };

export type SupplyReward = ReturnType<typeof energyDraw>;

export function supplyIcon(reward: SupplyReward): RewardIcon {
  return reward === 'explore' ? 'star' : reward === 'balance' ? 'token' : reward === 'wheel' ? 'ring' : reward === 50 ? 'star' : 'sphere';
}

function rewardSector(option: MiniDrawOption | Mechanism): DialSector {
  if (option.kind === 'mechanism') return { ...option, icon: option.game };
  if (option.kind === 'ignite') return { ...option, icon: 'star' };
  if (option.kind === 'tower') return { ...option, icon: 'tower' };
  if (option.kind === 'balls') return { ...option, icon: 'sphere' };
  return { ...option, icon: option.ball === 'balance' ? 'token' : 'star' };
}

export const dialSectors = {
  mini: {
    low: PURPLE_DIALS.low.map(row=>row.map(rewardSector)),
    base: PURPLE_DIALS.base.map(row=>row.map(rewardSector)),
    high: PURPLE_DIALS.high.map(row=>row.map(rewardSector)),
  },
  balance: BALANCE_DRAW_OPTIONS.map(rewardSector),
  jp: JP_TYPES.map(({ label, id }): DialSector => ({
    label, color: id === 'forge' ? 0xffd45a : id === 'ember' ? 0xd69351 : 0x66b6c8,
    icon: id === 'star' ? 'starTrack' : id,
  })),
};

const images = new Map<RewardIcon, Promise<HTMLImageElement | undefined>>();
export function loadRewardIcon(icon: RewardIcon) {
  let ready = images.get(icon);
  if (!ready) {
    ready = new Promise<HTMLImageElement | undefined>(resolve => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(undefined);
      image.src = rewardIcons[icon];
    });
    images.set(icon, ready);
  }
  return ready;
}
