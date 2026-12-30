// A wig made from nothing: tapered locks laid over a skull and hung from it, each with bones of its own, so that it can swing.
// The wig is written into a copy of the opened GLB, without the hair that was there. Opened again, it is a character like any other.
import * as THREE from 'three';
import { split, join } from './glb.js';

const V = ( ...a ) => new THREE.Vector3( ...a ), clamp = ( x, a = 0, b = 1 ) => Math.min( b, Math.max( a, x ) ), mix = ( a, b, k ) => a + ( b - a ) * k, soft = ( x, a, b ) => { const k = clamp( ( x - a ) / ( b - a ) ); return k * k * ( 3 - 2 * k ); };
const dice = ( seed ) => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul( seed ^ seed >>> 15, 1 | seed ); t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t; return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296; };
/** long: how far the back or the tails hang, in head heights; side: the same for the locks in front of the ears; tails: 1 or 2 knots; curl: ends in (-) or out (+); wave: waves all along */
export const STYLES = {
  short: { name: 'ショート', long: 0.16, side: 0.06, curl: 0.35 }, bob: { name: 'ボブ', long: 0.4, side: 0.34, curl: - 0.55 }, long: { name: 'ロング', long: 2.6, side: 1.0, curl: 0.2 },
  wave: { name: 'ウェーブ', long: 2.0, side: 1.1, curl: 0.3, wave: 1 }, twin: { name: 'ツインテール', long: 2.5, side: 0.6, tails: 2, curl: 0.5, wave: 0.35 }, pony: { name: 'ポニーテール', long: 2.3, side: 0.6, tails: 1, curl: 0.3, wave: 0.35 },
};
export const FRINGES = { soft: 'ふんわり', cut: 'ぱっつん', side: '流し' };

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

