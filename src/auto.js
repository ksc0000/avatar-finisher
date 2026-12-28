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

/** raw facts about the clip, corrections off; angles in degrees, heights in cm */
export function measure( avatar ) {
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
  return { ankle, hip, height: HEIGHT * 100, pitch: median( flat.map( ( x ) => x.pitch ) ), toe: median( flat.map( ( x ) => x.toe ) ), lean: share( all.map( ( x ) => Math.abs( x.pitch ) ), 0.95 ),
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
  avatar.setFeet( s ); const y = soles( avatar ), hop = Math.max( ...y ) - Math.max( 0, Math.min( ...y ) ); // how far both feet leave the ground; dips below it are lifted out anyway
  s.plant = hop < m.hip * 0.05; s.lift = s.plant ? - 0.9 : 0; // the clay ground is lumpy: press a planted sole in a little
  avatar.setFeet( before );
  const did = [ s.flat && '足裏の傾き', s.toe && 'つま先の折れ', stubby > 0.5 && '丸い足のゆがみ', s.plant && '地面との高さ' ].filter( Boolean );
  return { settings: s, measured: { ...m, stubby, hop }, message: did.length ? `${ did.join( '・' ) }を合わせました。「直す前」と見くらべてください。` : '足に大きな崩れは見つかりませんでした。' };
}
