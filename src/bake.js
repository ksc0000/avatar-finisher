// One-time GPU bakes at load, all in the model's own UV space:
//  color: texture flattened into a small set of clay colours (a = groove where two colours meet)
//  data : r = ambient occlusion of the rest pose
import * as THREE from 'three';

const cam = new THREE.OrthographicCamera( -1, 1, 1, -1, 0, 1 );
const quad = new THREE.Mesh( new THREE.PlaneGeometry( 2, 2 ) ); quad.frustumCulled = false;
const quadScene = new THREE.Scene(); quadScene.add( quad );
const VS = 'out vec2 u; void main(){ u = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

function pass( renderer, target, fragmentShader, uniforms, extra = {} ) {
  const m = new THREE.RawShaderMaterial( { glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
    vertexShader: 'in vec3 position; in vec2 uv;' + VS, fragmentShader: 'precision highp float; precision highp int; in vec2 u;\n#define texture( s, c ) textureLod( s, c, 0.0 )\n' + fragmentShader, uniforms, ...extra } );
  quad.material = m; renderer.setRenderTarget( target ); renderer.render( quadScene, cam ); m.dispose();
}
const rt = ( s, o = {} ) => new THREE.WebGLRenderTarget( s, s, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o } );

function uvInRange( g ) {
  const uv = g.attributes.uv; if ( ! uv ) return false;
  for ( let i = 0; i < uv.count; i ++ ) if ( uv.getX( i ) < -0.01 || uv.getX( i ) > 1.01 || uv.getY( i ) < -0.01 || uv.getY( i ) > 1.01 ) return false;
  return true;
}

const toLab = ( r, g, b ) => { // linear rgb -> oklab
  const l = Math.cbrt( .4122214708 * r + .5363325363 * g + .0514459929 * b ), m = Math.cbrt( .2119034982 * r + .6806995451 * g + .1073969566 * b ), s = Math.cbrt( .0883024619 * r + .2817188376 * g + .6299787005 * b );
  return [ .2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s ];
};
const fromLab = ( L, a, b ) => {
  const l = ( L + .3963377774 * a + .2158037573 * b ) ** 3, m = ( L - .1055613458 * a - .0638541728 * b ) ** 3, s = ( L - .0894841775 * a - 1.291485548 * b ) ** 3;
  return [ 4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s ].map( ( x ) => Math.min( 1, Math.max( 0, x ) ) );
};

function palette( px, K ) {
  const S = [];
  for ( let i = 0; i < px.length; i += 4 ) if ( px[ i + 3 ] > 127 ) S.push( toLab( ( px[ i ] / 255 ) ** 2, ( px[ i + 1 ] / 255 ) ** 2, ( px[ i + 2 ] / 255 ) ** 2 ) );
  if ( S.length < K ) return null;
  const D = ( a, b ) => ( a[ 0 ] - b[ 0 ] ) ** 2 * 0.3 + ( ( a[ 1 ] - b[ 1 ] ) ** 2 + ( a[ 2 ] - b[ 2 ] ) ** 2 ) * 3.5;
  const C = [ S[ S.length >> 1 ].slice() ]; // farthest-point init: deterministic, keeps rare accent colours
  while ( C.length < K ) { let best = 0, bi = 0; for ( let i = 0; i < S.length; i += 7 ) { let d = 1e9; for ( const c of C ) d = Math.min( d, D( S[ i ], c ) ); if ( d > best ) { best = d; bi = i; } } C.push( S[ bi ].slice() ); }
  for ( let it = 0; it < 14; it ++ ) {
    const A = C.map( () => [ 0, 0, 0, 0 ] );
    for ( const s of S ) { let b = 0, bd = 1e9; for ( let k = 0; k < K; k ++ ) { const d = D( s, C[ k ] ); if ( d < bd ) { bd = d; b = k; } } const a = A[ b ]; a[ 0 ] += s[ 0 ]; a[ 1 ] += s[ 1 ]; a[ 2 ] += s[ 2 ]; a[ 3 ] ++; }
    A.forEach( ( a, k ) => { if ( a[ 3 ] ) C[ k ] = [ a[ 0 ] / a[ 3 ], a[ 1 ] / a[ 3 ], a[ 2 ] / a[ 3 ] ]; } );
  }
  // near-identical colours become one clay (leather shading is not a second colour)
  const cnt = C.map( () => 0 ); for ( const s of S ) { let b = 0, bd = 1e9; for ( let k = 0; k < K; k ++ ) { const d = D( s, C[ k ] ); if ( d < bd ) { bd = d; b = k; } } cnt[ b ] ++; }
  const order = C.map( ( _, k ) => k ).sort( ( a, b ) => cnt[ b ] - cnt[ a ] ), to = C.map( ( _, k ) => k );
  order.forEach( ( k, i ) => { for ( let j = 0; j < i; j ++ ) if ( to[ order[ j ] ] === order[ j ] && D( C[ k ], C[ order[ j ] ] ) < 0.005 ) { to[ k ] = order[ j ]; break; } } );
  return { C, to };
}

