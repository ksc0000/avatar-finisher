// Geometry prep: weld -> soften -> shared normals, plus rest-space attributes.
import * as THREE from 'three';

function floats( attr, n ) {
  const out = new Float32Array( attr.count * n );
  for ( let i = 0; i < attr.count; i ++ ) for ( let k = 0; k < n; k ++ ) out[ i * n + k ] = attr.getComponent( i, k );
  return out;
}

// vertices at the same position share one id, whatever their UV split
export function weldIds( pos ) {
  const n = pos.length / 3, ids = new Uint32Array( n ), map = new Map();
  let lo = Infinity, hi = -Infinity;
  for ( const v of pos ) { if ( v < lo ) lo = v; if ( v > hi ) hi = v; }
  const q = 1 / ( ( hi - lo ) * 8e-5 );
  let count = 0;
  for ( let i = 0; i < n; i ++ ) {
    const k = Math.round( pos[ i * 3 ] * q ) + '_' + Math.round( pos[ i * 3 + 1 ] * q ) + '_' + Math.round( pos[ i * 3 + 2 ] * q );
    let id = map.get( k );
    if ( id === undefined ) { id = count ++; map.set( k, id ); }
    ids[ i ] = id;
  }
  return { ids, count };
}

// area-weighted normals over welded vertices: no split, so no cracks on displacement
export function weldedNormals( pos, index, weld ) {
  const acc = new Float64Array( weld.count * 3 );
  for ( let t = 0; t < index.length; t += 3 ) {
    const a = index[ t ] * 3, b = index[ t + 1 ] * 3, c = index[ t + 2 ] * 3;
    const ux = pos[ b ] - pos[ a ], uy = pos[ b + 1 ] - pos[ a + 1 ], uz = pos[ b + 2 ] - pos[ a + 2 ];
    const vx = pos[ c ] - pos[ a ], vy = pos[ c + 1 ] - pos[ a + 1 ], vz = pos[ c + 2 ] - pos[ a + 2 ];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for ( const i of [ index[ t ], index[ t + 1 ], index[ t + 2 ] ] ) { const w = weld.ids[ i ] * 3; acc[ w ] += nx; acc[ w + 1 ] += ny; acc[ w + 2 ] += nz; }
  }
  const out = new Float32Array( pos.length );
  for ( let i = 0; i < weld.ids.length; i ++ ) {
    const w = weld.ids[ i ] * 3, l = Math.hypot( acc[ w ], acc[ w + 1 ], acc[ w + 2 ] ) || 1;
    out[ i * 3 ] = acc[ w ] / l; out[ i * 3 + 1 ] = acc[ w + 1 ] / l; out[ i * 3 + 2 ] = acc[ w + 2 ] / l;
  }
  return out;
}

