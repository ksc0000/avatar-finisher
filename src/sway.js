// Hair, tails and coat hems that swing. Many generated models carry extra bones for them which no motion ever moves:
// this finds the chains that hang from the head and the hips, and lets each one swing like a soft pendulum.
// Everything is computed in the space of the turntable, so turning the picture does not stir the hair.
import * as THREE from 'three';

const V = ( ...a ) => new THREE.Vector3( ...a ), Q = () => new THREE.Quaternion(), clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );
const BODY = /hips|pelvis|spine|chest|neck|head|shoulder|clavicle|arm|elbow|wrist|hand|finger|thumb|index|middle|ring|pinky|leg|thigh|calf|shin|knee|foot|ankle|toe|root|armature|eye|jaw|breast|bust/i;
export const SWAY = { on: false, soft: 1, wind: 0, from: 'front' };
const STEP = 1 / 120, WIND = { front: V( 0, 0.12, - 1 ), side: V( 1, 0.12, 0 ), back: V( 0, 0.12, 1 ) };

export class Sway {
  constructor( avatar ) {
    this.avatar = avatar; this.set = { ...SWAY }; this.chains = []; this.solids = []; this.time = null; const { head, hips } = avatar; if ( ! head || ! hips ) return;
    avatar.atRest(); this.frame(); const extra = new Set( avatar.bones.filter( ( b ) => ! BODY.test( b.name ) ) ), skin = this.skin( extra );
    // the thick parts of the body that hair must stay out of: [ bone at one end, bone at the other, radius ]; not the arms, they would whip the hair about
    const find = ( re ) => avatar.bones.find( ( b ) => re.test( b.name ) && ! extra.has( b ) ), at = ( b ) => this.at( b ), solid = ( a, b, k = 1 ) => { if ( ! a || ! b ) return; const r = this.girth( a, b, extra ); if ( r > 0 ) this.solids.push( { a, b, r: r * k } ); };
    const neck = find( /neck/i ) || head; solid( hips, neck ); for ( const s of [ 'left', 'right' ] ) { const g = ( n ) => find( new RegExp( `${ s }${ n }$`, 'i' ) ); solid( g( 'UpLeg' ), g( 'Leg' ) ); solid( g( 'Leg' ), g( 'Foot' ) ); }
    this.skull = this.ball( head, extra );
    for ( const root of extra ) {
      if ( root.parent !== head && root.parent !== hips ) continue; const list = []; // one line of bones; side branches ride along
      for ( let b = root; b; b = b.children.filter( ( c ) => extra.has( c ) ).sort( ( x, y ) => ( skin.get( y )?.n || 0 ) - ( skin.get( x )?.n || 0 ) )[ 0 ] ) list.push( b );
      const total = list.reduce( ( s, b ) => s + ( skin.get( b )?.n || 0 ), 0 ); if ( total < 40 ) continue; const joints = [];
      list.forEach( ( b, i ) => { const p = at( b ), c = skin.get( b ), tip = list[ i + 1 ] ? at( list[ i + 1 ] ) : c ? p.clone().add( c.c.clone().sub( p ).multiplyScalar( 1.6 ) ) : null; if ( tip && tip.distanceTo( p ) > 0.004 ) joints.push( { b, p, tip, len: tip.distanceTo( p ) } ); else if ( tip === null && joints.length ) joints.at( - 1 ).end = true; } );
      if ( ! joints.length || joints.length !== list.length && joints.length !== list.length - 1 ) continue;
      const first = joints[ 0 ].p, last = joints.at( - 1 ).tip, len = joints.reduce( ( s, j ) => s + j.len, 0 ); if ( len < avatar.height * 0.03 || last.y > first.y - len * 0.2 && root.parent === hips ) continue; // a hem hangs down
      this.chains.push( { anchor: root.parent, joints, len, hair: root.parent === head } );
    }
    const inv = Q();
    for ( const c of this.chains ) {
      this.turnOf( c.anchor, inv ); inv.invert(); const o = at( c.anchor );
      for ( const j of c.joints ) { j.dir = j.tip.clone().sub( j.p ).divideScalar( j.len ).applyQuaternion( inv ); j.off = j.p.clone().sub( o ).applyQuaternion( inv ); j.rest = j.b.quaternion.clone(); j.up = Q(); this.turnOf( j.b.parent, j.up ); j.up.premultiply( inv ); // rest turn of the parent, seen from the anchor
        j.now = j.tip.clone(); j.was = j.tip.clone(); j.room = this.solids.map( ( s ) => Math.min( s.r, this.away( j.tip, at( s.a ), at( s.b ) ) * 0.96 ) ); j.ball = this.skull ? Math.min( this.skull.r, j.tip.distanceTo( this.skull.c ) * 0.97 ) : 0; }
    }
    if ( this.skull ) this.skull.off = this.skull.c.clone().sub( at( head ) ).applyQuaternion( this.turnOf( head, Q() ).invert() );
  }
  get found() { return this.chains.length > 0; }
  // turntable space
  frame() { const p = this.avatar.root.parent; if ( p ) p.updateMatrixWorld( true ); else this.avatar.root.updateMatrixWorld( true ); this.inv = p ? p.matrixWorld.clone().invert() : new THREE.Matrix4(); this.invQ = Q().setFromRotationMatrix( this.inv ); }
  at( b ) { return V().setFromMatrixPosition( b.matrixWorld ).applyMatrix4( this.inv ); }
  turnOf( b, q ) { return b.getWorldQuaternion( q ).premultiply( this.invQ ); }
  away( p, a, b ) { const d = b.clone().sub( a ), k = clamp( p.clone().sub( a ).dot( d ) / Math.max( 1e-9, d.lengthSq() ), 0, 1 ); return p.distanceTo( d.multiplyScalar( k ).add( a ) ); }
  each( f ) { const v = V(); for ( const { mesh, sourceGeometry: g } of this.avatar.parts ) { if ( ! mesh.isSkinnedMesh ) continue; const R = g.attributes.aRest, I = g.attributes.skinIndex, W = g.attributes.skinWeight, B = mesh.skeleton.bones; for ( let i = 0; i < R.count; i ++ ) { let m = 0, k = 0; for ( let q = 0; q < 4; q ++ ) if ( W.getComponent( i, q ) > m ) { m = W.getComponent( i, q ); k = I.getComponent( i, q ); } f( B[ k ], v.fromBufferAttribute( R, i ) ); } } }
  // number and middle of the skin points that follow each extra bone
  skin( extra ) { const S = new Map(); this.each( ( b, v ) => { if ( ! extra.has( b ) ) return; let s = S.get( b ); if ( ! s ) S.set( b, s = { n: 0, c: V() } ); s.n ++; s.c.add( v ); } ); S.forEach( ( s ) => s.c.divideScalar( s.n ) ); return S; }
  girth( a, b, extra ) { const p = this.at( a ), q = this.at( b ), d = [], own = new Set( [ a ] ); for ( let x = b.parent; x && x !== a; x = x.parent ) own.add( x ); this.each( ( k, v ) => { if ( own.has( k ) && ! extra.has( k ) ) d.push( this.away( v, p, q ) ); } ); return d.length > 20 ? d.sort( ( x, y ) => x - y )[ d.length >> 1 ] : 0; }
  ball( head, extra ) { const f = this.avatar.face; if ( ! f.w ) return null; const h = this.at( head ), c = V( h.x, f.y + f.w * 0.1, f.z - f.w * 0.75 ), d = []; this.each( ( b, v ) => { if ( b === head ) d.push( v.distanceTo( c ) ); } ); return d.length > 50 ? { c, r: Math.min( f.w * 0.8, d.sort( ( x, y ) => x - y )[ Math.floor( d.length * 0.2 ) ] ) } : null; }

