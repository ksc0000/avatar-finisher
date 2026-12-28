// Shared GLSL noise. Everything returns the analytic gradient too, so relief
// can be lit per pixel without extra taps. Integer hashes: no sin() artefacts.
export const NOISE_GLSL = /* glsl */ `
uvec3 pcg3( uvec3 v ) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash33( ivec3 p ) { return vec3( pcg3( uvec3( p + 32768 ) ) >> 8u ) * ( 1.0 / 16777216.0 ); }

// gradient noise: x = value (about -1..1), yzw = d/dp
vec4 noised( vec3 x ) {
  ivec3 i = ivec3( floor( x ) );
  vec3 w = fract( x );
  vec3 u = w * w * w * ( w * ( w * 6.0 - 15.0 ) + 10.0 );
  vec3 du = 30.0 * w * w * ( w * ( w - 2.0 ) + 1.0 );
  #define GR(a,b,c) ( hash33( i + ivec3(a,b,c) ) * 2.0 - 1.0 )
  vec3 ga = GR(0,0,0), gb = GR(1,0,0), gc = GR(0,1,0), gd = GR(1,1,0);
  vec3 ge = GR(0,0,1), gf = GR(1,0,1), gg = GR(0,1,1), gh = GR(1,1,1);
  #undef GR
  float va = dot( ga, w ), vb = dot( gb, w - vec3(1,0,0) ), vc = dot( gc, w - vec3(0,1,0) ), vd = dot( gd, w - vec3(1,1,0) );
  float ve = dot( ge, w - vec3(0,0,1) ), vf = dot( gf, w - vec3(1,0,1) ), vg = dot( gg, w - vec3(0,1,1) ), vh = dot( gh, w - vec3(1,1,1) );
  float v = va + u.x*(vb-va) + u.y*(vc-va) + u.z*(ve-va) + u.x*u.y*(va-vb-vc+vd) + u.y*u.z*(va-vc-ve+vg) + u.z*u.x*(va-vb-ve+vf) + u.x*u.y*u.z*(-va+vb+vc-vd+ve-vf-vg+vh);
  vec3 d = ga + u.x*(gb-ga) + u.y*(gc-ga) + u.z*(ge-ga) + u.x*u.y*(ga-gb-gc+gd) + u.y*u.z*(ga-gc-ge+gg) + u.z*u.x*(ga-gb-ge+gf) + u.x*u.y*u.z*(-ga+gb+gc-gd+ge-gf-gg+gh)
    + du * ( vec3( vb-va, vc-va, ve-va ) + u.yzx*vec3( va-vb-vc+vd, va-vc-ve+vg, va-vb-ve+vf ) + u.zxy*vec3( va-vb-ve+vf, va-vb-vc+vd, va-vc-ve+vg ) + u.yzx*u.zxy*(-va+vb+vc-vd+ve-vf-vg+vh) );
  return vec4( v, d ) * 1.5;
}
`;
