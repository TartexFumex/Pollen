import { pollenSvg, type Mood } from '../lib/pollenSvg';

interface Props {
  mood: Mood;
  className?: string;
}

/** Pollen, l'abeille copilote. Le SVG est généré à partir de constantes (aucune donnée externe). */
export function Pollen({ mood, className }: Props) {
  return (
    <div
      className={`pollen ${className ?? ''}`}
      data-mood={mood}
      dangerouslySetInnerHTML={{ __html: pollenSvg(mood) }}
    />
  );
}
