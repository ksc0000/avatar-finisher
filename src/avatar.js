// Loads a GLB, normalises its size, prepares both looks and poses it at any time.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { sculptGeometry, restPositions } from './geometry.js';
import { bakeAvatar } from './bake.js';
import { Feet, FEET_OFF } from './feet.js';
import { LOOKS } from './looks.js';
import { Sway } from './sway.js';

export const HEIGHT = 1.9;
const loader = new GLTFLoader().setMeshoptDecoder( MeshoptDecoder )
  .setDRACOLoader( new DRACOLoader().setDecoderPath( new URL( '../vendor/three/examples/jsm/libs/draco/gltf/', import.meta.url ).href ) );

export class Avatar {
  static async parse( buffer, renderer, like = null ) { const gltf = await loader.parseAsync( buffer, '' ), a = new Avatar( gltf, renderer, like ); a.source = { buffer, animations: gltf.animations, associations: gltf.parser.associations }; return a; } // source: for writing the fixed GLB

  constructor( gltf, renderer, like = null ) {
    this.root = new THREE.Group(); this.root.add( gltf.scene );
    this.clips = gltf.animations.filter( ( c ) => c.duration > 0.05 ); this.mixer = new THREE.AnimationMixer( gltf.scene );
    const meshes = []; this.bones = [];
    gltf.scene.updateMatrixWorld( true );
    gltf.scene.traverse( ( o ) => { if ( o.isMesh ) meshes.push( o ); if ( o.isBone ) this.bones.push( o ); } );
    if ( ! meshes.length ) throw new Error( 'NO_MESH' );
    const update = () => meshes.forEach( ( m ) => { if ( m.isSkinnedMesh ) m.skeleton.update(); } ); update();

    // feet on 0, HEIGHT tall, centred
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for ( const m of meshes ) for ( let i = 0, n = m.geometry.attributes.position.count; i < n; i += 3 ) box.expandByPoint( m.getVertexPosition( i, v ).applyMatrix4( m.matrixWorld ) );
    const size = box.getSize( new THREE.Vector3() ), c = box.getCenter( new THREE.Vector3() ), s = HEIGHT / Math.max( size.y, size.x * 0.6, size.z * 0.6, 1e-6 );
    if ( like ) { this.root.scale.copy( like.root.scale ); this.root.position.copy( like.base ); } else { this.root.scale.setScalar( s ); this.root.position.set( - c.x * s, - box.min.y * s, - c.z * s ); } this.base = this.root.position.clone(); // like: the same character before a change, so that marks on it stay where they are
    this.root.updateMatrixWorld( true ); update(); this.height = like?.height ?? size.y * s;

    const find = ( re ) => this.bones.find( ( b ) => re.test( b.name ) );
    this.head = find( /head$/i ) || find( /head/i ); this.hips = find( /hips|pelvis/i ) || this.bones[ 0 ] || null;
    this.face = this.findFace( meshes ); this.feet = new Feet( this.root, this.bones );

    const keep = ( x, y, z ) => { const f = this.face; return f.w ? 0.85 * ( 1 - THREE.MathUtils.smoothstep( Math.hypot( x - f.x, y - f.y, z - f.z ) / f.w, 0.7, 1.15 ) ) : 0; };
    this.parts = meshes.map( ( mesh ) => {
      const source = Array.isArray( mesh.material ) ? mesh.material[ 0 ] : mesh.material, rest = restPositions( mesh );
      const { geometry, objPerWorld } = sculptGeometry( mesh, { iterations: 3, keep } );
      mesh.geometry.setAttribute( 'aRest', new THREE.BufferAttribute( rest, 3 ) ); const low = []; for ( let i = 0; i < rest.length / 3; i += 2 ) if ( rest[ i * 3 + 1 ] < HEIGHT * 0.12 ) low.push( i );
      this.feet.addSkin( mesh, mesh.geometry, rest ); this.feet.addSkin( mesh, geometry, geometry.attributes.aRest.array );
      mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
      return { mesh, source, sourceGeometry: mesh.geometry, geometry, objPerWorld, map: source.map || null, low, face: this.face, hair: /^Borrowed hair/.test( source.name ) };
    } );
    this.feet.findTilt(); bakeAvatar( renderer, this.parts, this.face );
    this.restHips = this.hips ? this.hips.getWorldPosition( new THREE.Vector3() ) : null;
    this.rest = this.bones.map( ( b ) => [ b, b.quaternion.clone(), b.position.clone() ] );
    this.leant = []; this.arms = 0; this.sway = new Sway( this ); this.setClip( this.clips[ 0 ]?.name );
  }

