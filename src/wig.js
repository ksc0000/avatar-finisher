// Another hairstyle: the modelled hair of one character is taken off and put on another one, with bones of its own so that it can swing.
// The result is a copy of the opened GLB, without the hair that was there. Opened again, it is a character like any other.
import * as THREE from 'three';
import { split, join } from './glb.js';
import { tone } from './peel.js';
import { findStrands } from './strands.js';
import { facePlate } from './plate.js';

const V = ( ...a ) => new THREE.Vector3( ...a ), clamp = ( x, a = 0, b = 1 ) => Math.min( b, Math.max( a, x ) ), mix = ( a, b, k ) => a + ( b - a ) * k, soft = ( x, a, b ) => { const k = clamp( ( x - a ) / ( b - a ) ); return k * k * ( 3 - 2 * k ); };

/** the head under the hair, from what the peeling left */
export function skull( avatar, bare ) {
  const { cx, span, eyeY, front, tall } = bare, v = V(); let wide = 0, chin = 1e9; const xs = [];
  avatar.parts.forEach( ( p, n ) => { const ix = p.sourceGeometry.index.array, R = p.sourceGeometry.attributes.aRest; bare.keep[ n ].forEach( ( k, t ) => { if ( ! k ) return; v.fromBufferAttribute( R, ix[ t * 3 ] ); if ( v.y > eyeY - span * 0.45 && v.y < eyeY + span * 0.5 && v.z > front - span * 1.3 ) xs.push( Math.abs( v.x - cx ) ); } ); } );
  xs.sort( ( a, b ) => a - b ); wide = clamp( xs[ Math.floor( xs.length * 0.985 ) ] ?? span * 0.62, span * 0.55, span * 0.78 ); const deep = wide * 1.12;
  const s = { c: V( cx, eyeY + wide * 0.22, front - deep * 0.93 ), r: V( wide * 1.03, wide * 1.12, deep ), eyeY, tall, span, wide, unit: Math.min( wide * 2, avatar.height * 0.17 ) };
  // the bare forehead: what sticks out above the hairline goes, and the locks lie outside of the rest
  const NA = 48, NT = 24, far = new Float32Array( NA * NT ), line = eyeY + Math.min( wide * 0.62, tall * 1.25 );
  avatar.parts.forEach( ( p, n ) => { const ix = p.sourceGeometry.index.array, R = p.sourceGeometry.attributes.aRest; bare.keep[ n ].forEach( ( k, t ) => { if ( ! k ) return; v.set( 0, 0, 0 ); for ( let q = 0; q < 3; q ++ ) v.add( V().fromBufferAttribute( R, ix[ t * 3 + q ] ) ); v.divideScalar( 3 ); if ( v.y < eyeY - wide * 0.4 ) return; if ( v.y > line ) { bare.keep[ n ][ t ] = 0; return; }
    const d = v.clone().sub( s.c ).divide( s.r ), l = d.length(), a = Math.floor( ( Math.atan2( d.x, d.z ) / Math.PI / 2 + 0.5 ) * NA ) % NA, j = Math.min( NT - 1, Math.floor( Math.acos( clamp( d.y / l, - 1, 1 ) ) / Math.PI * NT ) ), c = j * NA + a; far[ c ] = Math.max( far[ c ], l ); } ); } );
  for ( let pass = 0; pass < 3; pass ++ ) { const old = far.slice(); for ( let j = 0; j < NT; j ++ ) for ( let i = 0; i < NA; i ++ ) { let m = old[ j * NA + i ]; for ( const [ x, y ] of [ [ 1, 0 ], [ - 1, 0 ], [ 0, 1 ], [ 0, - 1 ] ] ) m = Math.max( m, old[ clamp( j + y, 0, NT - 1 ) * NA + ( i + x + NA ) % NA ] - 0.015 ); far[ j * NA + i ] = m; } }
  { const M = [ cx - span * 0.24, cx + span * 0.24 ]; avatar.parts.forEach( ( p, n ) => { const ix = p.sourceGeometry.index.array, R = p.sourceGeometry.attributes.aRest; bare.keep[ n ].forEach( ( k, t ) => { if ( k && bare.pale[ n ][ t ] < - 0.05 ) { v.fromBufferAttribute( R, ix[ t * 3 ] ); if ( v.x > M[ 0 ] && v.x < M[ 1 ] && v.y > eyeY + tall * 0.1 && v.z > front - span * 0.6 ) bare.keep[ n ][ t ] = 0; } } ); } ); }
  { const A = 72, T = 36, raw = new Float32Array( A * T ); avatar.parts.forEach( ( p, n ) => { const ix = p.sourceGeometry.index.array, R = p.sourceGeometry.attributes.aRest, low = s.c.y - s.r.y * 1.6; bare.keep[ n ].forEach( ( k, t ) => { if ( ! k ) return; v.fromBufferAttribute( R, ix[ t * 3 ] ); if ( v.y < low || Math.hypot( v.x - s.c.x, v.z - s.c.z ) > wide * 1.6 ) return; const d = v.clone().sub( s.c ).divide( s.r ), l = d.length(), q = Math.min( T - 1, Math.floor( Math.acos( clamp( d.y / l, - 1, 1 ) ) / Math.PI * T ) ) * A + Math.floor( ( Math.atan2( d.x, d.z ) / Math.PI / 2 + 0.5 ) * A ) % A; raw[ q ] = Math.max( raw[ q ], l ); } ); } );
    let m = new Float32Array( A * T ); for ( let j = 0; j < T; j ++ ) for ( let i = 0; i < A; i ++ ) { let q = 9; for ( let y = - 1; y < 2; y ++ ) for ( let x = - 1; x < 2; x ++ ) { const f = raw[ clamp( j + y, 0, T - 1 ) * A + ( i + x + A ) % A ]; if ( f > 0.45 ) q = Math.min( q, f ); } m[ j * A + i ] = q < 9 ? q : 0; }
    const known = m.map( ( f ) => f > 0 ? 1 : 0 ); m = m.map( ( f ) => f || 0.95 ); for ( let pass = 0; pass < 60; pass ++ ) { const old = m.slice(); for ( let j = 0; j < T; j ++ ) for ( let i = 0; i < A; i ++ ) if ( ! known[ j * A + i ] ) m[ j * A + i ] = ( old[ j * A + ( i + 1 ) % A ] + old[ j * A + ( i + A - 1 ) % A ] + old[ Math.max( 0, j - 1 ) * A + i ] + old[ Math.min( T - 1, j + 1 ) * A + i ] ) / 4; }
    s.lining = { A, T, at: ( i, j ) => Math.min( 1.12, m[ clamp( j, 0, T - 1 ) * A + ( i + A ) % A ] ) - 0.02 }; }
  s.out = ( ang, tip ) => far[ Math.min( NT - 1, Math.floor( tip / Math.PI * NT ) ) * NA + ( Math.floor( ( ang / Math.PI / 2 + 0.5 ) * NA ) + NA * 2 ) % NA ]; return s;
}
// how far the body reaches around the neck: hair hangs outside of it
function shoulders( avatar, S, bare ) {
  const NY = 40, NA = 32, y0 = 0, y1 = S.c.y, far = new Float32Array( NY * NA ), arm = /arm|hand|finger|thumb/i;
  avatar.parts.forEach( ( p, n ) => { const g = p.sourceGeometry, R = g.attributes.aRest, I = g.attributes.skinIndex, W = g.attributes.skinWeight, B = p.mesh.skeleton.bones, ix = g.index.array; bare.keep[ n ].forEach( ( k, t ) => { if ( ! k ) return; const i = ix[ t * 3 ], y = R.getY( i ); if ( y >= y1 ) return; let m = 0, b = 0; for ( let q = 0; q < 4; q ++ ) if ( W.getComponent( i, q ) > m ) { m = W.getComponent( i, q ); b = I.getComponent( i, q ); } if ( /hand|finger|thumb|fore/i.test( B[ b ].name ) ) return; const upper = arm.test( B[ b ].name );
    const x = R.getX( i ) - S.c.x, z = R.getZ( i ) - S.c.z; if ( upper && Math.abs( x ) > S.wide * 1.5 ) return; const a = Math.floor( ( Math.atan2( x, z ) / Math.PI / 2 + 0.5 ) * NA ) % NA, c = Math.min( NY - 1, Math.floor( y / y1 * NY ) ) * NA + a; far[ c ] = Math.max( far[ c ], Math.hypot( x, z ) ); } ); } );
  for ( let i = 0; i < NA; i ++ ) if ( Math.cos( ( ( i + 0.5 ) / NA - 0.5 ) * 2 * Math.PI ) < - 0.2 ) for ( let j = NY - 2; j >= 0; j -- ) far[ j * NA + i ] = Math.max( far[ j * NA + i ], far[ ( j + 1 ) * NA + i ] * 0.985 );
  return ( y, ang ) => { const f = clamp( y / y1 * NY - 0.5, 0, NY - 1 ), j = Math.floor( f ), a = ( ang / Math.PI / 2 + 0.5 ) * NA - 0.5, i = Math.floor( a ); let s = 0; for ( const [ d, w ] of [ [ - 1, 0.25 ], [ 0, 0.5 ], [ 1, 0.25 ] ] ) { const g = ( jj ) => mix( far[ clamp( jj, 0, NY - 1 ) * NA + ( i + d + NA * 2 ) % NA ], far[ clamp( jj, 0, NY - 1 ) * NA + ( i + d + 1 + NA * 2 ) % NA ], a - i ); s += w * mix( g( j ), g( j + 1 ), f - j ); } return s; };
}

