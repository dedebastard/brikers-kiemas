import { QUADRO6 } from './quadro6-profile.js';

const depth = .080;
const extension = (depth - QUADRO6.depth) / 2;

// Shift the two sides outwards so the original 1.5 mm chamfer, height
// and one-metre laying module stay the same.
export const QUADRO8 = {
  ...QUADRO6,
  name: 'QUADRO 8',
  dimensionsMm: [QUADRO6.dimensionsMm[0], 80, QUADRO6.dimensionsMm[2]],
  depth,
  positions: QUADRO6.positions.map((v, i) => i % 3 === 2 ? v + Math.sign(v) * extension : v),
  colors: [
    'quadro-silver', 'quadro-moon',
    'quadro-signature-black-marble', 'quadro-signature-white-marble',
    'quadro-signature-black-pearl', 'quadro-signature-white-pearl'
  ]
};
