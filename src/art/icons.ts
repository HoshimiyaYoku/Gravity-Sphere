// 暂定实验 · 遗迹星仪。Decorative engravings inherit the control's text color.
import back from './icons/back.svg?raw';
import camera from './icons/camera.svg?raw';
import check from './icons/check.svg?raw';
import close from './icons/close.svg?raw';
import info from './icons/info.svg?raw';
import jackpotStar from './icons/jackpot-star.svg?raw';
import meridianRing from './icons/meridian-ring.svg?raw';
import pause from './icons/pause.svg?raw';
import play from './icons/play.svg?raw';
import refresh from './icons/refresh.svg?raw';
import settings from './icons/settings.svg?raw';
import sphere from './icons/sphere.svg?raw';
import token from './icons/token.svg?raw';
import tower from './icons/tower.svg?raw';
import volumeOff from './icons/volume-off.svg?raw';
import volumeOn from './icons/volume-on.svg?raw';

export const ICONS = {
  back, camera, check, close, info, 'jackpot-star': jackpotStar, 'meridian-ring': meridianRing,
  pause, play, refresh, settings, sphere, token, tower, 'volume-off': volumeOff, 'volume-on': volumeOn,
} as const;

/** The enclosing button supplies the accessible name when using this markup as innerHTML. */
export function icon(name: keyof typeof ICONS): string {
  return ICONS[name];
}