function toHex( [ L, a, b ] ) { const l = ( L + 0.3963 * a + 0.2158 * b ) ** 3, m = ( L - 0.1056 * a - 0.0639 * b ) ** 3, s = ( L - 0.0895 * a - 1.2915 * b ) ** 3; return '#' + new THREE.Color( clamp( 4.0767 * l - 3.3077 * m + 0.2310 * s ), clamp( - 1.2685 * l + 2.6098 * m - 0.3413 * s ), clamp( - 0.0042 * l - 0.7034 * m + 1.7076 * s ) ).getHexString(); }
/** what lies under the borrowed hair: skin where the old hair had grown together with the face, and a cap that closes the head. In rest space, all of it on the head */
function underneath( S ) {
  const out = { P: [], N: [], UV: [], I: [] }, { c, r } = S, on = ( ang, tip, k ) => V( c.x + Math.sin( ang ) * Math.sin( tip ) * r.x * k, c.y + Math.cos( tip ) * r.y * k, c.z + Math.cos( ang ) * Math.sin( tip ) * r.z * k ); // ang 0 = front, tip 0 = top
  const sheet = ( NA, NT, at, v ) => { const base = out.P.length / 3; for ( let j = 0; j <= NT; j ++ ) for ( let i = 0; i <= NA; i ++ ) { const p = at( i, j ), n = V( ( p.x - c.x ) / r.x ** 2, ( p.y - c.y ) / r.y ** 2, ( p.z - c.z ) / r.z ** 2 ).normalize(); out.P.push( p.x, p.y, p.z ); out.N.push( n.x, n.y, n.z ); out.UV.push( 0.5, v ); } for ( let j = 0; j < NT; j ++ ) for ( let i = 0; i < NA; i ++ ) { const a = base + j * ( NA + 1 ) + i, b = a + NA + 1; out.I.push( a, b, a + 1, a + 1, b, b + 1 ); } };
  const { A, T, at } = S.lining; sheet( A, 27, ( i, j ) => { const ang = ( i + 0.5 ) / A * 2 * Math.PI - Math.PI; return on( ang, ( j + 0.5 ) / T * Math.PI, at( i, j ) * ( 1 - 0.16 * soft( - Math.cos( ang ), - 0.1, 0.5 ) ) * ( 1 - 0.05 * soft( Math.cos( ang ), 0.3, 0.6 ) ) ); }, 0.875 );
  sheet( 48, 20, ( i, j ) => { const ang = i / 48 * 2 * Math.PI; return on( ang, j / 20 * mix( 2.3, 0.9, soft( Math.cos( ang ), - 0.15, 0.75 ) ), 0.9 ); }, 0.125 ); return out;
}
/** where the old fringe lay on the face there are holes with ragged edges: the edges are trimmed, and a patch carries the shape and the colours around a hole on across it */
function mendFace( renderer, avatar, bare, S ) {
  const { cx, eyeY, tall, marks } = bare, { c, r, wide } = S, eyes = [ marks.slice( 0, 4 ), marks.slice( 4 ) ].map( ( m ) => ( { x: ( m[ 0 ][ 0 ] + m[ 1 ][ 0 ] ) / 2, y: ( m[ 2 ][ 1 ] + m[ 3 ][ 1 ] ) / 2, w: Math.abs( m[ 1 ][ 0 ] - m[ 0 ][ 0 ] ) / 2, h: Math.abs( m[ 2 ][ 1 ] - m[ 3 ][ 1 ] ) / 2 } ) );
  const inEye = ( x, y ) => Math.min( ...eyes.map( ( e ) => Math.hypot( ( x - e.x ) / e.w, ( y - e.y ) / e.h ) ) ); // < 1: inside
  avatar.parts.forEach( ( p, n ) => { // the skin right beside a cut is bent and stained: a narrow strip of it goes, then what hangs on nothing
    const R = p.sourceGeometry.attributes.aRest, ix = p.sourceGeometry.index.array, keep = bare.keep[ n ], area = []; for ( let t = 0; t < keep.length; t ++ ) { const i = ix[ t * 3 ], x = R.getX( i ), y = R.getY( i ); if ( R.getZ( i ) > c.z && Math.abs( x - cx ) < wide * 0.85 && y > eyeY - tall * 0.75 && y < c.y + r.y ) area.push( t ); }
    const id = new Map(), seen = new Map(), pid = ( i ) => { let q = seen.get( i ); if ( q === undefined ) { const s = ( Math.round( ( R.getX( i ) + 4 ) * 2e4 ) * 262144 + Math.round( ( R.getY( i ) + 4 ) * 2e4 ) ) * 8 + Math.round( ( R.getZ( i ) + 4 ) * 2e4 ) / 32768; q = id.get( s ); if ( q === undefined ) id.set( s, q = id.size ); seen.set( i, q ); } return q; };
    const T = area.map( ( t ) => [ 0, 1, 2 ].map( ( k ) => pid( ix[ t * 3 + k ] ) ) ), edge = new Uint8Array( id.size ); area.forEach( ( t, a ) => { if ( ! keep[ t ] ) for ( const q of T[ a ] ) edge[ q ] = 1; } );
    area.forEach( ( t, a ) => { const i = ix[ t * 3 ]; if ( keep[ t ] && bare.pale[ n ][ t ] > - 0.12 && T[ a ].some( ( q ) => edge[ q ] ) && inEye( R.getX( i ), R.getY( i ) ) > 1.25 ) keep[ t ] = 0; } );
    const up = Int32Array.from( { length: id.size }, ( _, i ) => i ), root = ( i ) => { while ( up[ i ] !== i ) i = up[ i ] = up[ up[ i ] ]; return i; }, size = new Int32Array( id.size ), low = new Float32Array( id.size ).fill( 9 ); area.forEach( ( t, a ) => { if ( keep[ t ] ) for ( const k of [ 1, 2 ] ) up[ root( T[ a ][ k ] ) ] = root( T[ a ][ 0 ] ); } );
    area.forEach( ( t, a ) => { if ( keep[ t ] ) { const q = root( T[ a ][ 0 ] ), i = ix[ t * 3 ], A = V().fromBufferAttribute( R, i ), B = V().fromBufferAttribute( R, ix[ t * 3 + 1 ] ).sub( A ), C = V().fromBufferAttribute( R, ix[ t * 3 + 2 ] ).sub( A ); size[ q ] += B.cross( C ).length() * 5e6 / wide / wide; low[ q ] = Math.min( low[ q ], R.getY( i ) < eyeY - tall * 0.65 ? 0 : inEye( R.getX( i ), R.getY( i ) ) ); } } ); // size: area, in millionths of the head's
    area.forEach( ( t, a ) => { if ( keep[ t ] ) { const q = root( T[ a ][ 0 ] ); if ( size[ q ] < 9000 && low[ q ] > 0.9 ) keep[ t ] = 0; } } );
  } );
  const made = [], list = avatar.parts.map( ( p, n ) => { const g = new THREE.BufferGeometry(), ix = p.sourceGeometry.index.array, L = []; for ( const k of [ 'aRest', 'uv', 'position' ] ) g.setAttribute( k, p.sourceGeometry.attributes[ k ] ); bare.keep[ n ].forEach( ( k, t ) => { if ( k ) L.push( ix[ t * 3 ], ix[ t * 3 + 1 ], ix[ t * 3 + 2 ] ); } ); g.setIndex( L ); made.push( g ); return { geometry: g, map: p.map }; } ).filter( ( q ) => q.map );
  const box = [ c.x - r.x, eyeY - wide * 0.95, r.x * 2, c.y + r.y - eyeY + wide * 0.95 ], { W, H, data } = facePlate( renderer, list, box, 224 ), n = W * H; made.forEach( ( g ) => g.dispose() );
  const X = ( i ) => box[ 0 ] + ( i + 0.5 ) / W * box[ 2 ], Y = ( j ) => box[ 1 ] + ( j + 0.5 ) / H * box[ 3 ], round = new Float32Array( n ), there = new Uint8Array( n ), solid = new Uint8Array( n ), inside = new Uint8Array( n );
  for ( let j = 0; j < H; j ++ ) for ( let i = 0; i < W; i ++ ) { const q = j * W + i, s = 1 - ( ( X( i ) - c.x ) / r.x ) ** 2 - ( ( Y( j ) - c.y ) / r.y ) ** 2; inside[ q ] = s > 0.1 ? 1 : 0; round[ q ] = c.z + r.z * Math.sqrt( Math.max( 0.1, s ) ) * 0.97; there[ q ] = data[ q * 4 + 3 ] > c.z ? 1 : 0; }
  for ( let j = 1; j < H - 1; j ++ ) for ( let i = 1; i < W - 1; i ++ ) { const q = j * W + i; solid[ q ] = there[ q ] && there[ q - 1 ] && there[ q + 1 ] && there[ q - W ] && there[ q + W ] ? 1 : 0; }
  const skinLike = ( q ) => { const k = tone( data[ q * 4 ] * 255, data[ q * 4 + 1 ] * 255, data[ q * 4 + 2 ] * 255 ); return Math.abs( k[ 0 ] - bare.skin[ 0 ] ) < 0.13 && Math.hypot( k[ 1 ] - bare.skin[ 1 ], k[ 2 ] - bare.skin[ 2 ] ) < 0.05; };
  const skins = new Uint8Array( n ); for ( let q = 0; q < n; q ++ ) skins[ q ] = solid[ q ] && skinLike( q ) ? 1 : 0;
  const deep = fill( W, H, solid, ( q ) => data[ q * 4 + 3 ] - round[ q ] ), skin = [ 0, 1, 2 ].map( ( k ) => fill( W, H, skins, ( q ) => data[ q * 4 + k ] ) ), all = [ 0, 1, 2 ].map( ( k ) => fill( W, H, solid, ( q ) => data[ q * 4 + k ] ) );
  const z = Float32Array.from( round, ( v, q ) => ( solid[ q ] ? data[ q * 4 + 3 ] : v + deep[ q ] ) ), canvas = new OffscreenCanvas( W, H ), x = canvas.getContext( '2d' ), im = x.createImageData( W, H );
  for ( let j = 0; j < H; j ++ ) for ( let i = 0; i < W; i ++ ) { const q = j * W + i, o = ( ( H - 1 - j ) * W + i ) * 4, e = 1 - soft( inEye( X( i ), Y( j ) ), 0.95, 1.05 ); for ( let k = 0; k < 3; k ++ ) im.data[ o + k ] = 255 * ( solid[ q ] ? data[ q * 4 + k ] : mix( skin[ k ][ q ], all[ k ][ q ], e ) ); im.data[ o + 3 ] = 255; } x.putImageData( im, 0, 0 );
  const need = new Uint8Array( n ); for ( let j = 3; j < H - 3; j ++ ) for ( let i = 3; i < W - 3; i ++ ) if ( ! solid[ j * W + i ] && inside[ j * W + i ] ) for ( let b = - 2; b < 3; b ++ ) for ( let a = - 2; a < 3; a ++ ) need[ ( j + b ) * W + i + a ] = 1;
  const out = { P: [], N: [], UV: [], I: [], picture: canvas }, id = new Int32Array( n ).fill( - 1 ), dx = box[ 2 ] / W, dy = box[ 3 ] / H, v = V(), put = ( q ) => { if ( id[ q ] < 0 ) { const i = q % W, j = q / W | 0; id[ q ] = out.P.length / 3; out.P.push( X( i ), Y( j ), z[ q ] - ( there[ q ] ? wide * 0.012 : 0 ) ); v.set( ( z[ q - 2 ] - z[ q + 2 ] ) / dx / 4, ( z[ q - 2 * W ] - z[ q + 2 * W ] ) / dy / 4, 1 ).normalize(); out.N.push( v.x, v.y, v.z ); out.UV.push( ( i + 0.5 ) / W, 1 - ( j + 0.5 ) / H ); } return id[ q ]; };
  for ( let j = 2; j < H - 3; j ++ ) for ( let i = 2; i < W - 3; i ++ ) { const q = j * W + i, f = [ q, q + 1, q + W, q + W + 1 ]; if ( f.every( ( g ) => need[ g ] && inside[ g ] ) ) { const [ a, b, d, e ] = f.map( put ); out.I.push( a, b, d, d, b, e ); } }
  return out.I.length ? out : null;
}
/** carries values smoothly across the places that are not known: from coarse to fine */
function fill( W, H, known, value ) {
  const a = Float32Array.from( known, ( k, q ) => k ? value( q ) : 0 ), levels = [ { W, H, a, w: Float32Array.from( known ) } ];
  while ( levels.at( - 1 ).W > 2 && levels.at( - 1 ).H > 2 ) { const L = levels.at( - 1 ), w2 = Math.ceil( L.W / 2 ), h2 = Math.ceil( L.H / 2 ), b = new Float32Array( w2 * h2 ), w = new Float32Array( w2 * h2 ); for ( let j = 0; j < L.H; j ++ ) for ( let i = 0; i < L.W; i ++ ) { const q = j * L.W + i, o = ( j >> 1 ) * w2 + ( i >> 1 ); b[ o ] += L.a[ q ] * L.w[ q ]; w[ o ] += L.w[ q ]; } for ( let q = 0; q < b.length; q ++ ) if ( w[ q ] ) { b[ q ] /= w[ q ]; w[ q ] = Math.min( 1, w[ q ] ); } levels.push( { W: w2, H: h2, a: b, w } ); }
  for ( let l = levels.length - 2; l >= 0; l -- ) { const L = levels[ l ], U = levels[ l + 1 ]; for ( let q = 0; q < L.a.length; q ++ ) if ( ! L.w[ q ] ) L.a[ q ] = U.a[ ( ( q / L.W | 0 ) >> 1 ) * U.W + ( q % L.W >> 1 ) ];
    for ( let pass = 0; pass < 24; pass ++ ) for ( let j = 0; j < L.H; j ++ ) for ( let i = 0; i < L.W; i ++ ) { const q = j * L.W + i; if ( L.w[ q ] ) continue; L.a[ q ] = ( L.a[ i ? q - 1 : q ] + L.a[ i < L.W - 1 ? q + 1 : q ] + L.a[ j ? q - L.W : q ] + L.a[ j < L.H - 1 ? q + L.W : q ] ) / 4; } }
  return levels[ 0 ].a;
}
const png = async ( c ) => new Uint8Array( await ( await c.convertToBlob( { type: 'image/png' } ) ).arrayBuffer() );

