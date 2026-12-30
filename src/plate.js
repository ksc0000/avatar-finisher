// The "plate": a straight-on picture of the face in the rest pose, colours only, with the depth of every pixel.
import * as THREE from 'three';

const VERT = /* glsl */ `attribute vec3 aRest; varying vec2 vUv; varying float vZ; uniform vec4 uBox;
void main() { vUv = uv; vZ = aRest.z; gl_Position = vec4( ( aRest.xy - uBox.xy ) / uBox.zw * 2.0 - 1.0, - aRest.z * 0.3, 1.0 ); }`;
const FRAG = /* glsl */ `uniform sampler2D tMap; uniform float uSrgb; varying vec2 vUv; varying float vZ;
void main() { vec3 c = texture2D( tMap, vUv ).rgb; if ( uSrgb > 0.5 ) c = mix( c * 12.92, 1.055 * pow( max( c, vec3( 0.0 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); gl_FragColor = vec4( c, vZ ); }`;

/** box: [ x, y, width, height ] in rest space; list: [ { geometry, map } ]. Colours come back as stored in the map, 0..1; no skin = depth -9 */
export function facePlate( renderer, list, box, width = 512 ) {
  const W = width, H = Math.round( W * box[ 3 ] / box[ 2 ] ), target = new THREE.WebGLRenderTarget( W, H, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } );
  const scene = new THREE.Scene(), made = [];
  for ( const { geometry, map } of list ) {
    const material = new THREE.ShaderMaterial( { vertexShader: VERT, fragmentShader: FRAG, uniforms: { tMap: { value: map }, uSrgb: { value: map.colorSpace === THREE.SRGBColorSpace ? 1 : 0 }, uBox: { value: new THREE.Vector4( ...box ) } }, side: THREE.DoubleSide, blending: THREE.NoBlending } );
    const m = new THREE.Mesh( geometry, material ); m.frustumCulled = false; scene.add( m ); made.push( material );
  }
  const had = renderer.getRenderTarget(), colour = renderer.getClearColor( new THREE.Color() ), alpha = renderer.getClearAlpha(), tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget( target ); renderer.setClearColor( 0, 0 ); renderer.clear(); renderer.render( scene, new THREE.Camera() );
  const data = new Float32Array( W * H * 4 ); renderer.readRenderTargetPixels( target, 0, 0, W, H, data );
  renderer.setRenderTarget( had ); renderer.setClearColor( colour, alpha ); renderer.toneMapping = tone; target.dispose(); made.forEach( ( m ) => m.dispose() );
  for ( let i = 3; i < data.length; i += 4 ) if ( data[ i ] === 0 ) data[ i ] = - 9;
  return { W, H, box, data };
}
