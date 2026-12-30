// Automatic framing: the character fills the picture and is never cut off, over the whole clip.
import * as THREE from 'three';

// evenly spread directions; the outermost point in each one stands in for the whole cloud
const DIRS = Array.from( { length: 240 }, ( _, i ) => { const y = 1 - ( i + 0.5 ) / 120, r = Math.sqrt( 1 - y * y ), a = i * 2.39996; return [ Math.cos( a ) * r, y, Math.sin( a ) * r ]; } );
function outer( P, dirs = DIRS ) { // P: flat xyz list -> indices of the outermost points
  const keep = new Set(); for ( const [ x, y, z ] of dirs ) { let m = - 1e9, at = 0; for ( let i = 0; i < P.length; i += 3 ) { const d = P[ i ] * x + P[ i + 1 ] * y + P[ i + 2 ] * z; if ( d > m ) { m = d; at = i / 3; } } keep.add( at ); }
  return [ ...keep ];
}

// vertices that can ever be outermost: the extremes of what each bone carries
function pickVertices( { mesh, sourceGeometry: g } ) {
  const p = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight, groups = new Map();
  for ( let i = 0; i < p.count; i ++ ) {
    if ( ! mesh.isSkinnedMesh || ! I ) { ( groups.get( 0 ) || groups.set( 0, [] ).get( 0 ) ).push( i ); continue; }
    for ( let c = 0; c < 4; c ++ ) if ( W.getComponent( i, c ) > 0.2 ) { const b = I.getComponent( i, c ); ( groups.get( b ) || groups.set( b, [] ).get( b ) ).push( i ); }
  }
  const few = DIRS.filter( ( _, i ) => i % 5 === 0 ), out = new Set();
  for ( const L of groups.values() ) { const P = L.flatMap( ( i ) => [ p.getX( i ), p.getY( i ), p.getZ( i ) ] ); for ( const k of outer( P, few ) ) out.add( L[ k ] ); }
  return [ ...out ];
}

// outermost points over the current clip, relative to the turntable. Leaves the character in the last sampled pose.
// low: leave out everything below this height, for a closer view; the arms may then leave the picture
export function clipPoints( avatar, low = - 1e9 ) {
  const arms = new Set(); if ( low > - 1e9 ) for ( const { b } of avatar.upperArms() ) b.traverse( ( o ) => arms.add( o ) );
  const isArm = ( mesh, g, i ) => { if ( ! arms.size || ! mesh.isSkinnedMesh ) return false; const I = g.attributes.skinIndex, W = g.attributes.skinWeight; let m = 0; for ( let c = 0; c < 4; c ++ ) if ( arms.has( mesh.skeleton.bones[ I.getComponent( i, c ) ] ) ) m += W.getComponent( i, c ); return m > 0.5; };
  const steps = Math.min( 240, Math.max( 48, Math.ceil( avatar.loopSeconds * 12 ) ) ), P = [], v = new THREE.Vector3(), into = new THREE.Matrix4();
  for ( const part of avatar.parts ) part.outer ??= pickVertices( part );
  for ( let k = 0; k < steps; k ++ ) {
    avatar.pose( k / steps * avatar.loopSeconds ); avatar.root.updateMatrixWorld( true ); if ( avatar.root.parent ) into.copy( avatar.root.parent.matrixWorld ).invert();
    for ( const { mesh, sourceGeometry: g, outer: L } of avatar.parts ) {
      if ( mesh.isSkinnedMesh ) mesh.skeleton.update();
      for ( const i of L ) { if ( isArm( mesh, g, i ) ) continue; v.fromBufferAttribute( g.attributes.position, i ); if ( mesh.isSkinnedMesh ) mesh.applyBoneTransform( i, v ); v.applyMatrix4( mesh.matrixWorld ).applyMatrix4( into ); if ( v.y >= low ) P.push( v.x, v.y, v.z ); }
    }
  }
  return outer( P ).map( ( i ) => new THREE.Vector3( P[ i * 3 ], P[ i * 3 + 1 ], P[ i * 3 + 2 ] ) );
}

const EDGE = 0.92; // share of the picture the character may fill at size 1
// Keeps the direction the camera looks from; sets its distance and aim so that every point fits. turning: also at every turntable angle.
export function frame( camera, target, points, size = 1, turning = false ) {
  if ( ! points?.length ) return;
  const d = camera.position.clone().sub( target ).normalize(), r = new THREE.Vector3( 0, 1, 0 ).cross( d ).normalize(), u = d.clone().cross( r );
  const ty = Math.tan( camera.fov * Math.PI / 360 ) * EDGE, tx = ty * camera.aspect, turns = turning ? 36 : 1; let a = - 1e9, b = - 1e9, c = - 1e9, e = - 1e9, near = - 1e9, far = 1e9;
  for ( let n = 0; n < turns; n ++ ) {
    const C = Math.cos( n / turns * 2 * Math.PI ), S = Math.sin( n / turns * 2 * Math.PI );
    for ( const p of points ) {
      const px = p.x * C + p.z * S, pz = p.z * C - p.x * S, x = px * r.x + p.y * r.y + pz * r.z, y = px * u.x + p.y * u.y + pz * u.z, z = px * d.x + p.y * d.y + pz * d.z;
      a = Math.max( a, x + tx * z ); b = Math.max( b, tx * z - x ); c = Math.max( c, y + ty * z ); e = Math.max( e, ty * z - y ); near = Math.max( near, z ); far = Math.min( far, z );
    }
  }
  const mid = ( near + far ) / 2, away = Math.max( ( a + b ) / 2 / tx, ( c + e ) / 2 / ty ) - mid;
  target.copy( r ).multiplyScalar( ( a - b ) / 2 ).addScaledVector( u, ( c - e ) / 2 ).addScaledVector( d, mid );
  camera.position.copy( target ).addScaledVector( d, Math.max( 0.5, away / size ) ); camera.lookAt( target ); camera.updateMatrixWorld();
}
