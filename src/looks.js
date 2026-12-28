// A look = { label, geometry, build(part) -> Material }.
import { createClayMaterial } from './clay.js';

export const LOOKS = {
  original: { label: '元のまま', geometry: 'source', build: ( p ) => p.source },
  clay: {
    label: '粘土', geometry: 'sculpted',
    build: ( p ) => createClayMaterial( {
      colorTex: p.baked?.color, dataTex: p.baked?.data,
      color: p.baked?.color ? 0xffffff : p.source.color,
      face: p.face, objPerWorld: p.objPerWorld, inflate: 0.004, side: p.source.side,
    } ),
  },
};