  // the face = front-most skin in the lower middle of the head; kept smoother in clay
  findFace( meshes ) {
    const v = new THREE.Vector3(), P = [], hb = new THREE.Box3();
    for ( const m of meshes ) {
      const p = m.geometry.attributes.position, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
      const hi = this.head && m.isSkinnedMesh ? m.skeleton.bones.indexOf( this.head ) : -1; if ( hi < 0 ) continue;
      for ( let i = 0; i < p.count; i ++ ) {
        let w = 0; for ( let k = 0; k < 4; k ++ ) if ( si.getComponent( i, k ) === hi ) w += sw.getComponent( i, k );
        if ( w < 0.6 ) continue; m.getVertexPosition( i, v ).applyMatrix4( m.matrixWorld ); P.push( v.clone() ); hb.expandByPoint( v );
      }
    }
    if ( ! P.length ) return new THREE.Vector4( 0, 0, 0, 0 );
    const hw = this.head.getWorldPosition( new THREE.Vector3() ), sz = hb.getSize( new THREE.Vector3() ), w = Math.min( sz.x, sz.y ), y = hw.y + w * 0.24; let z = - 1e9;
    for ( const p of P ) if ( Math.abs( p.x - hw.x ) < w * 0.12 && Math.abs( p.y - y ) < w * 0.15 ) z = Math.max( z, p.z );
    return new THREE.Vector4( hw.x, y, z > - 1e8 ? z - w * 0.1 : hb.max.z, w * 0.42 );
  }

  setLook( name ) {
    const L = LOOKS[ name ];
    for ( const p of this.parts ) {
      p.mats ??= {}; p.mats[ name ] ??= L.build( p );
      p.mesh.material = p.mats[ name ]; p.mesh.geometry = L.geometry === 'source' ? p.sourceGeometry : p.geometry;
      p.mesh.customDepthMaterial = p.mats[ name ].userData.depthMaterial;
    }
  }
  setClip( name ) { this.sway.forget();
    this.mixer.stopAllAction(); this.rest.forEach( ( [ b, q, p ] ) => { b.quaternion.copy( q ); b.position.copy( p ); } ); this.feet.remember();
    this.clip = this.clips.find( ( c ) => c.name === name ) || null;
    if ( this.clip ) this.mixer.clipAction( this.clip ).reset().play();
  }
  setFeet( settings ) { const was = JSON.stringify( this.feet.set ); this.feet.set = { ...FEET_OFF, ...settings }; if ( was !== JSON.stringify( this.feet.set ) ) this.sway.forget(); this.feet.applySolid(); }

  get loopSeconds() { return this.clip ? this.clip.duration : 5; }

