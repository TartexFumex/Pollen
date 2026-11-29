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

  it('iPhone en français : choisit « Caméra arrière »', () => {
    expect(pickMainCamera(cams(iphoneFr))?.label).toBe('Caméra arrière');
    expect(pickMainCamera(shuffle(cams(iphoneFr)))?.label).toBe('Caméra arrière');
  });

  it('iPhone en anglais : choisit « Back Camera »', () => {
    expect(pickMainCamera(cams(iphoneEn))?.label).toBe('Back Camera');
    expect(pickMainCamera(shuffle(cams(iphoneEn)))?.label).toBe('Back Camera');
  });

  it('renvoie l’objet d’origine (avec son deviceId)', () => {
    const list = cams(iphoneEn);
    expect(pickMainCamera(list)).toBe(list[5]);
  });

  it('écarte chaque caméra secondaire prise seule', () => {
    for (const label of [...iphoneFr, ...iphoneEn]) {
      if (label === 'Caméra arrière' || label === 'Back Camera') continue;
      expect(pickMainCamera(cams([label]))).toBeNull();
    }
  });

  it('Android : choisit la caméra arrière d’indice le plus petit', () => {
    const list = cams(['camera2 1, facing front', 'camera2 2, facing back', 'camera2 0, facing back', 'camera2 3, facing back']);
    expect(pickMainCamera(list)?.label).toBe('camera2 0, facing back');
    expect(pickMainCamera(shuffle(list))?.label).toBe('camera2 0, facing back');
  });

  it('libellés vides (autorisation pas encore donnée) : null', () => {
    expect(pickMainCamera(cams(['', '', '']))).toBeNull();
    expect(pickMainCamera([])).toBeNull();
  });

  it('seulement une caméra avant : null', () => {
    expect(pickMainCamera(cams(['Caméra avant']))).toBeNull();
    expect(pickMainCamera(cams(['Front Camera']))).toBeNull();
    expect(pickMainCamera(cams(['camera2 1, facing front']))).toBeNull();
  });
});

describe('champ de vision', () => {
  const rad = (d: number) => (d * Math.PI) / 180;
  const deg = (r: number) => (r * 180) / Math.PI;

  it('paysage : le champ horizontal est celui du grand côté', () => {
    expect(horizontalFov(69, 1280, 720)).toBe(69);
    expect(longSideFov(69, 1280, 720)).toBe(69);
    expect(horizontalFov(60, 1000, 1000)).toBe(60);
  });

  it('portrait 9:16 : le champ horizontal est réduit au petit côté', () => {
    const expected = deg(2 * Math.atan(Math.tan(rad(34.5)) * (9 / 16)));
    expect(horizontalFov(69, 720, 1280)).toBeCloseTo(expected, 10);
    expect(horizontalFov(69, 720, 1280)).toBeCloseTo(42.27, 2);
    expect(horizontalFov(DEFAULT_LONG_FOV, 720, 1280)).toBeLessThan(DEFAULT_LONG_FOV);
  });

  it('longSideFov est l’inverse de horizontalFov', () => {
    for (const fov of [50, 60, 69, 80, 100]) {
      expect(longSideFov(horizontalFov(fov, 720, 1280), 720, 1280)).toBeCloseTo(fov, 10);
      expect(horizontalFov(longSideFov(fov / 2, 1080, 1920), 1080, 1920)).toBeCloseTo(fov / 2, 10);
    }
  });
});
