import { IA } from './ia-profile.js';

const depth = .05;
const inset = (IA.depth - depth) / 2;
const positions = IA.positions.map((value, i) => i % 3 === 2 ? value - Math.sign(value) * inset : value);

// Close the small ledge between the imported side and the bevel.
const end = IA.width / 2;
const shoulder = .19;
const outer = depth / 2;
const bevelBase = .0389873 - inset;
positions.push(
  -end, shoulder, outer, end, shoulder, outer, -end, shoulder, bevelBase,
  end, shoulder, outer, end, shoulder, bevelBase, -end, shoulder, bevelBase
);

// Preserve the 998 mm body and 2 mm joint of the one-metre laying module.
export const KERBSTONE5 = {
  ...IA,
  name: 'Kerbstone 5',
  dimensionsMm: [IA.dimensionsMm[0], 50, IA.dimensionsMm[2]],
  depth,
  positions,
  normals: [...IA.normals, 0,1,0, 0,1,0, 0,1,0, 0,1,0, 0,1,0, 0,1,0],
  // Brikers colour table: grey, red, brown and black (no red kerb photo yet).
  colors: ['ia-grey', 'ia-brown', 'ia-black']
};
