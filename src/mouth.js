// Opens and shuts the mouth of a finished model that was never prepared for it. Works on the rest pose, before skinning.
// Two kinds of mouth:
//   shut  the skin is cut open along the line of the lips; the lower lip and the chin drop, and an inside is added behind
//   open  the model was made with its mouth open; the lower lip is pulled up to shut it
// All sizes below are shares of hw, half the width of the mouth.
import * as THREE from 'three';
import { restPositions } from './geometry.js';

const sm = ( t ) => { t = Math.min( 1, Math.max( 0, t ) ); return t * t * ( 3 - 2 * t ); };

/** smooth height over x through a few points, never beyond them (monotone cubic) */
export function lipCurve( points ) {
  const P = [ ...points ].sort( ( a, b ) => a[ 0 ] - b[ 0 ] ), n = P.length, d = [], m = [];
  for ( let i = 0; i < n - 1; i ++ ) d.push( ( P[ i + 1 ][ 1 ] - P[ i ][ 1 ] ) / Math.max( 1e-6, P[ i + 1 ][ 0 ] - P[ i ][ 0 ] ) );
  for ( let i = 0; i < n; i ++ ) m.push( i === 0 ? d[ 0 ] : i === n - 1 ? d[ n - 2 ] : d[ i - 1 ] * d[ i ] <= 0 ? 0 : 2 * d[ i - 1 ] * d[ i ] / ( d[ i - 1 ] + d[ i ] ) );
  return ( x ) => {
    if ( x <= P[ 0 ][ 0 ] ) return P[ 0 ][ 1 ]; if ( x >= P[ n - 1 ][ 0 ] ) return P[ n - 1 ][ 1 ];
    let i = 0; while ( x > P[ i + 1 ][ 0 ] ) i ++; const h = Math.max( 1e-6, P[ i + 1 ][ 0 ] - P[ i ][ 0 ] ), t = ( x - P[ i ][ 0 ] ) / h, u = 1 - t;
    return P[ i ][ 1 ] * ( 1 + 2 * t ) * u * u + P[ i + 1 ][ 1 ] * t * t * ( 3 - 2 * t ) + m[ i ] * h * t * u * u - m[ i + 1 ] * h * t * t * u;
  };
}

// the attributes of a geometry; new vertices go to the end, the old ones keep their numbers
class Points {
  constructor( g, rest ) {
    this.n = this.first = g.attributes.position.count; this.A = {};
    for ( const [ k, a ] of Object.entries( g.attributes ) ) { const s = a.itemSize, base = new Float32Array( a.count * s ); for ( let i = 0; i < a.count; i ++ ) for ( let c = 0; c < s; c ++ ) base[ i * s + c ] = a.getComponent( i, c ); this.A[ k ] = { s, base, more: [] }; }
    this.A.rest = { s: 3, base: rest, more: [] };
  }
  get( k, i, c ) { const { s, base, more } = this.A[ k ], o = i * s + c; return o < base.length ? base[ o ] : more[ o - base.length ]; }
  x( i ) { return this.get( 'rest', i, 0 ); } y( i ) { return this.get( 'rest', i, 1 ); } z( i ) { return this.get( 'rest', i, 2 ); }
  copy( i ) { for ( const k in this.A ) for ( let c = 0; c < this.A[ k ].s; c ++ ) this.A[ k ].more.push( this.get( k, i, c ) ); return this.n ++; }
  between( a, b, t ) {
    for ( const k in this.A ) { if ( k === 'skinIndex' || k === 'skinWeight' ) continue; for ( let c = 0; c < this.A[ k ].s; c ++ ) this.A[ k ].more.push( this.get( k, a, c ) * ( 1 - t ) + this.get( k, b, c ) * t ); }
    if ( this.A.skinIndex ) {
      const W = new Map(); for ( let c = 0; c < 4; c ++ ) for ( const [ v, f ] of [ [ a, 1 - t ], [ b, t ] ] ) { const j = this.get( 'skinIndex', v, c ); W.set( j, ( W.get( j ) || 0 ) + this.get( 'skinWeight', v, c ) * f ); }
      const L = [ ...W ].sort( ( p, q ) => q[ 1 ] - p[ 1 ] ).slice( 0, 4 ), s = L.reduce( ( p, q ) => p + q[ 1 ], 0 ) || 1; for ( let c = 0; c < 4; c ++ ) { this.A.skinIndex.more.push( L[ c ]?.[ 0 ] ?? 0 ); this.A.skinWeight.more.push( ( L[ c ]?.[ 1 ] ?? 0 ) / s ); }
    }
    return this.n ++;
  }
  all( k ) { const { base, more } = this.A[ k ], o = new Float32Array( base.length + more.length ); o.set( base ); o.set( more, base.length ); return o; }
}

