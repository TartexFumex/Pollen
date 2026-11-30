/* Opens the main camera (not the ultra-wide or the telephoto). */

export interface CameraInfo {
  deviceId: string;
  label: string;
}

const BACK = /back|rear|arri[eè]re|environment|trasera|r[üu]ck/i;
const NOT_MAIN = /ultra|wide|grand[\s-]?angle|tele|t[ée]l[ée]|macro|depth|profondeur|dual|double|triple|0[.,]5|\b[235]x\b|zoom/i;

/** Picks the main back camera from a list of cameras, or null if we can't tell. */
export function pickMainCamera(list: CameraInfo[]): CameraInfo | null {
  const backs = list.filter((c) => BACK.test(c.label));
  const mains = backs.filter((c) => !NOT_MAIN.test(c.label));
  if (mains.length === 0) return null;
  // Android: "camera2 0, facing back" — the lowest index is the main camera.
  const idx = (c: CameraInfo) => {
    const m = /camera2?\s*(\d+)/i.exec(c.label);
    return m ? Number(m[1]) : 99;
  };
  return [...mains].sort((a, b) => idx(a) - idx(b))[0];
}

const SIZE = { width: { ideal: 1280 }, height: { ideal: 720 } };

export interface OpenedCamera {
  stream: MediaStream;
  label: string;
  /** True if we could verify that this is the main camera. */
  main: boolean;
}

export async function openMainCamera(): Promise<OpenedCamera> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
  let stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, ...SIZE } });
  let track = stream.getVideoTracks()[0];
  let main = false;
  try {
    // Labels are only known once permission has been granted.
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cams = devices.filter((d) => d.kind === 'videoinput').map((d) => ({ deviceId: d.deviceId, label: d.label }));
    const best = pickMainCamera(cams);
    const current = track.getSettings().deviceId;
    if (best && best.deviceId && best.deviceId !== current) {
      track.stop();
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: { exact: best.deviceId }, ...SIZE } });
      track = stream.getVideoTracks()[0];
    }
    main = !!best;
  } catch {
    /* keep the default back camera */
  }
  // Some phones expose the ultra-wide through zoom (0.5×): force zoom to 1.
  try {
    const caps = track.getCapabilities?.() as MediaTrackCapabilities & { zoom?: { min: number; max: number } };
    if (caps?.zoom && caps.zoom.min <= 1 && caps.zoom.max >= 1) {
      await track.applyConstraints({ advanced: [{ zoom: 1 } as MediaTrackConstraintSet] });
    }
  } catch {
    /* zoom not adjustable */
  }
  return { stream, label: track.label, main };
}

/* ---------- Field of view ---------- */

/** Default field of view along the long side of the image, for a 24–28 mm equivalent main camera. */
export const DEFAULT_LONG_FOV = 69;

/**
 * Effective horizontal field of view of a W×H image, from the long-side field of view.
 * In portrait the image is rotated: its width is the sensor's short side.
 */
export function horizontalFov(longFov: number, W: number, H: number): number {
  if (W >= H) return longFov;
  const t = Math.tan((longFov * Math.PI) / 360) * (W / H);
  return (2 * Math.atan(t) * 180) / Math.PI;
}

/** Inverse of horizontalFov: long-side field of view from the measured horizontal one. */
export function longSideFov(hfov: number, W: number, H: number): number {
  if (W >= H) return hfov;
  const t = Math.tan((hfov * Math.PI) / 360) * (H / W);
  return (2 * Math.atan(t) * 180) / Math.PI;
}