  pose( t ) { this.place( t ); this.sway.after( t, ( u ) => this.place( u ) ); this.after?.(); } // after: the skirt moves the arms out of its way
  place( t ) {
    this.root.position.copy( this.base ); this.root.rotation.set( 0, 0, 0 ); for ( const [ b, q ] of this.leant ) b.quaternion.copy( q ); this.leant = [];
    if ( ! this.clip ) { this.idle( t ); this.speech?.( this ); return; }
    this.feet.restore(); this.mixer.setTime( THREE.MathUtils.euclideanModulo( t, this.clip.duration ) ); this.feet.correct(); this.speech?.( this ); // speech: mouth and head while talking
    if ( this.hips ) { // stay on the turntable: cancel most of the horizontal travel
      this.root.updateMatrixWorld( true ); const p = this.hips.getWorldPosition( new THREE.Vector3() ); this.root.parent?.worldToLocal( p );
      this.root.position.x += ( this.restHips.x - p.x ) * 0.85; this.root.position.z += ( this.restHips.z - p.z ) * 0.85;
    }
    this.ground();
  }
  /** the pose the file was made in, standing on 0 */
  atRest() { this.leant = []; this.rest.forEach( ( [ b, q, p ] ) => { b.quaternion.copy( q ); b.position.copy( p ); } ); this.root.position.copy( this.base ); this.root.rotation.set( 0, 0, 0 ); this.root.updateMatrixWorld( true ); for ( const { mesh } of this.parts ) if ( mesh.isSkinnedMesh ) mesh.skeleton.update(); }
  // turns a bone about the character's own axes; angles in degrees
  turn( b, x, z ) { this.root.updateMatrixWorld( true ); const w = b.parent.getWorldQuaternion( new THREE.Quaternion() ), r = this.root.getWorldQuaternion( new THREE.Quaternion() ), q = r.clone().multiply( new THREE.Quaternion().setFromEuler( new THREE.Euler( x * Math.PI / 180, 0, z * Math.PI / 180 ) ) ).multiply( r.invert() ); b.quaternion.premultiply( w ).premultiply( q ).premultiply( w.invert() ); }
  lean( nod, tilt ) { if ( ! this.head || ! nod && ! tilt ) return; this.leant.push( [ this.head, this.head.quaternion.clone() ] ); this.turn( this.head, nod, tilt ); }
  // upper arms with the side they hang on, and how far they stand off the body in the rest pose
  upperArms() {
    const at = ( b ) => b.getWorldPosition( new THREE.Vector3() ), c = this.bones.filter( ( b ) => /arm/i.test( b.name ) && ! /fore|lower|twist|roll|armature|ik|ctrl/i.test( b.name ) && b.children.some( ( k ) => k.isBone ) );
    return c.map( ( b ) => { const p = at( b ), q = at( b.children.find( ( k ) => k.isBone ) ), side = Math.sign( p.x - ( this.hips ? at( this.hips ).x : 0 ) ) || 1; return { b, side, off: Math.atan2( side * ( q.x - p.x ), p.y - q.y ) * 180 / Math.PI }; } );
  }
  /** degrees that bring wide-spread arms (T-pose) down to an easy stance; 0 when they hang already */
  armsDown() { this.atRest(); const o = this.upperArms().map( ( a ) => a.off ); const most = Math.max( 0, ...o ); return most > 50 ? Math.round( most - 38 ) : 0; }
  // height of the lowest sole in the current pose
  soleHeight( share ) {
    this.root.updateMatrixWorld( true ); const v = new THREE.Vector3(), ys = [];
    for ( const { mesh, sourceGeometry: g, low } of this.parts ) {
      if ( mesh.isSkinnedMesh ) mesh.skeleton.update(); const p = g.attributes.position;
      for ( const i of low ) { v.fromBufferAttribute( p, i ); if ( mesh.isSkinnedMesh ) mesh.applyBoneTransform( i, v ); ys.push( v.applyMatrix4( mesh.matrixWorld ).y ); }
    }
    return ys.length ? ys.sort( ( a, b ) => a - b )[ Math.floor( ys.length * share ) ] : 0;
  }
  ground() {
    const o = this.feet.set, on = o.on && this.feet.found, lo = this.soleHeight( on ? 0.02 : 0.14 ); // a share is skipped: a few badly skinned toe vertices
    if ( on && o.plant ) this.root.position.y -= lo; else if ( lo < 0.004 ) this.root.position.y += 0.004 - lo; // without plant: only up, so jumps stay jumps
    if ( on ) this.root.position.y += o.lift / 100;
  }
  // no clip: gentle breathing, one 5-second loop
  idle( t ) {
    const e = new THREE.Euler(), q = new THREE.Quaternion(), s = ( n, p = 0 ) => Math.sin( t / 5 * n * 6.2832 + p );
    if ( ! this.bones.length ) { this.root.rotation.z = s( 1 ) * 0.02; return; }
    for ( const [ b, r, p ] of this.rest ) {
      b.quaternion.copy( r ); b.position.copy( p );
      if ( /spine/i.test( b.name ) ) e.set( s( 2 ) * 0.018, s( 1 ) * 0.03, s( 1, 1 ) * 0.02 );
      else if ( /neck|head$/i.test( b.name ) ) e.set( s( 2, 0.6 ) * 0.03, s( 1 ) * 0.1, s( 1, 2 ) * 0.04 );
      else continue; b.quaternion.multiply( q.setFromEuler( e ) );
    }
    if ( this.arms ) for ( const { b, side } of this.armBones ??= this.upperArms() ) this.turn( b, 0, - side * this.arms );
  }
  dispose() {
    this.root.removeFromParent();
    for ( const p of this.parts ) {
      p.geometry.dispose(); p.sourceGeometry.dispose(); Object.values( p.mats || {} ).forEach( ( m ) => { m.userData.depthMaterial?.dispose(); m.dispose(); } );
      p.baked?.targets.forEach( ( t ) => t.dispose() ); for ( const k of [ 'map', 'normalMap', 'roughnessMap', 'metalnessMap' ] ) p.source[ k ]?.dispose(); p.source.dispose();
    }
  }
}
