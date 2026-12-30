// Takes the hair, ribbons and hats off a character: what stays of the head is the skin and the painted eyes, brows and mouth.
import * as THREE from 'three';

const V = ( ...a ) => new THREE.Vector3( ...a );
// lightness apart from hue: skin in shade is still skin. c in 0..255 as stored in the picture
export function tone( r, g, b ) { const f = ( v ) => { v /= 255; return v > 0.04045 ? ( ( v + 0.055 ) / 1.055 ) ** 2.4 : v / 12.92; }, R = f( r ), G = f( g ), B = f( b ), l = Math.cbrt( 0.4122 * R + 0.5363 * G + 0.0515 * B ), m = Math.cbrt( 0.2119 * R + 0.6807 * G + 0.1074 * B ), s = Math.cbrt( 0.0883 * R + 0.2817 * G + 0.6300 * B ); return [ 0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s ]; }
export function pixels( map ) { const im = map.image, w = Math.min( 1024, im.width ), h = Math.round( w * im.height / im.width ), c = new OffscreenCanvas( w, h ), x = c.getContext( '2d', { willReadFrequently: true } ); x.drawImage( im, 0, 0, w, h ); const d = x.getImageData( 0, 0, w, h ).data; return ( u, v ) => { u -= Math.floor( u ); v -= Math.floor( v ); const y = map.flipY ? 1 - v : v, i = ( Math.min( h - 1, y * h | 0 ) * w + Math.min( w - 1, u * w | 0 ) ) * 4; return [ d[ i ], d[ i + 1 ], d[ i + 2 ] ]; }; }
const middle = ( L ) => L.sort( ( a, b ) => a - b )[ L.length >> 1 ];

