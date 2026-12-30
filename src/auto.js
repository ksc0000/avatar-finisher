// Estimates foot settings from the model and the current clip.
import * as THREE from 'three';
import { HEIGHT } from './avatar.js';
import { FEET_OFF } from './feet.js';

const DEG = 180 / Math.PI, STEPS = 48;
const median = ( a ) => a.length ? a.slice().sort( ( x, y ) => x - y )[ a.length >> 1 ] : 0;
const share = ( a, q ) => a.slice().sort( ( x, y ) => x - y )[ Math.min( a.length - 1, Math.floor( a.length * q ) ) ];

// lowest sole height over the clip with the current settings, cm
function soles( avatar ) {
  const y = []; for ( let k = 0; k < STEPS; k ++ ) { avatar.feet.restore(); avatar.root.position.copy( avatar.base ); avatar.mixer.setTime( k / STEPS * avatar.clip.duration ); avatar.feet.correct(); y.push( avatar.soleHeight( 0.02 ) * 100 ); }
  return y;
}

// how good the feet look now: worst skin stretch near the ground, and how level a planted sole is (degrees)
function judge( avatar ) {
  const { feet, parts } = avatar, V = () => new THREE.Vector3(), tears = [], level = [], sets = [];
  for ( const { mesh, sourceGeometry: g } of parts ) {
    const s = feet.skins.find( ( k ) => k.geometry === g ); if ( ! s ) continue;
    const E = [], idx = g.index ? g.index.array : Uint32Array.from( { length: g.attributes.position.count }, ( _, i ) => i ), R = ( i ) => V().fromArray( s.rest, i * 3 ), sole = feet.list.map( () => [] );
    for ( let t = 0; t + 1 < idx.length; t += 3 ) { const a = idx[ t ], b = idx[ t + 1 ]; if ( s.rest[ a * 3 + 1 ] > 0.25 || s.rest[ b * 3 + 1 ] > 0.25 ) continue; const d = R( a ).distanceTo( R( b ) ); if ( d > 0.002 ) E.push( [ a, b, d ] ); }
    for ( let i = 0; i < s.I0.count; i ++ ) if ( s.rest[ i * 3 + 1 ] < 0.1 ) { const o = feet.owner( s, i, 2 ); if ( o.weight > 0.5 ) sole[ o.foot ].push( i ); }
    sets.push( { mesh, g, E, ends: sole.map( ( L ) => { const z = L.map( ( i ) => s.rest[ i * 3 + 2 ] ), z0 = z.reduce( ( a, b ) => Math.min( a, b ), 9 ), z1 = z.reduce( ( a, b ) => Math.max( a, b ), - 9 ), low = ( Q ) => { const y = share( Q.map( ( i ) => s.rest[ i * 3 + 1 ] ), 0.02 ); return Q.filter( ( i ) => s.rest[ i * 3 + 1 ] < y + 0.007 ); };
      const h = L.filter( ( i ) => s.rest[ i * 3 + 2 ] < z0 + ( z1 - z0 ) * 0.35 ), b = L.filter( ( i ) => s.rest[ i * 3 + 2 ] > z0 + ( z1 - z0 ) * 0.55 ); return h.length > 7 && b.length > 7 ? [ low( h ), low( b ) ] : null; } ) } );
  }
  for ( let k = 0; k < STEPS / 2; k ++ ) {
    avatar.pose( k * 2 / STEPS * avatar.clip.duration ); avatar.root.updateMatrixWorld( true );
    for ( const { mesh, g, E, ends } of sets ) {
      mesh.skeleton.update(); const at = ( i ) => mesh.applyBoneTransform( i, V().fromBufferAttribute( g.attributes.position, i ) ).applyMatrix4( mesh.matrixWorld ), mean = ( L ) => L.reduce( ( t, i ) => t.add( at( i ) ), V() ).divideScalar( L.length );
      if ( E.length ) tears.push( share( E.map( ( [ a, b, d ] ) => at( a ).distanceTo( at( b ) ) / d ), 0.995 ) );
      ends.forEach( ( e, n ) => { if ( ! e ) return; const h = mean( e[ 0 ] ), b = mean( e[ 1 ] ); ( level[ n ] ??= [] ).push( [ h.y + b.y, Math.atan2( b.y - h.y, Math.hypot( b.x - h.x, b.z - h.z ) ) * DEG ] ); } );
    }
  }
  const planted = level.filter( Boolean ).map( ( r ) => { const cut = share( r.map( ( x ) => x[ 0 ] ), 0.25 ); return median( r.filter( ( x ) => x[ 0 ] <= cut ).map( ( x ) => x[ 1 ] ) ); } );
  return { stretch: tears.length ? Math.max( ...tears ) : 1, level: planted.length ? planted.reduce( ( a, b ) => Math.abs( a ) > Math.abs( b ) ? a : b ) : 0 };
}