// Taubin smoothing on the welded mesh: rounds crisp folds the way fingers do,
// without the shrinking of a plain Laplacian. keep(i) 0..1 protects vertices.
function soften( pos, index, weld, iterations, keep ) {
  const n = weld.count, nb = Array.from( { length: n }, () => new Set() );
  for ( let t = 0; t < index.length; t += 3 ) {
    const a = weld.ids[ index[ t ] ], b = weld.ids[ index[ t + 1 ] ], c = weld.ids[ index[ t + 2 ] ];
    if ( a !== b ) { nb[ a ].add( b ); nb[ b ].add( a ); }
    if ( b !== c ) { nb[ b ].add( c ); nb[ c ].add( b ); }
    if ( a !== c ) { nb[ a ].add( c ); nb[ c ].add( a ); }
  }
  let p = new Float64Array( n * 3 ); const amt = new Float32Array( n ).fill( 1 );
  for ( let i = 0; i < weld.ids.length; i ++ ) {
    const w = weld.ids[ i ]; for ( let k = 0; k < 3; k ++ ) p[ w * 3 + k ] = pos[ i * 3 + k ];
    if ( keep ) amt[ w ] = 1 - keep( i );
  }
  // open edges (AI meshes are full of hairline cracks) stay put, or smoothing would widen them
  const edge = new Map(), ek = ( a, b ) => a < b ? a * n + b : b * n + a;
  for ( let t = 0; t < index.length; t += 3 ) for ( let k = 0; k < 3; k ++ ) { const e = ek( weld.ids[ index[ t + k ] ], weld.ids[ index[ t + ( k + 1 ) % 3 ] ] ); edge.set( e, ( edge.get( e ) || 0 ) + 1 ); }
  for ( const [ e, c ] of edge ) if ( c === 1 ) { amt[ Math.floor( e / n ) ] = 0; amt[ e % n ] = 0; }
  const pass = ( f ) => {
    const o = new Float64Array( p );
    for ( let i = 0; i < n; i ++ ) {
      const s = nb[ i ]; if ( ! s.size ) continue;
      let x = 0, y = 0, z = 0; for ( const j of s ) { x += p[ j * 3 ]; y += p[ j * 3 + 1 ]; z += p[ j * 3 + 2 ]; }
      const m = f * amt[ i ];
      o[ i * 3 ] += m * ( x / s.size - p[ i * 3 ] ); o[ i * 3 + 1 ] += m * ( y / s.size - p[ i * 3 + 1 ] ); o[ i * 3 + 2 ] += m * ( z / s.size - p[ i * 3 + 2 ] );
    }
    p = o;
  };
  for ( let k = 0; k < iterations; k ++ ) { pass( 0.55 ); pass( -0.5 ); }
  const out = new Float32Array( pos.length );
  for ( let i = 0; i < weld.ids.length; i ++ ) for ( let k = 0; k < 3; k ++ ) out[ i * 3 + k ] = p[ weld.ids[ i ] * 3 + k ];
  return out;
}

// one midpoint subdivision (skin weights included): rounder silhouettes, finer displacement
function subdivide( g ) {
  const names = Object.keys( g.attributes ), A = {}, n0 = g.attributes.position.count, idx = g.index.array;
  for ( const k of names ) A[ k ] = { size: g.attributes[ k ].itemSize, src: g.attributes[ k ], data: Array.from( floats( g.attributes[ k ], g.attributes[ k ].itemSize ) ) };
  const mids = new Map(); let n = n0; const out = new Uint32Array( idx.length * 4 );
  const mid = ( a, b ) => {
    const key = a < b ? a * n0 + b : b * n0 + a; let m = mids.get( key ); if ( m !== undefined ) return m;
    m = n ++; mids.set( key, m );
    for ( const k of names ) { if ( k === 'skinIndex' || k === 'skinWeight' ) continue; const { size, data } = A[ k ]; for ( let c = 0; c < size; c ++ ) data[ m * size + c ] = ( data[ a * size + c ] + data[ b * size + c ] ) / 2; }
    if ( A.skinIndex ) {
      const I = A.skinIndex.data, W = A.skinWeight.data, w = new Map();
      for ( const v of [ a, b ] ) for ( let c = 0; c < 4; c ++ ) w.set( I[ v * 4 + c ], ( w.get( I[ v * 4 + c ] ) || 0 ) + W[ v * 4 + c ] );
      const top = [ ...w ].sort( ( p, q ) => q[ 1 ] - p[ 1 ] ).slice( 0, 4 ), s = top.reduce( ( t, p ) => t + p[ 1 ], 0 ) || 1;
      for ( let c = 0; c < 4; c ++ ) { I[ m * 4 + c ] = top[ c ]?.[ 0 ] ?? 0; W[ m * 4 + c ] = ( top[ c ]?.[ 1 ] ?? 0 ) / s; }
    }
    return m;
  };
  for ( let t = 0, o = 0; t < idx.length; t += 3 ) { const a = idx[ t ], b = idx[ t + 1 ], c = idx[ t + 2 ], x = mid( a, b ), y = mid( b, c ), z = mid( c, a ); out.set( [ a, x, z, x, b, y, z, y, c, x, y, z ], o ); o += 12; }
  const r = new THREE.BufferGeometry();
  for ( const k of names ) r.setAttribute( k, k === 'skinIndex' ? new THREE.Uint16BufferAttribute( A[ k ].data, 4 ) : new THREE.Float32BufferAttribute( A[ k ].data, A[ k ].size ) );
  r.setIndex( new THREE.BufferAttribute( out, 1 ) ); return r;
}

