// A skirt of simulated cloth, worn by the avatar. All positions are those of a turntable at angle 0:
// the slow display turn is a camera move, not something the cloth should feel.
import * as THREE from 'three';
import { Drape, SmoothSurface } from '../vendor/three-drape/three-drape.module.js';
import { Body, findBones, segments } from './body.js';
import { propGeometry } from './geometry.js';
import { createClayMaterial } from './clay.js';

export const SKIRT = { on: false, len: 62, flare: 36, waist: 0, bend: 46, mass: 40, str: 30, wind: 0, dir: 'side', color: '#a3203f', seg: 64, arms: true };
export const FABRIC = { light: [ '軽い', { bend: 28, mass: 18, str: 30 } ], normal: [ 'ふつう', { bend: 46, mass: 40, str: 30 } ], heavy: [ '重い', { bend: 81, mass: 72, str: 50 } ] };
const mix = ( a, b, k ) => a * Math.pow( b / a, k / 100 ), ss = THREE.MathUtils.smoothstep, V = () => new THREE.Vector3(), PIN = 3, H = 1 / 60;
export const grams = ( mass ) => Math.round( mix( 70, 600, mass ) );
let shared = null; const engine = () => shared ??= Drape.create( { weights: new URL( '../vendor/three-drape/nedo-48.bin', import.meta.url ).href } ).catch( ( e ) => { shared = null; throw e; } );
export const canWear = ( avatar ) => findBones( avatar.bones ).legs && avatar.parts.some( ( p ) => p.mesh.isSkinnedMesh );

export class Skirt {
  static async make( avatar, turntable, settings ) {
    if ( ! navigator.gpu ) throw new Error( 'NO_WEBGPU' ); const drape = await engine(); if ( drape.backend !== 'webgpu' ) throw new Error( 'NO_WEBGPU' );
    const s = new Skirt(); Object.assign( s, { avatar, turntable, set: settings, drape, B: findBones( avatar.bones ), period: 10, last: null, speeds: {}, mats: {}, full: new Map() } );
    s.atRest(); s.body = new Body( avatar, s.B ); s.waist0 = s.body.waist(); avatar.after = () => s.openArms();
    try { await s.dress(); } catch ( e ) { s.dispose(); throw e; } return s;
  }
  flat() { this.turntable.rotation.y = 0; this.turntable.updateMatrixWorld( true ); }
  atRest() { const a = this.avatar; for ( const [ b, q, p ] of a.rest ) { b.quaternion.copy( q ); b.position.copy( p ); } a.root.position.copy( a.base ); a.root.rotation.set( 0, 0, 0 ); this.flat(); }