/** -> { P, N, UV, J, W, I, bones: [ { parent, at } ] } ; joint 0 is the head, bones[ k ] is joint k + 1; everything in rest space */
export function makeWig( S, style, body, seed = 7 ) {
  const rnd = dice( seed ), out = { P: [], N: [], UV: [], J: [], W: [], I: [], bones: [] }, { c, r, eyeY, tall, wide, unit: U } = S, H = wide * 2;
  const on = ( ang, tip, k ) => V( c.x + Math.sin( ang ) * Math.sin( tip ) * r.x * k, c.y + Math.cos( tip ) * r.y * k, c.z + Math.cos( ang ) * Math.sin( tip ) * r.z * k ); // ang 0 = front, tip 0 = top
  const over = ( ang, tip, k ) => on( ang, tip, Math.max( k, S.out( ang, tip ) + k - 1.03 ) ); // on the skull, but outside of the bare face
  const round = ( p ) => V( ( p.x - c.x ) / r.x ** 2, Math.max( 0, p.y - c.y ) / r.y ** 2, ( p.z - c.z ) / r.z ** 2 ).normalize(), jit = ( a ) => ( rnd() - 0.5 ) * 2 * a;
  // path: from root to end. width, thick: at the widest; loose: from which share on it hangs free; blunt: a cut end instead of a point
  function lock( path, width, thick, { loose = 1, joints = 0, hub = null, tilt = 0, root = 0.35, blunt = 0, gloss = 1 } = {} ) {
    const n = path.length, L = [ 0 ]; for ( let i = 1; i < n; i ++ ) L.push( L[ i - 1 ] + path[ i ].distanceTo( path[ i - 1 ] ) ); const full = L[ n - 1 ], free = joints ? loose * full : full * 2, ids = []; if ( ! ( full > 1e-4 ) ) return;
    const point = ( s ) => { let i = 1; while ( i < n - 1 && L[ i ] < s ) i ++; return path[ i - 1 ].clone().lerp( path[ i ], clamp( ( s - L[ i - 1 ] ) / Math.max( 1e-6, L[ i ] - L[ i - 1 ] ) ) ); };
    if ( joints ) for ( let j = 0; j <= joints; j ++ ) { out.bones.push( { parent: j ? out.bones.length : 0, at: point( mix( free, full, j / joints ) ) } ); ids.push( out.bones.length ); } // the last bone only marks the end
    const base = out.P.length / 3, RING = 8, shade = rnd(), shift = jit( 0.025 );
    for ( let i = 0; i < n; i ++ ) {
      const s = L[ i ] / full, t = path[ Math.min( n - 1, i + 1 ) ].clone().sub( path[ Math.max( 0, i - 1 ) ] ).normalize(), up = path[ i ].clone().sub( hub ?? V( c.x, Math.min( path[ i ].y, c.y ), c.z ) ); up.addScaledVector( t, - up.dot( t ) ).normalize(); const side = t.clone().cross( up ).normalize(); if ( tilt ) { side.applyAxisAngle( t, tilt ); up.applyAxisAngle( t, tilt ); }
      const w = width / 2 * mix( root, 1, soft( s, 0, 0.35 ) ) * Math.pow( clamp( 1 - Math.pow( s, blunt ? 14 : 2.6 ) ), blunt ? 0.5 : 0.85 ), h = thick * ( 0.25 + 0.75 * soft( s, 0, 0.35 ) ) * Math.pow( clamp( 1 - s ** 4 ), 0.6 );
      const hang = L[ i ] > free, f = hang ? clamp( ( L[ i ] - free ) / Math.max( 1e-6, full - free ) ) * joints : 0, q = Math.max( 0, Math.min( joints - 1, Math.floor( f ) ) ), blend = f - q, sphere = round( path[ i ] );
      for ( let k = 0; k <= RING; k ++ ) { // a lens: domed outside, nearly flat inside
        const a = k / RING * 2 * Math.PI, x = Math.cos( a ), y = Math.sin( a ), p = path[ i ].clone().addScaledVector( side, x * w ).addScaledVector( up, ( y > 0 ? y : y * 0.35 ) * h ), nn = side.clone().multiplyScalar( x * h ).addScaledVector( up, y * w * ( y > 0 ? 1 : 0.6 ) ).normalize(); if ( w < 1e-6 ) nn.copy( up );
        if ( y > - 0.1 ) nn.lerp( hub ? up : sphere, 0.5 ).normalize(); // the locks take the light together, as one head of hair
        out.P.push( p.x, p.y, p.z ); out.N.push( nn.x, nn.y, nn.z ); const high = clamp( ( path[ i ].y - eyeY ) / ( c.y + r.y - eyeY ) ); out.UV.push( shade + k / RING * 0.3, hub ? 0.45 + 0.47 * s : hang && path[ i ].y < eyeY ? 0.45 + 0.47 * f / joints : clamp( 0.45 * ( 1 - high ) + shift * gloss, 0, 0.45 ) );
        if ( ! hang ) { out.J.push( 0, 0, 0, 0 ); out.W.push( 1, 0, 0, 0 ); } else { const prev = q ? ids[ q - 1 ] : 0, toPrev = blend < 0.5 ? 0.5 - blend : 0, toNext = blend > 0.5 && q < joints - 1 ? blend - 0.5 : 0; out.J.push( ids[ q ], prev, ids[ Math.min( joints - 1, q + 1 ) ], 0 ); out.W.push( 1 - toPrev - toNext, toPrev, toNext, 0 ); }
      }
      if ( i ) for ( let k = 0; k < RING; k ++ ) { const a = base + ( i - 1 ) * ( RING + 1 ) + k, b = a + RING + 1; out.I.push( a, b, a + 1, a + 1, b, b + 1 ); }
    }
  }
  const { long, side, tails = 0, curl, wave = 0, fringe = 'soft' } = style, updo = tails > 0;
  const outside = ( p, gap ) => { // out of the body and out of the head
    const x = p.x - c.x, z = p.z - c.z, d = Math.hypot( x, z ) || 1e-6, way = Math.atan2( x, z ), q = ( p.y - c.y ) / r.y; let need = body ? body( p.y, way ) + gap : 0; if ( Math.abs( q ) < 1 ) need = Math.max( need, Math.sqrt( 1 - q * q ) * 1.05 / Math.hypot( Math.sin( way ) / r.x, Math.cos( way ) / r.z ) + gap ); if ( d < need ) { p.x = c.x + x / d * need; p.z = c.z + z / d * need; } return p;
  };
  const smooth = ( L, from, times ) => { for ( let pass = 0; pass < times; pass ++ ) for ( let i = from; i < L.length - 1; i ++ ) L[ i ] = L[ i ].clone().multiplyScalar( 2 ).add( L[ i - 1 ] ).add( L[ i + 1 ] ).multiplyScalar( 0.25 ); return L; };
  // lies on the skull from the crown to `tip`, then falls by `fall`; to: the angle its end leans to, so that neighbours meet in one point
  function drop( ang, from, tip, k, fall, to = ang ) {
    const L = [], n = 9, m = Math.max( 6, Math.round( fall / H * ( wave ? 15 : 9 ) ) ), turn = jit( 0.5 ); for ( let i = 0; i <= n; i ++ ) { const s = i / n; L.push( over( mix( ang * 0.96 + Math.PI * 0.04 * Math.sign( ang ), ang, s ), mix( from, tip, s ), k * mix( 0.985, 1, soft( s, 0, 0.5 ) ) ) ); }
    const a = L[ n ], out0 = Math.hypot( a.x - c.x, a.z - c.z ), way0 = Math.atan2( a.x - c.x, a.z - c.z ), bend = a.clone().sub( L[ n - 1 ] ); let reach = out0, slope = Math.hypot( bend.x, bend.z ) * Math.sign( ( a.x - c.x ) * bend.x + ( a.z - c.z ) * bend.z ) / Math.max( 1e-6, - bend.y );
    for ( let i = 1; i <= m; i ++ ) { const s = i / m, y = a.y - fall * s; slope *= 0.72; reach += slope * fall / m; const phase = fall * s / H * 7.5 + turn, amp = wave * H * 0.055 * soft( fall * s / H, 0.1, 0.9 );
      const way = way0 + ( to - ang ) * s ** 1.6 + Math.cos( phase ) * amp / out0, tipIn = curl < 0 ? curl * H * 0.26 * s ** 2.5 : curl * H * 0.2 * s ** 3, need = body ? body( y, way ) + H * 0.035 : 0, d = Math.max( reach * mix( 1, 0.9, s ) + tipIn, Math.min( need, out0 * 2.2 ) ) + Math.sin( phase ) * amp; L.push( V( c.x + Math.sin( way ) * d, y, c.z + Math.cos( way ) * d ) ); }
    return smooth( L, n, 2 );
  }
  const share = ( L, from ) => { let a = 0, b = 0; for ( let i = 1; i < L.length; i ++ ) { const d = L[ i ].distanceTo( L[ i - 1 ] ); b += d; if ( i <= from ) a += d; } return a / b; };
  const hang = ( L, w, h, joints, more ) => lock( L, w, h, { loose: share( L, 9 ), joints, ...more } );
  if ( S.lining ) { const { A, T, at } = S.lining, base = out.P.length / 3, last = 27, P = []; // skin where the old hair had grown together with the face
    for ( let j = 0; j <= last; j ++ ) for ( let i = 0; i <= A; i ++ ) { const p = on( ( i + 0.5 ) / A * 2 * Math.PI - Math.PI, ( j + 0.5 ) / T * Math.PI, at( i, j ) ); P.push( p ); const nn = V( ( p.x - c.x ) / r.x ** 2, ( p.y - c.y ) / r.y ** 2, ( p.z - c.z ) / r.z ** 2 ).normalize(); out.P.push( ...p.toArray() ); out.N.push( ...nn.toArray() ); out.UV.push( 0.5, 0.952 ); out.J.push( 0, 0, 0, 0 ); out.W.push( 1, 0, 0, 0 ); }
    for ( let j = 0; j < last; j ++ ) for ( let i = 0; i < A; i ++ ) { const a = base + j * ( A + 1 ) + i, b = a + A + 1; out.I.push( a, b, a + 1, a + 1, b, b + 1 ); } }
  // the cap closes the head: everything but the face
  { const NA = 48, NT = 20, base = out.P.length / 3; for ( let j = 0; j <= NT; j ++ ) for ( let i = 0; i <= NA; i ++ ) { const ang = i / NA * 2 * Math.PI, face = soft( Math.cos( ang ), - 0.15, 0.75 ), most = mix( 2.3, 0.9, face ), tip = j / NT * most, p = on( ang, tip, updo ? 1.025 - 0.025 * soft( tip, 0.7, 1.2 ) : 1 ), nn = round( p ), high = clamp( ( p.y - eyeY ) / ( c.y + r.y - eyeY ) ); out.P.push( ...p.toArray() ); out.N.push( ...nn.toArray() ); out.UV.push( i / NA * 4, 0.45 * ( 1 - high ) ); out.J.push( 0, 0, 0, 0 ); out.W.push( 1, 0, 0, 0 ); }
    for ( let j = 0; j < NT; j ++ ) for ( let i = 0; i < NA; i ++ ) { const a = base + j * ( NA + 1 ) + i, b = a + NA + 1; out.I.push( a, b, a + 1, a + 1, b, b + 1 ); } }
  const joints = long > 1.5 ? 4 : 2, back = 1.12; // radians from the front where the back begins
  if ( ! updo ) { // three layers; locks lean together in twos and threes, and no two are of one width or length
    for ( const [ count, k, extra, w, thick ] of [ [ 11, 1.03, 0.02, 1.7, 0.05 ], [ 10, 1.065, 0.06, 1.55, 0.06 ], [ 7, 1.1, - 0.16, 0.9, 0.045 ] ] ) { const gap = ( 2 * Math.PI - 2 * back ) / count;
      for ( let i = 0; i < count; i ++ ) { const ang = back + gap * ( i + 0.5 + jit( 0.22 ) ), lean = ( i % 3 - 1 ) * - 0.38 * gap + ( Math.PI - ang ) * ( long > 1 ? 0.3 : 0.02 ), L = drop( ang, 0.12 + 0.06 * ( i % 2 ), 1.6, k, H * ( 0.32 + extra + jit( 0.07 ) ) + U * long * ( 1 + jit( 0.09 ) ), ang + lean ); hang( L, gap * r.x * w * ( 1 + jit( 0.22 ) ), H * thick, joints, { tilt: jit( 0.1 ) } ); } }
  } else { // swept from the hairline to the knots
    const knots = tails > 1 ? [ - 1, 1 ].map( ( s ) => ( { s, dir: [ s * 1.95, 1.0 ], away: V( s * 0.85, 0.25, - 0.45 ).normalize() } ) ) : [ { s: 0, dir: [ Math.PI, 0.86 ], away: V( 0, 0.42, - 0.9 ).normalize() } ];
    const unitDir = ( a, t ) => V( Math.sin( a ) * Math.sin( t ), Math.cos( t ), Math.cos( a ) * Math.sin( t ) ), put = ( d, k ) => over( Math.atan2( d.x, d.z ), Math.acos( clamp( d.y, - 1, 1 ) ), k );
    for ( const { s, dir, away } of knots ) { const goal = unitDir( ...dir ), knot = put( goal, 1.05 ), starts = [], nape = ( a ) => mix( 2.2, 1.28, soft( Math.cos( a ), - 0.2, 0.45 ) );
      const N = s ? 13 : 22; for ( let i = 0; i < N; i ++ ) { const u = ( i + 0.5 ) / N, a = s ? s * mix( 1.0, Math.PI + 0.04, u ) : mix( 1.0, 2 * Math.PI - 1.0, u ); starts.push( unitDir( a, nape( a ) ) ); } // along the ears and the neck
      const M = s ? 6 : 9; for ( let i = 0; i < M; i ++ ) { const u = ( i + 0.5 ) / M; starts.push( s ? unitDir( s * mix( 0.35, Math.PI, u ), mix( 0.5, 0.75, u ) * ( 0.25 + 0.75 * Math.abs( u - 0.4 ) ) ) : unitDir( mix( - 1.0, 1.0, u ), 0.72 ) ); } // from the parting, or from the forehead
      starts.forEach( ( from, i ) => { const L = []; for ( let j = 0; j <= 12; j ++ ) { const q = j / 12, d = from.clone().lerp( goal, q ).normalize(); L.push( put( d, 0.95 + 0.085 * soft( q, 0, 0.12 ) + ( i % 2 ) * 0.02 + 0.035 * Math.sin( q * Math.PI ) ) ); } lock( L, H * 0.27, H * 0.05, { root: 0.6, tilt: jit( 0.08 ) } ); } );
      const tie = knot.clone().addScaledVector( away, H * 0.05 ), e1 = away.clone().cross( Math.abs( away.y ) < 0.9 ? V( 0, 1, 0 ) : V( 1, 0, 0 ) ).normalize(), e2 = away.clone().cross( e1 ), base = out.P.length / 3, A = 24, B = 8; // a soft, gathered ring
      for ( let i = 0; i <= A; i ++ ) for ( let j = 0; j <= B; j ++ ) { const a = i / A * 2 * Math.PI, b = j / B * 2 * Math.PI, ray = e1.clone().multiplyScalar( Math.cos( a ) ).addScaledVector( e2, Math.sin( a ) ), nn = ray.clone().multiplyScalar( Math.cos( b ) ).addScaledVector( away, Math.sin( b ) ), tube = H * 0.036 * ( 1 + 0.16 * Math.cos( a * 8 ) ), p = tie.clone().addScaledVector( ray, H * 0.078 ).addScaledVector( nn, tube ); out.P.push( ...p.toArray() ); out.N.push( ...nn.toArray() ); out.UV.push( a / 6.28, 0.985 ); out.J.push( 0, 0, 0, 0 ); out.W.push( 1, 0, 0, 0 ); }
      for ( let i = 0; i < A; i ++ ) for ( let j = 0; j < B; j ++ ) { const a = base + i * ( B + 1 ) + j, b = a + B + 1; out.I.push( a, b, a + 1, a + 1, b, b + 1 ); }
      const strands = 9; for ( let i = 0; i < strands; i ++ ) { const core = i > 6, a = i / 7 * 2 * Math.PI, o = core ? e1.clone().multiplyScalar( ( i - 7.5 ) * H * 0.05 ) : e1.clone().multiplyScalar( Math.cos( a ) ).addScaledVector( e2, Math.sin( a ) ).multiplyScalar( H * 0.105 ), fall = U * long * ( 1 + jit( 0.09 ) - ( core ? 0 : 0.08 ) ), m = Math.max( 26, Math.round( fall / H * 14 ) ), L = [], turn = jit( 0.4 );
        for ( let j = 0; j <= m; j ++ ) { const q = j / m, puff = mix( 0.3, 2.1, soft( q, 0, 0.22 ) ) * ( 1 - 0.62 * q ), ph = q * fall / H * 6 + turn, amp = wave * H * 0.06 * soft( q, 0.1, 0.5 ), arc = H * 0.3 * ( 1 - Math.exp( - q * 7 ) );
          const p = tie.clone().addScaledVector( away, arc ).add( V( s * H * 0.1 * q + s * curl * H * 0.16 * q ** 3 + Math.sin( ph ) * amp, H * 0.12 * Math.sin( Math.min( 1, q * 5 ) * Math.PI ) - fall * q ** 1.2, - H * 0.04 * q + Math.cos( ph ) * amp ) ).addScaledVector( o, puff ); L.push( q > 0.15 ? outside( p, H * 0.05 ) : p ); }
        lock( smooth( L, 1, 4 ), H * 0.31 * ( 1 + jit( 0.15 ) ), H * 0.09, { loose: 0.04, joints: 5, hub: tie.clone().addScaledVector( away, - H * 0.4 ), root: 0.45 } ); } }
  }
  for ( const s of [ - 1, 1 ] ) for ( const [ a, w, f, k ] of updo ? [ [ 0.95, 0.12, side, 1.09 ] ] : [ [ 0.96, 0.17, side, 1.085 ], [ 1.16, 0.22, side * 0.86, 1.06 ] ] ) { const L = drop( s * a, 0.15, 1.42, k, H * 0.3 + U * f * ( 1 + jit( 0.08 ) ), s * ( a + 0.05 ) ); hang( L, H * w, H * 0.05, side > 1.1 ? 3 : 2, { tilt: s * - 0.15 } ); }
  // the fringe: over the forehead, ending above the eyes
  const floor = eyeY + tall * 0.62, bang = ( ang, end, w, k, sway, opt ) => { const L = [], tip = Math.acos( clamp( ( end - c.y ) / ( r.y * k ), - 0.9, 0.95 ) ); for ( let j = 0; j <= 14; j ++ ) { const q = j / 14; L.push( over( ang * mix( 0.5, 1, soft( q, 0, 0.7 ) ) + sway * q ** 2.4, mix( 0.14, tip, q ), k * ( 1 + 0.035 * Math.sin( q * Math.PI ) ) ) ); } lock( L, H * w, H * 0.045, { loose: 0.6, joints: 2, root: 0.35, ...opt } ); };
  if ( fringe === 'cut' ) for ( const [ n, k ] of [ [ 7, 1.06 ], [ 8, 1.09 ] ] ) for ( let i = 0; i < n; i ++ ) { const u = ( i + 0.5 ) / n * 2 - 1; bang( u * 0.95, floor + tall * 0.1 + jit( tall * 0.05 ), 0.2, k, 0, { blunt: 1, root: 0.45 } ); }
  else if ( fringe === 'side' ) for ( const [ n, k ] of [ [ 6, 1.06 ], [ 7, 1.095 ] ] ) for ( let i = 0; i < n; i ++ ) { const u = ( i + 0.5 ) / n * 2 - 1, right = u > - 0.35; bang( u * 0.8, floor + tall * ( 0.35 - Math.abs( u + 0.35 ) * 0.55 ) + jit( tall * 0.08 ), 0.24, k, right ? 0.42 : - 0.3, {} ); }
  else for ( const [ n, k, w ] of [ [ 7, 1.055, 0.3 ], [ 7, 1.09, 0.21 ] ] ) for ( let i = 0; i < n; i ++ ) { const u = ( i + 0.5 ) / n * 2 - 1; bang( u * 0.92 + jit( 0.03 ), floor + ( Math.abs( u ) < 0.2 ? - tall * 0.25 : 0 ) + jit( tall * 0.13 ) - Math.abs( u ) ** 3 * tall * 0.45, w, k, Math.sign( u || 1 ) * 0.09 + jit( 0.05 ), {} ); }
  return out;
}