/** raw facts about the clip, corrections off; angles in degrees, heights in cm */
export const measure = ( avatar ) => avatar.sway.without( () => examine( avatar ) );
function examine( avatar ) {
  const feet = avatar.feet, before = feet.set; avatar.setFeet( FEET_OFF );
  const rows = feet.list.map( () => [] ), D = avatar.clip.duration;
  for ( let k = 0; k < STEPS; k ++ ) {
    feet.restore(); avatar.root.position.copy( avatar.base ); avatar.mixer.setTime( k / STEPS * D ); feet.correct();
    avatar.root.updateMatrixWorld( true ); const inv = feet.rootInverse();
    feet.list.forEach( ( f, i ) => {
      const dir = new THREE.Vector3( 0, 0, 1 ).applyQuaternion( feet.delta( f, inv ) );
      rows[ i ].push( { y: f.bone.getWorldPosition( new THREE.Vector3() ).y * 100, pitch: Math.asin( THREE.MathUtils.clamp( dir.y, - 1, 1 ) ) * DEG, turn: Math.atan2( dir.x, dir.z ) * DEG, toe: f.toe ? feet.toeBend( f, inv ) * DEG : 0 } );
    } );
  }
  // a foot is flattest while its ankle is lowest
  const flat = rows.flatMap( ( r ) => { const cut = share( r.map( ( x ) => x.y ), 0.25 ); return r.filter( ( x ) => x.y <= cut ); } );
  const all = rows.flat(), ankle = median( feet.list.map( ( f ) => f.at.y * 100 ) );
  // size of the foot itself: skin that follows the foot or toe bone
  const top = []; let reach = [ 1e9, - 1e9 ];
  for ( const s of feet.skins.filter( ( _, i ) => i % 2 === 0 ) ) for ( let i = 0; i < s.I0.count; i ++ ) {
    let own = 0; for ( let c = 0; c < 4; c ++ ) { const j = s.I0.getComponent( i, c ); if ( s.legs.has( j ) && ! s.shins.has( j ) ) own += s.W0.getComponent( i, c ); }
    if ( own < 0.5 ) continue; top.push( s.rest[ i * 3 + 1 ] * 100 ); reach = [ Math.min( reach[ 0 ], s.rest[ i * 3 + 2 ] ), Math.max( reach[ 1 ], s.rest[ i * 3 + 2 ] ) ];
  }
  const hip = avatar.hips ? avatar.restHips.y * 100 : HEIGHT * 50;
  avatar.setFeet( before );
  return { restTilt: feet.list.map( ( f ) => f.tilt * DEG ), ankle, hip, height: HEIGHT * 100, pitch: median( flat.map( ( x ) => x.pitch ) ), toe: median( flat.map( ( x ) => x.toe ) ), lean: share( all.map( ( x ) => Math.abs( x.pitch ) ), 0.95 ),
    footTop: top.length ? share( top, 0.98 ) : 0, footLength: Math.max( 0, reach[ 1 ] - reach[ 0 ] ) * 100 };
}

const half = ( v ) => Math.round( v * 2 ) / 2;
/** settings for the current clip, and one sentence about them */
export function estimate( avatar ) {
  const m = measure( avatar ), before = avatar.feet.set;
  // stubby = the foot is long for the leg: human walk clips lean such feet far too much
  const stubby = THREE.MathUtils.smoothstep( m.footLength / Math.max( m.hip, 1 ), 0.4, 0.7 );
  const s = { ...FEET_OFF, on: true, turn: 12.5,
    flat: Math.abs( m.pitch ) < 2 ? 0 : THREE.MathUtils.clamp( half( - m.pitch ), - 30, 30 ),
    toe: Math.abs( m.toe ) < 5 ? 0 : THREE.MathUtils.clamp( half( m.toe ), 0, 60 ),
    tilt: Math.round( THREE.MathUtils.lerp( 77, 22, stubby ) ),
    solid: stubby > 0.5 ? Math.min( 30, half( m.footTop ) ) : 0 };
  const ground = () => { avatar.setFeet( s ); const y = soles( avatar ), hop = Math.max( ...y ) - Math.max( 0, Math.min( ...y ) ); // how far both feet leave the ground; dips below it are lifted out anyway
    s.plant = hop < m.hip * 0.05; s.lift = s.plant ? - 0.9 : 0; return hop; }; // the clay ground is lumpy: press a planted sole in a little
  let hop = ground();
  // never hand over something worse than the original: try gentler settings, then give up
  avatar.setFeet( FEET_OFF ); const raw = judge( avatar ); let verdict = 'full', now;
  for ( const [ name, change ] of [ [ 'full', {} ], [ 'gentle', { solid: 0, tilt: Math.max( s.tilt, 60 ) } ], [ 'off', null ] ] ) {
    verdict = name; if ( ! change ) break; Object.assign( s, change ); if ( name !== 'full' ) hop = ground(); avatar.setFeet( s ); now = judge( avatar );
    if ( now.stretch <= raw.stretch * 1.6 + 0.3 && Math.abs( now.level ) <= Math.abs( raw.level ) + 2 ) break;
  }
  avatar.setFeet( before ); const measured = { ...m, stubby, hop, raw, now, verdict };
  const torn = raw.stretch > 12 ? '元のモデルの足もとで面が大きく伸びています（左右の靴がつながっている等）。これは足の角度では直せません。' : '';
  if ( verdict === 'off' ) return { settings: { ...FEET_OFF }, measured, message: '自動では今より良くできなかったため、足は元のままにしました。「こまかく調整」で手直しできます。' + torn };
  const did = [ s.flat && '足裏の傾き', s.toe && 'つま先の折れ', s.solid && '丸い足のゆがみ', s.plant && '地面との高さ' ].filter( Boolean );
  return { settings: s, measured, message: ! did.length ? '足に大きな崩れは見つかりませんでした。' : `${ did.join( '・' ) }を合わせました${ verdict === 'gentle' ? '（崩れを防ぐため弱めです）' : '' }。「直す前」と見くらべてください。${ torn }` };
}
