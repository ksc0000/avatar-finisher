// Clay (plasticine) material. Patches MeshPhysicalMaterial, so skinning,
// lights and shadows keep working.
//
// All relief is a height field h(rest) sampled at the REST position
// (attribute aRest), never the animated one: detail sticks to the body
// whatever moves the vertices (bones today, FEM later).
import * as THREE from 'three';
import { NOISE_GLSL } from './noise.glsl.js';

// shared by the avatar and every clay prop in the set
export const clayUniforms = {
  uFrame:  { value: 0 },    // held-frame index
  uBoil:   { value: 0.5 },
  uPrint:  { value: 0.7 },
  uLump:   { value: 0.6 },
  uVary:   { value: 0.6 },
};

const RELIEF_COMMON = /* glsl */ `
uniform float uFrame, uBoil, uLump;
${NOISE_GLSL}
// Broad hand-formed lumps. Vertex (displacement) and fragment (normal) both
// call this, so silhouette and shading agree. world units; yzw = gradient.
vec4 clayLump( vec3 p, float amt ) {
  vec3 j = ( hash33( ivec3( int( uFrame ), 7, 3 ) ) - 0.5 ) * uBoil;
  vec4 a = noised( p * 5.5 + 11.0 + j * 0.42 );
  vec4 b = noised( p * 13.0 + 41.0 + j.zxy * 1.1 );
  vec4 r = vec4( a.x, a.yzw * 5.5 ) * 0.0135 + vec4( b.x, b.yzw * 13.0 ) * 0.0066;
  return r * uLump * amt;
}
`;

const VERT_PARS = /* glsl */ `
attribute vec3 aRest;
attribute vec3 aRestN;
attribute float aRoom;
uniform float uObjPerWorld, uInflate, uLumpAmt;
uniform vec4 uFace;
varying vec3 vRest, vRestN;
varying float vWorldY;
${RELIEF_COMMON}
float clayFaceMask( vec3 p ) { return uFace.w > 0.0 ? 1.0 - smoothstep( 0.65, 1.15, length( ( p - uFace.xyz ) * vec3( 1.0, 1.0, 0.8 ) ) / uFace.w ) : 0.0; }
`;
const VERT_DISPLACE = /* glsl */ `
{
  float lumpAmt = uLumpAmt * mix( 1.0, 0.3, clayFaceMask( aRest ) );
  transformed += normalize( normal ) * ( clayLump( aRest, lumpAmt ).x + uInflate ) * smoothstep( 0.05, 0.9, aRoom ) * uObjPerWorld;
}
`;