/** the modelled hair of a character that stands as opened, with its hats, ribbons and ears. bare: its peel(). Needs neither of them afterwards */
export function takeHair( donor, bare ) {
  const lots = []; let low = 1e9, all = 0; const { eyeY, span } = bare;
  for ( let n = 0; n < donor.parts.length; n ++ ) {
    const p = donor.parts[ n ], g = p.sourceGeometry, ix = g.index.array, R = g.attributes.aRest, NN = g.attributes.normal, uv = g.attributes.uv, T = bare.keep[ n ].length; if ( ! p.map ) continue;
    const lash = ( t ) => { const i = ix[ t * 3 ], x = R.getX( i ), y = R.getY( i ); return ! bare.like[ n ][ t ] && bare.pale[ n ][ t ] < - 0.3 && [ 0, 4 ].some( ( e ) => { const m = bare.marks.slice( e, e + 4 ), w = Math.abs( m[ 1 ][ 0 ] - m[ 0 ][ 0 ] ); return Math.abs( x - ( m[ 0 ][ 0 ] + m[ 1 ][ 0 ] ) / 2 ) < w * 0.95 && Math.abs( y - ( m[ 2 ][ 1 ] + m[ 3 ][ 1 ] ) / 2 ) < w * 0.6; } ); };
    const gone = Uint8Array.from( bare.keep[ n ], ( k, t ) => ! k && ! lash( t ) && ( bare.like[ n ][ t ] || R.getY( ix[ t * 3 ] ) > eyeY - span * 0.4 ) ? 1 : 0 ); // far below the face only what has the colour of the hair: the rest is collar
    const id = new Map(), pid = new Int32Array( R.count ); for ( let i = 0; i < R.count; i ++ ) { const s = `${ Math.round( R.getX( i ) * 1e4 ) },${ Math.round( R.getY( i ) * 1e4 ) },${ Math.round( R.getZ( i ) * 1e4 ) }`; let q = id.get( s ); if ( q === undefined ) id.set( s, q = id.size ); pid[ i ] = q; }
    const up = Int32Array.from( { length: id.size }, ( _, i ) => i ), root = ( i ) => { while ( up[ i ] !== i ) i = up[ i ] = up[ up[ i ] ]; return i; }, size = new Map(); let sum = 0;
    for ( let t = 0; t < T; t ++ ) if ( gone[ t ] ) { sum ++; for ( const k of [ 1, 2 ] ) up[ root( pid[ ix[ t * 3 + k ] ] ) ] = root( pid[ ix[ t * 3 ] ] ); }
    for ( let t = 0; t < T; t ++ ) if ( gone[ t ] ) { const a = root( pid[ ix[ t * 3 ] ] ); size.set( a, ( size.get( a ) || 0 ) + 1 ); }
    const back = new Map(), h = { P: [], N: [], UV: [], I: [] }; for ( let t = 0; t < T; t ++ ) if ( gone[ t ] && size.get( root( pid[ ix[ t * 3 ] ] ) ) > sum * 0.004 ) for ( let k = 0; k < 3; k ++ ) { const i = ix[ t * 3 + k ]; let j = back.get( i ); if ( j === undefined ) { back.set( i, j = h.P.length / 3 ); h.P.push( R.getX( i ), R.getY( i ), R.getZ( i ) ); h.N.push( NN.getX( i ), NN.getY( i ), NN.getZ( i ) ); h.UV.push( uv.getX( i ), uv.getY( i ) ); low = Math.min( low, R.getY( i ) ); } h.I.push( j ); }
    if ( ! h.I.length ) continue; const im = p.map.image, c = new OffscreenCanvas( Math.min( 2048, im.width ), Math.min( 2048, im.height ) ); c.getContext( '2d', { willReadFrequently: true } ).drawImage( im, 0, 0, c.width, c.height ); h.picture = c; all += h.I.length / 3; lots.push( h );
  }
  if ( all < 300 ) throw new Error( 'NO_HAIR' ); const D = skull( donor, { ...bare, keep: bare.keep.map( ( k ) => k.slice() ) } );
  return { lots, color: bare.hair, hex: toHex( bare.hair ), c: D.c, r: D.r, low, neck: neckOf( D ) };
}
const neckOf = ( S ) => S.c.y - S.r.y * 0.35; // hair is made longer or shorter below here

