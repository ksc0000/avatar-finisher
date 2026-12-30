// Gives bones to hair that has none: finds what hangs free of the head, lays chains of bones through it and shares the skin out among them.
// The result is a copy of the opened GLB with more bones and new skin weights; the shape and the picture stay as they are.
import * as THREE from 'three';
import { split, join } from './glb.js';

const V = ( ...a ) => new THREE.Vector3( ...a ), clamp = ( x, a = 0, b = 1 ) => Math.min( b, Math.max( a, x ) ), soft = ( x, a, b ) => { const k = clamp( ( x - a ) / ( b - a ) ); return k * k * ( 3 - 2 * k ); };

/** shortest ways along the mesh from the sources; -> { d, from } */
function spread( n, links, P, sources, inside ) {
  const d = new Float64Array( n ).fill( Infinity ), from = new Int32Array( n ).fill( - 1 ), heap = [];
  const push = ( k, v ) => { let i = heap.length; heap.push( [ k, v ] ); while ( i ) { const p = i - 1 >> 1; if ( heap[ p ][ 0 ] <= heap[ i ][ 0 ] ) break; [ heap[ p ], heap[ i ] ] = [ heap[ i ], heap[ p ] ]; i = p; } };
  const pop = () => { const top = heap[ 0 ], last = heap.pop(); if ( heap.length ) { heap[ 0 ] = last; let i = 0; for ( ;; ) { let c = i * 2 + 1; if ( c >= heap.length ) break; if ( c + 1 < heap.length && heap[ c + 1 ][ 0 ] < heap[ c ][ 0 ] ) c ++; if ( heap[ i ][ 0 ] <= heap[ c ][ 0 ] ) break; [ heap[ c ], heap[ i ] ] = [ heap[ i ], heap[ c ] ]; i = c; } } return top; };
  for ( const s of sources ) { d[ s ] = 0; from[ s ] = s; push( 0, s ); }
  while ( heap.length ) { const [ k, v ] = pop(); if ( k > d[ v ] ) continue; for ( const o of links[ v ] ) { if ( ! inside[ o ] ) continue; const w = k + Math.hypot( P[ v * 3 ] - P[ o * 3 ], P[ v * 3 + 1 ] - P[ o * 3 + 1 ], P[ v * 3 + 2 ] - P[ o * 3 + 2 ] ); if ( w < d[ o ] ) { d[ o ] = w; from[ o ] = from[ v ]; push( w, o ); } } }
  return { d, from };
}