const FRAG_PARS = /* glsl */ `
varying vec3 vRest, vRestN;
varying float vWorldY;
uniform float uPrint, uVary, uLumpAmt, uPrintAmt, uCreaseAmt;
uniform vec4 uFace;
uniform sampler2D tColor, tData;
${RELIEF_COMMON}

float clayFaceMask( vec3 p ) { return uFace.w > 0.0 ? 1.0 - smoothstep( 0.65, 1.15, length( ( p - uFace.xyz ) * vec3( 1.0, 1.0, 0.8 ) ) / uFace.w ) : 0.0; }

// a touched-up spot appears/disappears every few held frames
float cellSeed( vec3 h ) {
  return h.x < uBoil * 0.75 ? floor( ( uFrame + h.y * 6.0 ) / 6.0 ) : 0.0;
}

// one thumb press. q in thumb radii. x: dish height, y: ridge pattern -1..1 (masked)
vec2 thumb( vec2 q, vec3 h, float ridges ) {
  float e = length( q * vec2( 1.28, 1.0 ) );
  float dish = -( 1.0 - smoothstep( 0.0, 1.0, e ) ) + 0.22 * exp( -pow( ( e - 0.98 ) * 5.0, 2.0 ) );
  vec2 c = q - vec2( 0.12 * ( h.x - 0.5 ), 0.18 );
  // loop core on top, flattening into arches toward the wrist
  // nested loops: round over the core, legs running down and slanting to one side
  float leg = max( -c.y, 0.0 );
  float rho = length( vec2( c.x + ( h.y - 0.5 ) * 1.3 * leg * ( 0.4 + leg ), max( c.y, 0.0 ) * 0.82 + 0.03 ) );
  rho = mix( rho, 0.62 + 0.75 * leg - 0.2 * c.x * c.x, smoothstep( 0.50, 0.85, leg ) );
  rho += 0.035 * sin( q.x * 7.0 + h.y * 6.0 ) + 0.03 * sin( q.y * 9.0 + h.z * 6.0 );
  float s = sin( rho * ridges ); s = s * 1.25 - 0.25 * s * s * s;
  float m = 1.0 - smoothstep( 0.62, 0.92, e );
  // pressure is uneven, so parts of a print are missing
  m *= smoothstep( -0.35, 0.75, sin( q.x * 2.3 + h.z * 9.0 ) + sin( q.y * 2.9 + h.x * 9.0 ) + 0.5 );
  // worn, broken ridges
  m *= 0.45 + 0.55 * smoothstep( -0.5, 0.5, sin( rho * ridges * 0.23 + q.y * 11.0 ) + sin( q.x * 13.0 + h.x * 20.0 ) * sin( q.y * 17.0 ) );
  return vec2( dish, s * m );
}

// thumb presses scattered in rest space. adds gradient to g; returns cavity amount
float clayPrints( vec3 p, vec3 n, float px, float amt, inout vec3 g ) {
  const float CELL = 0.135;
  vec3 q = p / CELL - 0.5;
  ivec3 b = ivec3( floor( q ) );
  float cav = 0.0;
  for ( int k = 0; k < 8; k ++ ) {
    ivec3 id = b + ivec3( k & 1, ( k >> 1 ) & 1, k >> 2 );
    vec3 h0 = hash33( id + 911 );
    float sd = cellSeed( h0 );
    vec3 h1 = hash33( id * 3 + ivec3( int( sd ) * 17, 5, 77 ) );
    if ( h1.z > 0.78 ) continue;
    vec3 c = ( vec3( id ) + 0.5 + ( h1 - 0.5 ) * 0.6 ) * CELL;
    float R = mix( 0.055, 0.092, h0.z );
    vec3 d = p - c;
    if ( dot( d, d ) > R * R * 1.6 ) continue;
    vec3 h2 = hash33( id * 5 + ivec3( 13, int( sd ) * 29, 1 ) );
    vec3 t = normalize( cross( n, h2 - 0.5 + vec3( 0.001 ) ) );
    vec3 bt = cross( n, t );
    float off = 1.0 - smoothstep( 0.45, 1.0, abs( dot( d, n ) ) / R );
    vec2 uv = vec2( dot( d, t ), dot( d, bt ) ) / R;
    float ridges = 6.2832 * R / 0.0098;            // constant real-world ridge pitch
    float fade = 1.0 - smoothstep( 0.13, 0.34, px / 0.0098 ); // no aliasing far away
    float e = 0.02;
    vec2 f0 = thumb( uv, h2, ridges );
    vec2 fx = thumb( uv + vec2( e, 0.0 ), h2, ridges );
    vec2 fy = thumb( uv + vec2( 0.0, e ), h2, ridges );
    float hasRidge = step( h1.z, 0.30 ) * mix( 0.45, 1.0, h2.x );
    vec2 w = vec2( 0.0105 * mix( 0.45, 1.2, h2.y ), 0.00070 * hasRidge * fade ) * off * amt;
    vec2 gr = vec2( dot( fx - f0, w ), dot( fy - f0, w ) ) / ( e * R );
    g += t * gr.x + bt * gr.y;
    cav += ( 0.5 - 0.5 * f0.y ) * hasRidge * off * fade * ( 1.0 - smoothstep( 0.5, 0.95, length( uv ) ) ) * 0.5;
  }
  return cav;
}

// loop-tool / fingernail strokes
float clayTools( vec3 p, vec3 n, float px, float amt, inout vec3 g ) {
  const float CELL = 0.21;
  vec3 q = p / CELL - 0.5;
  ivec3 b = ivec3( floor( q ) );
  float cav = 0.0;
  for ( int k = 0; k < 8; k ++ ) {
    ivec3 id = b + ivec3( k & 1, ( k >> 1 ) & 1, k >> 2 );
    vec3 h0 = hash33( id + 411 );
    float sd = cellSeed( h0.yzx );
    vec3 h1 = hash33( id * 7 + ivec3( int( sd ) * 11, 3, 19 ) );
    if ( h0.z > 0.42 ) continue;
    vec3 d = p - ( vec3( id ) + 0.5 + ( h1 - 0.5 ) * 0.6 ) * CELL;
    if ( dot( d, d ) > 0.0144 ) continue;
    vec3 t = normalize( cross( n, h1.yzx - 0.5 + vec3( 0.002 ) ) );
    vec3 bt = cross( n, t );
    float x = dot( d, t ), y = dot( d, bt ) + 3.0 * ( h1.y - 0.5 ) * x * x;
    float len = mix( 0.03, 0.09, h1.x ), wd = mix( 0.0035, 0.008, h1.z );
    float win = ( 1.0 - smoothstep( 0.5, 1.0, abs( x ) / len ) ) * ( 1.0 - smoothstep( 0.03, 0.06, abs( dot( d, n ) ) ) );
    if ( h0.x < 0.35 ) y = mod( y + 0.5 * wd * 4.0, wd * 4.0 ) - 0.5 * wd * 4.0, win *= 1.0 - smoothstep( 0.016, 0.024, abs( dot( d, bt ) ) );
    float s = y / wd;
    float gs = exp( -s * s );
    float a = 0.42 * win * amt * ( 1.0 - smoothstep( 0.25, 0.8, px / wd ) );
    g += bt * ( 2.0 * s * gs * a );
    cav += gs * a;
  }
  return cav;
}

// rest-space gradient -> perturbed view-space normal
vec3 clayBend( vec3 N, vec3 P, vec3 g, float face ) {
  vec3 dpx = dFdx( P ), dpy = dFdy( P );
  float hx = dot( g, dFdx( vRest ) ), hy = dot( g, dFdy( vRest ) );
  vec3 r1 = cross( dpy, N ), r2 = cross( N, dpx );
  float det = dot( dpx, r1 ) * face;
  vec3 gr = sign( det ) * ( hx * r1 + hy * r2 );
  return normalize( abs( det ) * N - gr );
}
vec3 clayAO( float ao, vec3 a ) { // coloured multi-bounce: creases go warm, not grey
  vec3 A = 2.0404 * a - 0.3324, B = -4.7951 * a + 0.6417, C = 2.7552 * a + 0.6903;
  return max( vec3( ao ), ( ( ao * A + B ) * ao + C ) * ao );
}
`;