/** marks: the eight points around the eyes (rest space). -> { keep: [ Uint8Array per part ], skin, hair, eyes } */
export function peel( avatar, marks ) {
  const head = avatar.head, eyeY = marks.reduce( ( s, m ) => s + m[ 1 ], 0 ) / 8, xs = marks.map( ( m ) => m[ 0 ] ), left = Math.min( ...xs ), right = Math.max( ...xs ), cx = ( left + right ) / 2, span = right - left, front = Math.max( ...marks.map( ( m ) => m[ 2 ] ) ), tall = Math.max( ...marks.map( ( m ) => m[ 1 ] ) ) - Math.min( ...marks.map( ( m ) => m[ 1 ] ) );
  const under = new Set(); head.traverse( ( o ) => under.add( o ) ); const out = { marks, keep: [], like: [], pale: [], eyeY, span, cx, front, tall }, tris = [], cheek = [ [], [], [] ], back = [];
  for ( const p of avatar.parts ) {
    const g = p.sourceGeometry, R = g.attributes.aRest, I = g.attributes.skinIndex, W = g.attributes.skinWeight, uv = g.attributes.uv, ix = g.index.array, B = p.mesh.skeleton.bones, n = ix.length / 3, at = pixels( p.map ), T = { n, ix, R, mine: new Uint8Array( n ), hand: new Uint8Array( n ), col: new Array( n ), mid: new Float32Array( n * 3 ) }; tris.push( T );
    for ( let t = 0; t < n; t ++ ) {
      let own = 0; const m = [ 0, 0, 0 ]; let u = 0, v = 0; for ( let k = 0; k < 3; k ++ ) { const i = ix[ t * 3 + k ]; for ( let q = 0; q < 4; q ++ ) if ( under.has( B[ I.getComponent( i, q ) ] ) ) own += W.getComponent( i, q ); m[ 0 ] += R.getX( i ) / 3; m[ 1 ] += R.getY( i ) / 3; m[ 2 ] += R.getZ( i ) / 3; u += uv.getX( i ) / 3; v += uv.getY( i ) / 3; }
      T.mid.set( m, t * 3 ); T.mine[ t ] = own > 0.9 ? 1 : 0; T.hand[ t ] = /hand|finger|thumb|index/i.test( B[ I.getX( ix[ t * 3 ] ) ].name ) ? 1 : 0; const c = T.col[ t ] = tone( ...at( u, v ) );
      // cheeks: just below the eyes, on the front
      if ( T.mine[ t ] && Math.abs( m[ 0 ] - cx ) < span * 0.2 && m[ 1 ] < eyeY - tall * 0.3 && m[ 1 ] > eyeY - tall * 1.3 && m[ 2 ] > front - span * 0.35 ) c.forEach( ( x, k ) => cheek[ k ].push( x ) );
      if ( T.mine[ t ] && m[ 2 ] < front - span * 0.9 && m[ 1 ] > eyeY ) back.push( c );
    }
  }
  const skin = out.skin = cheek.map( middle ), hair = out.hair = [ 0, 1, 2 ].map( ( k ) => middle( back.map( ( c ) => c[ k ] ) ) );
  const far = ( a, b ) => Math.hypot( ( a[ 0 ] - b[ 0 ] ) * 0.35, a[ 1 ] - b[ 1 ], a[ 2 ] - b[ 2 ] ), gap = far( skin, hair ), dark = ( a ) => a[ 0 ] < skin[ 0 ] - 0.3;
  const near = ( c ) => far( c, hair ) < Math.min( 0.055, gap * 0.8 ), vivid = Math.hypot( hair[ 1 ], hair[ 2 ] ) > 0.05;
  const isSkin = ( c ) => ! dark( c ) && far( c, skin ) < Math.min( 0.05, far( c, hair ) * 0.9 );
  // the front of the bare face, as a height over x and y, from its skin
  const N = 48, box = [ cx - span, eyeY - span * 1.1, span * 2, span * 2 ], face = new Float32Array( N * N ).fill( - 9 );
  const cell = ( x, y ) => { const i = Math.floor( ( x - box[ 0 ] ) / box[ 2 ] * N ), j = Math.floor( ( y - box[ 1 ] ) / box[ 3 ] * N ); return i < 0 || j < 0 || i >= N || j >= N ? - 1 : j * N + i; };
  for ( const T of tris ) for ( let t = 0; t < T.n; t ++ ) if ( T.mine[ t ] && isSkin( T.col[ t ] ) ) { const c = cell( T.mid[ t * 3 ], T.mid[ t * 3 + 1 ] ); if ( c >= 0 ) face[ c ] = Math.max( face[ c ], T.mid[ t * 3 + 2 ] ); }
  const eyeBoxes = [ marks.slice( 0, 4 ), marks.slice( 4 ) ].map( ( m ) => { const x = m.map( ( p ) => p[ 0 ] ), y = m.map( ( p ) => p[ 1 ] ), z = m.map( ( p ) => p[ 2 ] ), w = Math.max( ...x ) - Math.min( ...x ), h = Math.max( ...y ) - Math.min( ...y ); return [ Math.min( ...x ) - w * 0.22, Math.max( ...x ) + w * 0.22, Math.min( ...y ) - h * 0.25, Math.max( ...y ) + h * 0.4, Math.min( ...z ) - w * 0.5, Math.max( ...z ) + w * 0.1 ]; } );
  for ( const T of tris ) {
    const keep = new Uint8Array( T.n ); for ( let t = 0; t < T.n; t ++ ) {
      if ( ! T.mine[ t ] ) { keep[ t ] = 1; continue; } const x = T.mid[ t * 3 ], y = T.mid[ t * 3 + 1 ], z = T.mid[ t * 3 + 2 ];
      if ( isSkin( T.col[ t ] ) ) { keep[ t ] = 1; continue; }
      if ( eyeBoxes.some( ( b ) => x > b[ 0 ] && x < b[ 1 ] && y > b[ 2 ] && y < b[ 3 ] && z > b[ 4 ] && z < b[ 5 ] ) && ! ( near( T.col[ t ] ) && eyeBoxes.every( ( b, q ) => { const m = marks.slice( q * 4, q * 4 + 4 ), a = Math.min( m[ 0 ][ 0 ], m[ 1 ][ 0 ] ), e = Math.max( m[ 0 ][ 0 ], m[ 1 ][ 0 ] ); const o = vivid ? 0 : ( e - a ) * 0.13; return x < a - o || x > e + o; } ) ) ) { keep[ t ] = 1; continue; }
      if ( Math.abs( x - cx ) < span * 0.4 && y < eyeY - tall * 0.5 && y > eyeY - span * 1.1 && z > front - span * 0.4 ) { const c = cell( x, y ); if ( c >= 0 && z < face[ c ] + span * 0.03 ) keep[ t ] = 1; } // nose, mouth
    }
    if ( vivid ) for ( let t = 0; t < T.n; t ++ ) if ( T.hand[ t ] && near( T.col[ t ] ) ) keep[ t ] = 0; // ends of hair that were stuck to a hand
    if ( vivid ) { // long hair often hangs on the arms and the back: follow it down by its colour (not when it is black, grey or white, like clothes)
      const edge = new Map(); for ( let t = 0; t < T.n; t ++ ) for ( let k = 0; k < 3; k ++ ) { const a = T.ix[ t * 3 + k ]; let L = edge.get( a ); if ( ! L ) edge.set( a, L = [] ); L.push( t ); }
      const todo = []; for ( let t = 0; t < T.n; t ++ ) if ( ! keep[ t ] ) todo.push( t ); while ( todo.length ) { const t = todo.pop(); for ( let k = 0; k < 3; k ++ ) for ( const o of edge.get( T.ix[ t * 3 + k ] ) ) if ( keep[ o ] && ! T.mine[ o ] && near( T.col[ o ] ) ) { keep[ o ] = 0; todo.push( o ); } }
    }
    // islands: only what hangs together with the face or the body stays
    const id = new Map(), pid = new Int32Array( T.R.count ), key = V(); for ( let i = 0; i < T.R.count; i ++ ) { key.fromBufferAttribute( T.R, i ); const s = `${ Math.round( key.x * 2e4 ) },${ Math.round( key.y * 2e4 ) },${ Math.round( key.z * 2e4 ) }`; let q = id.get( s ); if ( q === undefined ) id.set( s, q = id.size ); pid[ i ] = q; }
    const up = Int32Array.from( { length: id.size }, ( _, i ) => i ), root = ( i ) => { while ( up[ i ] !== i ) i = up[ i ] = up[ up[ i ] ]; return i; }, count = new Map(), like = new Map();
    for ( let t = 0; t < T.n; t ++ ) if ( keep[ t ] ) { const a = root( pid[ T.ix[ t * 3 ] ] ); for ( const k of [ 1, 2 ] ) { const b = root( pid[ T.ix[ t * 3 + k ] ] ); if ( a !== b ) up[ b ] = a; } }
    for ( let t = 0; t < T.n; t ++ ) if ( keep[ t ] ) { const a = root( pid[ T.ix[ t * 3 ] ] ); count.set( a, ( count.get( a ) || 0 ) + 1 ); if ( near( T.col[ t ] ) ) like.set( a, ( like.get( a ) || 0 ) + 1 ); }
    for ( let t = 0; t < T.n; t ++ ) if ( keep[ t ] ) { const a = root( pid[ T.ix[ t * 3 ] ] ), c = count.get( a ); if ( c < T.n * 0.02 && ( T.mine[ t ] || ( like.get( a ) || 0 ) > c * 0.4 ) ) keep[ t ] = 0; }
    out.pale.push( Float32Array.from( T.col, ( c ) => c[ 0 ] - skin[ 0 ] ) ); out.keep.push( keep ); out.like.push( Uint8Array.from( T.col, ( c ) => Math.hypot( c[ 1 ] - hair[ 1 ], c[ 2 ] - hair[ 2 ] ) < 0.07 ? 1 : 0 ) ); // like: of the colour of the hair, in light or shade
  }
  out.gap = gap; return out;
}