/** that hair on another head. S: its skull(); long, size: 1 = as it comes, no longer on the body than it was. -> [ { P, N, UV, I, picture } ] in rest space */
function fitHair( taken, S, body, { long = 1, size = 1 } ) {
  const k = [ 'x', 'y', 'z' ].map( ( a ) => S.r[ a ] / taken.r[ a ] ), q = ( k[ 0 ] + k[ 1 ] + k[ 2 ] ) / 3, f = k.map( ( a ) => ( a * 0.5 + q * 0.5 ) * 1.01 * size ), from = [ taken.c.x, taken.c.y, taken.c.z ], to = [ S.c.x, S.c.y, S.c.z ], pivot = neckOf( S );
  const place = ( v, a ) => to[ a ] + ( v - from[ a ] ) * f[ a ], drop = pivot - place( taken.low, 1 ), share = ( taken.neck - taken.low ) / Math.max( 1e-6, taken.neck ), most = drop > 0 ? clamp( share * pivot / drop, 0.3, 1 ) : 1, stretch = most * long;
  const lots = taken.lots.map( ( h ) => { const P = Float32Array.from( h.P, ( v, i ) => place( v, i % 3 ) ); for ( let i = 1; i < P.length; i += 3 ) if ( P[ i ] < pivot ) P[ i ] = pivot - ( pivot - P[ i ] ) * stretch; return { ...h, P }; } );
  return lots;
}

