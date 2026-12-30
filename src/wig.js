// A wig made from nothing: tapered locks laid over a skull and hung from it, each with bones of its own, so that it can swing.
// The wig is written into a copy of the opened GLB, without the hair that was there. Opened again, it is a character like any other.
import * as THREE from 'three';
import { split, join } from './glb.js';

const V = ( ...a ) => new THREE.Vector3( ...a ), clamp = ( x, a = 0, b = 1 ) => Math.min( b, Math.max( a, x ) ), mix = ( a, b, k ) => a + ( b - a ) * k, soft = ( x, a, b ) => { const k = clamp( ( x - a ) / ( b - a ) ); return k * k * ( 3 - 2 * k ); };
const dice = ( seed ) => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul( seed ^ seed >>> 15, 1 | seed ); t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t; return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296; };
/** long: how far the back hangs, in head heights below the ears; side: the same for the locks in front of the ears; tails: twin tails; curl: waves at the ends */
export const STYLES = { bob: { name: 'ボブ', long: 0.4, side: 0.3, tails: 0, curl: - 0.5 }, long: { name: 'ロング', long: 2.8, side: 1.1, tails: 0, curl: 0.25 }, twin: { name: 'ツインテール', long: 0, side: 0.8, tails: 2.6, curl: 0.6 } };

/** the head under the hair, from what the peeling left */
export function skull( avatar, bare ) {
  const { cx, span, eyeY, front, tall } = bare, v = V(); let wide = 0, chin = 1e9; const xs = [];
  avatar.parts.forEach( ( p, n ) => { const ix = p.sourceGeometry.index.array, R = p.sourceGeometry.attributes.aRest; bare.keep[ n ].forEach( ( k, t ) => { if ( ! k ) return; v.fromBufferAttribute( R, ix[ t * 3 ] ); if ( v.y > eyeY - span * 0.45 && v.y < eyeY + span * 0.5 && v.z > front - span * 1.3 ) xs.push( Math.abs( v.x - cx ) ); } ); } );
  xs.sort( ( a, b ) => a - b ); wide = clamp( xs[ Math.floor( xs.length * 0.985 ) ] ?? span * 0.62, span * 0.55, span * 0.78 ); const deep = wide * 1.12;
  const s = { c: V( cx, eyeY + wide * 0.22, front - deep * 0.93 ), r: V( wide * 1.03, wide * 1.12, deep ), eyeY, tall, span, wide, unit: Math.min( wide * 2, avatar.height * 0.17 ) };
  // the bare forehead: what sticks out above the hairline goes, and the locks lie outside of the rest
  const NA = 48, NT = 24, far = new Float32Array( NA * NT ), line = eyeY + wide * 0.62;
  avatar.parts.forEach( ( p, n ) => { const ix = p.sourceGeometry.index.array, R = p.sourceGeometry.attributes.aRest; bare.keep[ n ].forEach( ( k, t ) => { if ( ! k ) return; v.set( 0, 0, 0 ); for ( let q = 0; q < 3; q ++ ) v.add( V().fromBufferAttribute( R, ix[ t * 3 + q ] ) ); v.divideScalar( 3 ); if ( v.y < eyeY - wide * 0.4 ) return; if ( v.y > line ) { bare.keep[ n ][ t ] = 0; return; }
    const d = v.clone().sub( s.c ).divide( s.r ), l = d.length(), a = Math.floor( ( Math.atan2( d.x, d.z ) / Math.PI / 2 + 0.5 ) * NA ) % NA, j = Math.min( NT - 1, Math.floor( Math.acos( clamp( d.y / l, - 1, 1 ) ) / Math.PI * NT ) ), c = j * NA + a; far[ c ] = Math.max( far[ c ], l ); } ); } );
  for ( let pass = 0; pass < 3; pass ++ ) { const old = far.slice(); for ( let j = 0; j < NT; j ++ ) for ( let i = 0; i < NA; i ++ ) { let m = old[ j * NA + i ]; for ( const [ x, y ] of [ [ 1, 0 ], [ - 1, 0 ], [ 0, 1 ], [ 0, - 1 ] ] ) m = Math.max( m, old[ clamp( j + y, 0, NT - 1 ) * NA + ( i + x + NA ) % NA ] - 0.015 ); far[ j * NA + i ] = m; } }
  s.out = ( ang, tip ) => far[ Math.min( NT - 1, Math.floor( tip / Math.PI * NT ) ) * NA + ( Math.floor( ( ang / Math.PI / 2 + 0.5 ) * NA ) + NA * 2 ) % NA ]; return s;
}
// how far the body reaches around the neck: hair hangs outside of it
function shoulders( avatar, S, bare ) {
  const NY = 40, NA = 32, y0 = 0, y1 = S.c.y, far = new Float32Array( NY * NA ), arm = /arm|hand|finger|thumb/i;
  avatar.parts.forEach( ( p, n ) => { const g = p.sourceGeometry, R = g.attributes.aRest, I = g.attributes.skinIndex, W = g.attributes.skinWeight, B = p.mesh.skeleton.bones, ix = g.index.array; bare.keep[ n ].forEach( ( k, t ) => { if ( ! k ) return; const i = ix[ t * 3 ], y = R.getY( i ); if ( y >= y1 ) return; let m = 0, b = 0; for ( let q = 0; q < 4; q ++ ) if ( W.getComponent( i, q ) > m ) { m = W.getComponent( i, q ); b = I.getComponent( i, q ); } if ( arm.test( B[ b ].name ) ) return;
    const x = R.getX( i ) - S.c.x, z = R.getZ( i ) - S.c.z, a = Math.floor( ( Math.atan2( x, z ) / Math.PI / 2 + 0.5 ) * NA ) % NA, c = Math.min( NY - 1, Math.floor( y / y1 * NY ) ) * NA + a; far[ c ] = Math.max( far[ c ], Math.hypot( x, z ) ); } ); } );
  return ( y, ang ) => { const f = clamp( y / y1 * NY - 0.5, 0, NY - 1 ), j = Math.floor( f ), a = ( ang / Math.PI / 2 + 0.5 ) * NA - 0.5, i = Math.floor( a ); let s = 0; for ( const [ d, w ] of [ [ - 1, 0.25 ], [ 0, 0.5 ], [ 1, 0.25 ] ] ) { const g = ( jj ) => mix( far[ clamp( jj, 0, NY - 1 ) * NA + ( i + d + NA * 2 ) % NA ], far[ clamp( jj, 0, NY - 1 ) * NA + ( i + d + 1 + NA * 2 ) % NA ], a - i ); s += w * mix( g( j ), g( j + 1 ), f - j ); } return s; };
}

