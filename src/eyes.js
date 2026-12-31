// Blinking and simple expressions for painted anime eyes. No new picture is added: the character's own lashes slide down
// and the skin above them stretches, like a lid. Everything is worked out on the plate (a straight-on picture of the face)
// and shown on the model wherever the surface lies on the face, so hair in front of an eye stays in front.
import * as THREE from 'three';
import { facePlate } from './plate.js';

const clamp = ( v, a, b ) => Math.min( b, Math.max( a, v ) ), sm = ( t ) => { t = clamp( t, 0, 1 ); return t * t * ( 3 - 2 * t ); };
const median = ( a ) => a.sort( ( p, q ) => p - q )[ a.length >> 1 ];
const mix = ( a, b, t ) => a + ( b - a ) * t;
const blur = ( a, r ) => { for ( let p = 0; p < 2; p ++ ) a = a.map( ( _, i ) => { let s = 0, n = 0; for ( let k = Math.max( 0, i - r ); k <= Math.min( a.length - 1, i + r ); k ++ ) { s += a[ k ]; n ++; } return s / n; } ); return a; };

const calm = ( a, r ) => a.map( ( _, i ) => median( a.slice( Math.max( 0, i - r ), i + r + 1 ) ) ); // drops short spikes

/** least squares z = f( x, y ) of second order through the skin, leaving out what stands off it (hair, glasses) */
function surface( P, cx, cy, r ) {
  const { W, H, data } = P, pts = []; for ( let y = Math.max( 0, cy - r ); y < Math.min( H, cy + r ); y += 3 ) for ( let x = Math.max( 0, cx - r ); x < Math.min( W, cx + r ); x += 3 ) { const z = data[ ( y * W + x ) * 4 + 3 ]; if ( z > - 5 ) pts.push( [ ( x - cx ) / r, ( y - cy ) / r, z ] ); }
  const row = ( u, v ) => [ 1, u, v, u * u, u * v, v * v ]; let f = [ median( pts.map( ( p ) => p[ 2 ] ) ), 0, 0, 0, 0, 0 ]; const at = ( u, v ) => row( u, v ).reduce( ( s, a, i ) => s + a * f[ i ], 0 );
  const px = P.box[ 2 ] / W; for ( const lim of [ 0.5, 0.3, 0.2, 0.12, 0.08, 0.06, 0.06 ] ) {
    const M = Array.from( { length: 6 }, () => new Float64Array( 7 ) ); for ( const [ u, v, z ] of pts ) { const e = z - at( u, v ); if ( e > lim * r * px || e < - lim * 2 * r * px ) continue; const a = row( u, v ); for ( let i = 0; i < 6; i ++ ) { for ( let j = 0; j < 6; j ++ ) M[ i ][ j ] += a[ i ] * a[ j ]; M[ i ][ 6 ] += a[ i ] * z; } }
    for ( let i = 0; i < 6; i ++ ) M[ i ][ i ] += 1e-3; for ( let i = 0; i < 6; i ++ ) { const d = M[ i ][ i ]; for ( let j = i; j < 7; j ++ ) M[ i ][ j ] /= d; for ( let k = 0; k < 6; k ++ ) if ( k !== i ) { const m = M[ k ][ i ]; for ( let j = i; j < 7; j ++ ) M[ k ][ j ] -= m * M[ i ][ j ]; } } f = M.map( ( m ) => m[ 6 ] );
  }
  const fit = ( x, y ) => at( ( x - cx ) / r, ( y - cy ) / r ); fit.f = f; return fit;
}


