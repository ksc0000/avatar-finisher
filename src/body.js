// Finds the hips and legs of any humanoid from bone names and skin weights, and builds clean closed tubes
// around them. AI-made meshes have folds and holes that tear cloth apart; the tubes do not.
import * as THREE from 'three';

const V = () => new THREE.Vector3(), side = { L: /left|(^|[_.\-: ])l([_.\-: ]|$)/i, R: /right|(^|[_.\-: ])r([_.\-: ]|$)/i };
const at = ( b ) => b.getWorldPosition( V() );

export function findBones( bones ) {
  const pick = ( S, re, not ) => bones.find( ( b ) => side[ S ].test( b.name ) && re.test( b.name ) && ! ( not && not.test( b.name ) ) ), o = { hips: bones.find( ( b ) => /hips|pelvis/i.test( b.name ) ) };
  for ( const S of [ 'L', 'R' ] ) {
    o[ 'up' + S ] = pick( S, /up(per)?_?leg|thigh/i, /twist|roll/i ); o[ 'low' + S ] = pick( S, /leg|calf|shin|knee/i, /up|thigh|twist|roll/i ); o[ 'foot' + S ] = pick( S, /foot|ankle/i );
    o[ 'arm' + S ] = pick( S, /arm/i, /fore|lower|twist|roll/i ); o[ 'hand' + S ] = pick( S, /hand|wrist/i, /thumb|index|middle|ring|pinky|little|finger|end/i );
  }
  o.legs = [ 'hips', 'upL', 'upR', 'lowL', 'lowR', 'footL', 'footR' ].every( ( k ) => o[ k ] ); return o;
}

// radius of the convex outline of 2D points, seen from the origin, for n directions
function hull( pts, n ) {
  const p = pts.slice().sort( ( a, b ) => a[ 0 ] - b[ 0 ] || a[ 1 ] - b[ 1 ] ), cross = ( o, a, b ) => ( a[ 0 ] - o[ 0 ] ) * ( b[ 1 ] - o[ 1 ] ) - ( a[ 1 ] - o[ 1 ] ) * ( b[ 0 ] - o[ 0 ] );
  const half = ( L ) => { const h = []; for ( const q of L ) { while ( h.length > 1 && cross( h.at( - 2 ), h.at( - 1 ), q ) <= 0 ) h.pop(); h.push( q ); } h.pop(); return h; }, H = [ ...half( p ), ...half( p.reverse() ) ], r = new Float32Array( n );
  for ( let i = 0; i < n; i ++ ) {
    const a = ( i + 0.5 ) / n * 2 * Math.PI, dx = Math.cos( a ), dz = Math.sin( a );
    for ( let k = 0; k < H.length; k ++ ) { const A = H[ k ], B = H[ ( k + 1 ) % H.length ], ex = B[ 0 ] - A[ 0 ], ez = B[ 1 ] - A[ 1 ], det = ex * dz - ez * dx; if ( Math.abs( det ) < 1e-12 ) continue; const t = ( ex * A[ 1 ] - ez * A[ 0 ] ) / det, u = ( dx * A[ 1 ] - dz * A[ 0 ] ) / det; if ( t > 0 && u >= - 1e-6 && u <= 1 + 1e-6 ) r[ i ] = Math.max( r[ i ], t ); }
  }
  return r;
}

export class Body { // sampled in the rest pose, in world units
  constructor( avatar, B ) {
    this.B = B; const under = ( b, top ) => { for ( ; b; b = b.parent ) if ( b === top ) return true; return false; };
    this.kind = ( b ) => under( b, B.footL ) || under( b, B.footR ) ? 'foot' : under( b, B.lowL ) ? 'lowL' : under( b, B.lowR ) ? 'lowR' : under( b, B.upL ) ? 'upL' : under( b, B.upR ) ? 'upR' : under( b, B.armL ) || under( b, B.armR ) ? 'arm' : 'trunk';
    this.parts = avatar.parts.filter( ( p ) => p.mesh.isSkinnedMesh ); this.own = []; this.at = []; this.part = []; const P = [], v = V();
    this.parts.forEach( ( { mesh, sourceGeometry: g }, k ) => {
      const kinds = mesh.skeleton.bones.map( this.kind ); mesh.skeleton.update();
      for ( let i = 0; i < g.attributes.position.count; i ++ ) { v.fromBufferAttribute( g.attributes.position, i ); mesh.applyBoneTransform( i, v ).applyMatrix4( mesh.matrixWorld ); P.push( v.x, v.y, v.z ); this.own.push( k ); this.at.push( i ); this.part.push( kinds[ this.main( g, i ) ] ); }
    } );
    this.P = Float32Array.from( P ); this.n = this.at.length;
  }
  main( g, i ) { const w = g.attributes.skinWeight, s = g.attributes.skinIndex; let b = 0; for ( let k = 1; k < 4; k ++ ) if ( w.getComponent( i, k ) > w.getComponent( i, b ) ) b = k; return s.getComponent( i, b ); }
  isTrunk( i ) { return this.part[ i ] !== 'arm' && this.part[ i ] !== 'foot'; }

