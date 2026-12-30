// Foot correction for auto-rigged characters. Works on bones and skin weights only.
//
// Settings (angles in degrees, lengths in centimetres on a character normalised to 190 cm):
//   on      apply the correction
//   solid   height up to which the foot moves as one lump; 0 = off
//   tilt    largest lean of a foot away from flat; 90 = no limit
//   turn    largest turn of the toes to the side; 90 = no limit
//   flat    toes-up pitch added so that a planted foot is level
//   toe     bend taken out of the toes; 0 = toes are left alone
//   plant   the lowest foot always touches the ground (walks; not jumps)
//   lift    fine height adjustment
import * as THREE from 'three';

export const FEET_OFF = Object.freeze( { on: false, solid: 0, tilt: 90, turn: 90, flat: 0, toe: 0, plant: false, lift: 0 } );
const RAD = Math.PI / 180, NO_LIMIT = 90, SOLID_BLEND = 1.39, TOE_KEEP = 0.3; // TOE_KEEP: bend a pushing-off toe may still show, rad
const ANKLE = 45 * RAD; // the correction never bends an ankle further than this from its rest angle to the shin (a kicked-back foot follows the leg)
const X = new THREE.Vector3( 1, 0, 0 ), Z = new THREE.Vector3( 0, 0, 1 );
const soft = ( v, cap ) => cap * Math.tanh( v / cap );

// one foot bone per side, whatever the rig calls it
function footBones( bones ) {
  const c = bones.filter( ( b ) => /foot|ankle/i.test( b.name ) && ! /toe|ball|heel|ik|ctrl|control|pole|target|end|roll/i.test( b.name ) );
  const at = c.map( ( b ) => b.getWorldPosition( new THREE.Vector3() ) ), mid = at.reduce( ( s, p ) => s + p.x, 0 ) / ( at.length || 1 );
  return [ -1, 1 ].map( ( s ) => c.filter( ( _, i ) => Math.sign( at[ i ].x - mid ) === s ).sort( ( a, b ) => a.name.length - b.name.length )[ 0 ] ).filter( Boolean );
}

export class Feet {
  // call in the rest pose, after the character has been normalised
  constructor( root, bones ) {
    this.root = root; this.set = { ...FEET_OFF };
    const inv = this.rootInverse(), rest = ( b ) => inv.clone().multiply( b.getWorldQuaternion( new THREE.Quaternion() ) );
    this.list = footBones( bones ).map( ( bone ) => {
      const f = { bone, at: bone.getWorldPosition( new THREE.Vector3() ), rest: rest( bone ), raw: bone.quaternion.clone(), shin: { bone: bone.parent, rest: rest( bone.parent ) }, toe: null, tilt: 0 };
      const t = bone.children.find( ( c ) => c.isBone && /toe|ball/i.test( c.name ) );
      if ( t ) f.toe = { bone: t, rest: rest( t ), raw: t.quaternion.clone() };
      return f;
    } );
    this.skins = [];
  }
  get found() { return this.list.length > 0; }
  rootInverse() { return this.root.getWorldQuaternion( new THREE.Quaternion() ).invert(); }