/** crumbs below the head that the old hair leaves behind: small pieces that hung on it and now hang on nothing */
function sweep( avatar, bare ) {
  avatar.parts.forEach( ( p, n ) => { const R = p.sourceGeometry.attributes.aRest, ix = p.sourceGeometry.index.array, keep = bare.keep[ n ], id = new Map(), pid = new Int32Array( R.count ); for ( let i = 0; i < R.count; i ++ ) { const s = `${ Math.round( R.getX( i ) * 2e4 ) },${ Math.round( R.getY( i ) * 2e4 ) },${ Math.round( R.getZ( i ) * 2e4 ) }`; let q = id.get( s ); if ( q === undefined ) id.set( s, q = id.size ); pid[ i ] = q; }
    const up = Int32Array.from( { length: id.size }, ( _, i ) => i ), root = ( i ) => { while ( up[ i ] !== i ) i = up[ i ] = up[ up[ i ] ]; return i; }, cut = new Uint8Array( id.size ), size = new Int32Array( id.size ), torn = new Uint8Array( id.size ); keep.forEach( ( k, t ) => { for ( let q = 0; q < 3; q ++ ) { const v = pid[ ix[ t * 3 + q ] ]; if ( ! k ) cut[ v ] = 1; else if ( q ) up[ root( v ) ] = root( pid[ ix[ t * 3 ] ] ); } } );
    keep.forEach( ( k, t ) => { if ( ! k ) return; const r = root( pid[ ix[ t * 3 ] ] ); size[ r ] = Math.min( 1e9, size[ r ] + 1 ); for ( let q = 0; q < 3; q ++ ) if ( cut[ pid[ ix[ t * 3 + q ] ] ] ) torn[ r ] = 1; if ( R.getY( ix[ t * 3 ] ) > bare.eyeY - bare.span ) size[ r ] = 1e9; } ); // nothing of the face
    keep.forEach( ( k, t ) => { if ( k ) { const r = root( pid[ ix[ t * 3 ] ] ); if ( torn[ r ] && size[ r ] < keep.length * 0.005 ) keep[ t ] = 0; } } ); } );
}