  // where the anchors and the body are in the pose just made
  look() {
    this.frame(); const o = { anchors: new Map(), solids: this.solids.map( ( s ) => [ this.at( s.a ), this.at( s.b ) ] ) };
    for ( const c of this.chains ) if ( ! o.anchors.has( c.anchor ) ) o.anchors.set( c.anchor, { p: this.at( c.anchor ), q: this.turnOf( c.anchor, Q() ) } );
    if ( this.skull ) { const h = this.avatar.head; o.ball = this.skull.off.clone().applyQuaternion( this.turnOf( h, Q() ) ).add( this.at( h ) ); } return o;
  }
  /** call after every pose; `replay( t )` makes the pose of another moment. A motion that repeats gets one worked-out round whose end
   *  meets its start, so the screen, the video and the GLB show the same swing. While talking (`free`) nothing repeats: step by step then */
  after( t, replay ) {
    if ( ! this.set.on || ! this.found || this.busy ) return;
    if ( ! this.free ) { const D = this.avatar.loopSeconds; if ( ! this.round ) { this.busy = true; try { this.goRound( D, replay ); } finally { this.busy = false; } replay( t ); }
      const { list, n } = this.round, x = THREE.MathUtils.euclideanModulo( t, D ) / D * n, i = Math.min( n - 1, Math.floor( x ) ), a = list[ i ], b = list[ i + 1 ]; this.joints.forEach( ( j, k ) => j.now.lerpVectors( a[ k ], b[ k ], x - i ) ); this.toWorld( this.look() ); return; }
    const dt = this.time === null ? 9 : t - this.time; if ( Math.abs( dt ) < 1e-6 && this.seen ) return this.write( this.seen );
    if ( dt < 0 || dt > 0.3 ) { this.busy = true; try { this.runUp( t, 1.7, 1 / 24, replay ); } finally { this.busy = false; } } else { this.clock = t; this.move( dt ); }
    this.time = t; this.write( this.seen );
  }
  forget() { this.time = null; this.seen = null; this.round = null; }
  get joints() { return this.list ??= this.chains.flatMap( ( c ) => c.joints ); }
  // stands at t with the hair already moving
  runUp( t, seconds, h, replay ) { const n = Math.ceil( seconds / h ); this.seen = null; for ( let i = n; i >= 0; i -- ) { this.clock = t - i * h; replay( t - i * h ); this.move( h ); } }
  goRound( D, replay ) {
    const n = Math.max( 8, Math.round( D * ( D > 4 ? 30 : 60 ) ) ), h = D / n, tail = Math.min( Math.floor( n / 2 ), Math.round( 0.6 / h ) ), lead = [], list = []; this.cycle = D;
    // kept as seen from the head or the hips
    const keep = () => { const L = []; for ( const c of this.chains ) { const a = this.seen.anchors.get( c.anchor ), inv = a.q.clone().invert(); for ( const j of c.joints ) L.push( j.now.clone().sub( a.p ).applyQuaternion( inv ) ); } return L; };
    this.runUp( - tail * h, Math.max( 1.7, D < 1.7 ? D * 2 : 0 ), h, replay );
    for ( let i = - tail; i <= n; i ++ ) { if ( i > - tail ) { this.clock = i * h; replay( i * h ); this.move( h ); } ( i < 0 ? lead : list ).push( keep() ); } lead.push( list[ 0 ] );
    for ( let k = 1; k <= tail; k ++ ) { const w = THREE.MathUtils.smoothstep( k / tail, 0, 1 ); list[ n - tail + k ].forEach( ( v, q ) => v.lerp( lead[ k ][ q ], w ) ); }
    this.round = { list, n }; this.cycle = 0;
  }
  toWorld( o ) { for ( const c of this.chains ) { const a = o.anchors.get( c.anchor ); for ( const j of c.joints ) j.now.applyQuaternion( a.q ).add( a.p ); } this.write( o ); }
  // each joint is drawn to its rest direction as seen from the head or hips, not from the joint above: copying the bend down the lock would grow into a whip
  move( dt ) {
    const to = this.look(), from = this.seen; this.seen = to;
    if ( ! from ) { for ( const c of this.chains ) { const a = to.anchors.get( c.anchor ); let p = c.joints[ 0 ].off.clone().applyQuaternion( a.q ).add( a.p ); for ( const j of c.joints ) { p = j.dir.clone().applyQuaternion( a.q ).multiplyScalar( j.len ).add( p ); j.now.copy( p ); j.was.copy( p ); } } return; }
    const n = Math.max( 1, Math.round( dt / STEP ) ), h = dt / n, p = V(), q = Q(), tip = V(), aim = V(), vel = V(), acc = V(), down = V(), a1 = V(), b1 = V(), near = V(), d0 = V(), S = this.set;
    for ( let i = 1; i <= n; i ++ ) { const k = i / n, time = this.clock - dt + i * h, beat = ( w ) => this.cycle ? Math.max( 1, Math.round( w * this.cycle / 6.2832 ) ) * 6.2832 / this.cycle * time : w * time; // gusts fit the round
      for ( const c of this.chains ) {
        const A = from.anchors.get( c.anchor ), B = to.anchors.get( c.anchor ); q.slerpQuaternions( A.q, B.q, k ); p.lerpVectors( A.p, B.p, k ).add( tip.copy( c.joints[ 0 ].off ).applyQuaternion( q ) );
        const L = Math.max( 0.06, c.len ), stiff = ( c.hair ? 20 : 32 ) / L / S.soft, damp = 2 * 0.62 * Math.sqrt( stiff ); down.set( 0, 1, 0 ).applyQuaternion( q ).sub( aim.set( 0, 1, 0 ) ).multiplyScalar( 9.8 ); // pull of gravity beyond what the rest shape already holds
        c.joints.forEach( ( j, m ) => {
          const reach = ( m + 1 ) / c.joints.length; aim.copy( j.dir ).applyQuaternion( q ); tip.copy( aim ).multiplyScalar( j.len ).add( p );
          vel.subVectors( j.now, j.was ).divideScalar( h ); acc.subVectors( tip, j.now ).multiplyScalar( stiff * ( 1.4 - 0.6 * reach ) ).addScaledVector( vel, - damp ).add( down );
          if ( S.wind ) acc.addScaledVector( WIND[ S.from ], S.wind * 9 * reach * ( 0.75 + 0.45 * Math.sin( beat( 5.1 ) + c.joints[ 0 ].off.x * 9 ) * Math.sin( beat( 1.7 ) + m * 0.6 ) ) );
          const x = j.now.x + ( vel.x + acc.x * h ) * h, y = j.now.y + ( vel.y + acc.y * h ) * h, z = j.now.z + ( vel.z + acc.z * h ) * h; j.was.copy( j.now ); j.now.set( x, y, z );
          this.solids.forEach( ( s, w ) => { a1.lerpVectors( from.solids[ w ][ 0 ], to.solids[ w ][ 0 ], k ); b1.lerpVectors( from.solids[ w ][ 1 ], to.solids[ w ][ 1 ], k ).sub( a1 ); near.copy( b1 ).multiplyScalar( clamp( d0.subVectors( j.now, a1 ).dot( b1 ) / Math.max( 1e-9, b1.lengthSq() ), 0, 1 ) ).add( a1 ); d0.subVectors( j.now, near ); const l = d0.length(), r = j.room[ w ]; if ( l < r && l > 1e-6 ) j.now.addScaledVector( d0, ( r - l ) / l ); } );
          if ( to.ball && c.hair ) { near.lerpVectors( from.ball, to.ball, k ); d0.subVectors( j.now, near ); const l = d0.length(); if ( l < j.ball && l > 1e-6 ) j.now.addScaledVector( d0, ( j.ball - l ) / l ); }
          d0.subVectors( j.now, p ).normalize(); const most = ( c.len < 0.16 * this.avatar.height ? 0.4 : 0.95 ) * Math.sqrt( S.soft ) * ( 0.4 + 0.6 * reach ), ang = aim.angleTo( d0 ); if ( ang > most ) d0.lerpVectors( aim, d0, most / ang ).normalize(); // the end of a lock leans about one radian at most, a fringe less
          j.now.copy( d0 ).multiplyScalar( j.len ).add( p ); p.copy( j.now );
        } );
      } }
  }
  write( o ) {
    const up = Q(), aim = V(), d = V(), turn = Q(), p = V(), bend = Q();
    for ( const c of this.chains ) { const a = o.anchors.get( c.anchor ); turn.copy( a.q ); p.copy( c.joints[ 0 ].off ).applyQuaternion( a.q ).add( a.p );
      for ( const j of c.joints ) { aim.copy( j.dir ).applyQuaternion( turn ); d.subVectors( j.now, p ).normalize(); up.copy( turn ).multiply( j.up ); bend.setFromUnitVectors( aim, d ); // up: the parent bone as it stands now
        j.b.quaternion.copy( up ).invert().multiply( bend ).multiply( up ).multiply( j.rest ); turn.premultiply( bend ); p.copy( j.now ); } }
  }
  /** runs f with the hair at rest */
  without( f ) { const was = this.busy; this.busy = true; this.still(); try { return f(); } finally { this.busy = was; this.forget(); } }
  still() { for ( const c of this.chains ) for ( const j of c.joints ) j.b.quaternion.copy( j.rest ); }
}