const VERT = [ '#include <common>', '#include <common>\nattribute vec3 aRest; varying vec3 vEye;' ], VERT2 = [ '#include <begin_vertex>', '#include <begin_vertex>\nvEye = aRest;' ];
const FRAG = /* glsl */ `
varying vec3 vEye; uniform sampler2D tPlate, tBare, tLids; uniform vec4 uEyeBox; uniform float uFit[ 12 ], uOff; uniform vec4 uShut; uniform mat3 uHeadTurn; float eyeSmooth = 0.0; vec3 eyeUp = vec3( 0.0, 0.0, 1.0 ); // shut: left, right, smile, on
uniform float uInkGamma; vec3 tInk( vec3 c ) { return pow( c, vec3( uInkGamma ) ); }
// Jelly: the painted iris lies at the bottom of a clear, soft dome. It shifts with the view, gathers light below, and shakes.
uniform vec4 uIris[ 2 ]; uniform vec3 uCam; uniform vec4 uJelly, uFizz; vec3 eyeShine = vec3( 0.0 );
// Patterns: a clean iris in the character's own colours, with a drawing in it. uArt: which one, how strong, how big; uRamp: 8 colours per eye, from the bottom up
uniform vec4 uArt, uSpin; uniform vec3 uRamp[ 16 ];
vec3 ramp( float y, int o ) { float t = clamp( y * 4.0 + 3.5, 0.0, 6.999 ); int i = int( t ); return mix( uRamp[ o + i ], uRamp[ o + i + 1 ], smoothstep( 0.0, 1.0, t - float( i ) ) ); }
float heart( vec2 p ) { p = vec2( abs( p.x ), p.y * 0.95 + 0.52 ); if ( p.x + p.y > 1.0 ) return length( p - vec2( 0.25, 0.75 ) ) - 0.35355; vec2 a = p - vec2( 0.0, 1.0 ), b = p - 0.5 * max( p.x + p.y, 0.0 ); return sqrt( min( dot( a, a ), dot( b, b ) ) ) * sign( p.x - p.y ); }
float star( vec2 p ) { const vec2 k1 = vec2( 0.80902, - 0.58779 ), k2 = vec2( - 0.80902, - 0.58779 ); p.x = abs( p.x ); p -= 2.0 * max( dot( k1, p ), 0.0 ) * k1; p -= 2.0 * max( dot( k2, p ), 0.0 ) * k2; p.x = abs( p.x ); p.y -= 0.62; vec2 ba = 0.5 * vec2( - k1.y, k1.x ) - vec2( 0.0, 1.0 ); float h = clamp( dot( p, ba ) / dot( ba, ba ), 0.0, 0.62 ); return length( p - ba * h ) * sign( p.y * ba.x - p.x * ba.y ) - 0.03; }
float flower( vec2 p ) { float a = mod( atan( p.x, p.y ) + 0.62832, 1.25664 ) - 0.62832, r = length( p ); vec2 q = r * vec2( sin( a ), cos( a ) ); float petal = length( vec2( q.x * 1.75, q.y - 0.34 ) ) - 0.29; return max( petal * 0.7, 0.07 - length( ( q - vec2( 0.0, 0.66 ) ) * vec2( 1.0, 0.7 ) ) ); }
float drawing( vec2 p, float kind ) { return kind < 1.5 ? heart( p ) : kind < 2.5 ? star( p ) : flower( p ); }
vec2 turned( vec2 p, float a ) { return mat2( cos( a ), - sin( a ), sin( a ), cos( a ) ) * p; }
// one layer of glitter: a flake in every cell of u ( round after wide cells across and 12 up ), each flashing at its own moment
vec3 flakes( vec2 u, float wide, float n, float soft, float phase, float turnedBy, vec3 hot, float holo, float hue, float glint ) {
  vec2 id = floor( u ), f = fract( u ) - 0.5; id = mod( id, vec2( wide, 12.0 ) ); float h = fract( sin( dot( id, vec2( 127.1, 311.7 ) ) + n * 17.3 ) * 43758.5 ), h2 = fract( h * 57.31 ), h3 = fract( h * 91.7 ); f -= ( vec2( h2, h3 ) - 0.5 ) * 0.45; f = turned( f, h * 6.28 );
  float hex = max( abs( f.x ) * 0.866 + abs( f.y ) * 0.5, abs( f.y ) ), size = mix( 0.10, 0.27, h3 * h3 ), flake = 1.0 - smoothstep( size - soft, size + soft, hex ), flash = pow( 0.5 + 0.5 * sin( h * 44.0 + phase * ( 2.0 + floor( h2 * 3.0 ) ) + turnedBy ), 7.0 );
  vec3 own = mix( mix( hot, vec3( 1.0 ), 0.12 ), h2 < 0.33 ? tInk( vec3( 1.0, 0.86, 0.55 ) ) : h2 < 0.66 ? tInk( vec3( 1.0, 0.62, 0.86 ) ) : tInk( vec3( 0.62, 0.86, 1.0 ) ), 0.35 ), rain = 0.52 + 0.48 * cos( 6.28319 * ( vec3( 0.0, 0.33, 0.67 ) + h + hue ) ); own = mix( own, rain, holo );
  vec3 c = step( 0.30, h ) * flake * ( own * own * 0.62 + mix( own, vec3( 1.0 ), 0.55 ) * flash * 1.7 ); if ( n < 1.5 ) c += vec3( 1.0 ) * step( 0.62, h ) * flash * flash * glint * ( smoothstep( 0.55, 0.0, abs( f.x ) + 9.0 * abs( f.y ) ) + smoothstep( 0.55, 0.0, abs( f.y ) + 9.0 * abs( f.x ) ) ) * 0.9; return c;
}
float puff( vec2 p, float tall ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); vec4 h = fract( sin( vec4( i.x, i.x + 1.0, i.x, i.x + 1.0 ) * 127.1 + mod( vec4( i.y, i.y, i.y + 1.0, i.y + 1.0 ), tall ) * 311.7 ) * 43758.5 ); return mix( mix( h.x, h.y, f.x ), mix( h.z, h.w, f.x ), f.y ); } // soft noise that repeats after tall
// a swell of light that starts at 0, runs to 1 and dies down behind its front
float swell( float at, float t ) { float d = t * 1.5 - at; return smoothstep( 0.0, 0.16, d ) * exp( - 2.6 * max( d, 0.0 ) ) * smoothstep( 1.0, 0.72, t ); }
vec3 pattern( vec2 g, vec3 c, int o, inout vec3 shine ) {
  float kind = uArt.x, s = uArt.y, r = length( g ), side = o > 0 ? 1.7 : 0.0, inside = 1.0 - smoothstep( 0.80, 0.97, r ), px = fwidth( g.y ) * 1.2 + 1e-4; if ( inside <= 0.0 ) return c; vec3 base = ramp( g.y, o ), hot = base / max( 0.08, max( base.r, max( base.g, base.b ) ) ), lit = mix( hot, vec3( 1.0 ), 0.62 ), dim = base * mix( vec3( 1.0 ), hot, 0.7 ) * 0.28, glow = vec3( 0.0 );
  vec3 out3 = base * ( kind < 3.5 ? 0.78 : 1.0 ); float ink = smoothstep( 0.0, 0.75, s );
  if ( kind < 3.5 ) {
    float beat = kind < 1.5 ? 0.05 * pow( 0.5 + 0.5 * sin( uFizz.x + side * 0.2 ), 3.0 ) : 0.02 * sin( uFizz.x ), big = 0.98 * uArt.z * ( 1.0 + beat ); vec2 p = turned( g - vec2( 0.0, - 0.06 ), kind < 1.5 ? 0.0 : 0.10 * sin( uFizz.y + side ) + ( kind > 2.5 ? uFizz.w : 0.0 ) ) / big;
    float d = drawing( p, kind ) * big, body = 1.0 - smoothstep( - px, px, d ), line = 1.0 - smoothstep( - px, px, d - 0.085 ); out3 = mix( out3, dim, line * 0.95 * ink ); vec3 fill = mix( lit, hot, smoothstep( 0.35, - 0.6, p.y ) * 0.45 ); if ( kind > 2.5 ) fill = mix( fill, dim * 1.6, ( 1.0 - smoothstep( 0.07, 0.10, length( p ) ) ) * 0.8 ); out3 = mix( out3, fill, body * ink ); glow += fill * body * 0.16;
    for ( int i = 0; i < 6; i ++ ) { float n = float( i ), a = n * 1.0472 + 0.5 + side * 0.3, w = 0.5 + 0.5 * sin( uFizz.x + n * 2.4 + side ); vec2 q = turned( g - vec2( cos( a ), sin( a ) ) * ( 0.70 + 0.03 * sin( uFizz.y + n ) ), 0.5 * sin( n * 5.0 ) ) / ( ( 0.17 + 0.05 * fract( n * 0.618 ) ) * uArt.z ); float b = ( 1.0 - smoothstep( - px * 5.0, px * 5.0, drawing( q, kind ) ) ) * mix( 0.35, 1.0, w ) * ( 1.0 - line ); out3 = mix( out3, lit, b * ink ); glow += lit * b * w * 0.25; }
  } else if ( kind < 4.5 ) { // galaxy: two arms of light around a bright heart, dust, and stars that twinkle
    vec2 p = turned( g, uFizz.w + 0.12 * sin( uFizz.y ) ) / uArt.z; float R = length( p ), a = atan( p.y, p.x ), cloud = sin( 5.0 * p.x + 2.0 * sin( 4.0 * p.y ) ) * sin( 6.0 * p.y + 1.5 * sin( 5.0 * p.x ) ), arms = pow( 0.5 + 0.5 * cos( 2.0 * a + 5.2 * log( R + 0.12 ) + 0.35 * cloud ), 2.2 ) * smoothstep( 1.05, 0.25, R ), core = exp( - R * R * 26.0 );
    vec3 night = mix( base * 0.16, tInk( vec3( 0.13, 0.08, 0.34 ) ), 0.55 ), warm = mix( hot, tInk( vec3( 1.0, 0.55, 0.85 ) ), 0.45 ), cool = tInk( vec3( 0.45, 0.78, 1.0 ) ); out3 = mix( out3, night, ink ); vec3 neb = mix( warm, cool, smoothstep( 0.15, 0.85, R + 0.12 * cloud ) ) * ( arms * 0.85 + 0.10 * ( 1.0 + cloud ) * smoothstep( 1.0, 0.3, R ) ) + mix( warm, vec3( 1.0 ), 0.75 ) * core * 1.1; out3 += neb * ink; glow += neb * 0.30;
    for ( int l = 0; l < 2; l ++ ) { float n = l > 0 ? 5.0 : 8.5; vec2 u = p * n + float( l ) * 3.7 + side, id = floor( u ), f = fract( u ) - 0.5; float h = fract( sin( dot( id, vec2( 127.1, 311.7 ) ) ) * 43758.5 ), h2 = fract( h * 57.3 ), w = 0.55 + 0.45 * sin( uFizz.x * ( 1.0 + floor( h2 * 2.0 ) ) + h * 40.0 ); f -= ( vec2( h2, fract( h * 91.7 ) ) - 0.5 ) * 0.6; float dot1 = smoothstep( 0.16, 0.03, length( f ) ) + ( l > 0 ? 0.6 * smoothstep( 0.30, 0.0, abs( f.x ) + 7.0 * abs( f.y ) ) + 0.6 * smoothstep( 0.30, 0.0, abs( f.y ) + 7.0 * abs( f.x ) ) : 0.0 ); float b = step( l > 0 ? 0.72 : 0.60, h ) * dot1 * w * smoothstep( 1.0, 0.85, R ); out3 += vec3( b ) * ink; glow += vec3( b ) * 0.5; }
  } else if ( kind < 5.5 ) { // swirl
    float a = atan( g.y, g.x ) * ( o > 0 ? - 1.0 : 1.0 ) + uFizz.w * 2.0 + 0.25 * sin( uFizz.y ), turn = fract( ( a / 6.28319 ) + r * 2.6 / uArt.z ), d = abs( turn - 0.5 ) * 2.0, w = fwidth( r ) * 2.6 / uArt.z * 2.0 + 0.02, band = 1.0 - smoothstep( 0.46 - w, 0.46 + w, d ); out3 = mix( out3, dim, ink * 0.8 ); out3 = mix( out3, lit, band * ink ); glow += lit * band * 0.10;
  } else if ( kind < 7.5 ) { // glitter in a whirlpool: flakes on spiral rows run round and down into the middle, each flashing as it turns
    float holo = step( 6.5, kind ), way = o > 0 ? - 1.0 : 1.0, R = max( r, 0.02 ), l = log( R ), a = atan( g.y, g.x ) * way; vec3 sum = vec3( 0.0 );
    float s1 = pow( 0.5 + 0.5 * cos( 3.0 * a + 5.5 * l + uSpin.x * 3.0 + 0.6 * sin( 2.0 * a + uSpin.z * 2.0 ) ), 3.0 ), s2 = pow( 0.5 + 0.5 * cos( 5.0 * a + 8.0 * l + uSpin.y * 5.0 ), 6.0 ), deepen = smoothstep( 0.0, 0.9, r );
    vec3 tint = mix( hot, 0.55 + 0.45 * cos( 6.28319 * ( vec3( 0.0, 0.33, 0.67 ) + 0.55 * l ) + 2.0 * a + uSpin.x * 2.0 ), holo * 0.85 ); out3 = mix( out3, mix( dim * 0.55, tInk( vec3( 0.10, 0.07, 0.24 ) ), holo * 0.6 ) + tint * ( s1 * 0.60 + s2 * 0.35 ) * mix( 0.6, 1.0, deepen ), ink ); glow += tint * ( s1 * 0.10 + s2 * 0.12 );
    for ( int k = 0; k < 4; k ++ ) { float n = float( k ), N = k == 0 ? 15.0 : k == 1 ? 21.0 : k == 2 ? 29.0 : 37.0, M = N / 6.28319, turn = k == 0 ? uSpin.x : k == 1 ? uSpin.y : uSpin.z;
      vec2 u = vec2( ( a + 1.1 * l + turn ) * M, - l * M / uArt.z - uSpin.w * 12.0 * ( n > 1.5 ? 2.0 : 1.0 ) );
      sum += flakes( u, N, n, clamp( px * M / R, 0.02, 0.5 ), uSpin.y, 2.0 * a, hot, holo, 0.3 * l, smoothstep( 0.10, 0.25, r ) ) * smoothstep( 0.05, 0.16, r ) * ( 1.0 - 0.12 * n ); }
    float eye = exp( - r * r * 38.0 ); sum += mix( tint, vec3( 1.0 ), 0.7 ) * eye * 0.9; out3 += sum * ink; glow += sum * 0.30;
  } else { // slow streams of glitter: 8 rising, 9 flames, 10 opening from the middle, 11 falling
    float up = clamp( g.y * 0.5 + 0.5, 0.0, 1.0 ), S = uSpin.w, breath = 0.012 * sin( uFizz.x ); vec3 sum = vec3( 0.0 ), gold = tInk( vec3( 1.0, 0.80, 0.45 ) );
    if ( kind < 8.5 ) {
      float fan = 0.62 + 0.42 * up, w1 = swell( up + 0.10 * sin( 4.0 * g.x + side ), fract( S * 3.0 ) ), w2 = swell( up + 0.10 * sin( 3.0 * g.x + 2.0 ), fract( S * 3.0 + 0.5 ) ), w = w1 + w2; vec2 q = vec2( g.x / fan + 0.07 * sin( 3.0 * g.y - uFizz.x + side ), g.y );
      float mist = puff( vec2( q.x * 2.4 + 9.0, q.y * 2.0 - S * 12.0 ), 12.0 ); vec3 tint = mix( hot, vec3( 1.0 ), 0.08 ); out3 = mix( out3, dim * 0.7 + tint * ( 0.55 * pow( 1.0 - up, 2.5 ) + 0.75 * w + 0.22 * mist * ( 1.0 - up ) ) + vec3( 0.25 ) * w * w, ink ); glow += tint * ( 0.42 * w + 0.06 * ( 1.0 - up ) );
      for ( int k = 0; k < 4; k ++ ) { float n = float( k ), N = k == 0 ? 3.6 : k == 1 ? 5.0 : k == 2 ? 6.6 : 8.4; sum += flakes( vec2( q.x * N + n * 3.3 + side + 40.0, q.y * N - ( S + breath ) * 12.0 * ( n > 1.5 ? 2.0 : 1.0 ) ), 64.0, n, clamp( px * N, 0.02, 0.5 ), uFizz.x, 0.0, hot, 0.0, 0.0, 1.0 ) * ( 0.65 + 1.2 * w ); }
    } else if ( kind < 9.5 ) {
      vec2 q = vec2( g.x * 2.6 + 9.0 + side * 3.0 + 0.35 * sin( 2.5 * g.y - uFizz.x ), g.y * 1.7 - S * 12.0 ); float m = puff( q, 12.0 ) * 0.62 + puff( q * vec2( 2.0, 2.0 ) + 3.0, 24.0 ) * 0.38, high = m * 1.5 - up * 1.15 + 0.12 + 0.10 * sin( uFizz.x + side ) - 0.35 * g.x * g.x;
      float outer = smoothstep( 0.02, 0.22, high ), mid = smoothstep( 0.24, 0.50, high ), core = smoothstep( 0.55, 0.95, high ); vec3 fire = mix( mix( hot * 0.75, mix( hot, gold, 0.55 ), mid ), vec3( 1.0, 0.98, 0.94 ), core ); out3 = mix( out3, mix( dim * 0.55, fire, outer ), ink ); glow += fire * ( outer * 0.12 + mid * 0.22 + core * 0.25 );
      for ( int k = 0; k < 3; k ++ ) { float n = float( k ), N = 4.2 + 1.7 * n; sum += flakes( vec2( ( g.x + 0.10 * sin( 3.4 * g.y - uFizz.x + n ) ) * N + n * 3.3 + side + 40.0, g.y * N - S * 24.0 ), 64.0, n, clamp( px * N, 0.02, 0.5 ), uFizz.x, 0.0, mix( hot, gold, 0.6 ), 0.0, 0.0, 1.0 ) * 0.8; }
    } else if ( kind < 10.5 ) {
      float R = max( r, 0.03 ), l = log( R ), a = atan( g.y, g.x ), w = swell( r * 0.95, fract( S * 3.0 ) ) + swell( r * 0.95, fract( S * 3.0 + 0.5 ) ), rays = pow( 0.5 + 0.5 * cos( 9.0 * a + 0.8 * sin( 2.0 * l + uFizz.x ) ), 3.0 ); vec3 tint = 0.55 + 0.45 * cos( 6.28319 * ( vec3( 0.0, 0.33, 0.67 ) + 0.45 * r - S * 3.0 ) ); tint = mix( hot, tint, 0.75 );
      out3 = mix( out3, mix( dim * 0.5, tInk( vec3( 0.10, 0.07, 0.24 ) ), 0.5 ) + tint * ( 0.85 * w + 0.28 * rays * smoothstep( 1.0, 0.2, r ) ) + mix( tint, vec3( 1.0 ), 0.7 ) * exp( - r * r * 16.0 ) * ( 0.6 + 0.25 * sin( uFizz.x ) ), ink ); glow += tint * ( 0.35 * w + 0.08 * rays ) + 0.25 * exp( - r * r * 20.0 );
      for ( int k = 0; k < 4; k ++ ) { float n = float( k ), N = k == 0 ? 13.0 : k == 1 ? 17.0 : k == 2 ? 23.0 : 29.0, M = N / 6.28319; sum += flakes( vec2( a * M + n * 0.37, - l * M / uArt.z + ( S + breath ) * 12.0 * ( n > 1.5 ? 2.0 : 1.0 ) ), N, n, clamp( px * M / R, 0.02, 0.5 ), uFizz.x, 0.0, hot, 0.85, 0.3 * r, smoothstep( 0.1, 0.25, r ) ) * smoothstep( 0.05, 0.2, r ) * ( 0.7 + 1.1 * w ); }
    } else {
      float mist = puff( vec2( g.x * 1.8 + 9.0 + 0.4 * sin( uFizz.y ), g.y * 1.6 + S * 12.0 ), 12.0 ), heap = smoothstep( 0.10, - 0.06, up - 0.20 - 0.06 * sin( 5.0 * g.x + side ) - 0.10 * g.x * g.x ); vec3 ice = tInk( vec3( 0.66, 0.86, 1.0 ) ), sky = mix( mix( base * 0.45, tInk( vec3( 0.12, 0.26, 0.74 ) ), 0.55 ), mix( hot, tInk( vec3( 0.50, 0.80, 1.0 ) ), 0.7 ), 0.50 * ( 1.0 - up ) + 0.22 * mist ); out3 = mix( out3, mix( sky, mix( ice, vec3( 1.0 ), 0.7 ), heap * 0.8 ), ink ); glow += ice * ( 0.10 * ( 1.0 - up ) + 0.12 * heap );
      for ( int k = 0; k < 4; k ++ ) { float n = float( k ), N = k == 0 ? 3.2 : k == 1 ? 4.6 : k == 2 ? 6.2 : 8.0; vec2 q = vec2( g.x + 0.13 * sin( 2.2 * g.y + uFizz.y + n * 1.9 ), g.y ) * N; q += vec2( n * 3.3 + side + 40.0, S * 12.0 * ( n > 1.5 ? 1.0 : 1.0 + step( n, 0.5 ) ) ); vec2 c0 = fract( q ) - 0.5, id = mod( floor( q ), vec2( 64.0, 12.0 ) ); float h = fract( sin( dot( id, vec2( 269.5, 183.3 ) ) + n ) * 43758.5 );
        sum += flakes( q, 64.0, n, clamp( px * N, 0.02, 0.5 ), uFizz.x, 0.0, mix( hot, ice, 0.75 ), 0.0, 0.0, 1.0 ) * 0.9; float ball = length( c0 - ( vec2( h, fract( h * 57.0 ) ) - 0.5 ) * 0.4 ); sum += mix( ice, vec3( 1.0 ), 0.75 ) * step( 0.55, h ) * smoothstep( 0.17, 0.08, ball ) * 0.55; }
    }
    out3 += sum * ink; glow += sum * 0.30;
  }
  shine += glow * inside * s; return mix( c, out3, inside * smoothstep( 0.0, 0.5, s ) );
}
vec3 jelly( vec2 q, vec3 p, vec3 up, vec4 I, float roof, float mask, inout vec3 shine ) {
  float k = uJelly.z; vec3 V = normalize( uCam - p ); vec2 s = clamp( V.xy / max( V.z, 0.25 ) - up.xy / max( up.z, 0.25 ), - 1.1, 1.1 ), J = uJelly.xy;
  vec2 e = ( q - I.xy ) / I.zw - J * 0.55; e += vec2( - e.y * J.x, e.x * J.x ) * 0.25; e /= vec2( 1.0 + 0.45 * J.y, 1.0 - 0.45 * J.y ); float r = length( e ), dome = sqrt( max( 0.0, 1.0 - r * r / 1.44 ) );
  // Fizz: the inside never rests. Slow currents bend the picture, threads of light drift up through it, small bubbles rise
  float z = uJelly.w, side = I.x > 0.5 ? 1.7 : 0.0, deepIn = smoothstep( 1.0, 0.5, r ); vec2 flow = vec2( sin( 4.2 * e.y - uFizz.x + side ) + 0.6 * sin( 7.1 * e.y + 2.3 * e.x - uFizz.y ), 0.8 * sin( 3.7 * e.x + uFizz.y + side ) + 0.6 * sin( 6.3 * e.x - 3.1 * e.y + uFizz.x ) ) * 0.055 * z * deepIn;
  vec2 g = e * ( 1.0 - 0.10 * k * dome ) - s * vec2( 1.0, I.z * uEyeBox.z / ( I.w * uEyeBox.w ) ) * 0.42 * k * dome + flow, at = I.xy + g * I.zw; at.y = min( at.y, roof ); vec3 raw = texture2D( tPlate, q ).rgb, c = texture2D( tPlate, at ).rgb; if ( uArt.y > 0.0 ) c = pattern( g, c, I.x > 0.5 ? 8 : 0, shine );
  float iris = 1.0 - smoothstep( 0.94, 1.04, r ), low = smoothstep( 0.25, - 0.85, e.y + s.y * 0.35 ) * smoothstep( 1.0, 0.55, length( e + vec2( s.x * 0.25, 0.12 ) ) ); vec3 deep = c * c / max( 0.05, max( c.r, max( c.g, c.b ) ) );
  c = mix( c, deep, 0.35 * k * iris * ( 1.0 - low ) ); c *= 1.0 - k * iris * ( 0.38 * smoothstep( - 0.1, 1.0, e.y ) + 0.30 * smoothstep( 0.72, 1.0, r ) ); shine += deep * low * iris * 0.8 * k;
  if ( z > 0.0 ) {
    vec2 m = e + flow * 1.6; float A = 5.2 * m.x + 1.4 * sin( 3.6 * m.y - uFizz.x + side ), B = 4.4 * m.y - uFizz.y + 1.3 * sin( 4.1 * m.x + uFizz.x ), web = pow( 1.0 - abs( sin( A * 0.5 + 0.35 * sin( B ) ) ), 5.0 ) + pow( 1.0 - abs( sin( B * 0.5 + 0.5 * sin( A ) ) ), 5.0 );
    shine += mix( deep, vec3( 1.0 ), 0.25 ) * web * 0.42 * z * iris * deepIn * smoothstep( 0.75, - 0.5, e.y ); shine += deep * ( 0.16 + 0.16 * sin( uFizz.x + 2.0 * e.y ) ) * z * iris * smoothstep( 0.4, - 0.9, e.y );
    for ( int i = 0; i < 9; i ++ ) { float n = float( i ), h = fract( sin( n * 12.99 + side * 7.0 ) * 437.58 ), u = fract( uFizz.z * ( mod( n, 3.0 ) + 1.0 ) + fract( n * 0.618 + side ) ), size = mix( 0.035, 0.075, fract( h * 7.3 ) ) * smoothstep( 0.0, 0.25, u ); vec2 c0 = vec2( ( h - 0.5 ) * 1.25 + 0.07 * sin( u * 12.57 + n ), mix( - 0.85, 0.6, u ) ) - s * 0.2; float d = length( e - c0 ) / max( size, 1e-3 );
      shine += vec3( 1.0 ) * ( ( 1.0 - smoothstep( 0.55, 1.0, d ) ) * 0.25 + smoothstep( 0.55, 0.85, d ) * ( 1.0 - smoothstep( 0.85, 1.05, d ) ) * 0.5 ) * smoothstep( 1.0, 0.7, u ) * z * iris; }
  }
  // wet light on the dome: a big window, a small one across from it, and a thin line where the lower lid holds the water
  vec2 h = e - vec2( - 0.36, 0.40 ) - s * 0.30 - J * 0.8; h = mat2( 0.93, - 0.36, 0.36, 0.93 ) * h; float a = 1.0 - smoothstep( 0.80, 1.0, length( h / vec2( 0.30, 0.22 ) ) ), b = 1.0 - smoothstep( 0.72, 1.0, length( ( e - vec2( 0.40, - 0.40 ) - s * 0.42 + J * 0.6 ) / vec2( 0.15, 0.12 ) ) );
  float rim = smoothstep( 0.62, 1.0, r ) * iris * smoothstep( - 0.2, 0.9, dot( normalize( e + 1e-4 ), normalize( vec2( 0.6, - 0.8 ) - s * 0.4 ) ) ); shine += vec3( 1.0 ) * ( a * 0.95 + b * 0.6 + rim * 0.22 ) * k; shine += mix( c, vec3( 1.0 ), 0.5 ) * 0.16 * k * iris * smoothstep( 0.30, 0.0, abs( length( ( e - s * 0.2 - J * 0.5 ) / vec2( 0.86, 0.9 ) ) - 0.72 ) ) * smoothstep( 0.0, 0.7, e.y );
  return mix( raw, c, step( r, 1.2 ) );
}
// the colour of this spot of the face while the lids move; w: how much of it to use
vec4 eyeColour( vec3 p ) {
  vec2 q = ( p.xy - uEyeBox.xy ) / uEyeBox.zw; if ( uShut.w < 0.5 || q.x <= 0.0 || q.x >= 1.0 || q.y <= 0.0 || q.y >= 1.0 ) return vec4( 0.0 );
  vec4 a = texture2D( tLids, vec2( q.x, 0.125 ) ), b = texture2D( tLids, vec2( q.x, 0.375 ) ), c = texture2D( tLids, vec2( q.x, 0.625 ) ); // lash top, lash foot, lower line, right eye? | shut, smile, sky, ground | fade, centre x, centre y, radius
  float k = mix( uShut.x, uShut.y, step( 0.5, a.w ) ) * c.x; float alive = uJelly.z + uJelly.w + uArt.y; if ( k <= 0.001 && alive < 0.01 ) return vec4( 0.0 );
  vec2 u = ( q - c.yz ) * vec2( uEyeBox.z / uEyeBox.w, 1.0 ) / c.w; int o = a.w > 0.5 ? 6 : 0;
  float z = uFit[ o ] + uFit[ o + 1 ] * u.x + uFit[ o + 2 ] * u.y + uFit[ o + 3 ] * u.x * u.x + uFit[ o + 4 ] * u.x * u.y + uFit[ o + 5 ] * u.y * u.y, d = p.z - z;
  if ( d < - 6.0 * uOff || d > uOff && texture2D( tPlate, q ).a < 0.5 ) return vec4( 0.0 ); // the back of the head, or hair in front
  float shut = mix( b.x, b.y, uShut.z ), L = mix( a.y, shut, k ), top = L + ( a.x - a.y ) * mix( 1.0, 0.72, k ), low = mix( a.z, shut, smoothstep( 0.45, 1.0, k ) ), y = q.y, f = 0.7 * fwidth( y ) + 1e-5;
  if ( y >= b.z || y <= b.w ) return vec4( 0.0 );
  // the lid is as round as the face: what was modelled of the open eye must not show through
  float edge = smoothstep( 0.0, 0.2, ( b.z - y ) / ( b.z - b.w ) ) * smoothstep( 0.0, 0.2, ( y - b.w ) / ( b.z - b.w ) ); eyeSmooth = edge * smoothstep( 0.1, 0.8, k ); float rr = c.w * uEyeBox.w;
  eyeUp = normalize( vec3( - ( uFit[ o + 1 ] + 2.0 * uFit[ o + 3 ] * u.x + uFit[ o + 4 ] * u.y ) / rr, - ( uFit[ o + 2 ] + uFit[ o + 4 ] * u.x + 2.0 * uFit[ o + 5 ] * u.y ) / rr, 1.0 ) );
  // open eye, then the bare lids above and below, then the lash on the edge of the upper one
  float wet = 0.0; vec3 shine = vec3( 0.0 ), bare = texture2D( tBare, q ).rgb, col = texture2D( tPlate, q ).rgb;
  if ( alive >= 0.01 ) { wet = smoothstep( 0.0, 3.0 * f, y - low ) * smoothstep( 0.0, 3.0 * f, L - y ) * smoothstep( 0.97, 1.0, c.x ) * texture2D( tPlate, q ).a * ( 1.0 - smoothstep( 0.55, 0.95, d / uOff ) ); vec4 I = a.w > 0.5 ? uIris[ 1 ] : uIris[ 0 ]; col = mix( col, jelly( q, p, eyeUp, I, a.y, wet, shine ), wet ); float line = exp( - pow( ( y - low ) / ( I.w * 0.055 ) - 1.6, 2.0 ) ); shine += line * 0.22 * uJelly.z * smoothstep( 1.0, 0.4, abs( q.x - I.x ) / ( I.z * 1.9 ) ); eyeShine = shine * wet; eyeSmooth = max( eyeSmooth, wet ); if ( k <= 0.001 ) return vec4( col, wet ); }
  float lid = smoothstep( L - f, L + f, y );
  col = mix( col, bare, max( lid, 1.0 - smoothstep( low - f, low + f, y ) ) ); vec4 lash = texture2D( tPlate, vec2( q.x, mix( a.y, a.x, clamp( ( y - L ) / max( 1e-5, top - L ), 0.0, 1.0 ) ) ) );
  vec4 ink = texture2D( tLids, vec2( q.x, 0.875 ) ); lash.rgb = mix( lash.rgb, tInk( ink.rgb ), ink.a ); // hidden by hair or glasses: a plain stroke in the lash colour
  col = mix( col, lash.rgb, lid * ( 1.0 - smoothstep( top - f, top + f, y ) ) );
  return vec4( col, max( wet, smoothstep( 0.0, 0.08, k ) * edge ) );
}
`;