// how much room each vertex has before it meets another layer (cloth lining, a leg
// under a skirt). Displacement is scaled by this so thin shells never poke through.
function clearance( pos, nor, weld, index, reach = 0.045 ) {
  const n = weld.count, P = new Float32Array( n * 3 ), N = new Float32Array( n * 3 ), grid = new Map();
  for ( let i = 0; i < weld.ids.length; i ++ ) { const w = weld.ids[ i ] * 3; for ( let k = 0; k < 3; k ++ ) { P[ w + k ] = pos[ i * 3 + k ]; N[ w + k ] = nor[ i * 3 + k ]; } }
  const c = ( v ) => Math.floor( v / reach ) + 512, key = ( x, y, z ) => ( x * 1024 + y ) * 1024 + z;
  for ( let i = 0; i < n; i ++ ) { const k = key( c( P[ i * 3 ] ), c( P[ i * 3 + 1 ] ), c( P[ i * 3 + 2 ] ) ); const l = grid.get( k ); l ? l.push( i ) : grid.set( k, [ i ] ); }
  const room = new Float32Array( n ).fill( reach );
  for ( let i = 0; i < n; i ++ ) {
    const px = P[ i * 3 ], py = P[ i * 3 + 1 ], pz = P[ i * 3 + 2 ], nx = N[ i * 3 ], ny = N[ i * 3 + 1 ], nz = N[ i * 3 + 2 ], cx = c( px ), cy = c( py ), cz = c( pz );
    for ( let x = -1; x <= 1; x ++ ) for ( let y = -1; y <= 1; y ++ ) for ( let z = -1; z <= 1; z ++ ) { const l = grid.get( key( cx + x, cy + y, cz + z ) ); if ( ! l ) continue;
      for ( const j of l ) { const dx = P[ j * 3 ] - px, dy = P[ j * 3 + 1 ] - py, dz = P[ j * 3 + 2 ] - pz, al = Math.abs( dx * nx + dy * ny + dz * nz ); if ( al < 0.004 || al >= room[ i ] ) continue;
        if ( dx * dx + dy * dy + dz * dz - al * al < al * al * 0.6 ) room[ i ] = al; } }
  }
  // blur over the surface: a lone tight vertex must not become a pit
  let r = room;
  for ( let it = 0; it < 4; it ++ ) {
    const s = new Float32Array( n ), w = new Float32Array( n );
    for ( let t = 0; t < index.length; t += 3 ) { const a = weld.ids[ index[ t ] ], b = weld.ids[ index[ t + 1 ] ], d = weld.ids[ index[ t + 2 ] ], m = r[ a ] + r[ b ] + r[ d ]; for ( const v of [ a, b, d ] ) { s[ v ] += m; w[ v ] += 3; } }
    r = s.map( ( v, i ) => w[ i ] ? v / w[ i ] : room[ i ] );
  }
  const o = new Float32Array( weld.ids.length ); for ( let i = 0; i < o.length; i ++ ) o[ i ] = Math.min( 1, r[ weld.ids[ i ] ] / reach ); return o;
}

/** rest position of every vertex in normalised world space, as currently posed */
export function restPositions( mesh ) {
  const n = mesh.geometry.attributes.position.count, out = new Float32Array( n * 3 ), v = new THREE.Vector3();
  for ( let i = 0; i < n; i ++ ) { mesh.getVertexPosition( i, v ); v.applyMatrix4( mesh.matrixWorld ); v.toArray( out, i * 3 ); }
  return out;
}

