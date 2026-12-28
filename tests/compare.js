// Opens a saved GLB with nothing but three.js and compares it with what the tool shows.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const chunks = ( b ) => { const v = new DataView( b.buffer ?? b, b.byteOffset ?? 0, b.byteLength ), n = v.getUint32( 12, true ); return { json: JSON.parse( new TextDecoder().decode( new Uint8Array( v.buffer, v.byteOffset + 20, n ) ) ), bin: new Uint8Array( v.buffer, v.byteOffset + 28 + n, v.getUint32( 20 + n, true ) ) }; };
// every accessor, view and channel points at something that exists; the original data is still there, byte for byte
export function structure( original, saved ) {
  const a = chunks( original ), b = chunks( saved ), J = b.json, bad = [], size = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT3: 9, MAT4: 16 };
  const len = a.json.buffers[ 0 ].byteLength; for ( let i = 0; i < len; i ++ ) if ( a.bin[ i ] !== b.bin[ i ] ) { bad.push( 'original bytes changed at ' + i ); break; }
  J.bufferViews.forEach( ( v, i ) => { if ( ( v.byteOffset ?? 0 ) + v.byteLength > J.buffers[ v.buffer ].byteLength ) bad.push( 'view ' + i ); } );
  J.accessors.forEach( ( x, i ) => { if ( x.bufferView === undefined ) return; const v = J.bufferViews[ x.bufferView ], el = size[ x.componentType ] * n[ x.type ]; if ( ( x.byteOffset ?? 0 ) + ( v.byteStride ?? el ) * ( x.count - 1 ) + el > v.byteLength ) bad.push( 'accessor ' + i ); if ( ( ( v.byteOffset ?? 0 ) + ( x.byteOffset ?? 0 ) ) % size[ x.componentType ] ) bad.push( 'alignment ' + i ); } );
  J.animations.forEach( ( an, k ) => { const seen = new Set(); an.channels.forEach( ( c ) => { const s = an.samplers[ c.sampler ], key = c.target.node + c.target.path; if ( ! s || ! J.nodes[ c.target.node ] || seen.has( key ) ) bad.push( `animation ${ k } ${ key }` ); seen.add( key ); if ( s && s.interpolation !== 'CUBICSPLINE' && J.accessors[ s.input ].count !== J.accessors[ s.output ].count ) bad.push( `animation ${ k } key count` ); } ); } );
  for ( const k of [ 'images', 'textures', 'materials', 'skins' ] ) if ( JSON.stringify( a.json[ k ] ) !== JSON.stringify( J[ k ] ) ) bad.push( k + ' changed' );
  return bad;
}
// largest and typical distance between the same skin points, in centimetres on a 190 cm character, at times between the saved keys
export async function compare( avatar, settings, bytes ) {
  const g = await new GLTFLoader().parseAsync( bytes.slice().buffer, '' ), mixer = new THREE.AnimationMixer( g.scene ), meshes = [], out = {}; g.scene.traverse( ( o ) => { if ( o.isMesh ) meshes.push( o ); } );
  const at = ( m, i, geo, v ) => { v.fromBufferAttribute( geo.attributes.position, i ); if ( m.isSkinnedMesh ) m.applyBoneTransform( i, v ); return v.applyMatrix4( m.matrixWorld ); }, v = new THREE.Vector3(), w = new THREE.Vector3(), s = avatar.root.scale.x;
  const solid = Math.max( 0, ...avatar.clips.map( ( c ) => settings[ c.name ]?.on ? settings[ c.name ].solid : 0 ) ), keep = avatar.feet.set, name = avatar.clip?.name;
  for ( const clip of avatar.clips.filter( ( c ) => settings[ c.name ]?.on ) ) {
    mixer.stopAllAction(); mixer.clipAction( g.animations.find( ( a ) => a.name === clip.name ) ).play(); avatar.setClip( clip.name ); avatar.setFeet( { ...settings[ clip.name ], solid } ); const all = [], feet = [];
    for ( let k = 0; k < 23; k ++ ) {
      const t = ( k + 0.37 ) / 23 * clip.duration; avatar.pose( t ); avatar.root.updateMatrixWorld( true ); mixer.setTime( t ); g.scene.updateMatrixWorld( true );
      avatar.parts.forEach( ( p, n ) => { const m = meshes[ n ], N = p.sourceGeometry.attributes.position.count; if ( m.isSkinnedMesh ) { m.skeleton.update(); p.mesh.skeleton.update(); }
        for ( let i = 0; i < N; i += Math.max( 1, Math.floor( N / 1500 ) ) ) { at( p.mesh, i, p.sourceGeometry, v ).sub( avatar.root.position ).divideScalar( s ); v.y += ( avatar.root.position.y - avatar.base.y ) / s; at( m, i, m.geometry, w ); const d = v.distanceTo( w ) * s * 100; all.push( d ); if ( ( v.y * s + avatar.base.y ) < 0.25 ) feet.push( d ); } } );
    }
    const f = ( L ) => { L.sort( ( a, b ) => a - b ); return { middle: L[ L.length >> 1 ] ?? 0, max: L.at( - 1 ) ?? 0 }; }; out[ clip.name ] = { body: f( all ), feet: f( feet ) };
  }
  avatar.setClip( name ); avatar.setFeet( keep ); return out;
}