/** fills the marked pixels of an RGBA picture smoothly from around them: averages in ever coarser copies, then back up */
function bareFace( px, W, H, gone ) {
  let L = { w: W, h: H, c: new Float32Array( W * H * 4 ) }; for ( let i = 0; i < W * H; i ++ ) if ( ! gone[ i ] ) { for ( let k = 0; k < 3; k ++ ) L.c[ i * 4 + k ] = px[ i * 4 + k ]; L.c[ i * 4 + 3 ] = 1; } const all = [ L ];
  while ( L.w > 2 && L.h > 2 ) { const w = L.w + 1 >> 1, h = L.h + 1 >> 1, c = new Float32Array( w * h * 4 ); for ( let y = 0; y < L.h; y ++ ) for ( let x = 0; x < L.w; x ++ ) { const i = ( y * L.w + x ) * 4, o = ( ( y >> 1 ) * w + ( x >> 1 ) ) * 4; for ( let k = 0; k < 4; k ++ ) c[ o + k ] += L.c[ i + k ] * ( k < 3 ? L.c[ i + 3 ] : 1 ); } for ( let i = 0; i < c.length; i += 4 ) if ( c[ i + 3 ] ) { for ( let k = 0; k < 3; k ++ ) c[ i + k ] /= c[ i + 3 ]; c[ i + 3 ] = 1; } all.push( L = { w, h, c } ); }
  for ( let n = all.length - 2; n >= 0; n -- ) { const a = all[ n ], b = all[ n + 1 ]; for ( let y = 0; y < a.h; y ++ ) for ( let x = 0; x < a.w; x ++ ) { const i = ( y * a.w + x ) * 4; if ( a.c[ i + 3 ] ) continue; const u = clamp( x / 2 - 0.25, 0, b.w - 1 ), v = clamp( y / 2 - 0.25, 0, b.h - 1 ), p = Math.floor( u ), q = Math.floor( v ), p1 = Math.min( b.w - 1, p + 1 ), q1 = Math.min( b.h - 1, q + 1 ), g = u - p, t = v - q; for ( let k = 0; k < 3; k ++ ) a.c[ i + k ] = mix( mix( b.c[ ( q * b.w + p ) * 4 + k ], b.c[ ( q * b.w + p1 ) * 4 + k ], g ), mix( b.c[ ( q1 * b.w + p ) * 4 + k ], b.c[ ( q1 * b.w + p1 ) * 4 + k ], g ), t ); } }
  const out = new Uint8Array( W * H * 4 ).fill( 255 ); for ( let i = 0; i < W * H; i ++ ) for ( let k = 0; k < 3; k ++ ) out[ i * 4 + k ] = all[ 0 ].c[ i * 4 + k ]; return out;
}