/** splits the edges for which where( a, b ) gives a place between 0 and 1; neighbours stay joined */
function split( P, I, where ) {
  const cache = new Map(), out = [], mid = ( a, b ) => { if ( a > b ) [ a, b ] = [ b, a ]; const k = a + '_' + b; if ( cache.has( k ) ) return cache.get( k ); const t = where( a, b ), id = t ? P.between( a, b, t ) : - 1; cache.set( k, id ); return id; };
  const far = ( a, b ) => ( P.x( a ) - P.x( b ) ) ** 2 + ( P.y( a ) - P.y( b ) ) ** 2 + ( P.z( a ) - P.z( b ) ) ** 2;
  for ( let i = 0; i < I.length; i += 3 ) {
    let [ a, b, c ] = [ I[ i ], I[ i + 1 ], I[ i + 2 ] ], x = mid( a, b ), y = mid( b, c ), z = mid( c, a ); const m = ( x >= 0 ) + ( y >= 0 ) + ( z >= 0 );
    if ( ! m ) { out.push( a, b, c ); continue; } if ( m === 3 ) { out.push( a, x, z, x, b, y, z, y, c, x, y, z ); continue; }
    while ( ! ( x >= 0 && ( m === 1 || y >= 0 ) ) ) [ a, b, c, x, y, z ] = [ b, c, a, y, z, x ];
    if ( m === 1 ) out.push( a, x, c, x, b, c ); else { out.push( x, b, y ); far( a, y ) < far( x, c ) ? out.push( a, x, y, a, y, c ) : out.push( a, x, c, x, y, c ); }
  }
  return out;
}