  // convex outline at height y, as radii around (cx, cz)
  ring( y, n, c, band = 0.013 ) {
    const { P } = this, near = []; let cx = 0, cz = 0;
    for ( let i = 0; i < this.n; i ++ ) if ( Math.abs( P[ 3 * i + 1 ] - y ) < band && this.isTrunk( i ) ) { near.push( [ P[ 3 * i ], P[ 3 * i + 2 ] ] ); cx += P[ 3 * i ]; cz += P[ 3 * i + 2 ]; }
    if ( near.length < 12 && band < 0.1 ) return this.ring( y, n, c, band * 2 );
    if ( c ) ( { cx, cz } = c ); else { cx /= near.length || 1; cz /= near.length || 1; }
    return { cx, cz, r: near.length < 3 ? new Float32Array( n ).fill( 0.05 ) : hull( near.map( ( [ x, z ] ) => [ x - cx, z - cz ] ), n ) };
  }
  waist() { const h = at( this.B.hips ).y; let best = h + 0.05, m = 1e9; for ( let y = h + 0.01; y < h + 0.22; y += 0.01 ) { const q = this.ring( y, 32 ).r.reduce( ( a, b ) => a + b ) / 32; if ( q > 0.03 && q < m - 0.0005 ) { m = q; best = y; } } return best; }

  // room: how far each shin and lower thigh may reach towards the other leg (see Skirt.passing)
  proxies( waist, room ) {
    const { B, P } = this, N = 90, K = 9, out = [], c = this.ring( waist, N ), hipY = ( at( B.upL ).y + at( B.upR ).y ) / 2, leg = at( B.upL ).distanceTo( at( B.lowL ) ), y1 = waist - 0.015; // ends below the band: pushing against the pinned rows would make a lip
    const belly = []; for ( let i = 0; i < this.n; i ++ ) if ( this.part[ i ] === 'trunk' ) belly.push( P[ 3 * i + 1 ] ); belly.sort( ( a, b ) => a - b ); const y0 = Math.max( hipY - leg * 0.6, Math.min( hipY - leg * 0.12, belly[ Math.floor( belly.length * 0.01 ) ] ?? 9 ) ); this.round = y0 < hipY - leg * 0.2; // round bodies hang below the hip joints
    const R = Array.from( { length: K + 1 }, ( _, k ) => this.ring( y0 + ( y1 - y0 ) * k / K, N, c ).r );
    for ( let p = 0; p < 3; p ++ ) for ( let k = 1; k < K; k ++ ) for ( let s = 0; s < N; s ++ ) R[ k ][ s ] = Math.max( R[ k ][ s ], ( R[ k - 1 ][ s ] + R[ k + 1 ][ s ] ) / 2 ); // no dents to catch the cloth
    out.push( tube( R.map( ( r, k ) => Array.from( { length: N / 3 }, ( _, j ) => { const s = j * 3, a = ( s + 0.5 ) / N * 2 * Math.PI, q = r[ s ] * ( k === 0 ? 0.55 : k === 1 ? 0.85 : 0.985 - 0.045 * Math.max( 0, k / K - 0.7 ) / 0.3 ); return new THREE.Vector3( c.cx + q * Math.cos( a ), y0 + ( y1 - y0 ) * k / K, c.cz + q * Math.sin( a ) ); } ) ), B.hips ) );
    const half = at( B.upL ).distanceTo( at( B.upR ) ) / 2;
    for ( const S of [ 'L', 'R' ] ) for ( const [ n, to ] of [ [ 'up', 'low' ], [ 'low', 'foot' ] ] ) {
      const a = at( B[ n + S ] ), ax = at( B[ to + S ] ).sub( a ), L = ax.length(), M = 10, near = Array.from( { length: M + 1 }, () => [] ), d = V(); ax.normalize(); const u = new THREE.Vector3( 0, 0, 1 ).cross( ax ).normalize(), w = ax.clone().cross( u );
      for ( let i = 0; i < this.n; i ++ ) if ( this.part[ i ] === n + S ) { d.fromArray( P, 3 * i ).sub( a ); const h = d.dot( ax ), k = Math.round( h / L * M ); if ( k >= 0 && k <= M ) near[ k ].push( d.addScaledVector( ax, - h ).length() ); }
      const r = near.map( ( q ) => q.length ? Math.min( q.sort( ( x, y ) => x - y )[ Math.floor( q.length * 0.97 ) ], half * 1.9 ) : 0 ); for ( let k = 0; k <= M; k ++ ) if ( ! r[ k ] ) r[ k ] = r[ k - 1 ] || r.find( ( x ) => x ) || 0.06;
      for ( let p = 0; p < 3; p ++ ) for ( let k = 1; k < M; k ++ ) r[ k ] = Math.max( r[ k ], ( r[ k - 1 ] + r[ k + 1 ] ) / 2 );
      // the inner side is flat, so that two passing legs never pinch the cloth between them
      const inner = Math.sign( at( B[ n + ( S === 'L' ? 'R' : 'L' ) ] ).sub( a ).dot( u ) ) || 1, flat = ( h ) => n === 'low' ? room : Math.max( room, half - 0.004 + ( room - half ) * Math.min( 1, Math.max( 0, h / L ) * 1.6 ) );
      const ring = ( h, q ) => Array.from( { length: 18 }, ( _, s ) => a.clone().addScaledVector( ax, h ).addScaledVector( u, inner * Math.min( flat( h ), inner * q * Math.cos( s / 9 * Math.PI ) ) ).addScaledVector( w, q * Math.sin( s / 9 * Math.PI ) ) );
      out.push( tube( [ ring( - 0.03, r[ 0 ] * 0.6 ), ...r.map( ( q, k ) => ring( L * k / M, q ) ), ring( L + 0.03, r[ M ] * 0.6 ) ], B[ n + S ] ) );
    }
    return out;
  }
}