/** bare: what peel() says is not hair. -> { chains, share( part, i ) } in rest space */
export function findStrands( avatar, bare ) {
  if ( bare.gap < 0.045 ) throw new Error( 'SAME_COLOUR' ); const { cx, eyeY, span, front } = bare, v = V(), id = new Map(), pid = [], P = [], hair = [];
  avatar.parts.forEach( ( p, n ) => { // one number for all points at the same place
    const R = p.sourceGeometry.attributes.aRest, list = new Int32Array( R.count ); for ( let i = 0; i < R.count; i ++ ) { v.fromBufferAttribute( R, i ); const s = `${ Math.round( v.x * 2e4 ) },${ Math.round( v.y * 2e4 ) },${ Math.round( v.z * 2e4 ) }`; let q = id.get( s ); if ( q === undefined ) { id.set( s, q = id.size ); P.push( v.x, v.y, v.z ); } list[ i ] = q; } pid.push( list ); void n;
  } );
  const N = id.size, links = Array.from( { length: N }, () => [] ), isHair = new Uint8Array( N ), xs = [];
  avatar.parts.forEach( ( p, n ) => { const ix = p.sourceGeometry.index.array, L = pid[ n ]; bare.keep[ n ].forEach( ( k, t ) => { if ( ! k && bare.like && ! bare.like[ n ][ t ] && P[ L[ ix[ t * 3 ] ] * 3 + 1 ] < eyeY - span * 0.3 ) return; const a = L[ ix[ t * 3 ] ], b = L[ ix[ t * 3 + 1 ] ], c = L[ ix[ t * 3 + 2 ] ]; if ( k ) { const y = P[ a * 3 + 1 ]; if ( y > eyeY - span * 0.45 && y < eyeY + span * 0.5 && P[ a * 3 + 2 ] > front - span * 1.3 ) xs.push( Math.abs( P[ a * 3 ] - cx ) ); return; } isHair[ a ] = isHair[ b ] = isHair[ c ] = 1; for ( const [ i, j ] of [ [ a, b ], [ b, c ], [ c, a ] ] ) { links[ i ].push( j ); links[ j ].push( i ); } } ); } );
  xs.sort( ( a, b ) => a - b ); const wide = bare.wide ?? clamp( xs[ Math.floor( xs.length * 0.985 ) ] ?? span * 0.62, span * 0.55, span * 0.78 ), deep = wide * 1.12, C = V( cx, eyeY + wide * 0.22, front - deep * 0.93 );
  // on the head: close to the skull and not below the cheeks. Everything else hangs free
  const free = new Uint8Array( N ); let any = 0; for ( let i = 0; i < N; i ++ ) if ( isHair[ i ] ) { const x = ( P[ i * 3 ] - C.x ) / wide, y = ( P[ i * 3 + 1 ] - C.y ) / ( wide * 1.1 ), z = ( P[ i * 3 + 2 ] - C.z ) / deep; const off = Math.hypot( x, y, z ); if ( off > 1.38 || off > 1.2 && P[ i * 3 + 1 ] < eyeY - wide * 0.35 || P[ i * 3 + 1 ] < eyeY - wide * 1.1 ) { free[ i ] = 1; any ++; } }
  const rim = []; for ( let i = 0; i < N; i ++ ) if ( free[ i ] && links[ i ].some( ( o ) => isHair[ o ] && ! free[ o ] ) ) rim.push( i );
  const { d, from } = spread( N, links, P, rim, free ), at = ( i ) => V( P[ i * 3 ], P[ i * 3 + 1 ], P[ i * 3 + 2 ] );
  // the rim is cut into stretches; each point belongs to the stretch its shortest way starts from
  const gap = wide * 0.42, seeds = [], stretch = new Int32Array( N ).fill( - 1 ); for ( const i of rim ) { let best = - 1, m = gap; seeds.forEach( ( s, k ) => { const q = s.distanceTo( v.set( P[ i * 3 ], P[ i * 3 + 1 ], P[ i * 3 + 2 ] ) ); if ( q < m ) { m = q; best = k; } } ); if ( best < 0 ) { best = seeds.length; seeds.push( at( i ) ); } stretch[ i ] = best; }
  for ( let pass = 0; pass < 4; pass ++ ) { const sum = seeds.map( () => [ V(), 0 ] ); for ( const i of rim ) { sum[ stretch[ i ] ][ 0 ].add( at( i ) ); sum[ stretch[ i ] ][ 1 ] ++; } seeds.forEach( ( s, k ) => { if ( sum[ k ][ 1 ] ) s.copy( sum[ k ][ 0 ] ).divideScalar( sum[ k ][ 1 ] ); } ); for ( const i of rim ) { const p = at( i ); let m = 1e9; seeds.forEach( ( s, k ) => { const q = s.distanceTo( p ); if ( q < m ) { m = q; stretch[ i ] = k; } } ); } }
  const members = seeds.map( () => [] ); for ( let i = 0; i < N; i ++ ) if ( free[ i ] && from[ i ] >= 0 ) members[ stretch[ from[ i ] ] ].push( i );
  const chains = [], chainOf = new Int32Array( seeds.length ).fill( - 1 );
  members.forEach( ( M, k ) => {
    if ( M.length < 60 ) return; const far = M.map( ( i ) => d[ i ] ).sort( ( a, b ) => a - b ), len = far[ Math.floor( far.length * 0.985 ) ]; if ( len < wide * 0.3 ) return;
    const joints = clamp( Math.round( len / ( wide * 0.42 ) ), 2, 5 ), sum = Array.from( { length: joints + 1 }, () => [ V(), 0 ] ); for ( const i of M ) { const f = clamp( d[ i ] / len ) * joints, a = Math.min( joints - 1, Math.floor( f ) ), w = f - a, p = at( i ); sum[ a ][ 0 ].addScaledVector( p, ( 1 - w ) ** 3 ); sum[ a ][ 1 ] += ( 1 - w ) ** 3; sum[ a + 1 ][ 0 ].addScaledVector( p, w ** 3 ); sum[ a + 1 ][ 1 ] += w ** 3; }
    if ( sum.some( ( s ) => s[ 1 ] < 1e-3 ) ) return; const line = sum.map( ( s ) => s[ 0 ].divideScalar( s[ 1 ] ) ); if ( line[ joints ].y > line[ 0 ].y - len * 0.25 ) return; // ears, buns and bows stand by themselves
    if ( line.some( ( p, i ) => i && p.distanceTo( line[ i - 1 ] ) < wide * 0.05 ) ) return; chainOf[ k ] = chains.length; chains.push( { line, len, joints, n: M.length } );
  } );
  // pieces that touch no rim (cut off by another colour, or stuck to a hand) go with the nearest free hair
  const known = [], lost = []; for ( let i = 0; i < N; i ++ ) if ( free[ i ] ) ( from[ i ] >= 0 ? known : lost ).push( i ); const cell = wide * 0.12, grid = new Map(), key = ( x, y, z ) => `${ x },${ y },${ z }`, g = ( i ) => [ 0, 1, 2 ].map( ( k ) => Math.floor( P[ i * 3 + k ] / cell ) );
  for ( const i of known ) { const s = key( ...g( i ) ); ( grid.get( s ) ?? grid.set( s, [] ).get( s ) ).push( i ); }
  for ( const i of lost ) { const [ x, y, z ] = g( i ); let m = 1e9, b = - 1; for ( let a = - 1; a < 2; a ++ ) for ( let e = - 1; e < 2; e ++ ) for ( let c = - 1; c < 2; c ++ ) for ( const o of grid.get( key( x + a, y + e, z + c ) ) ?? [] ) { const q = Math.hypot( P[ i * 3 ] - P[ o * 3 ], P[ i * 3 + 1 ] - P[ o * 3 + 1 ], P[ i * 3 + 2 ] - P[ o * 3 + 2 ] ); if ( q < m ) { m = q; b = o; } } if ( b >= 0 ) { from[ i ] = from[ b ]; d[ i ] = d[ b ]; } }
  /** [ [ chain, joint or -1 for the head, weight ] ] of a point, or null when it is not hair */
  const spot = ( c, i ) => { const f = clamp( d[ i ] / c.len ) * c.joints, a = Math.min( c.joints - 1, Math.floor( f ) ); return c.line[ a ].clone().lerp( c.line[ a + 1 ], f - a ); }, memo = new Map();
  const share = ( part, vertex ) => {
    const i = pid[ part ][ vertex ]; if ( ! isHair[ i ] ) return null; if ( memo.has( i ) ) return memo.get( i ); let out = [ [ 0, - 1, 1 ] ];
    if ( free[ i ] && from[ i ] >= 0 && chains.length ) {
      const own = chainOf[ stretch[ from[ i ] ] ]; if ( own >= 0 ) {
        const p = at( i ), near = chains.map( ( c, k ) => [ k, k === own ? p.distanceTo( spot( c, i ) ) : c.line[ 0 ].distanceTo( chains[ own ].line[ 0 ] ) < gap * 1.9 ? p.distanceTo( spot( c, i ) ) : 1e9 ] ).sort( ( a, b ) => a[ 1 ] - b[ 1 ] ), a = near.find( ( x ) => x[ 0 ] === own ), b = near.find( ( x ) => x[ 0 ] !== own ), s = b && b[ 1 ] < 1e8 ? 0.5 * soft( 1.25 - b[ 1 ] / Math.max( 1e-6, a[ 1 ] + b[ 1 ] ) * 1.5, 0, 0.5 ) : 0; out = [];
        for ( const [ k, w ] of [ [ own, 1 - s ], [ b?.[ 0 ], s ] ] ) { if ( w <= 0.001 ) continue; const c = chains[ k ], f = clamp( d[ i ] / c.len ) * c.joints, j = Math.min( c.joints - 1, Math.floor( f ) ), q = f - j, up = q < 0.5 ? 0.5 - q : 0, down = q > 0.5 && j < c.joints - 1 ? q - 0.5 : 0; out.push( [ k, j, w * ( 1 - ( j ? up : 1 - soft( q, 0, 0.6 ) ) - down ) ] ); if ( j ) out.push( [ k, j - 1, w * up ] ); else out.push( [ 0, - 1, w * ( 1 - soft( q, 0, 0.6 ) ) ] ); if ( down ) out.push( [ k, j + 1, w * down ] ); }
        const sum = new Map(); for ( const [ k, j, w ] of out ) { const n = j < 0 ? 'h' : `${ k },${ j }`, o = sum.get( n ); if ( o ) o[ 2 ] += w; else sum.set( n, [ k, j, w ] ); } out = [ ...sum.values() ].filter( ( o ) => o[ 2 ] > 0.001 ).sort( ( x, y ) => y[ 2 ] - x[ 2 ] ).slice( 0, 4 ); const all = out.reduce( ( t, o ) => t + o[ 2 ], 0 ); out.forEach( ( o ) => { o[ 2 ] /= all; } );
      }
    }
    memo.set( i, out ); return out;
  };
  void hair; return { chains, share, pid, free: any, wide };
}

