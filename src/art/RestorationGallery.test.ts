import { expect, it } from 'vitest';
import { InstancedMesh, Texture } from 'three';
import { CabinetShow } from './CabinetShow';
import { RestorationGallery, restorationState } from './RestorationGallery';

it('powers each circuit only at its repair threshold and keeps it on after rollover', () => {
  for (let i=0; i<4; i++) {
    expect(restorationState(0,(i+1)*120-1).power[i]).toBe(false);
    expect(restorationState(0,(i+1)*120).power[i]).toBe(true);
  }
  expect(restorationState(1,0)).toEqual(restorationState(0,480));
  expect(restorationState(1,120).generation).toEqual([2,1,1,1]);
});

it('keeps previews isolated, honours a real repair during a tour and freezes steady lights', () => {
  const gallery = new RestorationGallery(new Texture());
  const show = new CabinetShow();
  const drive = gallery.group.getObjectByName('引水轮') as InstancedMesh;
  const sun = gallery.group.getObjectByName('日曜镜')!;
  const pose = (t: number) => {
    show.time = t;
    gallery.update(show);
    return drive.instanceMatrix.array.slice();
  };
  expect(pose(0)).toEqual(pose(1));
  gallery.preview(3);
  expect(pose(2)).not.toEqual(pose(3));
  expect(sun.visible).toBe(true);
  gallery.setProgress(0,120);
  gallery.preview();
  expect(pose(4)).not.toEqual(pose(5));
  expect(sun.visible).toBe(false);
  gallery.setProgress(1,0);
  show.steady = true;
  expect(pose(6)).toEqual(pose(7));
  expect(sun.visible).toBe(true);
});
