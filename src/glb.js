// Writes the foot fix into a copy of the opened GLB. The original bytes (meshes, textures, skeleton) are kept
// as they are; only new animation tracks and, for round feet, new skin weights are added after them.
import * as THREE from 'three';

const FPS = 60, FLOAT = 5126;
const COMPONENT = new Map( [ [ Uint8Array, 5121 ], [ Uint16Array, 5123 ] ] );

export function split( buffer ) {
  const v = new DataView( buffer ); if ( v.byteLength < 20 || v.getUint32( 0, true ) !== 0x46546C67 || v.getUint32( 4, true ) !== 2 ) throw new Error( 'NOT_GLB' );
  let at = 12, json = null, bin = new Uint8Array( 0 );
  while ( at + 8 <= v.byteLength ) { const n = v.getUint32( at, true ), type = v.getUint32( at + 4, true ), d = new Uint8Array( buffer, at + 8, n ); if ( type === 0x4E4F534A ) json = JSON.parse( new TextDecoder().decode( d ) ); else if ( type === 0x004E4942 ) bin = d; at += 8 + n; }
  if ( ! json || json.buffers?.[ 0 ]?.uri ) throw new Error( 'NOT_GLB' );
  return { json, bin: bin.subarray( 0, json.buffers?.[ 0 ]?.byteLength ?? 0 ) };
}
export function join( json, bin, extra ) {
  const pad = ( n ) => ( 4 - n % 4 ) % 4; let size = bin.length + pad( bin.length ); const at = extra.map( ( a ) => { const o = size; size += a.byteLength + pad( a.byteLength ); return o; } );
  extra.forEach( ( a, i ) => { a.view.byteOffset = at[ i ]; } ); json.buffers ??= [ {} ]; json.buffers[ 0 ].byteLength = size;
  const text = new TextEncoder().encode( JSON.stringify( json ) ), tn = text.length + pad( text.length ), out = new Uint8Array( 12 + 8 + tn + 8 + size ), v = new DataView( out.buffer );
  v.setUint32( 0, 0x46546C67, true ); v.setUint32( 4, 2, true ); v.setUint32( 8, out.length, true );
  v.setUint32( 12, tn, true ); v.setUint32( 16, 0x4E4F534A, true ); out.fill( 32, 20, 20 + tn ); out.set( text, 20 );
  const b = 20 + tn; v.setUint32( b, size, true ); v.setUint32( b + 4, 0x004E4942, true ); out.set( bin, b + 8 );
  extra.forEach( ( a, i ) => out.set( new Uint8Array( a.buffer, a.byteOffset, a.byteLength ), b + 8 + at[ i ] ) );
  return out;
}

// the bone that carries the whole body: the hips, as long as both feet hang from it
function carrier( avatar ) {
  const above = ( b, f ) => { for ( let o = f; o; o = o.parent ) if ( o === b ) return true; return false; };
  if ( avatar.hips && avatar.feet.list.every( ( f ) => above( avatar.hips, f.bone ) ) ) return avatar.hips;
  let b = avatar.feet.list[ 0 ].bone; while ( b.parent?.isBone ) b = b.parent; return avatar.feet.list.every( ( f ) => above( b, f.bone ) ) ? b : null;
}