export function segments( p, q, r, s ) { // least distance between the segments pq and rs
  const u = q.clone().sub( p ), v = s.clone().sub( r ), w = p.clone().sub( r ), a = u.dot( u ), b = u.dot( v ), c = v.dot( v ), d = u.dot( w ), e = v.dot( w ), clip = ( x ) => Math.min( 1, Math.max( 0, x ) ), D = a * c - b * b;
  let i = D > 1e-9 ? clip( ( b * e - c * d ) / D ) : 0; const j = clip( ( b * i + e ) / c ); i = clip( ( b * j - d ) / a ); return p.clone().addScaledVector( u, i ).distanceTo( r.clone().addScaledVector( v, j ) );
}

function tube( rings, bone ) { // closed, facing outwards, fixed to a bone; never drawn
  const n = rings[ 0 ].length, p = [], ix = []; rings.forEach( ( r ) => r.forEach( ( q ) => p.push( q.x, q.y, q.z ) ) );
  for ( let r = 0; r + 1 < rings.length; r ++ ) for ( let s = 0; s < n; s ++ ) { const A = r * n + s, B = r * n + ( s + 1 ) % n; ix.push( A, B, A + n, B, B + n, A + n ); }
  [ 0, rings.length - 1 ].forEach( ( r, e ) => { const c = p.length / 3, m = rings[ r ].reduce( ( q, x ) => q.add( x ), V() ).divideScalar( n ); p.push( m.x, m.y, m.z ); for ( let s = 0; s < n; s ++ ) { const A = r * n + s, B = r * n + ( s + 1 ) % n; e ? ix.push( A, B, c ) : ix.push( B, A, c ); } } );
  const A = V(), B = V(), C = V(); let vol = 0; for ( let i = 0; i < ix.length; i += 3 ) { A.fromArray( p, 3 * ix[ i ] ); B.fromArray( p, 3 * ix[ i + 1 ] ); C.fromArray( p, 3 * ix[ i + 2 ] ); vol += A.dot( B.cross( C ) ); }
  if ( vol < 0 ) for ( let i = 0; i < ix.length; i += 3 ) [ ix[ i ], ix[ i + 1 ] ] = [ ix[ i + 1 ], ix[ i ] ];
  const g = new THREE.BufferGeometry(); g.setAttribute( 'position', new THREE.Float32BufferAttribute( p, 3 ) ); g.setIndex( ix ); g.applyMatrix4( bone.matrixWorld.clone().invert() );
  const m = new THREE.Mesh( g ); m.visible = false; m.userData.bone = bone; return m;
}