/** -> { P, N, UV, J, W, I, bones: [ { parent, at } ] } ; joint 0 is the head, bones[ k ] is joint k + 1; everything in rest space */
export function makeWig( S, style, body, seed = 7 ) {
  const rnd = dice( seed ), out = { P: [], N: [], UV: [], J: [], W: [], I: [], bones: [] }, { c, r, eyeY, tall, wide, unit: U } = S, H = wide * 2;
  const over = ( ang, tip, k ) => on( ang, tip, Math.max( k, S.out( ang, tip ) + k - 1.03 ) ); // on the skull, but outside of the bare face
  const on = ( ang, tip, k ) => V( c.x + Math.sin( ang ) * Math.sin( tip ) * r.x * k, c.y + Math.cos( tip ) * r.y * k, c.z + Math.cos( ang ) * Math.sin( tip ) * r.z * k ); // ang 0 = front, tip 0 = top
  // path: points from root to end; width and thickness at its widest; loose: from which share on it hangs free
  function lock( path, width, thick, loose, joints, lift, tilt = 0, rootWide = 0.35 ) {
    const n = path.length, L = [ 0 ]; for ( let i = 1; i < n; i ++ ) L.push( L[ i - 1 ] + path[ i ].distanceTo( path[ i - 1 ] ) ); const full = L[ n - 1 ], free = loose * full, ids = []; if ( ! ( full > 1e-4 ) ) return;
    const point = ( s ) => { let i = 1; while ( i < n - 1 && L[ i ] < s ) i ++; return path[ i - 1 ].clone().lerp( path[ i ], clamp( ( s - L[ i - 1 ] ) / Math.max( 1e-6, L[ i ] - L[ i - 1 ] ) ) ); };
    for ( let j = 0; j <= joints; j ++ ) { out.bones.push( { parent: j ? out.bones.length : 0, at: point( mix( free, full, j / joints ) ) } ); ids.push( out.bones.length ); } // the last bone only marks the end
    const base = out.P.length / 3, RING = 8;
    for ( let i = 0; i < n; i ++ ) {
      const s = L[ i ] / full, t = path[ Math.min( n - 1, i + 1 ) ].clone().sub( path[ Math.max( 0, i - 1 ) ] ).normalize(), hub = V( c.x, Math.min( path[ i ].y, c.y ), c.z ), up = path[ i ].clone().sub( lift ?? hub ); up.addScaledVector( t, - up.dot( t ) ).normalize(); const side = t.clone().cross( up ).normalize(); if ( tilt ) { side.applyAxisAngle( t, tilt ); up.applyAxisAngle( t, tilt ); }
      const w = width / 2 * mix( rootWide, 1, soft( s, 0, 0.35 ) ) * Math.pow( clamp( 1 - Math.pow( s, 3.2 ) ), 0.8 ), h = thick * ( 0.35 + 0.65 * soft( s, 0, 0.4 ) ) * Math.pow( clamp( 1 - s ** 4 ), 0.6 );
      const f = clamp( ( L[ i ] - free ) / Math.max( 1e-6, full - free ) ) * joints, q = Math.min( joints - 1, Math.floor( f ) ), hang = L[ i ] > free, blend = f - q;
      for ( let k = 0; k <= RING; k ++ ) { // a lens: domed outside with a soft ridge, nearly flat inside
        const a = k / RING * 2 * Math.PI, x = Math.cos( a ), y = Math.sin( a ), dome = y > 0 ? y * ( 1 + 0.12 * Math.cos( a * 6 ) ) : y * 0.35, p = path[ i ].clone().addScaledVector( side, x * w ).addScaledVector( up, dome * h ), nn = side.clone().multiplyScalar( x * h ).addScaledVector( up, y * w * ( y > 0 ? 1 : 0.6 ) ).normalize(); if ( w < 1e-6 ) nn.copy( up );
        out.P.push( p.x, p.y, p.z ); out.N.push( nn.x, nn.y, nn.z ); const high = clamp( ( path[ i ].y - eyeY ) / ( c.y + r.y - eyeY ) ); out.UV.push( k / RING, hang ? 0.5 + 0.5 * f / joints : 0.5 * ( 1 - high ) );
        if ( ! hang ) { out.J.push( 0, 0, 0, 0 ); out.W.push( 1, 0, 0, 0 ); } else { const m = soft( blend, 0, 1 ), prev = q ? ids[ q - 1 ] : 0, own = q || blend > 0.5 ? 1 : 0.5 + blend; const toPrev = blend < 0.5 ? 0.5 - blend : 0, toNext = blend > 0.5 && q < joints - 1 ? blend - 0.5 : 0; out.J.push( ids[ q ], prev, ids[ Math.min( joints - 1, q + 1 ) ], 0 ); out.W.push( 1 - toPrev - toNext, toPrev, toNext, 0 ); void m; void own; }
      }
      if ( i ) for ( let k = 0; k < RING; k ++ ) { const a = base + ( i - 1 ) * ( RING + 1 ) + k, b = a + RING + 1; out.I.push( a, b, a + 1, a + 1, b, b + 1 ); }
    }
  }
  // lies on the skull from the crown to `tip`, then falls by `fall`, staying outside the body
  function drop( ang, from, tip, k, fall, curl, crown = 0.25 ) {
    const L = [], n = 9, m = Math.max( 5, Math.round( fall / H * 9 ) ); for ( let i = 0; i <= n; i ++ ) { const s = i / n; L.push( over( ang + ( 1 - s ) * crown * Math.sign( Math.sin( ang ) || 1 ) * 0.3, mix( from, tip, s ), k * mix( 0.985, 1, soft( s, 0, 0.5 ) ) ) ); }
    const a = L[ n ], out0 = Math.hypot( a.x - c.x, a.z - c.z ), way = Math.atan2( a.x - c.x, a.z - c.z ); let reach = out0, bend = L[ n ].clone().sub( L[ n - 1 ] ); let slope = Math.hypot( bend.x, bend.z ) * Math.sign( ( a.x - c.x ) * bend.x + ( a.z - c.z ) * bend.z ) / Math.max( 1e-6, - bend.y );
    for ( let i = 1; i <= m; i ++ ) { const s = i / m, y = a.y - fall * s; slope *= 0.72; reach += slope * fall / m; const wave = curl * H * 0.1 * Math.sin( s * 3.4 + ang ) * s + ( curl < 0 ? curl * H * 0.22 * s ** 3 : curl * H * 0.10 * s ** 4 ), need = body ? body( y, way ) + H * 0.035 : 0, d = Math.max( reach * mix( 1, 0.93, s ) + wave, Math.min( need, out0 * 2.2 ) ); L.push( V( c.x + Math.sin( way ) * d, y, c.z + Math.cos( way ) * d ) ); }
    for ( let pass = 0; pass < 3; pass ++ ) for ( let i = n; i < L.length - 1; i ++ ) L[ i ] = L[ i ].clone().multiplyScalar( 2 ).add( L[ i - 1 ] ).add( L[ i + 1 ] ).multiplyScalar( 0.25 ); return L;
  }
  const share = ( L, from ) => { let a = 0, b = 0; for ( let i = 1; i < L.length; i ++ ) { const d = L[ i ].distanceTo( L[ i - 1 ] ); b += d; if ( i <= from ) a += d; } return a / b; }, jit = ( a ) => ( rnd() - 0.5 ) * 2 * a;
  // the cap closes the head: everything but the face
  { const NA = 48, NT = 20, base = 0; for ( let j = 0; j <= NT; j ++ ) for ( let i = 0; i <= NA; i ++ ) { const ang = i / NA * 2 * Math.PI, face = soft( Math.cos( ang ), - 0.15, 0.75 ), most = mix( 2.0, 0.86, face ), p = on( ang, j / NT * most, 1.0 ), nn = V( ( p.x - c.x ) / r.x ** 2, ( p.y - c.y ) / r.y ** 2, ( p.z - c.z ) / r.z ** 2 ).normalize(); out.P.push( ...p.toArray() ); out.N.push( ...nn.toArray() ); out.UV.push( 0.5, 0.49 ); out.J.push( 0, 0, 0, 0 ); out.W.push( 1, 0, 0, 0 ); }
    for ( let j = 0; j < NT; j ++ ) for ( let i = 0; i < NA; i ++ ) { const a = base + j * ( NA + 1 ) + i, b = a + NA + 1; out.I.push( a, b, a + 1, a + 1, b, b + 1 ); } }
  const { long, side, tails, curl } = style, back = 1.15; // radians from the front where the back begins
  for ( const [ count, k, extra, w ] of [ [ 13, 1.035, 0.06, 1.5 ], [ 12, 1.075, - 0.08, 1.6 ] ] ) for ( let i = 0; i < count; i ++ ) { const ang = mix( back, 2 * Math.PI - back, ( i + 0.5 + jit( 0.12 ) ) / count ), L = drop( ang, 0.12, 1.62, k, H * ( 0.32 + extra + jit( 0.05 ) ) + U * long * ( 1 + jit( 0.05 ) ), curl * ( 1 + jit( 0.3 ) ) ), gap = ( 2 * Math.PI - 2 * back ) / count * r.x; lock( L, gap * w, H * 0.045, share( L, 9 ), long > 1.5 ? 4 : 2, null, jit( 0.12 ) ); }
  for ( const s of [ - 1, 1 ] ) for ( const [ a, w, f, k ] of [ [ 0.98, 0.17, side, 1.07 ], [ 1.2, 0.2, side * 0.82, 1.055 ] ] ) { const L = drop( s * a, 0.15, 1.42, k, H * 0.3 + U * f * ( 1 + jit( 0.08 ) ), curl * 0.7 ); lock( L, H * w, H * 0.045, share( L, 9 ), side > 1.1 ? 3 : 2, null, s * - 0.15 ); }
  // the fringe: from the crown over the forehead, ends pointing down between and beside the eyes
  { const n = 8, floor = eyeY + tall * 0.62; for ( let i = 0; i < n; i ++ ) { const u = ( i + 0.5 ) / n * 2 - 1, ang = u * 0.92 + jit( 0.03 ), end = floor + ( Math.abs( u ) < 0.3 ? - tall * 0.35 : 0 ) + jit( tall * 0.16 ) - Math.abs( u ) ** 3 * tall * 0.5, k = 1.07 + ( i % 2 ) * 0.03, L = [], tip = Math.acos( clamp( ( end - c.y ) / ( r.y * k ), - 0.9, 0.95 ) ); for ( let j = 0; j <= 12; j ++ ) { const s = j / 12; L.push( over( ang * mix( 0.55, 1, soft( s, 0, 0.6 ) ) + ( i % 2 ? 1 : - 1 ) * 0.05 * s ** 3, mix( 0.12, tip, s ), k * ( 1 + 0.03 * Math.sin( s * Math.PI ) ) ) ); } lock( L, H * 0.225, H * 0.04, 0.55, 2, null, 0, 0.3 ); } }
  if ( tails ) for ( const s of [ - 1, 1 ] ) { const knot = on( s * 1.95, 1.0, 1.06 ), away = V( s * 0.85, 0.25, - 0.45 ).normalize(); // two tails, tied high at the back
    for ( let i = 0; i < 7; i ++ ) { const a = i / 6 * 2 * Math.PI, o = i === 6 ? V() : V( 0, Math.sin( a ), Math.cos( a ) ).multiplyScalar( H * 0.06 ), L = [], fall = U * tails * ( 1 + jit( 0.05 ) - ( i === 6 ? 0 : 0.06 ) ), m = 16; for ( let j = 0; j <= m; j ++ ) { const q = j / m, puff = 1 + 1.5 * Math.sin( Math.min( 1, q * 1.3 ) * Math.PI ) * ( 1 - q * 0.4 ), arc = H * 0.30 * ( 1 - Math.exp( - q * 7 ) ); L.push( knot.clone().addScaledVector( away, arc ).add( V( s * H * ( 0.10 * q + curl * 0.10 * Math.sin( q * 6 + i ) * q ), H * 0.20 * Math.sin( Math.min( 1, q * 4 ) * Math.PI ) * ( 1 - q ) - fall * q ** 1.25, - H * 0.05 * q ) ).addScaledVector( o, puff * ( 1 - q * 0.75 ) ) ); }
      const mid = L.map( ( p ) => p ); void mid; lock( L, H * 0.26, H * 0.075, 0.03, 5, knot.clone().addScaledVector( away, - H * 0.4 ), 0, 1 ); } }
  return out;
}

