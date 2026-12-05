import ringUrl from '../art/icons/meridian-ring.svg';
import sphereUrl from '../art/icons/sphere.svg';
import tokenUrl from '../art/icons/token.svg';
import towerUrl from '../art/icons/tower.svg';
import starUrl from '../art/icons/jackpot-star.svg';
import { CHANCE_DIALS } from './GateChallenge';
import { JP_TYPES } from './JpTypeDraw';
import { BALANCE_DRAW_OPTIONS, MINI_DRAW_OPTIONS, type energyDraw, type MiniDrawOption } from './miniGameDraw';

export const rewardIcons = { sphere: sphereUrl, ring: ringUrl, token: tokenUrl, tower: towerUrl, star: starUrl };
export type RewardIcon = keyof typeof rewardIcons;
export type DialSector = { label: string; color: number; icon: RewardIcon };

export type SupplyReward = ReturnType<typeof energyDraw>;

export function supplyIcon(reward: SupplyReward): RewardIcon {
  return reward === 'wheel' ? 'ring' : reward === 50 ? 'star' : 'sphere';
}

function rewardSector(option: MiniDrawOption): DialSector {
  if (option.kind === 'tower') return { ...option, icon: 'tower' };
  if (option.kind === 'balls') return { ...option, icon: 'sphere' };
  return { ...option, icon: option.ball === 'balance' ? 'token' : 'star' };
}

export const dialSectors = {
  mini: MINI_DRAW_OPTIONS.map(rewardSector),
  balance: BALANCE_DRAW_OPTIONS.map(rewardSector),
  gate: CHANCE_DIALS.gate.map(({ label, color, pass }): DialSector => ({ label, color, icon: pass ? 'star' : 'ring' })),
  jp: JP_TYPES.map(({ label, id }): DialSector => ({
    label, color: id === 'ember' ? 0xd69351 : 0x66b6c8, icon: id === 'ember' ? 'star' : 'ring',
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