  // geometry with its rest-space positions; weights are rewritten when `solid` changes
  addSkin( mesh, geometry, rest ) {
    const { skinIndex: I, skinWeight: W } = geometry.attributes; if ( ! mesh.isSkinnedMesh || ! I || ! W || ! this.found ) return;
    const bones = mesh.skeleton.bones, id = ( b ) => bones.indexOf( b );
    const legs = new Set( this.list.flatMap( ( f ) => [ id( f.bone ), f.toe ? id( f.toe.bone ) : -1, id( f.bone.parent ) ] ) ); legs.delete( -1 );
    this.skins.push( { geometry, rest, I0: I.clone(), W0: W.clone(), ids: this.list.map( ( f ) => id( f.bone ) ), legs, shins: new Set( this.list.map( ( f ) => id( f.bone.parent ) ) ), solid: 0,
      side: this.list.map( ( f ) => [ id( f.bone ), f.toe ? id( f.toe.bone ) : - 1, id( f.bone.parent ) ] ) } );
  }
  // which foot vertex i belongs to, by weight (feet may stand one behind the other); with: how many of [ foot, toe, shin ] count
  owner( s, i, count = 3 ) {
    let best = - 1, most = 0;
    s.side.forEach( ( ids, n ) => { let w = 0; for ( let c = 0; c < 4; c ++ ) { const k = ids.indexOf( s.I0.getComponent( i, c ) ); if ( k >= 0 && k < count ) w += s.W0.getComponent( i, c ); } if ( w > most ) { most = w; best = n; } } );
    return { foot: best, weight: most };
  }
  // some models are posed on tiptoe: find how far each heel hangs above the ball of the foot, rad
  findTilt() {
    this.list.forEach( ( f, n ) => {
      const P = []; for ( const s of this.skins ) for ( let i = 0; i < s.I0.count; i ++ ) { if ( s.rest[ i * 3 + 1 ] > 0.25 ) continue; const o = this.owner( s, i, 2 ); if ( o.foot === n && o.weight > 0.5 ) P.push( [ s.rest[ i * 3 + 1 ], s.rest[ i * 3 + 2 ] ] ); }
      if ( P.length < 40 ) return; const z = P.map( ( p ) => p[ 1 ] ).sort( ( a, b ) => a - b ), back = z[ 0 ], L = z.at( - 1 ) - back;
      const low = ( q ) => { if ( q.length < 8 ) return null; const y = q.map( ( p ) => p[ 0 ] ).sort( ( a, b ) => a - b )[ Math.floor( q.length * 0.02 ) ], near = q.filter( ( p ) => p[ 0 ] < y + 0.007 ); return [ y, near.reduce( ( t, p ) => t + p[ 1 ], 0 ) / near.length ]; };
      const heel = low( P.filter( ( p ) => p[ 1 ] < back + L * 0.35 ) ), ball = low( P.filter( ( p ) => p[ 1 ] > back + L * 0.55 ) ); if ( ! heel || ! ball ) return;
      const t = Math.atan2( heel[ 0 ] - ball[ 0 ], ball[ 1 ] - heel[ 1 ] ); f.tilt = Math.abs( t ) > 3 * RAD && Math.abs( t ) < 40 * RAD ? t : 0;
    } );
  }
  applySolid() {
    const h = this.set.on ? this.set.solid / 100 : 0;
    for ( const s of this.skins ) {
      if ( s.solid === h ) continue; s.solid = h;
      const { skinIndex: I, skinWeight: W } = s.geometry.attributes; for ( let i = 0; i < s.I0.count; i ++ ) for ( let c = 0; c < 4; c ++ ) { I.setComponent( i, c, s.I0.getComponent( i, c ) ); W.setComponent( i, c, s.W0.getComponent( i, c ) ); } I.needsUpdate = W.needsUpdate = true; if ( ! h ) continue;
      for ( let i = 0; i < s.I0.count; i ++ ) { // a cut mouth adds points at the end
        const k = 1 - THREE.MathUtils.smoothstep( s.rest[ i * 3 + 1 ], h, h * SOLID_BLEND ); if ( k <= 0 ) continue;
        const w = new Map(); let leg = 0;
        for ( let c = 0; c < 4; c ++ ) { const j = I.getComponent( i, c ), x = W.getComponent( i, c ); w.set( j, ( w.get( j ) || 0 ) + x * ( 1 - k ) ); if ( s.legs.has( j ) ) leg += x; }
        if ( leg < 0.1 ) continue; // a hem or a tail that happens to hang this low
        const id = s.ids[ this.owner( s, i ).foot ]; if ( id < 0 ) continue; w.set( id, ( w.get( id ) || 0 ) + k );
        const top = [ ...w ].sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).slice( 0, 4 ), sum = top.reduce( ( t, e ) => t + e[ 1 ], 0 ) || 1;
        for ( let c = 0; c < 4; c ++ ) { I.setComponent( i, c, top[ c ]?.[ 0 ] ?? 0 ); W.setComponent( i, c, ( top[ c ]?.[ 1 ] ?? 0 ) / sum ); }
      }
    }
  }

  // the mixer skips bones it believes unchanged, so give it back what it wrote
  restore() { for ( const f of this.list ) { f.bone.quaternion.copy( f.raw ); f.toe?.bone.quaternion.copy( f.toe.raw ); } }
  remember() { for ( const f of this.list ) { f.raw.copy( f.bone.quaternion ); f.toe?.raw.copy( f.toe.bone.quaternion ); } }

  // rotation of a bone since the rest pose, in root space
  delta( e, inv ) { return inv.clone().multiply( e.bone.getWorldQuaternion( new THREE.Quaternion() ) ).multiply( e.rest.clone().invert() ); }
  // signed toe bend about the foot's own side axis, toes up = +, rad
  toeBend( f, inv ) {
    const F = this.delta( f, inv ), a = Z.clone().applyQuaternion( F ), b = Z.clone().applyQuaternion( this.delta( f.toe, inv ) );
    return - Math.atan2( a.clone().cross( b ).dot( X.clone().applyQuaternion( F ) ), a.dot( b ) );
  }

  // after the mixer has posed the skeleton
  correct() {
    this.remember(); const o = this.set; if ( ! o.on || ! this.found ) return;
    this.root.updateMatrixWorld( true ); const inv = this.rootInverse(), Q = () => new THREE.Quaternion();
    for ( const f of this.list ) {
      const up = f.toe && o.toe > 0 ? soft( Math.max( 0, this.toeBend( f, inv ) - o.toe * RAD ), TOE_KEEP ) : 0;
      const d = Q().setFromAxisAngle( X, - o.flat * RAD - f.tilt ).multiply( this.delta( f, inv ) );
      const twist = new THREE.Quaternion( 0, d.y, 0, d.w ).normalize(), swing = d.multiply( twist.clone().invert() );
      if ( swing.w < 0 ) swing.set( - swing.x, - swing.y, - swing.z, - swing.w );
      const a = 2 * Math.acos( Math.min( 1, swing.w ) ), lean = o.tilt >= NO_LIMIT ? swing : Q().slerp( swing, soft( a, o.tilt * RAD ) / Math.max( a, 1e-4 ) );
      let h = 2 * Math.atan2( twist.y, twist.w ); if ( h > Math.PI ) h -= 2 * Math.PI; if ( h < - Math.PI ) h += 2 * Math.PI; if ( o.turn < NO_LIMIT ) h = soft( h, o.turn * RAD );
      const now = lean.clone().multiply( Q().setFromAxisAngle( new THREE.Vector3( 0, 1, 0 ), h ) ).multiply( f.rest ); // foot, root space
      const calm = this.delta( f.shin, inv ).multiply( f.rest ), limit = Math.max( ANKLE, calm.angleTo( this.delta( f, inv ).multiply( f.rest ) ) ), bend = calm.angleTo( now );
      if ( bend > limit ) now.copy( calm.slerp( now, limit / bend ) );
      f.bone.quaternion.copy( inv.clone().multiply( f.bone.parent.getWorldQuaternion( Q() ) ).invert().multiply( now ) );
      if ( ! f.toe ) continue;
      if ( o.toe > 0 ) f.toe.bone.quaternion.copy( now.clone().invert().multiply( now.clone().multiply( f.rest.clone().invert() ) ).multiply( Q().setFromAxisAngle( X, - up ) ).multiply( f.toe.rest ) );
    }
  }
}
