import { pollenSvg, type Mood } from '../lib/pollenSvg';

interface Props {
  mood: Mood;
  className?: string;
}

/** Pollen, the co-pilot bee. The SVG is built from constants (no external data). */
export function Pollen({ mood, className }: Props) {
  return (
    <div
      className={`pollen ${className ?? ''}`}
      data-mood={mood}
      dangerouslySetInnerHTML={{ __html: pollenSvg(mood) }}
    />
  );
}
