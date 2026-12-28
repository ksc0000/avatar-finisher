// A tabletop animation set: seamless paper backdrop, clay turntable, a few clay props, studio light.
import * as THREE from 'three';
import { createClayMaterial } from './clay.js';
import { propGeometry } from './geometry.js';

function rng( s ) { return () => { s = ( s * 1664525 + 1013904223 ) >>> 0; return s / 4294967296; }; }

export function buildStage( scene, renderer ) {
  const R = rng( 11 ), turntable = new THREE.Group(); scene.add( turntable );
  let k = 0;
  const clay = ( geo, color, { lump = 1, print = 1, scale = 1 } = {} ) => {
    propGeometry( geo, new THREE.Vector3( 10 + 3.7 * ++ k, 4.1 * k, 7 ), scale );
    const mat = createClayMaterial( { color, lump, print } );
    const m = new THREE.Mesh( geo, mat ); m.customDepthMaterial = mat.userData.depthMaterial; m.castShadow = m.receiveShadow = true; return m;
  };

  // --- paper sweep
  const prof = []; const Z0 = 4.2, RAD = 1.6;
  prof.push( [ 6, 0 ], [ -Z0 + RAD, 0 ] );
  for ( let i = 1; i <= 16; i ++ ) { const a = i / 16 * Math.PI / 2; prof.push( [ -Z0 + RAD - Math.sin( a ) * RAD, RAD - Math.cos( a ) * RAD ] ); }
  prof.push( [ -Z0, 9 ] );
  const v = [], idx = [];
  prof.forEach( ( [ z, y ], i ) => { v.push( -12, y, z, 12, y, z ); if ( i ) { const a = i * 2 - 2; idx.push( a, a + 1, a + 2, a + 1, a + 3, a + 2 ); } } );
  const sweepG = new THREE.BufferGeometry(); sweepG.setAttribute( 'position', new THREE.Float32BufferAttribute( v, 3 ) ); sweepG.setIndex( idx ); sweepG.computeVertexNormals();
  const sweep = new THREE.Mesh( sweepG, new THREE.MeshStandardMaterial( { color: 0xd9b48a, roughness: 0.96, side: THREE.DoubleSide } ) );
  sweep.receiveShadow = true; sweep.position.y = -0.135; scene.add( sweep );

  // --- turntable: a rolled slab of green clay
  const pts = [], RR = 1.02, H = 0.13;
  for ( let i = 0; i <= 60; i ++ ) pts.push( new THREE.Vector2( Math.max( 1e-4, ( RR - 0.06 ) * i / 60 ), 0 ) );
  for ( let i = 1; i <= 14; i ++ ) { const a = i / 14 * Math.PI; pts.push( new THREE.Vector2( RR - 0.06 + Math.sin( a ) * 0.062, -H / 2 + Math.cos( a ) * H / 2 ) ); }
  pts.reverse();
  const slab = clay( new THREE.LatheGeometry( pts, 160 ), 0x7d9058, { lump: 1.25 } ); slab.castShadow = false; turntable.add( slab );

  // --- props, kept low and toward the rim so they never hide the character
  const place = ( o, ang, r, y = 0 ) => { o.position.set( Math.sin( ang ) * r, y, Math.cos( ang ) * r ); o.rotation.y = R() * 6; turntable.add( o ); };
  const ball = ( r, c, o ) => clay( new THREE.SphereGeometry( r, 40, 28 ), c, o );
  const flower = ( c ) => {
    const g = new THREE.Group(); const st = clay( new THREE.CapsuleGeometry( 0.011, 0.11, 6, 14 ), 0x5f7f3a ); st.position.y = 0.06; st.rotation.z = 0.12; g.add( st );
    const head = new THREE.Group(); head.position.set( -0.01, 0.135, 0 ); head.rotation.x = 0.9;
    for ( let i = 0; i < 5; i ++ ) { const p = ball( 0.027, c, { lump: 0.7 } ); p.scale.set( 1, 0.45, 1.15 ); const a = i / 5 * 6.283; p.position.set( Math.cos( a ) * 0.034, 0, Math.sin( a ) * 0.034 ); p.rotation.y = -a; head.add( p ); }
    const mid = ball( 0.02, 0xe8b13a, { lump: 0.6 } ); mid.position.y = 0.012; head.add( mid ); g.add( head ); return g;
  };
  const mushroom = ( s ) => {
    const g = new THREE.Group(); const st = clay( new THREE.CapsuleGeometry( 0.03, 0.07, 8, 24 ), 0xe9dcc3 ); st.position.y = 0.05; g.add( st );
    const capP = []; for ( let i = 0; i <= 22; i ++ ) { const a = i / 22 * Math.PI / 2; capP.push( new THREE.Vector2( Math.max( 1e-4, Math.sin( a ) * 0.085 ), Math.cos( a ) * 0.07 ) ); }
    for ( let i = 1; i <= 8; i ++ ) { const a = i / 8 * Math.PI / 2; capP.push( new THREE.Vector2( Math.max( 1e-4, 0.085 * Math.cos( a ) ), -0.018 * Math.sin( a ) ) ); }
    capP.reverse(); const cap = clay( new THREE.LatheGeometry( capP, 48 ), 0xb8452f ); cap.position.y = 0.098; cap.rotation.z = 0.12; g.add( cap );
    for ( const [ a, e ] of [ [ 0.4, 0.5 ], [ 2.3, 0.75 ], [ 4.1, 0.6 ], [ 5.3, 0.95 ] ] ) { const d = ball( 0.013, 0xefe4cf, { lump: 0.4 } ); d.scale.y = 0.5; d.position.set( Math.cos( a ) * Math.sin( e ) * 0.086, 0.1 + Math.cos( e ) * 0.072, Math.sin( a ) * Math.sin( e ) * 0.086 ); g.add( d ); }
    g.scale.setScalar( s ); return g;
  };
  const stone = ( r, c ) => { const m = ball( r, c, { lump: 1.6 } ); m.scale.set( 1.25, 0.72, 1 ); return m; };
  place( flower( 0xe8a0a8 ), 2.35, 0.86 ); place( flower( 0xf0e2c4 ), 2.62, 0.78 ); place( flower( 0xe8a0a8 ), -0.95, 0.87 ); place( flower( 0xf0e2c4 ), 4.35, 0.84 );
  place( mushroom( 1.25 ), 3.75, 0.8 ); place( mushroom( 0.8 ), 3.98, 0.86 ); place( mushroom( 0.9 ), 1.25, 0.86 );
  place( stone( 0.07, 0xa39a8c ), 0.95, 0.85, 0.03 ); place( stone( 0.045, 0x8d867b ), 0.8, 0.9, 0.018 ); place( stone( 0.06, 0xa39a8c ), 5.7, 0.88, 0.025 );

  // --- light: warm key softbox, cool fill, warm rim
  const sun = ( color, power, pos, size, map, near = 1 ) => {
    const l = new THREE.DirectionalLight( color, power ); l.position.set( ...pos ); l.target.position.set( 0, 0.8, 0 );
    l.castShadow = true; const c = l.shadow.camera; c.left = c.bottom = -2.1; c.right = c.top = 2.1; c.near = near; c.far = 12;
    l.shadow.mapSize.set( map, map ); l.shadow.radius = size; l.shadow.bias = -0.0012; l.shadow.normalBias = 0.022; scene.add( l, l.target ); return l;
  };
  const key = sun( 0xffdfb8, 3.0, [ -3.1, 4.2, 3.6 ], 58, 1536 );
  const rim = sun( 0xffc58f, 1.35, [ 3.4, 3.3, -3.6 ], 40, 1024 );
  const fill = new THREE.DirectionalLight( 0xb9cdf0, 0.42 ); fill.position.set( 3.6, 1.6, 3.2 ); scene.add( fill );

  // softbox reflections for the waxy sheen
  const env = new THREE.Scene(); env.background = new THREE.Color( 0x4a3b30 );
  const panel = ( c, i, w, h, p ) => { const m = new THREE.Mesh( new THREE.PlaneGeometry( w, h ), new THREE.MeshBasicMaterial( { color: new THREE.Color( c ).multiplyScalar( i ), side: THREE.DoubleSide } ) ); m.position.set( ...p ); m.lookAt( 0, 0, 0 ); env.add( m ); };
  panel( 0xffe2c0, 7, 4, 3, [ -4, 4.5, 4 ] ); panel( 0xcfdcf5, 2.2, 3, 5, [ 5, 1.5, 3 ] ); panel( 0xffd2a0, 4, 3, 3, [ 3.5, 4, -4 ] ); panel( 0xfff2e0, 1.6, 7, 7, [ 0, 7, 0 ] ); panel( 0xb98a5c, 0.8, 12, 12, [ 0, -4, 0 ] );
  const pm = new THREE.PMREMGenerator( renderer ); scene.environment = pm.fromScene( env, 0.02 ).texture; scene.environmentIntensity = 0.62; pm.dispose();
  scene.background = new THREE.Color( 0xb98f68 );

  // plain backgrounds: an invisible floor that only catches the shadow, fading out around the character
  const floor = new THREE.Mesh( new THREE.PlaneGeometry( 8, 8 ).rotateX( - Math.PI / 2 ), new THREE.ShadowMaterial( { color: 0x0b0d10, opacity: 0.36, depthWrite: false } ) );
  floor.material.onBeforeCompile = ( s ) => {
    s.vertexShader = s.vertexShader.replace( 'void main() {', 'varying vec2 vAt;\nvoid main() { vAt = position.xz;' );
    s.fragmentShader = s.fragmentShader.replace( 'void main() {', 'varying vec2 vAt;\nvoid main() {' ).replace( /gl_FragColor = vec4\((.*)\);/, 'gl_FragColor = vec4($1); gl_FragColor.a *= 1.0 - smoothstep( 0.2, 1.15, length( vAt ) );' );
  };
  floor.position.y = - 0.01; floor.receiveShadow = true; floor.visible = false; scene.add( floor );
  return { turntable, key, rim, fill, floor };
}