function skinHex( [ L, a, b ] ) { const l = ( L + 0.3963 * a + 0.2158 * b ) ** 3, m = ( L - 0.1056 * a - 0.0639 * b ) ** 3, s = ( L - 0.0895 * a - 1.2915 * b ) ** 3; return '#' + new THREE.Color( clamp( 4.0767 * l - 3.3077 * m + 0.2310 * s ), clamp( - 1.2685 * l + 2.6098 * m - 0.3413 * s ), clamp( - 0.0042 * l - 0.7034 * m + 1.7076 * s ) ).getHexString(); }
async function paint( hex, tieHex, skinHex ) { // down the lock: darker roots, a ring of light around the head, lighter ends; across it: each lock a little different; the last rows: the hair tie
  const W = 256, H = 512, c = new OffscreenCanvas( W, H ), x = c.getContext( '2d' ), hsl = new THREE.Color( hex ).getHSL( {}, THREE.SRGBColorSpace ), tone = ( dl, ds = 0, dh = 0 ) => '#' + new THREE.Color().setHSL( ( hsl.h + dh + 1 ) % 1, clamp( hsl.s + ds ), clamp( hsl.l + dl ), THREE.SRGBColorSpace ).getHexString(), g = x.createLinearGradient( 0, 0, 0, H );
  for ( const [ at, l ] of [ [ 0, - 0.02 ], [ 0.11, 0 ], [ 0.17, 0.09 ], [ 0.2, 0.1 ], [ 0.23, 0.02 ], [ 0.3, - 0.03 ], [ 0.45, - 0.03 ], [ 0.7, 0 ], [ 0.95, 0.06 ] ] ) g.addColorStop( at, tone( l, l < 0 ? 0.04 : 0, l < 0 ? 0.01 : 0 ) ); x.fillStyle = g; x.fillRect( 0, 0, W, H );
  const rnd = dice( 3 ); for ( let i = 0; i < 170; i ++ ) { const a = rnd() * W, w = 0.8 + rnd() ** 3 * 16; x.strokeStyle = tone( rnd() < 0.55 ? - 0.13 : 0.10, 0.03 ); x.globalAlpha = 0.05 + rnd() * 0.13; x.lineWidth = w; const b = rnd() * H * 0.7 - 40, e = b + H * ( 0.25 + rnd() * 0.6 ), d = ( rnd() - 0.5 ) * 12; for ( const o of [ - W, 0, W ] ) { x.beginPath(); x.moveTo( a + o, b ); x.lineTo( a + o + d, e ); x.stroke(); } }
  x.globalAlpha = 1; x.fillStyle = tieHex; x.fillRect( 0, H * 0.97, W, H ); x.fillStyle = skinHex; x.fillRect( 0, H * 0.94, W, H * 0.025 ); return new Uint8Array( await ( await c.convertToBlob( { type: 'image/png' } ) ).arrayBuffer() );
}