/** frees marked islands smaller than n pixels */
function crumbs( a, W, H, n ) {
  const seen = new Uint8Array( W * H ); for ( let s = 0; s < W * H; s ++ ) { if ( ! a[ s ] || seen[ s ] ) continue; const list = [ s ]; seen[ s ] = 1; for ( let k = 0; k < list.length; k ++ ) { const i = list[ k ], x = i % W; for ( const j of [ x ? i - 1 : - 1, x < W - 1 ? i + 1 : - 1, i - W, i + W ] ) if ( j >= 0 && j < W * H && a[ j ] && ! seen[ j ] ) { seen[ j ] = 1; list.push( j ); } } if ( list.length < n ) for ( const i of list ) a[ i ] = 0; }
}

/** grows the marked pixels ( to = 1 ) or the free ones ( to = 0 ) by n */
function spread( a, W, H, x0, x1, n, to ) { for ( const dx of [ 1, W ] ) { const was = a.slice(); for ( let y = n; y < H - n; y ++ ) for ( let x = Math.max( n, x0 ); x <= Math.min( W - 1 - n, x1 ); x ++ ) { const i = y * W + x; if ( was[ i ] === to ) for ( let k = - n; k <= n; k ++ ) a[ i + k * dx ] = to; } } }

/** a rounded line through both corners and the middle of a lid */
function arch( l, m, r ) { return ( x ) => { const e = x < m[ 0 ] ? l : r, t = clamp( ( x - m[ 0 ] ) / ( e[ 0 ] - m[ 0 ] || 1 ), 0, 1 ); return e[ 1 ] + ( m[ 1 ] - e[ 1 ] ) * ( 1 - t ** 2.2 ) ** 0.6; }; }