async function paint( hex ) { // along the lock: darker roots, a ring of light around the head, lighter ends; across it: fine streaks
  const W = 128, H = 512, c = new OffscreenCanvas( W, H ), x = c.getContext( '2d' ), base = new THREE.Color( hex ), hsl = base.getHSL( {}, THREE.SRGBColorSpace ), tone = ( dl, ds = 0, dh = 0 ) => '#' + new THREE.Color().setHSL( ( hsl.h + dh + 1 ) % 1, clamp( hsl.s + ds ), clamp( hsl.l + dl ), THREE.SRGBColorSpace ).getHexString(), g = x.createLinearGradient( 0, 0, 0, H );
  for ( const [ at, l ] of [ [ 0, - 0.03 ], [ 0.17, 0 ], [ 0.23, 0.075 ], [ 0.27, 0.06 ], [ 0.36, 0 ], [ 0.49, - 0.10 ], [ 0.55, - 0.03 ], [ 1, 0.07 ] ] ) g.addColorStop( at, tone( l, l < 0 ? 0.04 : 0 ) ); x.fillStyle = g; x.fillRect( 0, 0, W, H );
  const rnd = dice( 3 ); for ( let i = 0; i < 60; i ++ ) { x.strokeStyle = tone( rnd() < 0.5 ? - 0.10 : 0.09 ); x.globalAlpha = 0.10 + rnd() * 0.16; x.lineWidth = 0.6 + rnd() * 2.2; const a = rnd() * W, b = rnd() * H * 0.6; x.beginPath(); x.moveTo( a, b ); x.lineTo( a + ( rnd() - 0.5 ) * 10, b + H * ( 0.2 + rnd() * 0.5 ) ); x.stroke(); }
  return new Uint8Array( await ( await c.convertToBlob( { type: 'image/png' } ) ).arrayBuffer() );
}

