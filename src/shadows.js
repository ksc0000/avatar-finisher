// Contact-hardening soft shadows (PCSS) for directional lights: sharp where the
// foot touches, soft further out, like a softbox. shadowRadius = light size in shadow-UV texels.
import * as THREE from 'three';
const FN = /* glsl */ `
float clayDepthAt( sampler2D m, vec2 uv ) { return unpackRGBAToDepth( textureLod( m, uv, 0.0 ) ); }
float clayPCSS( sampler2D m, vec2 size, float radius, vec3 c ) {
  float rot = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2832;
  float maxR = radius / size.x, sum = 0.0, n = 0.0;
  for ( int i = 0; i < 28; i ++ ) {
    float r = sqrt( ( float( i ) + 0.5 ) / 28.0 ) * maxR, a = float( i ) * 2.39996 + rot;
    float d = clayDepthAt( m, c.xy + vec2( cos( a ), sin( a ) ) * r );
    if ( d < c.z ) { sum += d; n += 1.0; }
  }
  if ( n < 0.5 ) return 1.0;
  float pen = clamp( ( c.z - sum / n ) * 5.0, 0.10, 1.0 ) * maxR, s = 0.0;
  for ( int i = 0; i < 36; i ++ ) {
    float r = sqrt( ( float( i ) + 0.5 ) / 36.0 ) * pen, a = float( i ) * 2.39996 + rot;
    s += step( c.z, clayDepthAt( m, c.xy + vec2( cos( a ), sin( a ) ) * r ) );
  }
  return mix( 1.0, s / 36.0, smoothstep( 0.0, 4.0, n ) );
}
`;
export function installSoftShadows() {
  const src = THREE.ShaderChunk.shadowmap_pars_fragment;
  const out = src.replace( /float getShadow\(/, FN + '\nfloat getShadow(' )
    .replace( /if \( frustumTest \) \{\s*#if defined\( SHADOWMAP_TYPE_PCF \)[\s\S]*?#endif\s*\}/, 'if ( frustumTest ) { shadow = clayPCSS( shadowMap, shadowMapSize, shadowRadius, shadowCoord.xyz ); }' );
  if ( ! out.includes( 'shadow = clayPCSS' ) ) console.error( 'soft shadow patch did not apply' );
  THREE.ShaderChunk.shadowmap_pars_fragment = out;
}