/** marks: two eyes, each [ left corner, right corner, middle of the upper lid, middle of the lower lid ] in rest space */
export class Eyes {
  constructor( avatar, renderer, marks ) {
    this.avatar = avatar; this.marks = marks = [ ...marks ].sort( ( a, b ) => a[ 0 ][ 0 ] - b[ 0 ][ 0 ] ); this.done = [];
    const all = marks.flat(), xs = all.map( ( p ) => p[ 0 ] ), ys = all.map( ( p ) => p[ 1 ] ), w = Math.max( ...xs ) - Math.min( ...xs ), x0 = Math.min( ...xs ) - w * 0.2, tall = this.tall = Math.max( ...marks.map( ( m ) => m[ 2 ][ 1 ] - m[ 3 ][ 1 ] ) ), y0 = Math.min( ...ys ) - tall * 1.1, box = this.box = [ x0, y0, w * 1.4, Math.max( ...ys ) + tall * 1.5 - y0 ];
    const P = facePlate( renderer, avatar.parts.filter( ( p ) => ! p.hair ).map( ( p ) => ( { geometry: p.sourceGeometry, map: p.map } ) ).filter( ( p ) => p.map ), box, 1024 ); this.off = w * 0.03; this.read( P );
    this.state = { value: new THREE.Vector4( 0, 0, 0, 1 ) }; this.lids = new THREE.DataTexture( Uint16Array.from( this.table, THREE.DataUtils.toHalfFloat ), P.W, 4, THREE.RGBAFormat, THREE.HalfFloatType ); this.lids.minFilter = this.lids.magFilter = THREE.LinearFilter; this.lids.needsUpdate = true;
    this.uniforms = { tLids: { value: this.lids }, uEyeBox: { value: new THREE.Vector4( ...box ) }, uFit: { value: this.fits.flat() }, uOff: { value: this.off }, uShut: this.state, uIris: { value: this.eyes.map( ( e ) => new THREE.Vector4( ...e.iris ) ) }, uCam: { value: new THREE.Vector3( 0, 0, 9 ) }, uJelly: { value: new THREE.Vector4() }, uFizz: { value: new THREE.Vector4() }, uArt: { value: new THREE.Vector4( 0, 0, 1, 0 ) }, uSpin: { value: new THREE.Vector4() }, uHeadTurn: { value: new THREE.Matrix3() } };
    const holder = this.holder = avatar.head ?? avatar.root; avatar.root.updateMatrixWorld( true ); this.still = new THREE.Matrix4().extractRotation( new THREE.Matrix4().copy( avatar.root.matrixWorld ).invert().multiply( holder.matrixWorld ) ).invert(); this.plates = {}; this.first = new THREE.Matrix4().copy( avatar.root.parent?.matrixWorld ?? new THREE.Matrix4() ).invert().multiply( holder.matrixWorld ).invert(); this.jig = { x: 0, y: 0, vx: 0, vy: 0, t: null, at: null, v: null }; this.spot = new THREE.Vector3( ...[ 0, 1, 2 ].map( ( k ) => all.reduce( ( s, m ) => s + m[ k ], 0 ) / all.length ) );
    this.plate = ( name, part ) => { // one picture per look, with hair taken out
      if ( this.plates[ name ] ) return this.plates[ name ]; const src = name === 'original' ? P : facePlate( renderer, avatar.parts.filter( ( p ) => ! p.hair ).map( ( p ) => ( { geometry: p.sourceGeometry, map: p.baked?.color ?? p.map } ) ).filter( ( p ) => p.map ), box, 1024 ), out = new Uint8Array( P.W * P.H * 4 ), skins = this.eyes.map( ( e ) => this.skin( src, e ) );
      for ( let i = 0; i < P.W * P.H; i ++ ) { const hair = this.hair[ i ], s = skins[ i % P.W > this.split ? 1 : 0 ]; for ( let c = 0; c < 3; c ++ ) out[ i * 4 + c ] = 255 * clamp( hair ? s[ c ] : src.data[ i * 4 + c ], 0, 1 ); out[ i * 4 + 3 ] = hair ? 0 : 255; }
      const make = ( data ) => { const t = new THREE.DataTexture( data, P.W, P.H ); t.colorSpace = name === 'original' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return { value: t }; };
      return this.plates[ name ] = { uRamp: { value: this.eyes.flatMap( ( e, k ) => this.ramp( src, e, k ) ).map( ( c ) => name === 'original' ? c.convertSRGBToLinear() : c ) }, tPlate: make( out ), tBare: make( bareFace( out, P.W, P.H, this.gone ) ) };
    };
  }
  ramp( P, e, k ) { // eight colours of the iris, from the bottom up: the usual one of each row, so that pupils and sparkles drop out
    const { W, H, data } = P, [ cx, cy, rx, ry ] = e.iris, rows = Array.from( { length: 8 }, ( _, j ) => { const v = - 0.875 + j / 4, S = [ [], [], [] ]; for ( let d = - 0.06; d <= 0.061; d += 0.03 ) for ( let u = - 1; u <= 1; u += 0.04 ) { if ( u * u + ( v + d ) ** 2 > 0.72 ) continue; const x = Math.round( ( cx + u * rx ) * W ), y = Math.round( ( cy + ( v + d ) * ry ) * H ), i = y * W + x; if ( x < 0 || x >= W || y < 0 || y >= H || this.hair[ i ] || y > this.table[ x * 4 + 1 ] * H - 2 || y < e.low[ x ] + 1 ) continue; for ( let c = 0; c < 3; c ++ ) S[ c ].push( data[ i * 4 + c ] ); } return S[ 0 ].length > 12 ? S.map( median ) : null; } );
    const known = rows.map( ( r, j ) => r ? j : - 1 ).filter( ( j ) => j >= 0 ); if ( ! known.length ) return rows.map( () => new THREE.Color( 0.4, 0.3, 0.5 ) ); const full = rows.map( ( r, j ) => r ?? rows[ known.reduce( ( a, b ) => Math.abs( b - j ) < Math.abs( a - j ) ? b : a ) ] ), soft = [ 0, 1, 2 ].map( ( c ) => blur( full.map( ( r ) => r[ c ] ), 1 ) ); return full.map( ( _, j ) => new THREE.Color( soft[ 0 ][ j ], soft[ 1 ][ j ], soft[ 2 ][ j ] ) );
  }
  skin( P, e ) { // the usual colour just above and below the eye
    const S = [ [], [], [] ]; for ( let x = e.a; x <= e.b; x += 2 ) for ( const y of [ e.low[ x ] - e.h * 0.25, e.low[ x ] - e.h * 0.35, e.top[ x ] + e.h * 0.15 ] ) { const i = Math.round( clamp( y, 0, P.H - 1 ) ) * P.W + x; if ( ! this.hair?.[ i ] ) for ( let c = 0; c < 3; c ++ ) S[ c ].push( P.data[ i * 4 + c ] ); }
    return S.map( ( a ) => a.length ? median( a ) : 0.8 );
  }
  read( P ) {
    const { W, H, data, box } = P, s = W / box[ 2 ], px = ( p ) => [ ( p[ 0 ] - box[ 0 ] ) * s, ( p[ 1 ] - box[ 1 ] ) * s ], lum = ( i ) => 0.3 * data[ i * 4 ] + 0.59 * data[ i * 4 + 1 ] + 0.11 * data[ i * 4 + 2 ], far = ( i, c ) => Math.hypot( data[ i * 4 ] - c[ 0 ], data[ i * 4 + 1 ] - c[ 1 ], data[ i * 4 + 2 ] - c[ 2 ] );
    const T = this.table = new Float32Array( W * 16 ), hair = new Uint8Array( W * H ); this.fits = []; const M = this.marks.map( ( m ) => m.map( px ) ); this.split = ( M[ 0 ][ 1 ][ 0 ] + M[ 1 ][ 0 ][ 0 ] ) / 2;
    this.eyes = M.map( ( [ l, r, t, b ], k ) => {
      const upper = arch( l, t, r ), lower = arch( l, b, r ), wide = r[ 0 ] - l[ 0 ], h = t[ 1 ] - b[ 1 ], a = Math.ceil( l[ 0 ] ), z = Math.floor( r[ 0 ] ), cx = Math.round( ( l[ 0 ] + r[ 0 ] ) / 2 ), cy = Math.round( ( t[ 1 ] + b[ 1 ] ) / 2 ), R = Math.round( wide * 0.75 ), fit = surface( P, cx, cy, R );
      this.fits.push( fit.f ); const from = k ? Math.ceil( this.split ) : 0, to = k ? W - 1 : Math.floor( this.split ), off = this.off, e = { a, b: z, h, top: new Array( W ), foot: new Array( W ), low: new Array( W ) };
      // colours of the skin and of the lash, from around the marks
      for ( let x = a; x <= z; x ++ ) { e.low[ x ] = lower( x ); e.top[ x ] = upper( x ) + h * 0.3; } const skin = this.skin( P, e ), sl = 0.3 * skin[ 0 ] + 0.59 * skin[ 1 ] + 0.11 * skin[ 2 ], D = [ [], [], [] ]; e.skin = skin; e.sl = sl;
      const spot = ( x, y ) => Math.round( clamp( y, 0, H - 1 ) ) * W + clamp( Math.round( x ), 0, W - 1 );
      for ( let x = a; x <= z; x ++ ) for ( let y = 0; y < h * 0.4; y ++ ) { const i = spot( x, upper( x ) + y ); if ( lum( i ) < sl * 0.4 ) for ( let c = 0; c < 3; c ++ ) D[ c ].push( data[ i * 4 + c ] ); } const ink = D[ 0 ].length ? D.map( median ) : [ 0.1, 0.08, 0.08 ];
      // what stands off the face is hair (or glasses), unless it is a lash
      for ( let y = 0; y < H; y ++ ) for ( let x = from; x <= to; x ++ ) {
        const i = y * W + x, up = data[ i * 4 + 3 ] - fit( x, y ); if ( up < off || up < 2 * off && far( i, skin ) < 0.12 ) continue;
        const u = y - upper( clamp( x, l[ 0 ], r[ 0 ] ) ); if ( up < 3.5 * off && u > - h * 0.8 && u < h * 0.75 && x > l[ 0 ] - wide * 0.45 && x < r[ 0 ] + wide * 0.45 && far( i, ink ) < 0.35 ) continue; hair[ i ] = 1;
      }
      spread( hair, W, H, from, to, 4, 0 ); spread( hair, W, H, from, to, 7, 1 ); // thin rims belong to the lash; real hair grows a little, to cover its soft edge
      // foot and top of the lash, and the line under the eye, column by column
      const more = Math.round( wide * 0.35 ), A = Math.max( from, a - more ), Z = Math.min( to, z + more ), foot = [], thick = [], under = [], lost = [], dark = ( x, y ) => lum( spot( x, y ) ) < sl * 0.45; for ( let x = A; x <= Z; x ++ ) {
        const g0 = upper( x ); let y = g0, n = 0;
        if ( ! dark( x, g0 - h * 0.1 ) || x < a || x > z ) { y = g0 - h * 0.1; while ( n < h * 0.4 && ! ( dark( x, y + n ) && dark( x, y + n + h * 0.04 ) ) ) n ++; y = n < h * 0.4 ? y + n : g0; } // over the white of the eye the lash is easy to find
        foot.push( y ); let v = y, gap = 0, last = y, hit = 0; for ( ; v < y + h * 0.75; v ++ ) { const i = spot( x, v ); if ( hair[ i ] ) { hit = 1; break; } if ( far( i, skin ) > 0.17 && lum( i ) < sl * 0.8 ) { last = v; gap = 0; } else if ( ++ gap > h * 0.05 ) break; } thick.push( last - y + h * 0.02 ); lost.push( hit && last - y < h * 0.12 || last - y < h * 0.03 ? 1 : 0 );
        const d = lower( x ); let g = 0, end = d; for ( v = d; v > d - h * 0.32; v -- ) { if ( far( spot( x, v ), skin ) > 0.12 ) { end = v; g = 0; } else if ( ++ g > h * 0.05 ) break; } under.push( end - h * 0.03 );
      }
      const q = Math.max( 2, Math.round( wide * 0.02 ) ), F = blur( calm( foot, q * 2 ), q ), all = thick.slice( a - A, z - A + 1 ), seen = all.filter( ( _, i ) => ! lost[ i + a - A ] ), X = blur( lost, q ), U = blur( under, q ), yb = b[ 1 ], n = z - a, ends = ( t ) => [ mix( l[ 1 ], yb, t ), mix( r[ 1 ], yb, t ) ], [ p0, p1 ] = ends( 0.6 ), [ s0, s1 ] = ends( 0.55 );
      e.usual = seen.length > n * 0.4 ? median( seen ) / h : 0;
      e.lay = ( share ) => { const usual = h * share, N = blur( calm( thick, q * 2 ).map( ( v ) => Math.min( v, usual * 1.5 ) ), q ); for ( let x = from; x <= to; x ++ ) {
        const i = clamp( x, A, Z ) - A, t = clamp( ( x - a ) / n, 0, 1 ), bow = 4 * t * ( 1 - t ), out = Math.max( 0, a - x, x - z ) / ( wide * 0.32 ), ft = F[ i ], taper = Math.sqrt( clamp( 4 * t * ( 1 - t ) * 1.5, 0, 1 ) ), th = mix( N[ i ], usual * 0.8 * taper, X[ i ] ), up = ft + th, lo = Math.min( U[ i ], ft - 1 ), shut = mix( p0, p1, t ) + ( yb + h * 0.09 - ( p0 + p1 ) / 2 ) * bow, smile = mix( s0, s1, t ) + ( yb + h * 0.62 - ( s0 + s1 ) / 2 ) * bow;
        e.top[ x ] = up; e.low[ x ] = lo; const g = Math.max( up, smile + th ) + h * 0.8, o = x * 4; T.set( [ up / H, ft / H, lo / H, k ], o ); T.set( [ Math.min( shut, ft ) / H, smile / H, g / H, ( lo - h * 0.6 ) / H ], W * 4 + o ); T.set( [ sm( 1 - out ), cx / W, cy / H, R / H ], W * 8 + o ); T.set( [ ...ink, X[ i ] ], W * 12 + o );
      } };
      return e;
    } );
    this.eyes.forEach( ( e, k ) => e.lay( Math.max( 0.1, e.usual || this.eyes[ 1 - k ].usual ) ) ); // a lash that hair hides is as thick as the other one
    crumbs( hair, W, H, ( this.eyes[ 0 ].h * 0.5 ) ** 2 ); this.hair = hair; const gone = this.gone = hair.slice(); // the bare face: without hair, eyes and stray lashes
    for ( let x = 0; x < W; x ++ ) { const k = x > this.split ? 1 : 0, e = this.eyes[ k ], [ l, r ] = M[ k ], wide = r[ 0 ] - l[ 0 ], inside = x > l[ 0 ] - wide * 0.03 && x < r[ 0 ] + wide * 0.03, by = e.h * 0.06; for ( let y = 0; y < H; y ++ ) { const i = y * W + x; if ( inside && y > e.low[ x ] - by && y < e.top[ x ] + by || far( i, e.skin ) > 0.2 || lum( i ) < e.sl * 0.72 ) gone[ i ] = 1; } }
    spread( gone, W, H, 0, W, 3, 1 );
    this.eyes.forEach( ( e, k ) => { // where the iris is: what is not white between the lids
      const [ l, r, t, b ] = M[ k ], x0 = Math.ceil( mix( l[ 0 ], r[ 0 ], 0.06 ) ), x1 = Math.floor( mix( l[ 0 ], r[ 0 ], 0.94 ) ), open = arch( l, t, r ), floor = arch( l, b, r ), light = []; for ( let x = x0; x <= x1; x ++ ) for ( let y = Math.ceil( floor( x ) ); y < open( x ); y ++ ) if ( ! hair[ y * W + x ] ) light.push( [ lum( y * W + x ), y * W + x ] );
      light.sort( ( p, q ) => q[ 0 ] - p[ 0 ] ); const top = light.slice( 0, Math.ceil( light.length * 0.12 ) ), white = [ 0, 1, 2 ].map( ( c ) => median( top.map( ( p ) => data[ p[ 1 ] * 4 + c ] ) ) ), dark = ( i ) => ! hair[ i ] && far( i, white ) > 0.3;
      const cols = []; for ( let x = x0; x <= x1; x ++ ) { const y0 = floor( x ), h = open( x ) - y0; let n = 0, s = 0; for ( let y = Math.ceil( y0 + h * 0.15 ); y < y0 + h * 0.8; y ++ ) { s ++; if ( dark( y * W + x ) ) n ++; } cols.push( s ? n / s : 0 ); }
      const c = blur( cols, 2 ).map( ( v ) => v > 0.22 ? 1 : 0 ); for ( let i = 0, last = - 1; i < c.length; i ++ ) if ( c[ i ] ) { if ( last >= 0 && i - last < c.length * 0.14 ) c.fill( 1, last, i ); last = i; } // a white star in the iris is no gap
      let best = [ 0, 0 ], from = - 1; for ( let i = 0; i <= c.length; i ++ ) if ( i < c.length && c[ i ] > 0.45 ) { if ( from < 0 ) from = i; } else if ( from >= 0 ) { if ( i - from > best[ 1 ] - best[ 0 ] ) best = [ from, i ]; from = - 1; }
      const wide = r[ 0 ] - l[ 0 ], ok = best[ 1 ] - best[ 0 ] > wide * 0.2, cx = ok ? x0 + ( best[ 0 ] + best[ 1 ] ) / 2 : ( l[ 0 ] + r[ 0 ] ) / 2, rx = ok ? ( best[ 1 ] - best[ 0 ] ) / 2 : wide * 0.3, i0 = Math.round( cx ); let under = floor( i0 ); const up = open( i0 ); for ( let y = Math.round( under ); y < up; y ++ ) { let n = 0; for ( let d = - 3; d <= 3; d ++ ) if ( dark( y * W + i0 + d ) ) n ++; if ( n > 3 ) { under = y; break; } }
      const ry = Math.max( rx, ( up - under ) / 2 * 1.04 ); e.iris = [ cx / W, ( under + ry ) / H, rx / W, ry / H ];
    } );
  }
  /** adds the lids to the materials in use; safe to call again */
  wear( look ) {
    for ( const p of this.avatar.parts ) if ( ! p.hair ) { // hair from another character may touch the face: no lid on it
      const m = p.mats?.[ look ]; if ( ! m || ! p.map || this.done.some( ( d ) => d.m === m ) ) continue; const before = m.onBeforeCompile, key = m.customProgramCacheKey, plate = this.plate( look, p ), clay = look !== 'original';
      m.onBeforeCompile = ( sh, r ) => {
        before.call( m, sh, r ); Object.assign( sh.uniforms, this.uniforms, plate, { uInkGamma: { value: clay ? 1 : 2.2 } } ); sh.vertexShader = ( clay ? sh.vertexShader.replace( '#include <common>', '#include <common>\nvarying vec3 vEye;' ) : sh.vertexShader.replace( ...VERT ) ).replace( ...VERT2 );
        sh.fragmentShader = sh.fragmentShader.replace( '#include <common>', '#include <common>\n' + FRAG ); sh.fragmentShader = sh.fragmentShader.replace( '#include <emissivemap_fragment>', 'if ( eyeSmooth > 0.0 ) normal = normalize( mix( normal, normalize( ( viewMatrix * vec4( uHeadTurn * eyeUp, 0.0 ) ).xyz ), eyeSmooth ) );\n#include <emissivemap_fragment>\ntotalEmissiveRadiance += eyeShine;' ); const at = clay ? 'vec4 cData =' : '#include <map_fragment>';
        sh.fragmentShader = sh.fragmentShader.replace( at, clay ? 'vec4 eyeC = eyeColour( vEye ); cTex = mix( cTex, vec4( eyeC.rgb, 0.0 ), eyeC.w );\n' + at : 'vec4 eyeC = eyeColour( vEye ); vec3 plain = diffuseColor.rgb;\n' + at + '\ndiffuseColor.rgb = mix( diffuseColor.rgb, plain * eyeC.rgb, eyeC.w );' );
      };
      m.customProgramCacheKey = () => key.call( m ) + '-eyes'; m.needsUpdate = true; this.done.push( { m, before, key } );
    }
  }
  /** left, right: 0 open … 1 shut; smile: 0 the lids meet at the bottom … 1 they meet in an arch */
  set( left, right = left, smile = 0 ) { this.state.value.set( left, right, smile, 1 ); }
  /** follows the head; call before drawing. camera, seconds, jelly 0 … 1: for the clear dome */
  follow( camera, now = 0, jelly = 0, fizz = 0, period = 0, art = null ) { // art: { kind: 0 none … 11, power: 0 … 1, size, speed: 0 … 1 }
    this.uniforms.uHeadTurn.value.setFromMatrix4( new THREE.Matrix4().extractRotation( this.holder.matrixWorld ).multiply( this.still ) ); const U = this.uniforms.uJelly.value; U.z = jelly; U.w = fizz; const power = art?.kind ? art.power : 0; this.uniforms.uArt.value.set( art?.kind ?? 0, power, art?.size ?? 1, 0 ); if ( ! ( jelly + fizz + power ) || ! camera ) return;
    const M = new THREE.Matrix4().multiplyMatrices( this.holder.matrixWorld, this.first ), G = this.jig, here = this.spot.clone().applyMatrix4( M ), size = this.eyes[ 0 ].iris[ 2 ] * this.box[ 2 ], back = M.clone().invert(); this.uniforms.uCam.value.setFromMatrixPosition( camera.matrixWorld ).applyMatrix4( back );
    { const T = period || 60, pace = art?.speed ?? 0.3, turn = ( rate ) => { const n = Math.max( 1, Math.round( rate * T ) ); return ( now / T * n ) % 1; }; this.uniforms.uFizz.value.set( turn( 0.42 ) * 2 * Math.PI, turn( 0.27 ) * 2 * Math.PI, turn( 0.16 ), ( now / T * Math.round( pace * pace * 0.55 * T ) % 1 ) * 2 * Math.PI ); const P2 = 2 * Math.PI; this.uniforms.uSpin.value.set( turn( 0.08 + 0.75 * pace ) * P2, turn( 0.12 + 1.1 * pace ) * P2, turn( 0.05 + 0.55 * pace ) * P2, turn( 0.03 + 0.22 * pace ) ); } // whole turns in a loop, so that its end meets its start
    let dt = G.t === null ? 0 : now - G.t; if ( dt < 0 || dt > 0.3 ) { dt = 0; G.at = null; } // a jump in time: only the speed is measured anew
    if ( dt > 0 && G.at ) { const v = here.clone().sub( G.at ).divideScalar( dt ), dv = G.v ? v.clone().sub( G.v ) : null, pull = dv ? dv.clone().transformDirection( back ).multiplyScalar( dv.length() ) : null, w = 2 * Math.PI * 3.4; if ( pull ) { G.vx -= pull.x / size * 0.5; G.vy -= pull.y / size * 0.5; }
      for ( let n = Math.ceil( dt * 240 ), h = dt / n; n --; ) { G.vx += ( - w * w * G.x - 2 * 0.16 * w * G.vx ) * h; G.vy += ( - w * w * G.y - 2 * 0.16 * w * G.vy ) * h; G.x += G.vx * h; G.y += G.vy * h; } const m = Math.hypot( G.x, G.y ); if ( m > 0.5 ) { G.x *= 0.5 / m; G.y *= 0.5 / m; G.vx *= 0.7; G.vy *= 0.7; } G.v = v; }
    if ( dt > 0 || ! G.at ) { if ( ! G.at ) G.v = null; G.at = here; } G.t = now; const m = Math.hypot( G.x, G.y ), q = m > 1e-6 ? 0.24 * Math.tanh( m / 0.24 ) / m : 0; U.x = G.x * q * jelly; U.y = G.y * q * jelly;
  }
  dispose() { for ( const { m, before, key } of this.done ) { m.onBeforeCompile = before; m.customProgramCacheKey = key; m.needsUpdate = true; } this.done = []; this.lids.dispose(); for ( const p of Object.values( this.plates ) ) { p.tPlate.value.dispose(); p.tBare.value.dispose(); } }
}
