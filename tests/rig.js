// A made-up two-legged box figure with a clumsy walk (toes hang down, feet turn out), as GLB bytes. No real character needed.
import * as THREE from 'three';

const PLAIN = [ // name, parent, position in the parent, box [ w, h, d ], box centre
  [ 'Hips', - 1, [ 0, 0.9, 0 ], [ 0.36, 0.6, 0.22 ], [ 0, 0.3, 0 ] ],
  ...[ [ 'Left', 0.11 ], [ 'Right', - 0.11 ] ].flatMap( ( [ s, x ], k ) => [
    [ s + 'UpLeg', 0, [ x, 0, 0 ], [ 0.13, 0.42, 0.13 ], [ 0, - 0.21, 0 ] ], [ s + 'Leg', 1 + k * 4, [ 0, - 0.42, 0 ], [ 0.1, 0.4, 0.1 ], [ 0, - 0.2, 0 ] ],
    [ s + 'Foot', 2 + k * 4, [ 0, - 0.4, 0 ], [ 0.1, 0.08, 0.2 ], [ 0, - 0.04, 0.04 ] ], [ s + 'ToeBase', 3 + k * 4, [ 0, - 0.04, 0.14 ], [ 0.1, 0.05, 0.08 ], [ 0, - 0.015, 0.04 ] ] ] ),
];
const HAIR = [ [ 'Head', 0, [ 0, 0.75, 0 ], [ 0.2, 0.22, 0.2 ], [ 0, 0.1, 0 ] ], ...[ 0, 1, 2 ].map( ( i ) => [ `Lock${ i }`, 9 + i, i ? [ 0, - 0.11, - 0.09 ] : [ 0, 0.1, - 0.15 ], [ 0.12, 0.14, 0.05 ], [ 0, - 0.07, 0 ] ] ) ];
/** hair: with a head and a lock of three bones that no motion moves */
const MANE = [ HAIR[ 0 ], [ 'Head', 0, [ 0, 0.75, 0 ], [ 0.12, 0.5, 0.05 ], [ 0, - 0.03, - 0.12 ], [ 8, 24, 3 ] ] ]; // hair that belongs to the head bone: no bones of its own
export function makeRig( hair = false ) {
  const ALL = hair === 'mane' ? [ ...PLAIN, ...MANE ] : hair ? [ ...PLAIN, ...HAIR ] : PLAIN, BONES = hair === 'mane' ? ALL.slice( 0, - 1 ) : ALL;
  const P = [], N = [], J = [], W = [], I = [], world = [];
  ALL.forEach( ( [ , parent, at, size, mid, seg = [ 4, 4, 8 ] ], at0 ) => { const b = Math.min( at0, BONES.length - 1 );
    world[ b ] = at.map( ( v, i ) => v + ( parent < 0 ? 0 : world[ parent ][ i ] ) ); const g = new THREE.BoxGeometry( ...size, ...seg ), base = P.length / 3, p = g.attributes.position, n = g.attributes.normal;
    for ( let i = 0; i < p.count; i ++ ) { P.push( p.getX( i ) + mid[ 0 ] + world[ b ][ 0 ], p.getY( i ) + mid[ 1 ] + world[ b ][ 1 ], p.getZ( i ) + mid[ 2 ] + world[ b ][ 2 ] ); N.push( n.getX( i ), n.getY( i ), n.getZ( i ) ); J.push( b, 0, 0, 0 ); W.push( 1, 0, 0, 0 ); }
    for ( const i of g.index.array ) I.push( base + i );
  } );
  const views = [], accessors = [], chunks = []; let size = 0;
  const add = ( a, type, count, more = {} ) => { views.push( { buffer: 0, byteOffset: size, byteLength: a.byteLength } ); accessors.push( { bufferView: views.length - 1, componentType: { Float32Array: 5126, Uint16Array: 5123, Uint8Array: 5121 }[ a.constructor.name ], count, type, ...more } ); chunks.push( [ size, a ] ); size += a.byteLength + ( 4 - a.byteLength % 4 ) % 4; return accessors.length - 1; };
  const lim = ( k ) => [ 0, 1, 2 ].map( ( c ) => { let v = k * 1e9; for ( let i = c; i < P.length; i += 3 ) v = k > 0 ? Math.min( v, P[ i ] ) : Math.max( v, P[ i ] ); return Math.fround( v ); } ), count = P.length / 3;
  const prim = { attributes: { POSITION: add( new Float32Array( P ), 'VEC3', count, { min: lim( 1 ), max: lim( - 1 ) } ), NORMAL: add( new Float32Array( N ), 'VEC3', count ), JOINTS_0: add( new Uint8Array( J ), 'VEC4', count ), WEIGHTS_0: add( new Float32Array( W ), 'VEC4', count ) }, indices: add( new Uint16Array( I ), 'SCALAR', I.length ), material: 0 };
  const inverse = add( new Float32Array( world.flatMap( ( w ) => [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, - w[ 0 ], - w[ 1 ], - w[ 2 ], 1 ] ) ), 'MAT4', BONES.length );
  const walk = ( name, D, lift ) => { // both clips: 13 keys, one loop
    const T = Array.from( { length: 13 }, ( _, i ) => i / 12 * D ), input = add( new Float32Array( T ), 'SCALAR', 13, { min: [ 0 ], max: [ Math.fround( D ) ] } ), samplers = [], channels = [];
    const track = ( node, path, f, type ) => { samplers.push( { input, output: add( new Float32Array( T.flatMap( ( _, i ) => f( i / 12 * 2 * Math.PI ) ) ), type, 13 ), interpolation: 'LINEAR' } ); channels.push( { sampler: samplers.length - 1, target: { node, path } } ); };
    const turn = ( x, y = 0 ) => new THREE.Quaternion().setFromEuler( new THREE.Euler( x, y, 0, 'YXZ' ) ).toArray();
    track( 0, 'translation', ( a ) => [ 0, 0.9 - 0.82 * ( 1 - Math.cos( Math.sin( a ) * 0.45 ) ) + lift * Math.sin( a ) ** 2, 0 ], 'VEC3' );
    [ [ 1, 0, 1 ], [ 5, Math.PI, - 1 ] ].forEach( ( [ b, off, side ] ) => { const s = ( a ) => Math.sin( a + off ), bend = ( a ) => Math.max( 0, Math.cos( a + off ) ) * 0.9;
      track( b, 'rotation', ( a ) => turn( - s( a ) * 0.45 ), 'VEC4' ); track( b + 1, 'rotation', ( a ) => turn( bend( a ) ), 'VEC4' );
      track( b + 2, 'rotation', ( a ) => turn( s( a ) * 0.3 + 0.22, side * 0.45 ), 'VEC4' ); track( b + 3, 'rotation', () => turn( - 0.35 ), 'VEC4' ); } );
    return { name, samplers, channels };
  };
  const json = { asset: { version: '2.0', generator: 'test rig' }, scene: 0, scenes: [ { nodes: [ 0, BONES.length ] } ],
    nodes: [ ...BONES.map( ( [ name, , at ], b ) => { const children = BONES.flatMap( ( x, i ) => x[ 1 ] === b ? [ i ] : [] ); return { name, translation: at, ...( children.length ? { children } : {} ) }; } ), { name: 'Body', mesh: 0, skin: 0 } ],
    meshes: [ { primitives: [ prim ] } ], skins: [ { joints: BONES.map( ( _, i ) => i ), inverseBindMatrices: inverse, skeleton: 0 } ], materials: [ { pbrMetallicRoughness: { baseColorFactor: [ 0.8, 0.6, 0.4, 1 ], metallicFactor: 0 } } ],
    animations: [ walk( 'Walking', 1, 0 ), walk( 'Running', 0.6, 0.25 ) ], accessors, bufferViews: views, buffers: [ { byteLength: size } ] };
  let text = JSON.stringify( json ); while ( new TextEncoder().encode( text ).length % 4 ) text += ' '; const t = new TextEncoder().encode( text ), out = new Uint8Array( 28 + t.length + size ), v = new DataView( out.buffer );
  [ 0x46546C67, 2, out.length, t.length, 0x4E4F534A ].forEach( ( x, i ) => v.setUint32( i * 4, x, true ) ); out.set( t, 20 ); v.setUint32( 20 + t.length, size, true ); v.setUint32( 24 + t.length, 0x004E4942, true );
  for ( const [ at, a ] of chunks ) out.set( new Uint8Array( a.buffer, a.byteOffset, a.byteLength ), 28 + t.length + at );
  return out.buffer;
}