  // ---------- cutting and fitting
  async dress() {
    this.undress(); this.atRest(); const { body: b, drape, set: S, avatar } = this, N = S.seg, waist = this.waist0 + S.waist / 100, hem = Math.max( 0.07, waist * ( 1 - S.len / 100 ) ), flare = S.flare / 100, w0 = b.ring( waist, N ), mean = w0.r.reduce( ( x, y ) => x + y ) / N;
    const rows = Math.min( 80, Math.max( 8, Math.round( ( waist - hem ) / ( 2 * Math.PI * ( mean + flare * ( waist - hem ) / 2 ) * 0.75 / N ) ) ) ), pos = new Float32Array( ( rows + 1 ) * N * 3 ), idx = [], pins = []; this.profile = [];
    for ( let r = 0; r <= rows; r ++ ) {
      const y = waist + ( hem - waist ) * r / rows, g = b.ring( y, N, w0 ), d = waist - y; let wide = 0;
      for ( let s = 0; s < N; s ++ ) {
        const a = ( s + 0.5 ) / N * 2 * Math.PI, q = Math.max( w0.r[ s ] + 0.011 + flare * d + 0.02 * Math.cos( 12 * a ) * Math.min( 1, d / 0.3 ), g.r[ s ] + 0.018 ), i = r * N + s; pos.set( [ w0.cx + q * Math.cos( a ), y, w0.cz + q * Math.sin( a ) ], 3 * i ); wide = Math.max( wide, Math.abs( q * Math.cos( a ) ) );
        if ( r < PIN ) pins.push( i ); if ( r < rows ) { const j = r * N + ( s + 1 ) % N, k = i + N, l = j + N; ( r + s ) % 2 ? idx.push( i, j, k, j, l, k ) : idx.push( i, l, k, i, j, l ); }
      }
      this.profile.push( wide );
    }
    Object.assign( this, { waist, hem, idx, pins } );
    const geo = new THREE.BufferGeometry(); geo.setAttribute( 'position', new THREE.BufferAttribute( pos.slice(), 3 ) ); geo.setIndex( idx ); geo.computeVertexNormals();
    this.mesh = new THREE.Mesh( geo ); this.cloth = await drape.addCloth( this.mesh, { pin: ( _, i ) => i < PIN * N } ); this.hold( pos );
    this.surf = new SmoothSurface( this.mesh, 1 ); const m = this.surf.mesh; propGeometry( m.geometry ); m.geometry.setAttribute( 'uv', new THREE.BufferAttribute( new Float32Array( m.geometry.attributes.position.count * 2 ), 2 ) );
    m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.visible = false; this.turntable.add( m );
    this.atRest(); this.tubes = b.proxies( waist, this.passing() ); this.worn = avatar.clip; this.tubes.forEach( ( t ) => { t.userData.bone.add( t ); t.updateMatrixWorld( true ); } ); this.colliders = this.tubes.map( ( t ) => drape.addMesh( t, { margin: 0.007 } ) ); drape.placeColliders(); this.setLook( this.look || 'original' ); this.fabric();
    this.still = this.snapshot(); for ( let i = 0; i < 40; i ++ ) await this.tick( 0 ); this.last = this.still; this.limit = Math.max( 0.25, this.longest() * 3.5 ); this.tuck(); this.show(); m.visible = true;
  }
  undress() {
    for ( const [ g, i ] of this.full ) g.setIndex( i ); this.full.clear(); this.colliders?.forEach( ( c ) => this.drape.removeCollider( c ) ); this.tubes?.forEach( ( t ) => { t.removeFromParent(); t.geometry.dispose(); } );
    if ( this.cloth ) this.drape.removeCloth( this.cloth ); this.surf?.dispose(); this.mesh?.geometry.dispose(); this.colliders = this.tubes = this.cloth = this.surf = this.mesh = null;
  }
  dispose() { this.undress(); this.avatar.after = null; Object.values( this.mats ).forEach( ( m ) => { m.userData.depthMaterial?.dispose(); m.dispose(); } ); }