/** a copy of the opened file without its hair and with the wig on. The avatar must stand as opened */
export async function wearWig( avatar, bare, style, hex, seed ) {
  avatar.atRest(); const S = skull( avatar, bare ), wig = makeWig( S, style, shoulders( avatar, S, bare ), seed ), { json, bin } = split( avatar.source.buffer ), extra = [], assoc = avatar.source.associations, node = assoc.get( avatar.head )?.nodes; if ( node === undefined ) throw new Error( 'NO_NODE' );
  json.bufferViews ??= []; json.accessors ??= []; const view = ( array, target ) => { const v = { buffer: 0, byteOffset: 0, byteLength: array.byteLength, ...( target ? { target } : {} ) }; json.bufferViews.push( v ); array.view = v; extra.push( array ); return json.bufferViews.length - 1; };
  const add = ( array, type, count, more = {}, target ) => { json.accessors.push( { bufferView: view( array, target ), componentType: { Float32Array: 5126, Uint32Array: 5125, Uint16Array: 5123 }[ array.constructor.name ], count, type, ...more } ); return json.accessors.length - 1; };
  avatar.parts.forEach( ( p, n ) => { const at = assoc.get( p.mesh ), prim = json.meshes[ at.meshes ].primitives[ at.primitives ?? 0 ]; if ( prim.extensions?.KHR_draco_mesh_compression ) throw new Error( 'PACKED' ); const ix = p.sourceGeometry.index.array, L = []; bare.keep[ n ].forEach( ( k, t ) => { if ( k ) L.push( ix[ t * 3 ], ix[ t * 3 + 1 ], ix[ t * 3 + 2 ] ); } ); prim.indices = add( new Uint32Array( L ), 'SCALAR', L.length, {}, 34963 ); } );
  // the tool's space -> the file's own
  const into = avatar.root.matrixWorld.clone().invert(), k = 1 / avatar.root.scale.x, P = new Float32Array( wig.P ), v = V(), lim = [ [ 1e9, 1e9, 1e9 ], [ - 1e9, - 1e9, - 1e9 ] ]; for ( let i = 0; i < P.length; i += 3 ) { v.fromArray( P, i ).applyMatrix4( into ).toArray( P, i ); for ( let q = 0; q < 3; q ++ ) { lim[ 0 ][ q ] = Math.min( lim[ 0 ][ q ], P[ i + q ] ); lim[ 1 ][ q ] = Math.max( lim[ 1 ][ q ], P[ i + q ] ); } } void k;
  const headAt = into.clone().multiply( avatar.head.matrixWorld ), world = [ headAt, ...wig.bones.map( ( b ) => new THREE.Matrix4().setPosition( b.at.clone().applyMatrix4( into ) ) ) ], ids = [ node ], n = P.length / 3; json.nodes[ node ].children ??= [];
  wig.bones.forEach( ( b, i ) => { const m = world[ b.parent ].clone().invert().multiply( world[ i + 1 ] ), t = V(), q = new THREE.Quaternion(), s = V(); m.decompose( t, q, s ); json.nodes.push( { name: `Wig_${ String( i ).padStart( 3, '0' ) }`, translation: t.toArray(), rotation: q.toArray(), scale: s.toArray() } ); ids.push( json.nodes.length - 1 ); const up = json.nodes[ ids[ b.parent ] ]; ( up.children ??= [] ).push( json.nodes.length - 1 ); } );
  json.images ??= []; json.textures ??= []; json.samplers ??= []; json.materials ??= []; json.skins ??= [];
  json.images.push( { bufferView: view( await paint( hex ) ), mimeType: 'image/png' } ); json.samplers.push( { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 33071 } ); json.textures.push( { source: json.images.length - 1, sampler: json.samplers.length - 1 } );
  json.materials.push( { name: 'Wig', doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: json.textures.length - 1 }, metallicFactor: 0, roughnessFactor: 0.5 } } );
  json.skins.push( { joints: ids, inverseBindMatrices: add( new Float32Array( world.flatMap( ( m ) => m.clone().invert().toArray() ) ), 'MAT4', ids.length ) } );
  json.meshes.push( { name: 'Wig', primitives: [ { attributes: { POSITION: add( P, 'VEC3', n, { min: lim[ 0 ], max: lim[ 1 ] }, 34962 ), NORMAL: add( new Float32Array( wig.N ), 'VEC3', n, {}, 34962 ), TEXCOORD_0: add( new Float32Array( wig.UV ), 'VEC2', n, {}, 34962 ), JOINTS_0: add( new Uint16Array( wig.J ), 'VEC4', n, {}, 34962 ), WEIGHTS_0: add( new Float32Array( wig.W ), 'VEC4', n, {}, 34962 ) }, indices: add( new Uint32Array( wig.I ), 'SCALAR', wig.I.length, {}, 34963 ), material: json.materials.length - 1 } ] } );
  json.nodes.push( { name: 'Wig', mesh: json.meshes.length - 1, skin: json.skins.length - 1 } ); json.scenes[ json.scene ?? 0 ].nodes.push( json.nodes.length - 1 );
  return join( json, bin, extra );
}