// wrap lighting: red bleeds furthest past the terminator (subsurface hint)
const LIGHTS = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n}',
  `vec3 wrapW = vec3( 0.42, 0.27, 0.20 );
	vec3 wrapped = saturate( ( dot( geometryNormal, directLight.direction ) + wrapW ) / ( ( 1.0 + wrapW ) ) );
	wrapped = mix( wrapped, wrapped * wrapped, 0.35 );
	reflectedLight.directDiffuse += wrapped * directLight.color * BRDF_Lambert( material.diffuseColor );
}` );
if ( LIGHTS === THREE.ShaderChunk.lights_physical_pars_fragment ) console.error( 'clay: wrap-light patch did not apply' );

function patchVertex( shader ) {
  shader.vertexShader = shader.vertexShader
    .replace( '#include <common>', '#include <common>\n' + VERT_PARS )
    .replace( '#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_DISPLACE );
}

const white = new THREE.DataTexture( new Uint8Array( [ 255, 255, 255, 0 ] ), 1, 1 ); white.needsUpdate = true;
const neutral = new THREE.DataTexture( new Uint8Array( [ 255, 0, 0, 255 ] ), 1, 1 ); neutral.needsUpdate = true;

/**
 * opts: color, colorTex (gamma-2 encoded, a = crease), dataTex (r = AO),
 *       face (Vector4 centre+radius, rest space), objPerWorld, inflate, lump, print, side
 */
export function createClayMaterial( opts = {} ) {
  const local = {
    tColor: { value: opts.colorTex || white },
    tData: { value: opts.dataTex || neutral },
    uFace: { value: opts.face || new THREE.Vector4( 0, 0, 0, 0 ) },
    uObjPerWorld: { value: opts.objPerWorld ?? 1 },
    uInflate: { value: opts.inflate ?? 0 },
    uLumpAmt: { value: opts.lump ?? 1 },
    uPrintAmt: { value: opts.print ?? 1 },
    uCreaseAmt: { value: opts.colorTex ? 1 : 0 },
  };
  const mat = new THREE.MeshPhysicalMaterial( {
    color: opts.color ?? 0xffffff, roughness: 0.55, metalness: 0, specularIntensity: 0.68,
    side: opts.side ?? THREE.FrontSide,
  } );
  mat.defines.USE_UV = '';
  mat.onBeforeCompile = ( shader ) => {
    Object.assign( shader.uniforms, clayUniforms, local );
    patchVertex( shader );
    shader.vertexShader = shader.vertexShader.replace( '#include <fog_vertex>',
      '#include <fog_vertex>\nvRest = aRest; vRestN = aRestN; vWorldY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;' );
    shader.fragmentShader = shader.fragmentShader
      .replace( '#include <common>', '#include <common>\n' + FRAG_PARS )
      .replace( '#include <lights_physical_pars_fragment>', LIGHTS )
      .replace( '#include <map_fragment>', /* glsl */ `
        vec4 cTex = texture2D( tColor, vUv );
        vec4 cData = texture2D( tData, vUv );
        float faceM = clayFaceMask( vRest );
        float px = length( fwidth( vRest ) ) * 0.7;
        vec3 rn = normalize( vRestN );
        diffuseColor.rgb *= cTex.rgb * cTex.rgb;
        // hand-mixed clay: slow drift plus stretched streaks of unmixed colour
        vec4 v1 = noised( vRest * 3.1 + 5.0 );
        vec4 v2 = noised( vRest * vec3( 9.0, 22.0, 9.0 ) + v1.yzw * 0.9 );
        float streak = smoothstep( 0.18, 0.75, v2.x );
        float vary = uVary * mix( 1.0, 0.35, faceM );
        float lum = dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) );
        diffuseColor.rgb *= 1.0 + vary * ( 0.15 * v1.x + 0.09 * v2.x );
        diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.10, 0.99, 0.86 ), vary * saturate( 0.5 + v1.y * 0.35 ) * 0.45 );
        diffuseColor.rgb = mix( diffuseColor.rgb, mix( diffuseColor.rgb, vec3( lum ), 0.3 ) * 1.3 + 0.012, vary * streak * 0.5 );
      ` )
      .replace( '#include <normal_fragment_maps>', /* glsl */ `
        vec3 cg = vec3( 0.0 );
        float cavity = 0.0, grain = 0.0;
        {
          float relief = mix( 1.0, 0.22, faceM );
          cg += clayLump( vRest, uLumpAmt * mix( 1.0, 0.3, faceM ) ).yzw;
          cavity += clayPrints( vRest, rn, px, uPrint * uPrintAmt * relief, cg ) * uPrint * uPrintAmt * relief;
          cavity += clayTools( vRest, rn, px, uPrint * uPrintAmt * relief, cg );
          // fine kneaded surface: small dimples + grain
          vec3 jm = ( hash33( ivec3( int( uFrame ), 2, 9 ) ) - 0.5 ) * uBoil;
          vec4 m1 = noised( vRest * 46.0 + 3.0 + jm * 1.2 );
          vec4 m2 = noised( vRest * 130.0 );
          float f1 = 1.0 - smoothstep( 0.25, 0.7, px * 46.0 ), f2 = 1.0 - smoothstep( 0.2, 0.6, px * 130.0 );
          float micro = ( 0.35 + 0.65 * uPrint ) * mix( 1.0, 0.45, faceM );
          cg += m1.yzw * 0.065 * f1 * micro + m2.yzw * 0.05 * f2 * micro;
          grain = m2.x * f2;
          cg -= rn * dot( cg, rn );
        }
        normal = clayBend( normal, - vViewPosition, cg, faceDirection );
        // seams where two colours of clay meet: a pressed groove
        if ( uCreaseAmt > 0.0 ) {
          vec2 ux = dFdx( vUv ), uy = dFdy( vUv ); // per-pixel differences; dFdx( texture ) would be blocky
          vec2 hd = vec2( texture2D( tColor, vUv + ux ).a - texture2D( tColor, vUv - ux ).a, texture2D( tColor, vUv + uy ).a - texture2D( tColor, vUv - uy ).a ) * -0.5 * 0.0045 * uCreaseAmt * ( 1.0 - faceM );
          vec3 dpx = dFdx( - vViewPosition ), dpy = dFdy( - vViewPosition );
          vec3 r1 = cross( dpy, normal ), r2 = cross( normal, dpx );
          float det = dot( dpx, r1 ) * faceDirection;
          vec3 gr = sign( det ) * ( hd.x * r1 + hd.y * r2 );
          float gl = length( gr ) / max( abs( det ), 1e-12 );
          gr *= min( 1.0, 0.9 / max( gl, 1e-5 ) );
          normal = normalize( abs( det ) * normal - gr );
          cavity += cTex.a * 0.8 * ( 1.0 - faceM );
        }
        roughnessFactor = clamp( roughnessFactor + grain * 0.10 + v1.x * 0.07 - 0.05 * streak, 0.40, 0.95 );
      ` )
      .replace( '#include <aomap_fragment>', /* glsl */ `
        float ao = cData.r * mix( 0.62, 1.0, smoothstep( -0.02, 0.32, vWorldY ) );
        ao *= 1.0 - 0.38 * saturate( cavity );
        vec3 aoC = clayAO( ao, material.diffuseColor );
        reflectedLight.indirectDiffuse *= aoC;
        reflectedLight.directDiffuse *= mix( vec3( 1.0 ), aoC, 0.55 );
        reflectedLight.indirectSpecular *= ao * ao;
        reflectedLight.directSpecular *= mix( 1.0, ao, 0.7 );
      ` );
  };
  mat.customProgramCacheKey = () => 'clay-v1';

  const depth = new THREE.MeshDepthMaterial( { depthPacking: THREE.RGBADepthPacking, side: mat.side } );
  depth.onBeforeCompile = ( shader ) => { Object.assign( shader.uniforms, clayUniforms, local ); patchVertex( shader ); };
  depth.customProgramCacheKey = () => 'clay-depth-v1';
  mat.userData.depthMaterial = depth;
  mat.userData.local = local;
  return mat;
}