// Texture atlases carry stray colour at UV island borders. Vote on colour in 3D (across
// seams), and repaint texels whose colour is a small minority of the surface around them.
function defleck( renderer, k1, k2, e, aoTex, cols, K, SZ, fv ) {
  const S = 1024, V = 0.018, t = rt( S, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } );
  pass( renderer, t, `uniform sampler2D tC, tP, tA; uniform vec4 face; out vec4 o; void main(){ ivec2 q = ivec2( gl_FragCoord.xy ); vec4 p = texelFetch( tP, q, 0 ); float f = face.w > 0.0 && distance( p.xyz, face.xyz ) < face.w * 1.05 ? 1.0 : 0.0; o = vec4( texelFetch( tC, q * 2, 0 ).a, textureLod( tA, u, 0.0 ).r, f, p.w ); }`,
    { tC: { value: k1.texture }, tP: { value: e.gb.textures[ 0 ] }, tA: { value: aoTex }, face: fv } );
  const L = new Uint8Array( S * S * 4 ), P = new Float32Array( S * S * 4 ), N = new Float32Array( S * S * 4 );
  renderer.readRenderTargetPixels( t, 0, 0, S, S, L ); renderer.readRenderTargetPixels( e.gb, 0, 0, S, S, P ); renderer.readRenderTargetPixels( e.gb, 0, 0, S, S, N, undefined, 1 ); t.dispose();
  const grid = new Map(), key = ( x, y, z ) => ( ( x + 512 ) * 1024 + y + 512 ) * 1024 + z + 512, side = ( i ) => { const x = N[ i ], y = N[ i + 1 ], z = N[ i + 2 ], a = Math.abs( x ), b = Math.abs( y ), c = Math.abs( z ); return ( a > b && a > c ? ( x > 0 ? 1 : 2 ) : b > c ? ( y > 0 ? 3 : 4 ) : z > 0 ? 5 : 6 ) * 1099511627776; }, lab = ( i ) => Math.min( K - 1, Math.round( L[ i ] / 255 * 32 ) );
  for ( let i = 0; i < L.length; i += 4 ) { if ( L[ i + 3 ] < 128 ) continue; const k = side( i ) + key( Math.floor( P[ i ] / V ), Math.floor( P[ i + 1 ] / V ), Math.floor( P[ i + 2 ] / V ) ); let h = grid.get( k ); if ( ! h ) grid.set( k, h = new Float32Array( K ) ); const a = L[ i + 1 ] / 255; h[ lab( i ) ] += a * a + 0.004; }
  const out = new Uint8Array( S * S * 4 ), H = new Float32Array( K );
  for ( let i = 0; i < L.length; i += 4 ) { out[ i ] = 255; out[ i + 3 ] = 255; if ( L[ i + 3 ] < 128 || L[ i + 2 ] > 128 ) continue; H.fill( 0 );
    const x = P[ i ] / V - .5, y = P[ i + 1 ] / V - .5, z = P[ i + 2 ] / V - .5, bx = Math.floor( x ), by = Math.floor( y ), bz = Math.floor( z );
    for ( let c = 0; c < 8; c ++ ) { const ox = c & 1, oy = c >> 1 & 1, oz = c >> 2, h = grid.get( side( i ) + key( bx + ox, by + oy, bz + oz ) ); if ( ! h ) continue; const w = ( ox ? x - bx : 1 - x + bx ) * ( oy ? y - by : 1 - y + by ) * ( oz ? z - bz : 1 - z + bz ); for ( let k = 0; k < K; k ++ ) H[ k ] += h[ k ] * w; }
    let b = 0, s = 0; for ( let k = 0; k < K; k ++ ) { s += H[ k ]; if ( H[ k ] > H[ b ] ) b = k; }
    if ( H[ lab( i ) ] < s * 0.16 ) out[ i ] = b; }
  const tex = new THREE.DataTexture( out, S, S ); tex.needsUpdate = true;
  pass( renderer, k2, `uniform sampler2D tC, tV; uniform vec3 cols[${ K }]; out vec4 o; void main(){ ivec2 q = ivec2( gl_FragCoord.xy ); o = texelFetch( tC, q, 0 ); int v = int( texelFetch( tV, q / 2, 0 ).r * 255.0 + 0.5 ); if ( v < ${ K } ) o = vec4( cols[v], float( v ) / 32.0 ); }`, { tC: { value: k1.texture }, tV: { value: tex }, cols: { value: cols } } );
  pass( renderer, k1, 'uniform sampler2D tC; out vec4 o; void main(){ o = texelFetch( tC, ivec2( gl_FragCoord.xy ), 0 ); }', { tC: { value: k2.texture } } ); tex.dispose();
}

