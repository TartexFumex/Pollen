/* Leaves the dashboard out of detection: only the image above `dashTop` is analyzed. */
import type { DetectSource } from './detector';

/** Lowest row (px) of the image that shows the road. */
export function roadBottom(H: number, dashTop: number): number {
  return dashTop > 0 && dashTop < 1 ? Math.round(H * dashTop) : H;
}

/** Highest allowed dashboard line: the road just below the horizon must stay visible. */
export function minDashTop(horizon: number): number {
  return Math.min(0.9, Math.max(0.4, Math.round((horizon + 0.1) * 100) / 100));
}

/** Crops the video above the dashboard. Pixel coordinates stay those of the full image. */
export class RoadCrop {
  private canvas: HTMLCanvasElement | null = null;

  take(video: HTMLVideoElement, bottom: number): DetectSource {
    const W = video.videoWidth;
    if (bottom >= video.videoHeight) return video;
    this.canvas ??= document.createElement('canvas');
    const c = this.canvas;
    if (c.width !== W || c.height !== bottom) {
      c.width = W;
      c.height = bottom;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return video;
    ctx.drawImage(video, 0, 0, W, bottom, 0, 0, W, bottom);
    return c;
  }
}
