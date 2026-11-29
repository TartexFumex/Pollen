/* Ouverture de la caméra principale (pas l'ultra grand-angle ni le téléobjectif). */

export interface CameraInfo {
  deviceId: string;
  label: string;
}

const BACK = /back|rear|arri[eè]re|environment|trasera|r[üu]ck/i;
const NOT_MAIN = /ultra|wide|grand[\s-]?angle|tele|t[ée]l[ée]|macro|depth|profondeur|dual|double|triple|0[.,]5|\b[235]x\b|zoom/i;

/** Choisit la caméra arrière principale dans une liste de caméras, ou null si on ne sait pas. */
export function pickMainCamera(list: CameraInfo[]): CameraInfo | null {
  const backs = list.filter((c) => BACK.test(c.label));
  const mains = backs.filter((c) => !NOT_MAIN.test(c.label));
  if (mains.length === 0) return null;
  // Android : « camera2 0, facing back » — l'indice le plus petit est la caméra principale.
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
  /** Vrai si on a pu vérifier qu'il s'agit de la caméra principale. */
  main: boolean;
}

export async function openMainCamera(): Promise<OpenedCamera> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
  let stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, ...SIZE } });
  let track = stream.getVideoTracks()[0];
  let main = false;
  try {
    // Les libellés ne sont connus qu'une fois l'autorisation donnée.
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
    /* on garde la caméra arrière par défaut */
  }
  // Certains téléphones exposent le grand-angle via le zoom (0,5×) : on force le zoom 1.
  try {
    const caps = track.getCapabilities?.() as MediaTrackCapabilities & { zoom?: { min: number; max: number } };
    if (caps?.zoom && caps.zoom.min <= 1 && caps.zoom.max >= 1) {
      await track.applyConstraints({ advanced: [{ zoom: 1 } as MediaTrackConstraintSet] });
    }
  } catch {
    /* zoom non réglable */
  }
  return { stream, label: track.label, main };
}

/* ---------- Champ de vision ---------- */

/** Champ par défaut sur le grand côté de l'image, pour une caméra principale de 24 à 28 mm équivalent. */
export const DEFAULT_LONG_FOV = 69;

/**
 * Champ horizontal effectif d'une image W×H, à partir du champ sur le grand côté.
 * En portrait, l'image est tournée : la largeur correspond au petit côté du capteur.
 */
export function horizontalFov(longFov: number, W: number, H: number): number {
  if (W >= H) return longFov;
  const t = Math.tan((longFov * Math.PI) / 360) * (W / H);
  return (2 * Math.atan(t) * 180) / Math.PI;
}

/** Inverse de horizontalFov : champ sur le grand côté à partir du champ horizontal mesuré. */
export function longSideFov(hfov: number, W: number, H: number): number {
  if (W >= H) return hfov;
  const t = Math.tan((hfov * Math.PI) / 360) * (H / W);
  return (2 * Math.atan(t) * 180) / Math.PI;
}