/** entries: [{ mesh, geometry (sculpted), map }] ; face: Vector4 */
export function bakeAvatar( renderer, entries, face ) {
  const prev = { rt: renderer.getRenderTarget(), auto: renderer.autoClear, tm: renderer.toneMapping, cc: renderer.getClearColor( new THREE.Color() ), ca: renderer.getClearAlpha() };
  renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor( 0, 0 );
  const restScene = new THREE.Scene(), temps = [];
  for ( const e of entries ) { const m = new THREE.Mesh( e.geometry ); m.frustumCulled = false; restScene.add( m ); e.proxy = m; }

  // --- rest position / normal rasterised into UV space
  for ( const e of entries ) {
    e.ok = uvInRange( e.geometry ); if ( ! e.ok ) continue;
    e.gb = new THREE.WebGLRenderTarget( 1024, 1024, { count: 2, type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } ); temps.push( e.gb );
    const m = new THREE.RawShaderMaterial( { glslVersion: THREE.GLSL3, side: THREE.DoubleSide, depthTest: false,
      vertexShader: 'in vec2 uv; in vec3 aRest, aRestN; out vec3 p, n; void main(){ p = aRest; n = aRestN; gl_Position = vec4( uv * 2.0 - 1.0, 0.0, 1.0 ); }',
      fragmentShader: 'precision highp float; in vec3 p, n; layout(location=0) out vec4 a; layout(location=1) out vec4 b; void main(){ a = vec4( p, 1.0 ); b = vec4( normalize( n ), 1.0 ); }' } );
    entries.forEach( ( o ) => { o.proxy.visible = o === e; } ); e.proxy.material = m;
    renderer.setRenderTarget( e.gb ); renderer.clear(); renderer.render( restScene, cam ); m.dispose();
  }
  entries.forEach( ( o ) => { o.proxy.visible = true; } );

  // --- ambient occlusion: depth maps from many directions, accumulated in UV space
  const box = new THREE.Box3(); entries.forEach( ( e ) => { e.geometry.computeBoundingBox(); box.union( new THREE.Box3().setFromBufferAttribute( e.geometry.attributes.aRest ) ); } );
  const sph = box.getBoundingSphere( new THREE.Sphere() ), R = sph.radius * 1.03;
  const dcam = new THREE.OrthographicCamera( -R, R, R, -R, 0, 2 * R );
  const drt = new THREE.WebGLRenderTarget( 512, 512, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } ); temps.push( drt );
  const dmat = new THREE.RawShaderMaterial( { glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
    vertexShader: 'in vec3 aRest; uniform mat4 viewMatrix, projectionMatrix; out float d; void main(){ vec4 v = viewMatrix * vec4( aRest, 1.0 ); d = -v.z; gl_Position = projectionMatrix * v; }',
    fragmentShader: 'precision highp float; in float d; out vec4 o; void main(){ o = vec4( d ); }' } );
  for ( const e of entries ) if ( e.ok ) { e.acc = rt( 1024, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } ); temps.push( e.acc ); renderer.setRenderTarget( e.acc ); renderer.clear(); }
  const N = 72, vp = new THREE.Matrix4(), dir = new THREE.Vector3();
  for ( let i = 0; i < N; i ++ ) {
    const y = 1 - 2 * ( i + 0.5 ) / N, a = i * 2.39996, r = Math.sqrt( 1 - y * y ); dir.set( Math.cos( a ) * r, y, Math.sin( a ) * r );
    dcam.position.copy( sph.center ).addScaledVector( dir, R ); dcam.up.set( Math.abs( y ) > 0.95 ? 1 : 0, Math.abs( y ) > 0.95 ? 0 : 1, 0 ); dcam.lookAt( sph.center ); dcam.updateMatrixWorld();
    entries.forEach( ( e ) => { e.proxy.material = dmat; } );
    renderer.setRenderTarget( drt ); renderer.clear();

    renderer.render( restScene, dcam ); renderer.setClearColor( 0, 0 );
    vp.multiplyMatrices( dcam.projectionMatrix, dcam.matrixWorldInverse );
    for ( const e of entries ) if ( e.ok ) pass( renderer, e.acc, `
      uniform sampler2D tP, tN, tD; uniform mat4 vp; uniform vec3 dir; uniform float R; out vec4 o;
      void main(){ vec4 P = texture( tP, u ); if ( P.w < 0.5 ) discard; vec3 n = texture( tN, u ).xyz;
        float w = max( dot( n, dir ), 0.0 ); if ( w <= 0.0 ) discard;
        vec3 q = ( vp * vec4( P.xyz + n * 0.012, 1.0 ) ).xyz * 0.5 + 0.5; float z = q.z * 2.0 * R; float v = 0.0;
        for ( int k = 0; k < 4; k ++ ) { float d = texture( tD, q.xy + ( vec2( k & 1, k >> 1 ) - 0.5 ) / 512.0 ).r; v += d <= 0.0 || z < d + 0.012 ? 1.0 : 0.0; }
        o = vec4( w * v * 0.25, w, 0.0, 1.0 ); }`,
      { tP: { value: e.gb.textures[ 0 ] }, tN: { value: e.gb.textures[ 1 ] }, tD: { value: drt.texture }, vp: { value: vp }, dir: { value: dir }, R: { value: R } },
      { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true } );
  }
  dmat.dispose();

  for ( const e of entries ) {
    e.baked = null; if ( ! e.ok ) continue;
    const P = { value: e.gb.textures[ 0 ] };
    // denoise + dilate past the UV island edge
    let a = rt( 1024 ), b = rt( 1024, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter } );
    const DIL = `uniform sampler2D tA, tP; uniform float first; out vec4 o;
      void main(){ vec2 t = vec2( 1.0 / 1024.0 ); float s = 0.0, w = 0.0; vec4 c = texture( tA, u ); vec3 p0 = texture( tP, u ).xyz; bool cov = first > 0.5 ? texture( tP, u ).w > 0.5 : c.a > 0.5;
        for ( int y = -2; y <= 2; y ++ ) for ( int x = -2; x <= 2; x ++ ) { vec2 q = u + vec2( x, y ) * t; vec4 k = texture( tA, q ); vec4 p = texture( tP, q );
          bool kc = first > 0.5 ? p.w > 0.5 : k.a > 0.5; if ( ! kc ) continue; if ( cov && first > 0.5 && distance( p.xyz, p0 ) > 0.03 ) continue;
          s += first > 0.5 ? k.r / max( k.g, 1e-3 ) : k.r; w += 1.0; }
        if ( cov && first < 0.5 ) { o = c; return; } o = w > 0.0 ? vec4( s / w, 0.0, 0.0, 1.0 ) : vec4( 1.0, 0.0, 0.0, 0.0 ); }`;
    pass( renderer, a, DIL, { tA: { value: e.acc.texture }, tP: P, first: { value: 1 } } );
    for ( let k = 0; k < 5; k ++ ) { pass( renderer, b, DIL, { tA: { value: a.texture }, tP: P, first: { value: 0 } } ); [ a, b ] = [ b, a ]; }
    let data = a, spare = b; if ( ! data.texture.generateMipmaps ) { pass( renderer, spare, DIL, { tA: { value: data.texture }, tP: P, first: { value: 0 } } ); [ data, spare ] = [ spare, data ]; }
    spare.dispose(); data.texture.anisotropy = 4;
    e.baked = { data: data.texture, targets: [ data ] };
    if ( ! e.map ) continue;

    // --- colour: Kuwahara (edge-keeping flatten) twice, then snap to a clay palette
    const SZ = 2048;
    const KUW = `uniform sampler2D tC, tP; uniform float stp, gam; uniform vec4 face; out vec4 o;
      vec3 rd( vec2 q ){ vec3 c = texture( tC, q ).rgb; return gam > 0.5 ? sqrt( c ) : c; }
      void main(){ vec3 p = texture( tP, u ).xyz; float f = face.w > 0.0 ? 1.0 - smoothstep( 0.7, 1.1, distance( p, face.xyz ) / face.w ) : 0.0;
        vec2 t = vec2( mix( stp, 0.6, f ) / float( ${ SZ } ) ); vec3 raw = rd( u ), best = raw; float bv = 1e9;
        for ( int k = 0; k < 4; k ++ ) { vec2 s = vec2( k & 1, k >> 1 ) * 2.0 - 1.0; vec3 m = vec3( 0.0 ), v = vec3( 0.0 );
          for ( int y = 0; y < 5; y ++ ) for ( int x = 0; x < 5; x ++ ) { vec3 c = rd( u + s * vec2( x, y ) * t ); m += c; v += c * c; }
          m /= 25.0; v = abs( v / 25.0 - m * m ); float q = v.r + v.g + v.b; if ( q < bv ) { bv = q; best = m; } }
        o = vec4( mix( best, raw, f * 0.85 ), 1.0 ); }`;
    const k1 = rt( SZ ), k2 = rt( SZ ), fv = { value: face };
    pass( renderer, k1, KUW, { tC: { value: e.map }, tP: P, stp: { value: 2.6 }, gam: { value: 1 }, face: fv } );
    pass( renderer, k2, KUW, { tC: { value: k1.texture }, tP: P, stp: { value: 1.6 }, gam: { value: 0 }, face: fv } );
    const small = rt( 256 ), px = new Uint8Array( 256 * 256 * 4 );
    pass( renderer, small, 'uniform sampler2D tC, tP; out vec4 o; void main(){ o = vec4( texture( tC, u ).rgb, texture( tP, u ).w ); }', { tC: { value: k2.texture }, tP: P } );
    renderer.readRenderTargetPixels( small, 0, 0, 256, 256, px ); small.dispose();
    const K = 15, pal = palette( px, K ), C = pal?.C, to = pal ? pal.to : Array( K ).fill( 0 );
    // pigment limits: clay is never pure black or pure white
    const cols = ( C ? to.map( ( k ) => C[ k ] ) : Array( K ).fill( [ .5, 0, 0 ] ) ).map( ( c ) => { const L = 0.27 + ( Math.min( 0.96, c[ 0 ] ) - 0.0 ) * 0.665; const r = fromLab( Math.max( L, c[ 0 ] * 0.955 ), c[ 1 ] * 0.96, c[ 2 ] * 0.96 + 0.005 ); return new THREE.Vector3( ...r.map( Math.sqrt ) ); } );
    const keys = ( C || Array( K ).fill( [ .5, 0, 0 ] ) ).map( ( c ) => new THREE.Vector3( ...c ) );
    pass( renderer, k1, `uniform sampler2D tC, tP; uniform vec3 keys[${ K }], cols[${ K }]; uniform int to[${ K }]; uniform vec4 face; out vec4 o;
      vec3 lab( vec3 c ){ vec3 l = pow( max( mat3( .4122214708,.2119034982,.0883024619, .5363325363,.6806995451,.2817188376, .0514459929,.1073969566,.6299787005 ) * c, 1e-6 ), vec3( 1.0 / 3.0 ) );
        return mat3( .2104542553,1.9779984951,.0259040371, .793617785,-2.428592205,.7827717662, -.0040720468,.4505937099,-.808675766 ) * l; }
      void main(){ vec3 c = texture( tC, u ).rgb; vec3 L = lab( c * c ); float bd = 1e9; int bi = 0;
        for ( int k = 0; k < ${ K }; k ++ ) { vec3 d = L - keys[k]; float q = d.x * d.x * 0.3 + dot( d.yz, d.yz ) * 3.5; if ( q < bd ) { bd = q; bi = k; } }
        bi = to[bi]; vec4 p = texture( tP, u ); float f = face.w > 0.0 && p.w > 0.5 ? 1.0 - smoothstep( 0.7, 1.1, distance( p.xyz, face.xyz ) / face.w ) : 0.0;
        vec3 lift = sqrt( c * c * 0.90 + 0.016 );
        o = vec4( mix( mix( lift, cols[bi], 0.86 ), lift, f ), float( bi ) / 32.0 ); }`,
      { tC: { value: k2.texture }, tP: P, keys: { value: keys }, to: { value: to }, cols: { value: cols }, face: fv } );
    // majority vote: removes flecks and jagged borders, so each colour is one cut piece of clay
    const MODE = `uniform sampler2D tC, tP; uniform vec3 cols[${ K }]; uniform vec4 face; out vec4 o;
      void main(){ ivec2 q = ivec2( gl_FragCoord.xy ); vec4 c = texelFetch( tC, q, 0 ), p = texelFetch( tP, q / 2, 0 ); int id = int( c.a * 32.0 + 0.5 );
        float f = face.w > 0.0 ? 1.0 - smoothstep( 0.7, 1.1, distance( p.xyz, face.xyz ) / face.w ) : 0.0; o = c; if ( p.w < 0.5 || f > 0.9 ) return;
        uvec4 v = uvec4( 0u ); // 16 vote counters, 8 bits each (an indexed array takes D3D minutes to compile)
        for ( int y = -5; y <= 5; y ++ ) for ( int x = -5; x <= 5; x ++ ) { ivec2 r = clamp( q + ivec2( x, y ), ivec2( 0 ), ivec2( ${ SZ - 1 } ) ); int k = int( texelFetch( tC, r, 0 ).a * 32.0 + 0.5 );
          uint add = texelFetch( tP, r / 2, 0 ).w > 0.5 ? ( x * x + y * y < 10 ? 2u : 1u ) << uint( ( k & 3 ) * 8 ) : 0u; v += uvec4( equal( ivec4( k >> 2 ), ivec4( 0, 1, 2, 3 ) ) ) * add; }
        int b = id; uint bv = 0u;
        for ( int k = 0; k < 4; k ++ ) { uvec4 c4 = ( v >> uint( k * 8 ) ) & 255u; for ( int j = 0; j < 4; j ++ ) { uint n = j == 0 ? c4.x : j == 1 ? c4.y : j == 2 ? c4.z : c4.w; int l = j * 4 + k; if ( n > bv || ( n == bv && l == id ) ) { bv = n; b = l; } } }
        if ( b != id ) o = vec4( mix( cols[b], c.rgb, f ), float( b ) / 32.0 ); }`;
    defleck( renderer, k1, k2, e, data.texture, cols, K, SZ, fv );
    for ( let k = 0; k < 2; k ++ ) { pass( renderer, k2, MODE, { tC: { value: k1.texture }, tP: P, cols: { value: cols }, face: fv } ); pass( renderer, k1, MODE, { tC: { value: k2.texture }, tP: P, cols: { value: cols }, face: fv } ); }
    const col = rt( SZ, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter } ); col.texture.anisotropy = 8;
    pass( renderer, col, `uniform sampler2D tC, tP; uniform vec3 cols[${ K }]; uniform vec4 face; out vec4 o;
      void main(){ ivec2 q = ivec2( gl_FragCoord.xy ); vec4 c = texelFetch( tC, q, 0 ); int id = int( c.a * 32.0 + 0.5 ); vec3 avg = vec3( 0.0 ); float w = 0.0, cr = 0.0, nd = 99.0; vec3 nc = c.rgb;
        vec4 p0 = texture( tP, u ); bool cov = p0.w > 0.5; float ff = face.w > 0.0 ? 1.0 - smoothstep( 0.7, 1.1, distance( p0.xyz, face.xyz ) / face.w ) : 0.0;
        for ( int y = -5; y <= 5; y ++ ) for ( int x = -5; x <= 5; x ++ ) { ivec2 r = clamp( q + ivec2( x, y ), ivec2( 0 ), ivec2( ${ SZ - 1 } ) ); vec4 k = texelFetch( tC, r, 0 ); float d = length( vec2( x, y ) );
          bool kc = texelFetch( tP, r / 2, 0 ).w > 0.5; if ( kc && d < nd ) { nd = d; nc = k.rgb; }
          if ( kc && d < 2.9 ) { float g = exp( -d * d * mix( 0.35, 2.5, ff ) ); avg += k.rgb * g; w += g; }
          int j = int( k.a * 32.0 + 0.5 ); if ( j != id && cov && kc ) { float s = smoothstep( 0.10, 0.34, distance( cols[id], cols[j] ) ); cr = max( cr, s * ( 1.0 - smoothstep( 0.0, 5.8, d ) ) ); } }
        o = cov ? vec4( avg / w, cr ) : vec4( nc, 0.0 ); }`, { tC: { value: k1.texture }, tP: P, cols: { value: cols }, face: fv } );
    k1.dispose(); k2.dispose();
    e.baked.color = col.texture; e.baked.targets.push( col );
  }
  temps.forEach( ( t ) => t.dispose() );
  renderer.setRenderTarget( prev.rt ); renderer.autoClear = prev.auto; renderer.toneMapping = prev.tm; renderer.setClearColor( prev.cc, prev.ca );
}