  // the pinned waistband moves with the skin nearest to it
  hold( pos ) {
    const { body: b, pins } = this, y = this.waist, near = []; for ( let i = 0; i < b.n; i ++ ) if ( b.isTrunk( i ) && Math.abs( b.P[ 3 * i + 1 ] - y ) < 0.12 ) near.push( i );
    this.near = pins.map( ( id ) => { let best = near[ 0 ], bd = 1e9; for ( const i of near ) { const d = ( b.P[ 3 * i ] - pos[ 3 * id ] ) ** 2 + ( b.P[ 3 * i + 1 ] - pos[ 3 * id + 1 ] ) ** 2 + ( b.P[ 3 * i + 2 ] - pos[ 3 * id + 2 ] ) ** 2; if ( d < bd ) { bd = d; best = i; } } return best; } );
    // every column of the band takes the average weights of its neighbours, so the band bends as one piece
    const N = this.set.seg, W = Math.round( N / 8 ), own = this.near.map( ( j ) => { const g = b.parts[ b.own[ j ] ].sourceGeometry.attributes, i = b.at[ j ]; return [ 0, 1, 2, 3 ].map( ( c ) => [ b.own[ j ], g.skinIndex.getComponent( i, c ), g.skinWeight.getComponent( i, c ) ] ); } );
    this.columns = Array.from( { length: N }, ( _, s ) => { const sum = new Map(); let all = 0; for ( let d = - W; d <= W; d ++ ) for ( let r = 0; r < PIN; r ++ ) for ( const [ k, bone, w ] of own[ r * N + ( s + d + N ) % N ] ) if ( w ) { const key = k * 1000 + bone, v = w * ( W + 1 - Math.abs( d ) ); sum.set( key, ( sum.get( key ) || 0 ) + v ); all += v; } return [ ...sum ].map( ( [ key, w ] ) => [ Math.floor( key / 1000 ), key % 1000, w / all ] ); } );
    this.local = pins.map( ( id, k ) => V().fromArray( pos, 3 * id ).applyMatrix4( this.skin( k ).invert() ) );
  }
  skin( k ) {
    const m = ( this.m1 ??= new THREE.Matrix4() ), q = ( this.m2 ??= new THREE.Matrix4() ), e = m.elements.fill( 0 );
    for ( const [ part, bone, w ] of this.columns[ k % this.columns.length ] ) { const S = this.body.parts[ part ].mesh.skeleton, p = q.multiplyMatrices( S.bones[ bone ].matrixWorld, S.boneInverses[ bone ] ).elements; for ( let x = 0; x < 16; x ++ ) e[ x ] += w * p[ x ]; }
    return m;
  }
  // body skin that the skirt always covers is not drawn, so it can never poke through
  tuck() {
    const { B, waist, hem, avatar } = this, y = ( b ) => b.getWorldPosition( V() ).y, hip = ( y( B.upL ) + y( B.upR ) ) / 2, top = waist - 0.05, low = this.body.round ? hem + 0.1 : Math.max( hem + 0.16, hip - 0.25 * ( hip - y( B.lowL ) ) ); if ( top - low < 0.02 ) return;
    for ( const { mesh, sourceGeometry, geometry } of avatar.parts ) {
      if ( ! mesh.isSkinnedMesh ) continue; const kinds = mesh.skeleton.bones.map( this.body.kind ), v = V();
      for ( const g of new Set( [ sourceGeometry, geometry ] ) ) {
        if ( ! g.index || g.groups.length > 1 ) continue; const n = g.attributes.position.count, hid = new Uint8Array( n ), rest = g.attributes.aRest;
        for ( let i = 0; i < n; i ++ ) { const h = rest ? rest.getY( i ) : mesh.applyBoneTransform( i, v.fromBufferAttribute( g.attributes.position, i ) ).applyMatrix4( mesh.matrixWorld ).y; if ( h < top && h > low ) { const k = kinds[ this.body.main( g, i ) ]; hid[ i ] = k !== 'arm' && k !== 'foot' ? 1 : 0; } }
        const a = g.index.array, out = []; for ( let i = 0; i < a.length; i += 3 ) if ( ! ( hid[ a[ i ] ] && hid[ a[ i + 1 ] ] && hid[ a[ i + 2 ] ] ) ) out.push( a[ i ], a[ i + 1 ], a[ i + 2 ] );
        this.full.set( g, g.index ); g.setIndex( out );
      }
    }
  }

  // ---------- settings that need no new cut
  fabric() {
    const S = this.set, s = mix( 6, 36, S.str ); if ( ! this.cloth ) return;
    Object.assign( this.cloth.material, { density: grams( S.mass ) / 1000, bendStiffness: mix( 5e-5, 2.5e-3, S.bend ), stretchStiffness: s, areaStiffness: s * 2, friction: 0.25 } );
    Object.assign( this.drape.params, { windDrag: 0.7, damping: 0.35, velocitySmoothing: 0.03, triangleContact: true, iterations: 12 } ); this.color();
  }
  color() { for ( const m of Object.values( this.mats ) ) m.color.set( this.set.color ); }
  setLook( look ) {
    this.look = look; const m = this.mats[ look ] ??= look === 'clay' ? createClayMaterial( { side: THREE.DoubleSide, lump: 0.7 } ) : new THREE.MeshStandardMaterial( { roughness: 0.68, side: THREE.DoubleSide } );
    this.color(); if ( this.surf ) { this.surf.mesh.material = m; this.surf.mesh.customDepthMaterial = m.userData.depthMaterial; }
  }