/** shape: { open, line: [[x,y,z]…] corner to corner along the lips (upper lip when open), lower: [[x,y,z]…] when open } in the rest pose, metres */
export class Mouth {
  constructor( avatar, shape ) { // call with the character in its rest pose
    this.avatar = avatar; this.shape = shape; const L = shape.line, a = L[ 0 ], b = L.at( - 1 );
    this.cx = ( a[ 0 ] + b[ 0 ] ) / 2; const hw = this.hw = Math.max( 0.004, Math.abs( b[ 0 ] - a[ 0 ] ) / 2 ); this.upper = lipCurve( L ); this.yc = this.upper( this.cx );
    if ( shape.open ) {
      const low = lipCurve( [ a, ...shape.lower, b ] ), flat = lipCurve( [ a, L[ L.length >> 1 ], b ] ); this.lower = ( x ) => Math.min( this.upper( x ), low( x ) ); this.chin = ( x ) => this.lower( x ) - 0.3 * ( this.upper( x ) - this.lower( x ) ); this.flat = flat;
      this.yc = ( this.yc + this.lower( this.cx ) ) / 2;
    }
    this.front = Math.min( a[ 2 ], b[ 2 ] ) - 0.9 * hw; this.open = this.wide = 0; this.size = 1; this.skins = [];
    for ( const p of avatar.parts ) if ( ! p.hair ) for ( const g of new Set( [ p.sourceGeometry, p.geometry ] ) ) { const s = this.prepare( p.mesh, g ); if ( s ) { s.puffy = g !== p.sourceGeometry; this.skins.push( s ); } } // puffy: the clay look swells a few millimetres
    if ( ! this.skins.length ) { this.dispose(); throw new Error( 'NO_SKIN' ); }
    if ( ! shape.open ) this.inside(); this.set( 0, 0, true );
  }
  near( P, a, b, r ) { const x = ( P.x( a ) + P.x( b ) ) / 2 - this.cx, y = ( P.y( a ) + P.y( b ) ) / 2 - this.yc + 0.15 * this.hw, tall = this.shape.open ? 0.8 : 1.2; return ( P.z( a ) + P.z( b ) ) / 2 > this.front && Math.hypot( x, y * tall ) < this.hw * r; }
  prepare( mesh, g ) {
    const { hw, cx, upper, front } = this, was = { index: g.index, attributes: { ...g.attributes } }, had = mesh.geometry; let rest = g.attributes.aRest?.array; if ( ! rest ) { mesh.geometry = g; rest = restPositions( mesh ); mesh.geometry = had; }
    const P = new Points( g, rest ), index = g.index ? g.index.array : Uint32Array.from( { length: P.n }, ( _, i ) => i ), far = []; let I = [];
    for ( let i = 0; i < index.length; i += 3 ) { const t = [ index[ i ], index[ i + 1 ], index[ i + 2 ] ]; ( t.some( ( v ) => rest[ v * 3 + 2 ] > front - hw && Math.hypot( rest[ v * 3 ] - cx, rest[ v * 3 + 1 ] - this.yc ) < hw * 4 ) ? I : far ).push( ...t ); }
    const len = ( a, b ) => Math.hypot( P.x( a ) - P.x( b ), P.y( a ) - P.y( b ), P.z( a ) - P.z( b ) ); if ( ! I.length ) return null;
    for ( let p = 0; p < 6; p ++ ) I = split( P, I, ( a, b ) => this.near( P, a, b, 1.6 ) && len( a, b ) > hw * 0.09 ? 0.5 : 0 );
    const low = new Set(), on = new Set(), cut = [];
    if ( ! this.shape.open ) {
      const eps = 0.002 * hw, F = new Map(), side = ( i ) => { if ( ! F.has( i ) ) { const d = P.y( i ) - upper( P.x( i ) ); F.set( i, Math.abs( d ) < eps ? 0 : d ); } return F.get( i ); };
      I = split( P, I, ( a, b ) => { const p = side( a ), q = side( b ); if ( p * q >= 0 || ! this.near( P, a, b, 1.3 ) ) return 0; F.set( P.n, 0 ); return p / ( p - q ); } );
      const twin = new Map(); for ( let i = 0; i < I.length; i += 3 ) {
        const t = [ I[ i ], I[ i + 1 ], I[ i + 2 ] ]; if ( ! this.near( P, t[ 0 ], t[ 1 ], 3 ) || side( t[ 0 ] ) + side( t[ 1 ] ) + side( t[ 2 ] ) >= 0 ) continue;
        for ( let c = 0; c < 3; c ++ ) { const v = t[ c ]; if ( side( v ) === 0 ) { on.add( v ); if ( ! twin.has( v ) ) { const id = P.copy( v ); twin.set( v, id ); F.set( id, 0 ); } I[ i + c ] = twin.get( v ); } low.add( I[ i + c ] ); }
      }
      for ( const v of on ) cut.push( [ P.x( v ), P.z( v ) ] );
    }
    // which points follow, and how much. The jaw belongs to the head: collars and scarves stay where they are
    const bones = mesh.isSkinnedMesh ? mesh.skeleton.bones : [], head = this.avatar.head, own = bones.map( ( b ) => { for ( let o = b; o; o = o.parent ) if ( o === head ) return true; return ! head; } );
    const ofHead = ( i ) => { if ( ! bones.length ) return 1; let w = 0; for ( let c = 0; c < 4; c ++ ) if ( own[ P.get( 'skinIndex', i, c ) ] ) w += P.get( 'skinWeight', i, c ); return sm( ( w - 0.25 ) / 0.6 ); };
    const seen = new Set( I ), ids = [], data = [], hx = hw * 0.94, x0 = cx - hw, x1 = cx + hw;
    for ( const i of seen ) {
      const x = P.x( i ), y = P.y( i ), z = P.z( i ); if ( z < front ) continue; const u = upper( x ), yy = y - u, a = Math.abs( x - cx ); let w = 0, rest = 0, lift = 0;
      const lip = Math.exp( - ( ( yy / ( 0.32 * hw ) ) ** 2 ) ) * sm( ( 1.35 - a / hw ) / 0.6 );
      if ( ! this.shape.open ) {
        if ( low.has( i ) || ( yy < 0 && ! on.has( i ) ) ) { const d = Math.max( 0, - yy ) / hw, b = hx * ( 1 + 0.9 * sm( d / 0.9 ) ); w = Math.max( 0, 1 - ( a / b ) ** 3 ) * ( 1 - sm( ( d - 0.45 ) / 1.6 ) ) * sm( ( z - front ) / ( 0.6 * hw ) ); }
        else lift = Math.max( 0, 1 - ( a / hx ) ** 3 ) * ( 1 - sm( yy / ( 0.7 * hw ) ) );
      } else if ( x > x0 && x < x1 && yy < 0 ) {
        const l = this.lower( x ), ch = this.chin( x ), under = sm( ( l - y ) / Math.max( 1e-4, l - ch ) ); rest = u - l; const t = rest < 1e-4 ? 0 : Math.min( 1, - yy / rest ); rest += ( this.flat( x ) - u ) * under; w = t * ( 1 - sm( ( ch - y ) / ( 0.75 * hw ) ) );
      }
      const h = w || lift || lip > 0.02 ? ofHead( i ) : 0; if ( h * Math.max( w, lift, lip ) > 1e-3 ) { ids.push( i ); data.push( x - cx, w * h, rest, lip * h, lift * h ); }
    }
    // world shifts -> the space of the vertices (the head is rigid, one matrix does)
    const M = mesh.matrixWorld.clone(); if ( bones.length ) { const k = Math.max( 0, bones.indexOf( head ) ); M.multiply( mesh.bindMatrixInverse ).multiply( bones[ k ].matrixWorld ).multiply( mesh.skeleton.boneInverses[ k ] ).multiply( mesh.bindMatrix ); }
    const into = new THREE.Matrix3().setFromMatrix4( M ).invert().elements;
    g.dispose(); for ( const k in P.A ) if ( k !== 'rest' ) { const all = P.all( k ), s = P.A[ k ].s; g.setAttribute( k, k === 'skinIndex' ? new THREE.BufferAttribute( Uint16Array.from( all ), s ) : new THREE.BufferAttribute( all, s ) ); }
    const n = far.length, list = new Uint32Array( n + I.length ); list.set( far ); list.set( I, n ); g.setIndex( new THREE.BufferAttribute( list, 1 ) ); g.attributes.position.setUsage( THREE.DynamicDrawUsage );
    return { mesh, g, was, cut, count: P.first, ids: Uint32Array.from( ids ), data: Float32Array.from( data ), start: Float32Array.from( ids.flatMap( ( i ) => [ 0, 1, 2 ].map( ( c ) => P.get( 'position', i, c ) ) ) ), into };
  }
  // ---------- the inside: a dark hollow, a tongue and a row of upper teeth, all fixed to the head
  inside() {
    const { hw, cx, avatar } = this, N = 48, M = 14, hx = hw * 0.94;
    for ( const s of this.skins ) { // depth of the lips from corner to corner
      if ( ! s.cut.length ) continue; const z = s.z = []; for ( let i = 0; i <= N; i ++ ) { const x = cx - hx + 2 * hx * i / N; let m = - 1e9; for ( const c of s.cut ) if ( Math.abs( c[ 0 ] - x ) < 0.07 * hw ) m = Math.max( m, c[ 1 ] ); z.push( m ); }
      const known = z.filter( ( v ) => v > - 1e8 ), back = known.length ? Math.min( ...known ) : this.front; for ( let i = 0; i <= N; i ++ ) if ( z[ i ] < - 1e8 ) z[ i ] = back;
      for ( let p = 0; p < 3; p ++ ) for ( let i = 1; i < N; i ++ ) z[ i ] = Math.min( z[ i ], ( z[ i - 1 ] + z[ i + 1 ] ) / 2 + 0.02 * hw );
    }
    const sheet = ( n, m, color ) => { const g = new THREE.BufferGeometry(), I = [], C = []; g.setAttribute( 'position', new THREE.BufferAttribute( new Float32Array( ( n + 1 ) * ( m + 1 ) * 3 ), 3 ) ); for ( let j = 0; j <= m; j ++ ) for ( let i = 0; i <= n; i ++ ) { C.push( ...color( j / m ) ); if ( i < n && j < m ) { const a = j * ( n + 1 ) + i; I.push( a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1 ); } } g.setAttribute( 'color', new THREE.Float32BufferAttribute( C, 3 ) ); g.setIndex( I ); return g; };
    const put = ( g, o ) => { const m = new THREE.Mesh( g, new THREE.MeshStandardMaterial( { side: THREE.DoubleSide, ...o } ) ); m.frustumCulled = false; this.box.add( m ); return m; };
    const holder = avatar.head ?? avatar.root; this.box = new THREE.Group(); this.box.matrixAutoUpdate = false; this.box.matrix.copy( holder.matrixWorld ).invert(); holder.add( this.box );
    this.bag = { N, M, hx, mesh: put( sheet( N, M, ( t ) => { const k = 1 - 0.85 * sm( Math.sin( t * Math.PI ) * 1.3 ); return [ 0.085 * k + 0.012, 0.018 * k + 0.004, 0.024 * k + 0.006 ]; } ), { vertexColors: true, roughness: 0.8 } ) };
    this.tongue = put( new THREE.SphereGeometry( 1, 28, 18 ), { color: '#9c4a5a', roughness: 0.45 } );
    this.teeth = put( sheet( N, 4, () => [ 0.86, 0.82, 0.74 ] ), { vertexColors: true, roughness: 0.35 } ); this.withTeeth = this.shape.teeth ?? true;
  }
  /** open 0..1, wide -1 (pursed) .. 1 (stretched) */
  set( open, wide, force = false ) {
    if ( ! force && open === this.open && wide === this.wide && this.drawn === this.skins.map( ( s ) => s.mesh.geometry === s.g ).join() ) return; this.open = open; this.wide = wide; this.drawn = this.skins.map( ( s ) => s.mesh.geometry === s.g ).join();
    const { hw, cx, upper } = this, S = 0.40 * hw * this.size * open, U = 0.10 * S, wd = 0.2 * wide, shut = 1 - Math.min( 1.12, open * 1.05 * this.size ), made = this.shape.open;
    for ( const s of this.skins ) {
      if ( ! force && s.mesh.geometry !== s.g ) continue; const p = s.g.attributes.position.array, m = s.into, D = s.data, B = s.start;
      for ( let k = 0; k < s.ids.length; k ++ ) { const o = k * 5, w = D[ o + 1 ], dy = made ? D[ o + 2 ] * w * shut : U * D[ o + 4 ] - S * w, dx = D[ o ] * wd * D[ o + 3 ], dz = made ? 0 : - 0.3 * S * w, i = s.ids[ k ] * 3; for ( let c = 0; c < 3; c ++ ) p[ i + c ] = B[ k * 3 + c ] + m[ c ] * dx + m[ c + 3 ] * dy + m[ c + 6 ] * dz; }
      s.g.attributes.position.needsUpdate = true;
    }
    if ( ! this.bag ) return; const { N, M, hx, mesh } = this.bag, lips = this.skins.find( ( s ) => s.z && s.mesh.geometry === s.g ) ?? this.skins.find( ( s ) => s.z ), z = lips?.z, over = 0.12 * hw + ( lips?.puffy ? 0.006 : 0 ), // the hollow reaches past the lips, so no gap shows
      q = mesh.geometry.attributes.position, t = this.teeth.geometry.attributes.position, fall = ( x ) => Math.max( 0, 1 - ( Math.abs( x ) / hx ) ** 3 ), seen = open > 0.01 && !! z;
    this.box.visible = seen; if ( ! seen ) return;
    const across = ( x ) => cx + x * ( 1 + wd * sm( ( 1.35 - Math.abs( x ) / hw ) / 0.6 ) ), edge = ( x ) => upper( cx + x ) + U * fall( x ), deep = ( x ) => { const a = THREE.MathUtils.clamp( ( x + hx ) / 2 / hx * N, 0, N ), k = Math.min( N - 1, Math.floor( a ) ); return z[ k ] + ( z[ k + 1 ] - z[ k ] ) * ( a - k ); };
    for ( let i = 0; i <= N; i ++ ) {
      const x = 1.15 * hx * ( 2 * i / N - 1 ), f = fall( x ), top = edge( x ), d = S * f, o = over * Math.min( 1, 0.4 + d / ( 0.08 * hw ) ), sink = 0.05 + 0.3 * ( 1 - f ) ** 2; // past the corners it dives behind the cheek
      for ( let j = 0; j <= M; j ++ ) { const a = j / M * Math.PI, s = Math.sin( a ), v = 0.5 - 0.5 * Math.cos( a ); q.setXYZ( j * ( N + 1 ) + i, cx + ( across( x ) - cx ) * ( 1 - 0.12 * s * f ), top + o * 0.6 - ( d + U * f + o * 1.6 ) * v, deep( x ) - sink * hw - 0.3 * d * v - 0.5 * hw * s * f ); }
      const X = x * 0.74, r = Math.sqrt( Math.max( 0, 1 - ( x / hx ) ** 4 ) ), h = Math.min( 0.17 * hw, 0.42 * S * fall( X ) ) * r; for ( let j = 0; j <= 4; j ++ ) t.setXYZ( j * ( N + 1 ) + i, across( X ), edge( X ) + 0.04 * hw - ( h + 0.04 * hw ) * j / 4, deep( X ) - ( 0.14 + 0.25 * ( x / ( 1.15 * hx ) ) ** 4 ) * hw - 0.012 * hw * ( j - 2 ) ** 2 );
    }
    q.needsUpdate = t.needsUpdate = true; mesh.geometry.computeVertexNormals(); this.teeth.geometry.computeVertexNormals(); this.teeth.visible = this.withTeeth && open > 0.1;
    this.tongue.scale.set( 0.42 * hw * ( 1 + wd ), Math.max( 1e-4, Math.min( 0.11 * hw, S * 0.3 ) ), 0.26 * hw ); this.tongue.position.set( cx, upper( cx ) + U - S * 0.93, z[ N >> 1 ] - 0.36 * hw - 0.3 * S );
  }
  dispose() { // gives the character its own skin back
    for ( const { g, was, count } of this.skins ) {
      for ( const k of [ 'skinIndex', 'skinWeight' ] ) if ( was.attributes[ k ] ) for ( let i = 0; i < count; i ++ ) for ( let c = 0; c < 4; c ++ ) was.attributes[ k ].setComponent( i, c, g.attributes[ k ].getComponent( i, c ) ); // the foot fix may have changed them meanwhile
      g.dispose(); for ( const k in g.attributes ) g.deleteAttribute( k ); for ( const k in was.attributes ) g.setAttribute( k, was.attributes[ k ] ); g.setIndex( was.index );
    }
    this.skins = []; this.box?.traverse( ( o ) => { o.geometry?.dispose(); o.material?.dispose(); } ); this.box?.removeFromParent();
  }
}