/** a copy of the opened file without its hair and with the wig on. The avatar must stand as opened */
export async function wearWig( avatar, bare, style, hex, tie, seed ) {
  avatar.atRest(); const S = skull( avatar, bare ), wig = makeWig( S, style, shoulders( avatar, S, bare ), seed ), { json, bin } = split( avatar.source.buffer ), extra = [], assoc = avatar.source.associations, node = assoc.get( avatar.head )?.nodes; if ( node === undefined ) throw new Error( 'NO_NODE' );
  json.bufferViews ??= []; json.accessors ??= []; const view = ( array, target ) => { const v = { buffer: 0, byteOffset: 0, byteLength: array.byteLength, ...( target ? { target } : {} ) }; json.bufferViews.push( v ); array.view = v; extra.push( array ); return json.bufferViews.length - 1; };
  const add = ( array, type, count, more = {}, target ) => { json.accessors.push( { bufferView: view( array, target ), componentType: { Float32Array: 5126, Uint32Array: 5125, Uint16Array: 5123 }[ array.constructor.name ], count, type, ...more } ); return json.accessors.length - 1; };
  avatar.parts.forEach( ( p, n ) => { const at = assoc.get( p.mesh ), prim = json.meshes[ at.meshes ].primitives[ at.primitives ?? 0 ]; if ( prim.extensions?.KHR_draco_mesh_compression ) throw new Error( 'PACKED' ); const ix = p.sourceGeometry.index.array, L = []; bare.keep[ n ].forEach( ( k, t ) => { if ( k ) L.push( ix[ t * 3 ], ix[ t * 3 + 1 ], ix[ t * 3 + 2 ] ); } ); prim.indices = add( new Uint32Array( L ), 'SCALAR', L.length, {}, 34963 ); } );
  // the tool's space -> the file's own
  const into = avatar.root.matrixWorld.clone().invert(), k = 1 / avatar.root.scale.x, P = new Float32Array( wig.P ), v = V(), lim = [ [ 1e9, 1e9, 1e9 ], [ - 1e9, - 1e9, - 1e9 ] ]; for ( let i = 0; i < P.length; i += 3 ) { v.fromArray( P, i ).applyMatrix4( into ).toArray( P, i ); for ( let q = 0; q < 3; q ++ ) { lim[ 0 ][ q ] = Math.min( lim[ 0 ][ q ], P[ i + q ] ); lim[ 1 ][ q ] = Math.max( lim[ 1 ][ q ], P[ i + q ] ); } } void k;
  const headAt = into.clone().multiply( avatar.head.matrixWorld ), world = [ headAt, ...wig.bones.map( ( b ) => new THREE.Matrix4().setPosition( b.at.clone().applyMatrix4( into ) ) ) ], ids = [ node ], n = P.length / 3; json.nodes[ node ].children ??= [];
  wig.bones.forEach( ( b, i ) => { const m = world[ b.parent ].clone().invert().multiply( world[ i + 1 ] ), t = V(), q = new THREE.Quaternion(), s = V(); m.decompose( t, q, s ); json.nodes.push( { name: `Wig_${ String( i ).padStart( 3, '0' ) }`, translation: t.toArray(), rotation: q.toArray(), scale: s.toArray() } ); ids.push( json.nodes.length - 1 ); const up = json.nodes[ ids[ b.parent ] ]; ( up.children ??= [] ).push( json.nodes.length - 1 ); } );
  json.images ??= []; json.textures ??= []; json.samplers ??= []; json.materials ??= []; json.skins ??= [];
  json.images.push( { bufferView: view( await paint( hex, tie, skinHex( bare.skin ) ) ), mimeType: 'image/png' } ); json.samplers.push( { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 33071 } ); json.textures.push( { source: json.images.length - 1, sampler: json.samplers.length - 1 } );
  json.materials.push( { name: 'Wig', doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: json.textures.length - 1 }, metallicFactor: 0, roughnessFactor: 0.5 } } );
  json.skins.push( { joints: ids, inverseBindMatrices: add( new Float32Array( world.flatMap( ( m ) => m.clone().invert().toArray() ) ), 'MAT4', ids.length ) } );
  json.meshes.push( { name: 'Wig', primitives: [ { attributes: { POSITION: add( P, 'VEC3', n, { min: lim[ 0 ], max: lim[ 1 ] }, 34962 ), NORMAL: add( new Float32Array( wig.N ), 'VEC3', n, {}, 34962 ), TEXCOORD_0: add( new Float32Array( wig.UV ), 'VEC2', n, {}, 34962 ), JOINTS_0: add( new Uint16Array( wig.J ), 'VEC4', n, {}, 34962 ), WEIGHTS_0: add( new Float32Array( wig.W ), 'VEC4', n, {}, 34962 ) }, indices: add( new Uint32Array( wig.I ), 'SCALAR', wig.I.length, {}, 34963 ), material: json.materials.length - 1 } ] } );
  json.nodes.push( { name: 'Wig', mesh: json.meshes.length - 1, skin: json.skins.length - 1 } ); json.scenes[ json.scene ?? 0 ].nodes.push( json.nodes.length - 1 );
  return join( json, bin, extra );
}
