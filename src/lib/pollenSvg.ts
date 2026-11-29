/* Pollen, la mascotte abeille : dessin SVG selon l'humeur. */
export type Mood = 'sur' | 'attention' | 'danger' | 'dodo';


  const INK = '#0F0F0F';
  const LABELS: Record<Mood, string> = {
    sur: 'Pollen sourit',
    attention: 'Pollen s’inquiète',
    danger: 'Pollen sort son dard',
    dodo: 'Pollen fait une sieste'
  };

  function stroke(d: string): string {
    return '<path d="' + d + '" stroke="' + INK + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
  }

  // Contour ambre : l'encre #0F0F0F du dessin est invisible sur le fond
  // #0F0F0F de l'appli (antennes, dard), on les cerne donc d'ambre.
  const HALO = '#F5B700';
  function antenna(d: string, tip: number[]): string {
    return '<g class="ant">' +
      '<path d="' + d + '" stroke="' + HALO + '" stroke-width="6" fill="none" stroke-linecap="round"/>' +
      stroke(d) +
      '<circle cx="' + tip[0] + '" cy="' + tip[1] + '" r="4.5" fill="' + INK + '" stroke="' + HALO + '" stroke-width="1.5"/></g>';
  }

  function norm(mood: string): Mood {
    return Object.prototype.hasOwnProperty.call(LABELS, mood) ? (mood as Mood) : 'sur';
  }

  export function pollenSvg(input: string): string {
    const mood = norm(input);
    const dodo = mood === 'dodo';
    const safe = mood === 'sur' || dodo;
    const warn = mood === 'attention';
    const danger = mood === 'danger';

    const stinger = safe ? 'M136 75 L145 78 L136 81 Z'
      : warn ? 'M136 73 L158 78 L136 83 Z'
      : 'M136 70 L178 78 L136 86 Z';
    const antL = danger ? 'M42 44 L34 18' : 'M42 44 Q36 26 26 22';
    const antR = danger ? 'M58 44 L66 18' : 'M58 44 Q64 26 74 22';
    const tipL = danger ? [34, 18] : [26, 22];
    const tipR = danger ? [66, 18] : [74, 22];
    const browL = dodo ? 'M34 61 L46 61'
      : safe ? 'M34 59 Q40 56 46 59'
      : warn ? 'M33 61 L46 56' : 'M33 56 L47 63';
    const browR = dodo ? 'M54 61 L66 61'
      : safe ? 'M54 59 Q60 56 66 59'
      : warn ? 'M54 56 L67 61' : 'M53 63 L67 56';
    const mouth = dodo ? 'M45 85 Q50 88 55 85'
      : safe ? 'M41 82 Q50 93 59 82'
      : warn ? 'M41 87 Q45.5 83 50 87 Q54.5 91 59 87'
      : 'M41 91 Q50 81 59 91';

    let s = '<svg viewBox="0 0 180 140" role="img" aria-label="' + LABELS[mood] + '" xmlns="http://www.w3.org/2000/svg">';

    if (dodo) {
      s += '<g class="zzz" fill="#9A9A9F" font-family="system-ui, -apple-system, sans-serif" font-weight="700">' +
        '<text x="22" y="38" font-size="9">z</text>' +
        '<text x="14" y="27" font-size="12">z</text>' +
        '<text x="4" y="14" font-size="16">Z</text>' +
        '</g>';
    }

    s += '<g class="wing"><ellipse cx="88" cy="38" rx="17" ry="26" transform="rotate(-20 88 38)" fill="#F5F5F0" opacity="0.85"/></g>';
    s += '<g class="wing"><ellipse cx="110" cy="40" rx="15" ry="23" transform="rotate(15 110 40)" fill="#F5F5F0" opacity="0.7"/></g>';

    if (danger) {
      s += '<path d="M70 20 L64 12 M118 16 L126 8 M100 10 L100 2" stroke="#FF453A" stroke-width="3" stroke-linecap="round"/>';
    }

    s += '<path d="' + stinger + '" fill="' + INK + '" stroke="' + HALO + '" stroke-width="2" stroke-linejoin="round"/>';
    s += '<ellipse cx="100" cy="78" rx="40" ry="30" fill="#FFD60A"/>';
    s += '<rect x="88" y="50" width="10" height="56" rx="3" fill="' + INK + '"/>';
    s += '<rect x="108" y="52" width="10" height="52" rx="3" fill="' + INK + '"/>';
    s += '<rect x="126" y="60" width="8" height="36" rx="3" fill="' + INK + '"/>';

    s += antenna(antL, tipL) + antenna(antR, tipR);

    s += '<circle cx="50" cy="72" r="31" fill="#FFE45C"/>';
    s += '<circle cx="50" cy="72" r="31" fill="none" stroke="#F5B700" stroke-width="2"/>';

    if (dodo) {
      s += stroke('M34 71 Q40 75 46 71') + stroke('M54 71 Q60 75 66 71');
    } else {
      s += '<circle cx="40" cy="70" r="6" fill="' + INK + '"/><circle cx="60" cy="70" r="6" fill="' + INK + '"/>' +
        '<circle cx="42" cy="68" r="2" fill="#F5F5F0"/><circle cx="62" cy="68" r="2" fill="#F5F5F0"/>';
    }

    if (safe) {
      s += '<ellipse cx="31" cy="82" rx="5" ry="3" fill="#FF9F0A" opacity="0.6"/>' +
        '<ellipse cx="69" cy="82" rx="5" ry="3" fill="#FF9F0A" opacity="0.6"/>';
    }
    if (warn) {
      s += '<path d="M80 48 Q85 57 80 61 Q75 57 80 48 Z" fill="#7CC4FF"/>';
    }

    s += stroke(browL) + stroke(browR) + stroke(mouth);
    s += '</svg>';
    return s;
  }

export function pollenLabel(mood: string): string {
  return LABELS[norm(mood)];
}