/** settings: clip name -> foot settings. Returns { bytes, fixed, untouched, solid }. Leaves the character in another pose. */
export function bakeGlb( avatar, settings, swing = false ) {
  const { json, bin } = split( avatar.source.buffer ), extra = [], node = ( o ) => avatar.source.associations.get( o )?.nodes, before = avatar.feet.set, clipBefore = avatar.clip?.name;
  const feetOn = ( c ) => avatar.feet.found && !! settings[ c.name ]?.on, locks = swing && avatar.sway.found ? avatar.sway.chains.flatMap( ( c ) => c.joints.map( ( j ) => j.b ) ) : [], fixed = avatar.clips.filter( ( c ) => locks.length || feetOn( c ) ), solid = Math.max( 0, ...fixed.filter( feetOn ).map( ( c ) => settings[ c.name ].solid ) ); // weights belong to the mesh, so all clips share one value
  if ( ! fixed.length ) throw new Error( 'NOTHING_FIXED' );
  json.bufferViews ??= []; json.accessors ??= [];
  const add = ( array, type, count, more = {} ) => {
    const view = { buffer: 0, byteOffset: 0, byteLength: array.byteLength, ...( more.target ? { target: more.target } : {} ) }; json.bufferViews.push( view ); array.view = view; extra.push( array );
    json.accessors.push( { bufferView: json.bufferViews.length - 1, componentType: COMPONENT.get( array.constructor ) ?? FLOAT, count, type, ...( more.min ? { min: more.min, max: more.max } : {} ) } ); return json.accessors.length - 1;
  };
  const still = avatar.sway.busy; avatar.sway.busy = ! locks.length; if ( ! locks.length ) avatar.sway.still(); avatar.sway.forget();
  try {
    const walks = fixed.some( feetOn ), body = walks ? carrier( avatar ) : null, soles = ! walks ? [] : avatar.feet.list.flatMap( ( f ) => [ f.bone, ...( f.toe ? [ f.toe.bone ] : [] ) ] ), moved = [ ...soles, ...locks, ...( walks ? [ body ] : [] ) ], up = new THREE.Vector3(), q = new THREE.Quaternion();
    if ( moved.some( ( b ) => ! b || node( b ) === undefined ) ) throw new Error( 'NO_NODE' );
    for ( const b of moved ) { const n = json.nodes[ node( b ) ]; if ( n.matrix ) { const p = new THREE.Vector3(), s = new THREE.Vector3(); new THREE.Matrix4().fromArray( n.matrix ).decompose( p, q, s ); delete n.matrix; n.translation = p.toArray(); n.rotation = q.toArray(); n.scale = s.toArray(); } } // animated nodes may not use a matrix
    for ( const clip of fixed ) {
      const feet = feetOn( clip ), bones = [ ...( feet ? soles : [] ), ...locks ]; avatar.setClip( clip.name ); avatar.setFeet( feet ? { ...settings[ clip.name ], solid } : {} );
      const D = clip.duration, n = Math.max( 2, Math.ceil( D * FPS ) ), times = new Float32Array( n + 1 ), turn = bones.map( () => new Float32Array( ( n + 1 ) * 4 ) ), move = new Float32Array( ( n + 1 ) * 3 );
      for ( let i = 0; i <= n; i ++ ) {
        times[ i ] = i / n * D; avatar.pose( i < n ? i / n * D : D * ( 1 - 1e-7 ) );
        bones.forEach( ( b, k ) => { q.copy( b.quaternion ).normalize(); const a = turn[ k ], o = i * 4; if ( i && a[ o - 4 ] * q.x + a[ o - 3 ] * q.y + a[ o - 2 ] * q.z + a[ o - 1 ] * q.w < 0 ) q.set( - q.x, - q.y, - q.z, - q.w ); q.toArray( a, o ); } );
        if ( ! feet ) continue; // the height the tool gives the whole character goes into the body bone, in that bone's own space
        avatar.root.updateMatrixWorld( true ); up.set( 0, avatar.root.position.y - avatar.base.y, 0 ); const inv = body.parent.matrixWorld.clone().invert(); inv.setPosition( 0, 0, 0 );
        up.applyMatrix4( inv ).add( body.position ).toArray( move, i * 3 );
      }
      const anim = json.animations[ avatar.source.animations.indexOf( clip ) ], input = add( times, 'SCALAR', n + 1, { min: [ 0 ], max: [ times[ n ] ] } );
      const track = ( b, path, array, type ) => {
        anim.samplers.push( { input, output: add( array, type, n + 1 ), interpolation: 'LINEAR' } ); const sampler = anim.samplers.length - 1, c = anim.channels.find( ( x ) => x.target.node === node( b ) && x.target.path === path );
        if ( c ) c.sampler = sampler; else anim.channels.push( { sampler, target: { node: node( b ), path } } );
      };
      bones.forEach( ( b, k ) => track( b, 'rotation', turn[ k ], 'VEC4' ) ); if ( feet ) track( body, 'translation', move, 'VEC3' );
      // samplers nobody uses any more
      const used = [ ...new Set( anim.channels.map( ( c ) => c.sampler ) ) ].sort( ( a, b ) => a - b ); anim.samplers = used.map( ( i ) => anim.samplers[ i ] ); anim.channels.forEach( ( c ) => { c.sampler = used.indexOf( c.sampler ); } );
    }
    if ( solid ) avatar.setFeet( { on: true, solid } ); // the shared weights, whichever clip came last
    if ( solid ) for ( const { mesh, sourceGeometry: g } of avatar.parts ) {
      const at = avatar.source.associations.get( mesh ); if ( ! mesh.isSkinnedMesh || at?.meshes === undefined ) continue;
      const prim = json.meshes[ at.meshes ].primitives[ at.primitives ?? 0 ], { skinIndex: I, skinWeight: W } = g.attributes, count = json.accessors[ prim.attributes.POSITION ].count, J = new ( I.array instanceof Uint8Array ? Uint8Array : Uint16Array )( count * 4 ), w = new Float32Array( count * 4 );
      for ( let i = 0; i < count; i ++ ) for ( let c = 0; c < 4; c ++ ) { const x = W.getComponent( i, c ); w[ i * 4 + c ] = x; J[ i * 4 + c ] = x > 0 ? I.getComponent( i, c ) : 0; }
      prim.attributes.JOINTS_0 = add( J, 'VEC4', count, { target: 34962 } ); prim.attributes.WEIGHTS_0 = add( w, 'VEC4', count, { target: 34962 } ); delete prim.attributes.JOINTS_1; delete prim.attributes.WEIGHTS_1;
      const packed = prim.extensions?.KHR_draco_mesh_compression?.attributes; if ( packed ) for ( const k of [ 'JOINTS_0', 'WEIGHTS_0', 'JOINTS_1', 'WEIGHTS_1' ] ) delete packed[ k ];
    }
    return { bytes: join( json, bin, extra ), swung: locks.length > 0, fixed: fixed.filter( feetOn ).map( ( c ) => c.name ), untouched: avatar.clips.filter( ( c ) => ! feetOn( c ) ).map( ( c ) => c.name ), solid };
  } finally { avatar.sway.busy = still; if ( clipBefore ) avatar.setClip( clipBefore ); avatar.setFeet( before ); }
}
