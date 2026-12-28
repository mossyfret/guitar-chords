// Song-specific shapes are named like "G (planted)". People only need to see "G".
export const label = (name) => name.replace(/ \(.+\)$/, '');

// chords-db lists strings low E first (index 0). svguitar numbers them from high e (string 1).
const stringNumber = (index) => 6 - index;

// Fret numbers in both libraries count from baseFret / position, so they carry over unchanged.
export function toSvguitar({ frets, fingers, barres = [], baseFret }) {
  const covered = new Set();
  const bars = barres.map((fret) => {
    const at = frets.map((f, i) => (f === fret ? i : -1)).filter((i) => i >= 0);
    // The barring finger is the one used on more than one string at this fret.
    const finger = fingers[at.find((i) => at.some((j) => j !== i && fingers[j] === fingers[i]))];
    const under = at.filter((i) => fingers[i] === finger);
    under.forEach((i) => covered.add(i));
    return {
      fromString: stringNumber(under[0]), toString: stringNumber(under.at(-1)), fret, text: String(finger),
    };
  });
  const dots = frets.flatMap((fret, i) => {
    if (covered.has(i)) return [];
    if (fret === -1) return [[stringNumber(i), 'x']];
    if (fret === 0) return [[stringNumber(i), 0]];
    return [[stringNumber(i), fret, String(fingers[i])]];
  });
  return { fingers: dots, barres: bars, position: baseFret };
}

const STRINGS = ['low', 'A', 'D', 'G', 'B', 'high e'];

export function describe({ frets, fingers, baseFret }) {
  return frets.map((f, i) => {
    if (f === -1) return `${STRINGS[i]} not played`;
    if (f === 0) return `${STRINGS[i]} open`;
    return `${STRINGS[i]} fret ${f + baseFret - 1} finger ${fingers[i]}`;
  }).join(', ');
}

export function drawChord(el, shape, dotColour = '#ffffff') {
  new globalThis.svguitar.SVGuitarChord(el)
    .configure({
      frets: Math.max(4, ...shape.frets),
      color: '#ffffff',
      stringColor: '#b8b8b8',
      fretColor: '#b8b8b8',
      fingerColor: dotColour,
      fingerTextColor: '#000000',
      fingerSize: 0.94,
      fingerTextSize: 40,
      sidePadding: shape.baseFret > 1 ? 0.2 : 0.1, // room for the fret label
      strokeWidth: 3,
      nutWidth: 12,
      emptyStringIndicatorSize: 0.55,
      fretSize: 1.3,
      fretLabelFontSize: 40,
      fontFamily: 'system-ui, sans-serif',
      ...(shape.tuning && { tuning: shape.tuning, tuningsFontSize: 34, tuningsColor: '#ffffff' }),
    })
    .chord(toSvguitar(shape))
    .draw();
  const svg = el.querySelector('svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', describe(shape));
}
