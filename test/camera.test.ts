import { describe, expect, it } from 'vitest';
import { DEFAULT_LONG_FOV, horizontalFov, longSideFov, pickMainCamera, type CameraInfo } from '../src/lib/camera';

const cams = (labels: string[]): CameraInfo[] => labels.map((label, i) => ({ deviceId: `id${i}`, label }));
const shuffle = <T>(xs: T[]): T[] => [...xs].reverse();

describe('pickMainCamera', () => {
  const iphoneFr = [
    'Caméra avant',
    'Caméra arrière ultra grand-angle',
    'Caméra arrière téléobjectif',
    'Caméra double arrière',
    'Caméra triple arrière',
    'Caméra arrière',
  ];
  const iphoneEn = [
    'Front Camera',
    'Back Ultra Wide Camera',
    'Back Telephoto Camera',
    'Back Dual Wide Camera',
    'Back Triple Camera',
    'Back Camera',
  ];

  it('French iPhone: picks “Caméra arrière”', () => {
    expect(pickMainCamera(cams(iphoneFr))?.label).toBe('Caméra arrière');
    expect(pickMainCamera(shuffle(cams(iphoneFr)))?.label).toBe('Caméra arrière');
  });

  it('English iPhone: picks “Back Camera”', () => {
    expect(pickMainCamera(cams(iphoneEn))?.label).toBe('Back Camera');
    expect(pickMainCamera(shuffle(cams(iphoneEn)))?.label).toBe('Back Camera');
  });

  it('returns the original object (with its deviceId)', () => {
    const list = cams(iphoneEn);
    expect(pickMainCamera(list)).toBe(list[5]);
  });

  it('rejects each secondary camera on its own', () => {
    for (const label of [...iphoneFr, ...iphoneEn]) {
      if (label === 'Caméra arrière' || label === 'Back Camera') continue;
      expect(pickMainCamera(cams([label]))).toBeNull();
    }
  });

  it('Android: picks the back camera with the lowest index', () => {
    const list = cams(['camera2 1, facing front', 'camera2 2, facing back', 'camera2 0, facing back', 'camera2 3, facing back']);
    expect(pickMainCamera(list)?.label).toBe('camera2 0, facing back');
    expect(pickMainCamera(shuffle(list))?.label).toBe('camera2 0, facing back');
  });

  it('empty labels (permission not yet granted): null', () => {
    expect(pickMainCamera(cams(['', '', '']))).toBeNull();
    expect(pickMainCamera([])).toBeNull();
  });

  it('front camera only: null', () => {
    expect(pickMainCamera(cams(['Caméra avant']))).toBeNull();
    expect(pickMainCamera(cams(['Front Camera']))).toBeNull();
    expect(pickMainCamera(cams(['camera2 1, facing front']))).toBeNull();
  });
});

describe('field of view', () => {
  const rad = (d: number) => (d * Math.PI) / 180;
  const deg = (r: number) => (r * 180) / Math.PI;

  it('landscape: the horizontal field is the long-side field', () => {
    expect(horizontalFov(69, 1280, 720)).toBe(69);
    expect(longSideFov(69, 1280, 720)).toBe(69);
    expect(horizontalFov(60, 1000, 1000)).toBe(60);
  });

  it('portrait 9:16: the horizontal field is reduced to the short side', () => {
    const expected = deg(2 * Math.atan(Math.tan(rad(34.5)) * (9 / 16)));
    expect(horizontalFov(69, 720, 1280)).toBeCloseTo(expected, 10);
    expect(horizontalFov(69, 720, 1280)).toBeCloseTo(42.27, 2);
    expect(horizontalFov(DEFAULT_LONG_FOV, 720, 1280)).toBeLessThan(DEFAULT_LONG_FOV);
  });

  it('longSideFov is the inverse of horizontalFov', () => {
    for (const fov of [50, 60, 69, 80, 100]) {
      expect(longSideFov(horizontalFov(fov, 720, 1280), 720, 1280)).toBeCloseTo(fov, 10);
      expect(horizontalFov(longSideFov(fov / 2, 1080, 1920), 1080, 1920)).toBeCloseTo(fov / 2, 10);
    }
  });
});