/** a copy of the opened file without its hair and with the hair of another character on. The avatar must stand as opened. how: { hex or null for the colour it has, long, size } -> { bytes, chains } */
export async function wearHair( renderer, avatar, bare, taken, how = {} ) {
  avatar.atRest(); const S = skull( avatar, bare ), { json, bin } = split( avatar.source.buffer ), extra = [], assoc = avatar.source.associations, node = assoc.get( avatar.head )?.nodes; if ( node === undefined ) throw new Error( 'NO_NODE' );
  sweep( avatar, bare ); const lots = fitHair( taken, S, shoulders( avatar, S, bare ), how ), locks = strandsOf( lots, bare, S ), patch = mendFace( renderer, avatar, bare, S );
  for ( const k of [ 'bufferViews', 'accessors', 'images', 'textures', 'samplers', 'materials', 'skins' ] ) json[ k ] ??= [];
  const view = ( array, target ) => { const v = { buffer: 0, byteOffset: 0, byteLength: array.byteLength, ...( target ? { target } : {} ) }; json.bufferViews.push( v ); array.view = v; extra.push( array ); return json.bufferViews.length - 1; };
  const add = ( array, type, count, more = {}, target ) => { json.accessors.push( { bufferView: view( array, target ), componentType: { Float32Array: 5126, Uint32Array: 5125, Uint16Array: 5123 }[ array.constructor.name ], count, type, ...more } ); return json.accessors.length - 1; };
  avatar.parts.forEach( ( p, n ) => { const at = assoc.get( p.mesh ), prim = json.meshes[ at.meshes ].primitives[ at.primitives ?? 0 ]; if ( prim.extensions?.KHR_draco_mesh_compression ) throw new Error( 'PACKED' ); const ix = p.sourceGeometry.index.array, L = []; bare.keep[ n ].forEach( ( k, t ) => { if ( k ) L.push( ix[ t * 3 ], ix[ t * 3 + 1 ], ix[ t * 3 + 2 ] ); } ); prim.indices = add( new Uint32Array( L ), 'SCALAR', L.length, {}, 34963 ); } );
  // the tool's space -> the file's own
  const into = avatar.root.matrixWorld.clone().invert(), v = V(), headAt = into.clone().multiply( avatar.head.matrixWorld ), world = [ headAt, ...locks.bones.map( ( b ) => new THREE.Matrix4().setPosition( b.at.clone().applyMatrix4( into ) ) ) ], ids = [ node ]; json.nodes[ node ].children ??= [];
  locks.bones.forEach( ( b, i ) => { const m = world[ b.parent ].clone().invert().multiply( world[ i + 1 ] ), t = V(), q = new THREE.Quaternion(), s = V(); m.decompose( t, q, s ); json.nodes.push( { name: `Wig_${ String( i ).padStart( 3, '0' ) }`, translation: t.toArray(), rotation: q.toArray(), scale: s.toArray() } ); ids.push( json.nodes.length - 1 ); const up = json.nodes[ ids[ b.parent ] ]; ( up.children ??= [] ).push( json.nodes.length - 1 ); } );
  json.skins.push( { joints: ids, inverseBindMatrices: add( new Float32Array( world.flatMap( ( m ) => m.clone().invert().toArray() ) ), 'MAT4', ids.length ) } ); const sampler = json.samplers.push( { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 } ) - 1;
  const skin = ( c, name ) => { json.textures.push( { source: json.images.push( { bufferView: view( c ), mimeType: 'image/png' } ) - 1, sampler } ); return json.materials.push( { name, doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: json.textures.length - 1 }, metallicFactor: 0, roughnessFactor: 0.6 } } ) - 1; };
  const piece = ( h, J, W, material ) => { const n = h.P.length / 3, P = new Float32Array( h.P ), box = [ [ 1e9, 1e9, 1e9 ], [ - 1e9, - 1e9, - 1e9 ] ]; for ( let i = 0; i < P.length; i += 3 ) { v.fromArray( P, i ).applyMatrix4( into ).toArray( P, i ); for ( let q = 0; q < 3; q ++ ) { box[ 0 ][ q ] = Math.min( box[ 0 ][ q ], P[ i + q ] ); box[ 1 ][ q ] = Math.max( box[ 1 ][ q ], P[ i + q ] ); } }
    return { attributes: { POSITION: add( P, 'VEC3', n, { min: box[ 0 ], max: box[ 1 ] }, 34962 ), NORMAL: add( new Float32Array( h.N ), 'VEC3', n, {}, 34962 ), TEXCOORD_0: add( new Float32Array( h.UV ), 'VEC2', n, {}, 34962 ), JOINTS_0: add( J, 'VEC4', n, {}, 34962 ), WEIGHTS_0: add( W, 'VEC4', n, {}, 34962 ) }, indices: add( new Uint32Array( h.I ), 'SCALAR', h.I.length, {}, 34963 ), material }; };
  const low = underneath( S ), n = low.P.length / 3, two = new OffscreenCanvas( 32, 32 ), x = two.getContext( '2d' ); x.fillStyle = how.hex ?? taken.hex; x.fillRect( 0, 0, 32, 16 ); x.fillStyle = toHex( bare.skin ); x.fillRect( 0, 16, 32, 16 );
  const primitives = [ piece( low, new Uint16Array( n * 4 ), Float32Array.from( { length: n * 4 }, ( _, i ) => i % 4 ? 0 : 1 ), skin( await png( two ), 'Under hair' ) ) ]; if ( patch ) { const m = patch.P.length / 3; primitives.push( piece( patch, new Uint16Array( m * 4 ), Float32Array.from( { length: m * 4 }, ( _, i ) => i % 4 ? 0 : 1 ), skin( await png( patch.picture ), 'Face patch' ) ) ); }
  for ( let i = 0; i < lots.length; i ++ ) { let c = lots[ i ].picture; if ( how.hex ) { const d = new OffscreenCanvas( c.width, c.height ), y = d.getContext( '2d', { willReadFrequently: true } ); y.drawImage( c, 0, 0 ); dye( taken.color, how.hex )( y, d.width, d.height ); c = d; } primitives.push( piece( lots[ i ], locks.J[ i ], locks.W[ i ], skin( await png( c ), 'Borrowed hair' ) ) ); }
  json.meshes.push( { name: 'Wig', primitives } ); json.nodes.push( { name: 'Wig', mesh: json.meshes.length - 1, skin: json.skins.length - 1 } ); json.scenes[ json.scene ?? 0 ].nodes.push( json.nodes.length - 1 );
  return { bytes: join( json, bin, extra ), chains: locks.chains };
}
/** bones for what hangs free. joint 0 is the head, bones[ k ] is joint k + 1 */
function strandsOf( lots, bare, S ) {
  const parts = lots.map( ( h ) => ( { sourceGeometry: { attributes: { aRest: new THREE.BufferAttribute( h.P, 3 ) }, index: { array: h.I } } } ) ), F = findStrands( { parts }, { ...bare, gap: 1, like: null, wide: S.wide, keep: lots.map( ( h ) => new Uint8Array( h.I.length / 3 ) ) } ), bones = [], first = [];
  for ( const c of F.chains ) { first.push( bones.length + 1 ); c.line.forEach( ( at, j ) => bones.push( { parent: j ? bones.length : 0, at } ) ); }
  const J = [], W = []; lots.forEach( ( h, n ) => { const m = h.P.length / 3, j = new Uint16Array( m * 4 ), w = new Float32Array( m * 4 ); for ( let i = 0; i < m; i ++ ) ( F.share( n, i ) ?? [ [ 0, - 1, 1 ] ] ).forEach( ( [ k, b, x ], q ) => { j[ i * 4 + q ] = b < 0 ? 0 : first[ k ] + b; w[ i * 4 + q ] = x; } ); J.push( j ); W.push( w ); } );
  return { bones, J, W, chains: F.chains.length };
}