/** after opening the seams: drops the crumbs and closes the holes left in the body. list, all: three points a face; pid: one number per place */
function mend( list, all, pid, swings ) {
  const up = new Map(), root = ( i ) => { let r = i; while ( up.has( r ) && up.get( r ) !== r ) r = up.get( r ); while ( up.has( i ) && up.get( i ) !== r ) { const o = up.get( i ); up.set( i, r ); i = o; } return r; }, size = new Map(), out = [], was = new Set(), has = new Set(), tie = ( a, b ) => `${ a }_${ b }`;
  for ( let t = 0; t < list.length; t += 3 ) { const a = root( pid[ list[ t ] ] ); up.set( a, a ); for ( const k of [ 1, 2 ] ) { const b = root( pid[ list[ t + k ] ] ); up.set( b, a ); } }
  for ( let t = 0; t < list.length; t += 3 ) { const r = root( pid[ list[ t ] ] ); size.set( r, ( size.get( r ) || 0 ) + 1 ); }
  for ( let t = 0; t < list.length; t += 3 ) if ( size.get( root( pid[ list[ t ] ] ) ) > all.length / 3 * 0.004 ) out.push( list[ t ], list[ t + 1 ], list[ t + 2 ] );
  const edges = ( L, f ) => { for ( let t = 0; t < L.length; t += 3 ) for ( let k = 0; k < 3; k ++ ) f( L[ t + k ], L[ t + ( k + 1 ) % 3 ] ); }; edges( all, ( a, b ) => was.add( tie( pid[ a ], pid[ b ] ) ) ); edges( out, ( a, b ) => has.add( tie( pid[ a ], pid[ b ] ) ) );
  const next = new Map(); edges( out, ( a, b ) => { if ( ! swings[ a ] && ! swings[ b ] && ! has.has( tie( pid[ b ], pid[ a ] ) ) && was.has( tie( pid[ b ], pid[ a ] ) ) ) next.set( pid[ b ], [ b, pid[ a ], a ] ); } ); // an open edge that was closed before; walked the other way round
  while ( next.size ) { const start = next.keys().next().value, ring = []; let at = start; while ( next.has( at ) && ring.length < 400 ) { const [ v, to ] = next.get( at ); next.delete( at ); ring.push( v ); at = to; } if ( at !== start || ring.length < 3 ) continue; for ( let i = 0, a = 0, b = ring.length - 1, c; b - a > 1; i ++ ) { c = i % 2 ? b - 1 : a + 1; out.push( ring[ a ], ring[ c ], ring[ b ] ); if ( i % 2 ) b = c; else a = c; } }
  return out;
}