  // ---------- movement
  // half the least gap between the two shins in this clip, less the thickness of the cloth
  passing() {
    const a = this.avatar, keep = this.snapshot(), B = this.B, p = ( b ) => b.getWorldPosition( V() ), n = a.clip ? 48 : 1; let gap = 9;
    for ( let i = 0; i < n; i ++ ) { if ( a.clip ) this.poseAt( i / n * a.clip.duration ); gap = Math.min( gap, segments( p( B.lowL ), p( B.footL ), p( B.lowR ), p( B.footR ) ) ); }
    this.apply( keep, keep, 1 ); return Math.max( 0.012, gap / 2 - 0.016 );
  }
  refit() { const keep = this.snapshot(), room = this.passing(); this.atRest(); this.body.proxies( this.waist, room ).forEach( ( t, i ) => { this.tubes[ i ].geometry.attributes.position.array.set( t.geometry.attributes.position.array ); t.geometry.dispose(); } ); this.apply( keep, keep, 1 ); this.worn = this.avatar.clip; }
  // swings the upper arm outwards, only as far as the hand needs to stay outside the skirt
  openArms() {
    if ( ! this.set.arms || ! this.profile ) return; const { B, waist, hem, profile } = this, c = B.hips.getWorldPosition( V() ), root = this.avatar.root; root.updateMatrixWorld( true ); B.hips.getWorldPosition( c );
    for ( const S of [ 'L', 'R' ] ) {
      const arm = B[ 'arm' + S ], hand = B[ 'hand' + S ]; if ( ! arm || ! hand ) continue; const p = arm.getWorldPosition( V() ), h = hand.getWorldPosition( V() ), s = p.x > c.x ? 1 : - 1, drop = h.y - ( root.position.y - this.avatar.base.y ), k = THREE.MathUtils.clamp( ( waist - drop ) / ( waist - hem ), 0, 1 ) * ( profile.length - 1 );
      const wide = profile[ Math.floor( k ) ], inside = ss( waist + 0.1 - drop, 0, 0.16 ) * ( 1 - ss( hem - drop, 0.05, 0.2 ) ), need = ( Math.min( wide, profile[ 0 ] + 0.22 ) + 0.085 - s * ( h.x - c.x ) ) * inside; if ( need <= 0 ) continue;
      const u = s * ( h.x - p.x ), v = p.y - h.y, r = Math.hypot( u, v ), a = Math.min( 0.7, Math.asin( Math.min( 0.9, ( u + need ) / r ) ) - Math.atan2( u, v ) ); if ( ! ( a > 0 ) ) continue;
      const w = arm.parent.getWorldQuaternion( new THREE.Quaternion() ); arm.quaternion.premultiply( w ).premultiply( new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 0, 1 ), s * a ) ).premultiply( w.invert() );
    }
    root.updateMatrixWorld( true );
  }
  snapshot() { const { avatar: a, B } = this; return { bones: a.rest.map( ( [ b ] ) => [ b.quaternion.clone(), b.position.clone() ] ), root: a.root.position.clone(), key: [ B.hips, B.lowL, B.lowR, B.footL, B.footR ].map( ( b ) => b.getWorldPosition( V() ) ) }; }
  apply( A, Z, w ) { const a = this.avatar; a.rest.forEach( ( [ b ], i ) => { b.quaternion.slerpQuaternions( A.bones[ i ][ 0 ], Z.bones[ i ][ 0 ], w ); b.position.lerpVectors( A.bones[ i ][ 1 ], Z.bones[ i ][ 1 ], w ); } ); a.root.position.lerpVectors( A.root, Z.root, w ); this.flat(); }
  poseAt( t ) { const L = this.avatar.loopSeconds; this.flat(); this.avatar.pose( ( t % L + L ) % L ); this.flat(); }

  // moves the character to clip time t over dt seconds, the cloth with it
  async step( t, dt ) {
    if ( this.worn !== this.avatar.clip ) this.refit(); const n = Math.max( 1, Math.round( dt / H ) );
    for ( let s = 1; s <= n; s ++ ) {
      const at = t - dt * ( 1 - s / n ); this.poseAt( at ); const now = this.snapshot(), far = Math.max( ...now.key.map( ( p, i ) => p.distanceTo( this.last.key[ i ] ) * ( i > 2 ? 0.45 : 1 ) ) );
      if ( far > 0.17 ) { const from = this.last, m = Math.min( 60, Math.ceil( far / 0.02 ) + 12 ); for ( let k = 1; k <= m; k ++ ) { this.apply( from, now, ss( k / m, 0, 1 ) ); await this.tick( 0 ); } this.apply( from, now, 1 ); } // another pose altogether: walk the cloth there out of sight
      else await this.tick( at );
      this.last = now;
    }
    if ( this.longest() > this.limit || this.astray() ) { this.torn = true; await this.dress(); await this.step( t, H ); }
  }
  async tick( t ) { this.pins.forEach( ( id, k ) => this.cloth.setPinPosition( id, V().copy( this.local[ k ] ).applyMatrix4( this.skin( k ) ) ) ); this.drape.params.wind = this.wind( t ); await this.drape.step( H ); }
  wind( t ) { // repeats after `period` seconds, so that a video can loop
    const { wind: g, dir } = this.set, P = this.period, w = ( f ) => Math.sin( t * 2 * Math.PI * Math.max( 1, Math.round( f * P ) ) / P ), k = g * ( 0.75 + 0.2 * w( 0.8 ) + 0.15 * w( 1.4 ) );
    return [ k * ( dir === 'side' ? 1 : 0.15 * w( 0.5 ) ), g * 0.1, k * ( dir === 'front' ? - 1 : dir === 'back' ? 1 : 0.25 * w( 0.5 ) ) - this.speed() ];
  }
  speed() { // walking on the spot: the ground speed of the planted foot is felt as wind from the front
    const a = this.avatar, name = a.clip?.name; if ( ! name ) return 0; if ( name in this.speeds ) return this.speeds[ name ];
    const keep = this.snapshot(), y = [], z = [], N = 60, D = a.clip.duration, v = V(); for ( let i = 0; i <= N; i ++ ) { this.poseAt( D * i / N * 0.9999 ); const h = this.B.hips.getWorldPosition( v ).z; this.B.footL.getWorldPosition( v ); y.push( v.y ); z.push( v.z - h ); }
    const lo = Math.min( ...y ), s = []; for ( let i = 0; i < N; i ++ ) if ( y[ i ] < lo + 0.015 && y[ i + 1 ] < lo + 0.015 ) s.push( ( z[ i ] - z[ i + 1 ] ) / ( D / N ) ); s.sort( ( p, q ) => p - q ); this.apply( keep, keep, 1 );
    return this.speeds[ name ] = THREE.MathUtils.clamp( s[ s.length >> 1 ] || 0, 0, 2.5 );
  }
  get positions() { return this.mesh.geometry.attributes.position.array; }
  show( positions ) { this.flat(); this.surf.update( positions ); this.surf.mesh.matrix.identity(); this.surf.mesh.matrixWorldNeedsUpdate = true; }
  longest() { const p = this.positions, I = this.idx; let m = 0; for ( let i = 0; i < I.length; i += 3 ) { const a = 3 * I[ i ], b = 3 * I[ i + 1 ]; m = Math.max( m, Math.hypot( p[ a ] - p[ b ], p[ a + 1 ] - p[ b + 1 ], p[ a + 2 ] - p[ b + 2 ] ) ); } return m; }
  // further from the waistband than the skirt is long: the cloth has come undone
  astray() { const p = this.positions, c = this.last.key[ 0 ], far = ( ( this.waist - this.hem ) * 1.3 + Math.max( ...this.profile ) + 0.15 ) ** 2; for ( let i = 0; i < p.length; i += 9 ) if ( ( p[ i ] - c.x ) ** 2 + ( p[ i + 1 ] - c.y ) ** 2 + ( p[ i + 2 ] - c.z ) ** 2 > far ) return true; return false; }
  // room the skirt needs in the picture
  reach() { const { waist, hem, set: S } = this, d = waist - hem, r = Math.max( ...this.profile ) * 1.05, lift = Math.min( 0.75, S.wind * 0.11 ) * d, x = S.dir === 'side' ? 1 : 0, z = S.dir === 'front' ? - 1 : S.dir === 'back' ? 1 : 0, out = []; for ( let i = 0; i < 12; i ++ ) { const a = i / 6 * Math.PI, c = Math.cos( a ) * r, s = Math.sin( a ) * r; out.push( new THREE.Vector3( c, hem, s ), new THREE.Vector3( c + x * lift, hem + lift * 0.5, s + z * lift ) ); } return out; }
}