/** returns { geometry, rest, objPerWorld } — a sculpted copy; the source is untouched */
export function sculptGeometry( mesh, { iterations = 3, keep = null } = {} ) {
  let g = mesh.geometry.clone(); if ( ! g.index ) g.setIndex( Array.from( { length: g.attributes.position.count }, ( _, i ) => i ) );
  g.morphAttributes = {}; delete g.attributes.tangent;
  if ( g.index.count < 240000 ) g = subdivide( g );
  const src = g, orig = mesh.geometry;
  const pos = floats( src.attributes.position, 3 );
  const index = Uint32Array.from( g.index.array );
  const weld = weldIds( pos );
  mesh.geometry = g; const rest0 = restPositions( mesh ); mesh.geometry = orig;
  const room = clearance( rest0, weldedNormals( rest0, index, weld ), weld, index );
  const soft = iterations ? soften( pos, index, weld, iterations, ( i ) => Math.max( ( 1 - room[ i ] ) * 0.8, keep ? keep( rest0[ i * 3 ], rest0[ i * 3 + 1 ], rest0[ i * 3 + 2 ] ) : 0 ) ) : pos;
  g.setAttribute( 'position', new THREE.BufferAttribute( soft, 3 ) );
  g.setAttribute( 'normal', new THREE.BufferAttribute( weldedNormals( soft, index, weld ), 3 ) );
  g.setAttribute( 'aRoom', new THREE.BufferAttribute( room, 1 ) );
  const old = mesh.geometry; mesh.geometry = g; const rest = restPositions( mesh ); mesh.geometry = old;
  const restN = weldedNormals( rest, index, weld );
  g.setAttribute( 'aRest', new THREE.BufferAttribute( rest, 3 ) );
  g.setAttribute( 'aRestN', new THREE.BufferAttribute( restN, 3 ) );
  let lo = 0, lw = 0;
  for ( let t = 0; t < index.length; t += 30 ) {
    const a = index[ t ] * 3, b = index[ t + 1 ] * 3;
    lo += Math.hypot( soft[ a ] - soft[ b ], soft[ a + 1 ] - soft[ b + 1 ], soft[ a + 2 ] - soft[ b + 2 ] );
    lw += Math.hypot( rest[ a ] - rest[ b ], rest[ a + 1 ] - rest[ b + 1 ], rest[ a + 2 ] - rest[ b + 2 ] );
  }
  return { geometry: g, objPerWorld: lo / ( lw || 1 ) };
}

/** same prep for set props; restOffset gives each prop its own patch of noise */
export function propGeometry( geo, restOffset = new THREE.Vector3(), restScale = 1 ) {
  const pos = floats( geo.attributes.position, 3 );
  const index = geo.index ? geo.index.array : Uint32Array.from( { length: pos.length / 3 }, ( _, i ) => i );
  const nor = weldedNormals( pos, index, weldIds( pos ) );
  geo.setAttribute( 'normal', new THREE.BufferAttribute( nor, 3 ) );
  const rest = new Float32Array( pos.length );
  for ( let i = 0; i < pos.length; i += 3 ) { rest[ i ] = pos[ i ] * restScale + restOffset.x; rest[ i + 1 ] = pos[ i + 1 ] * restScale + restOffset.y; rest[ i + 2 ] = pos[ i + 2 ] * restScale + restOffset.z; }
  geo.setAttribute( 'aRest', new THREE.BufferAttribute( rest, 3 ) );
  geo.setAttribute( 'aRestN', new THREE.BufferAttribute( nor.slice(), 3 ) );
  geo.setAttribute( 'aRoom', new THREE.BufferAttribute( new Float32Array( pos.length / 3 ).fill( 1 ), 1 ) );
  return geo;
}