/** a copy of the opened file whose hair has bones. The avatar must stand as opened */
export function addHairBones( avatar, bare ) {
  avatar.atRest(); const S = findStrands( avatar, bare ); if ( ! S.chains.length ) throw new Error( 'NO_STRANDS' );
  const { json, bin } = split( avatar.source.buffer ), extra = [], assoc = avatar.source.associations, node = assoc.get( avatar.head )?.nodes; if ( node === undefined ) throw new Error( 'NO_NODE' ); json.bufferViews ??= []; json.accessors ??= [];
  const add = ( array, type, count, target ) => { const view = { buffer: 0, byteOffset: 0, byteLength: array.byteLength, ...( target ? { target } : {} ) }; json.bufferViews.push( view ); array.view = view; extra.push( array ); json.accessors.push( { bufferView: json.bufferViews.length - 1, componentType: { Float32Array: 5126, Uint32Array: 5125, Uint16Array: 5123 }[ array.constructor.name ], count, type } ); return json.accessors.length - 1; };
  const into = avatar.root.matrixWorld.clone().invert(), headAt = into.clone().multiply( avatar.head.matrixWorld ), first = [], nodes = [], world = []; json.nodes[ node ].children ??= [];
  S.chains.forEach( ( c, k ) => { first.push( nodes.length ); c.line.forEach( ( p, j ) => { const w = new THREE.Matrix4().setPosition( p.clone().applyMatrix4( into ) ), m = ( j ? world.at( - 1 ) : headAt ).clone().invert().multiply( w ), t = V(), q = new THREE.Quaternion(), s = V(); m.decompose( t, q, s ); json.nodes.push( { name: `Lock_${ String( k ).padStart( 2, '0' ) }_${ j }`, translation: t.toArray(), rotation: q.toArray(), scale: s.toArray() } ); const up = json.nodes[ j ? nodes.at( - 1 ) : node ]; ( up.children ??= [] ).push( json.nodes.length - 1 ); nodes.push( json.nodes.length - 1 ); world.push( w ); } ); } );
  const base = new Map(); let cut = 0;
  avatar.parts.forEach( ( p, n ) => {
    const at = assoc.get( p.mesh ), prim = json.meshes[ at.meshes ].primitives[ at.primitives ?? 0 ]; if ( prim.extensions?.KHR_draco_mesh_compression ) throw new Error( 'PACKED' ); if ( ! p.mesh.isSkinnedMesh ) return;
    const g = p.sourceGeometry, I = g.attributes.skinIndex, W = g.attributes.skinWeight, B = p.mesh.skeleton.bones, count = I.count, h = B.indexOf( avatar.head ), sk = json.nodes.find( ( o ) => o.mesh === at.meshes && o.skin !== undefined )?.skin; if ( h < 0 || sk === undefined ) return;
    if ( ! base.has( sk ) ) { base.set( sk, B.length ); const inv = p.mesh.skeleton.boneInverses, all = [ ...inv, ...world.map( ( w ) => w.clone().invert().multiply( headAt ).multiply( inv[ h ] ) ) ]; json.skins[ sk ].joints.push( ...nodes ); json.skins[ sk ].inverseBindMatrices = add( new Float32Array( all.flatMap( ( m ) => m.toArray() ) ), 'MAT4', all.length ); }
    const from = base.get( sk ), J = new Uint16Array( count * 4 ), K = new Float32Array( count * 4 ), swings = new Uint8Array( count ), body = new Uint8Array( count ); for ( let i = 0; i < count; i ++ ) { const s = S.share( n, i ); if ( ! s ) { let sum = 0, head = 0; for ( let q = 0; q < 4; q ++ ) { const w = W.getComponent( i, q ); J[ i * 4 + q ] = I.getComponent( i, q ); K[ i * 4 + q ] = w; sum += w; if ( I.getComponent( i, q ) === h ) head += w; } if ( sum > 0 ) for ( let q = 0; q < 4; q ++ ) K[ i * 4 + q ] /= sum; body[ i ] = head < 0.5 ? 1 : 0; } else s.forEach( ( [ k, j, w ], q ) => { J[ i * 4 + q ] = j < 0 ? h : from + first[ k ] + j; K[ i * 4 + q ] = w; if ( j >= 0 && w > 0.3 ) swings[ i ] = 1; } ); }
    prim.attributes.JOINTS_0 = add( J, 'VEC4', count, 34962 ); prim.attributes.WEIGHTS_0 = add( K, 'VEC4', count, 34962 ); for ( const s of [ 1, 2, 3 ] ) { delete prim.attributes[ `JOINTS_${ s }` ]; delete prim.attributes[ `WEIGHTS_${ s }` ]; }
    // where hair and body were melted together the skin would be drawn out like gum: open it there
    const ix = g.index.array, keep = []; for ( let t = 0; t < ix.length; t += 3 ) { const T = [ ix[ t ], ix[ t + 1 ], ix[ t + 2 ] ]; if ( T.some( ( i ) => swings[ i ] ) && T.some( ( i ) => body[ i ] ) ) cut ++; else keep.push( ...T ); } if ( keep.length < ix.length ) { const whole = mend( keep, ix, S.pid[ n ], swings ); prim.indices = add( new Uint32Array( whole ), 'SCALAR', whole.length, 34963 ); }
  } );
  return { bytes: join( json, bin, extra ), chains: S.chains.length, bones: nodes.length, cut };
}
