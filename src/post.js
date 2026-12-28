// Macro-lens finish: shallow depth of field (what makes a set read as miniature),
// slight vignette and film grain. One pass.
import * as THREE from 'three';
export class LensPost {
  constructor( renderer ) {
    this.renderer = renderer;
    this.rt = new THREE.WebGLRenderTarget( 4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture( 4, 4, THREE.UnsignedIntType ) } );
    this.mat = new THREE.ShaderMaterial( { depthTest: false, depthWrite: false,
      uniforms: { tC: { value: this.rt.texture }, tD: { value: this.rt.depthTexture }, near: { value: 0.1 }, far: { value: 30 }, focus: { value: 5 }, range: { value: 0.75 }, dof: { value: 1 }, res: { value: new THREE.Vector2() }, seed: { value: 0 }, cut: { value: 0 }, plain: { value: new THREE.Vector4() } }, // plain: sRGB colour behind the character, w = use it
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: /* glsl */ `
        varying vec2 u; uniform sampler2D tC, tD; uniform float near, far, focus, range, dof, seed, cut; uniform vec2 res; uniform vec4 plain;
        float z( vec2 q ) { float d = textureLod( tD, q, 0.0 ).x; return near * far / ( far - d * ( far - near ) ); }
        float coc( float d ) { float x = ( abs( d - focus ) - range ); return dof * clamp( ( x / d ) * 2.2, 0.0, 1.0 ); }
        void main() {
          if ( cut > 0.5 ) { // transparent still or plain colour: no blur, vignette or grain; edges stay premultiplied
            vec4 c = texture2D( tC, u ); gl_FragColor = vec4( c.rgb / max( c.a, 1e-4 ), 1.0 );
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            gl_FragColor = vec4( gl_FragColor.rgb, 1.0 ) * c.a + vec4( plain.rgb, 1.0 ) * ( 1.0 - c.a ) * plain.w; return;
          }
          float maxR = res.y * 0.0095;
          float d0 = z( u ), c0 = coc( d0 ); vec3 sum = texture2D( tC, u ).rgb; float w = 1.0;
          for ( int i = 1; i < 40; i ++ ) {
            float r = sqrt( float( i ) / 40.0 ), a = float( i ) * 2.39996;
            vec2 q = u + vec2( cos( a ), sin( a ) ) * r * maxR / res; float d = z( q ), c = coc( d );
            if ( d > d0 + 0.05 ) c = min( c, c0 );       // background never smears over the subject
            float k = smoothstep( r - 0.12, r + 0.12, c ); sum += textureLod( tC, q, 0.0 ).rgb * k; w += k;
          }
          vec3 col = sum / w; vec2 v = u - 0.5; col *= 1.0 - dot( v, v ) * 0.55;
          gl_FragColor = vec4( col, 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          float g = fract( sin( dot( floor( gl_FragCoord.xy ) + seed * 13.7, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
          gl_FragColor.rgb += ( g - 0.5 ) * 0.016;
        }` } );
    this.scene = new THREE.Scene(); const q = new THREE.Mesh( new THREE.PlaneGeometry( 2, 2 ), this.mat ); q.frustumCulled = false; this.scene.add( q );
    this.cam = new THREE.OrthographicCamera( -1, 1, 1, -1, 0, 1 );
  }
  setSize( w, h ) { this.rt.setSize( w, h ); this.mat.uniforms.res.value.set( w, h ); }
  render( scene, camera, focus, seed ) {
    const u = this.mat.uniforms; u.near.value = camera.near; u.far.value = camera.far; u.focus.value = focus; u.seed.value = seed;
    this.renderer.setRenderTarget( this.rt ); this.renderer.render( scene, camera );
    this.renderer.setRenderTarget( null ); this.renderer.render( this.scene, this.cam );
  }
}