/** gives the hair another colour, keeping its light and shade; ribbons and other colours stay. hair: its colour, from peel() */
function dye( hair, hex ) {
  const to = new THREE.Color( hex ), Y = ( r, g, b ) => 0.2126 * r + 0.7152 * g + 0.0722 * b, lin = Float32Array.from( { length: 256 }, ( _, i ) => i / 255 > 0.04045 ? ( ( i / 255 + 0.055 ) / 1.055 ) ** 2.4 : i / 255 / 12.92 ), out = ( v ) => 255 * ( v > 0.0031308 ? 1.055 * v ** ( 1 / 2.4 ) - 0.055 : 12.92 * v ), base = Math.max( 0.012, hair[ 0 ] ** 3 );
  return ( x, W, H ) => { const im = x.getImageData( 0, 0, W, H ), d = im.data; for ( let i = 0; i < d.length; i += 4 ) { const c = tone( d[ i ], d[ i + 1 ], d[ i + 2 ] ), k = 1 - soft( Math.hypot( c[ 1 ] - hair[ 1 ], c[ 2 ] - hair[ 2 ] ), 0.075, 0.12 ); if ( k <= 0 ) continue;
    const l = clamp( Y( lin[ d[ i ] ], lin[ d[ i + 1 ] ], lin[ d[ i + 2 ] ] ) / base, 0.15, 2.2 ), g = l ** 0.8, white = clamp( ( g - 1 ) * 0.35 ); [ to.r, to.g, to.b ].forEach( ( v, q ) => { const n = out( Math.min( 1, v * Math.min( g, 1.25 ) * ( 1 - white ) + white ) ); d[ i + q ] += ( n - d[ i + q ] ) * k; } ); } x.putImageData( im, 0, 0 ); };
}
