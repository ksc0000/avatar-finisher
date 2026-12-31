import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { installSoftShadows } from './shadows.js';
installSoftShadows(); // before any material compiles
import { buildStage } from './stage.js';
import { LensPost } from './post.js';
import { Avatar } from './avatar.js';
import { LOOKS } from './looks.js';
import { FEET_OFF } from './feet.js';
import { estimate, measure } from './auto.js';
import { clayUniforms as U } from './clay.js';
import { encodeVideo, pickCodec } from './video.js';
import { clipPoints, frame } from './frame.js';
import { bakeGlb } from './glb.js';
import { setupTalk } from './talk.js';
import { setupFace } from './face.js';
import { setupLive, setupView } from './live.js';
import { peel } from './peel.js';
import { addHairBones } from './strands.js';
import { takeHair, wearHair } from './wig.js';
import { Skirt, SKIRT, FABRIC, canWear, grams } from './skirt.js';

const VIEW = new URLSearchParams( location.search ).has( 'view' ); // the transparent page for streaming software
if ( VIEW ) document.documentElement.classList.add( 'view' );
const $ = ( id ) => document.getElementById( id ), canvas = $( 'c' ), say = ( t = '' ) => { $( 'msg' ).textContent = t; };
const renderer = new THREE.WebGLRenderer( { canvas, antialias: false, alpha: true, powerPreference: 'high-performance' } );
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.setClearColor( 0, 0 );
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera( 24, 1, 0.3, 30 ), controls = new OrbitControls( camera, canvas );
controls.enableDamping = true; controls.minDistance = 0.5; controls.maxDistance = 20; controls.maxPolarAngle = 1.62;
const stage = buildStage( scene, renderer ), post = new LensPost( renderer ), background = scene.background;
// what a transparent still must hide: the set, but never the character
const set = [ ...scene.children.filter( ( o ) => o.isMesh && o !== stage.floor ), ...stage.turntable.children ];

const SHAPES = { tall: [ '縦', 1080, 1920 ], wide: [ '横', 1920, 1080 ], square: [ '正方形', 1080, 1080 ] };
const CLAY = [ [ 'boil', 'コマごとのゆらぎ', 0.5 ], [ 'print', '指紋・ヘラ跡', 0.7 ], [ 'lump', 'でこぼこ', 0.6 ], [ 'vary', '色ムラ', 0.6 ] ];
const PLAIN = [ [ '白', '#ffffff' ], [ '灰色', '#dfe3e6' ], [ 'クリーム', '#f6ead6' ], [ '水色', '#cfe6f2' ], [ '桃色', '#f7d9de' ], [ '黒', '#17191c' ], [ '合成用の緑', '#00b140' ] ];
const CLOTHS = [ [ 'えんじ', '#a3203f' ], [ '紺', '#26355f' ], [ '黒', '#24262b' ], [ '白', '#f1efe9' ], [ '水色', '#7fb2d9' ], [ '桃色', '#e59bb0' ], [ '深緑', '#2f5d4a' ] ];
const CUT = [ [ 'len', '丈', 20, 93, 1, ( v ) => v + '%' ], [ 'flare', '広がり', 5, 80, 1, ( v ) => v + '%' ], [ 'wind', '風の強さ', 0, 8, 0.5, ( v ) => v ? v + ' m/s' : 'なし' ] ];
const FINE = [ [ 'waist', '腰の位置', - 12, 12, 0.5, ( v ) => ( v > 0 ? '+' : '' ) + v + 'cm' ], [ 'bend', 'かたさ', 0, 100, 1, String ], [ 'mass', '重さ', 0, 100, 1, ( v ) => grams( v ) + ' g/m²' ], [ 'str', '伸びにくさ', 0, 100, 1, String ] ];
const deg = ( v ) => v + '°', limit = ( v ) => v >= 90 ? '制限なし' : v + '°まで';
const FEET = [
  [ 'flat', '足裏の傾きを直す', - 30, 30, 0.5, deg, 'ついた足のつま先が下がるなら＋、上がるなら−' ],
  [ 'toe', 'つま先の折れを戻す', 0, 60, 0.5, ( v ) => v ? deg( v ) : 'なし', 'ついた足が途中で折れて見えるとき' ],
  [ 'tilt', '足首の傾き', 10, 90, 1, limit, '小さいほど、足が立ちすぎない' ],
  [ 'turn', '足先の左右の向き', 5, 90, 0.5, limit, '小さいほど、足先が前を向く' ],
  [ 'solid', '足先をひとかたまりにする', 0, 30, 0.5, ( v ) => v ? `下から${ v }cm` : 'なし', '丸い足・短い足がぐにゃっと曲がるとき' ],
  [ 'lift', '高さの微調整', - 5, 5, 0.1, ( v ) => ( v > 0 ? '+' : '' ) + v + 'cm', '足が浮く・めりこむとき' ],
];
const state = { look: 'original', hold: { original: 60, clay: 12 }, shape: 'tall', spin: false, dof: true, bg: 'stage', crop: 'all', color: '#ffffff', shadow: true, auto: true, size: 1, play: true, before: false, ...Object.fromEntries( CLAY.map( ( [ k, , v ] ) => [ k, v ] ) ) };
const wear = { ...SKIRT }; let skirt = null, moving = null, calm = 0, pace = 0; // moving: the cloth step under way; calm: steps since anything changed
let avatar = null, feetByClip = {}, time = 0, spin = 0, held = - 1, dirty = true, busy = false, fileName = '', plainFile = null, points = null, stale = 0, chosen = 0; // plainFile: the opened bytes while hair bones are added; points: outline of the character over the clip; stale: when to work it out again
const hold = () => state.hold[ state.look ], feet = () => feetByClip[ avatar?.clip?.name ?? '' ] ??= { ...FEET_OFF };

// ---------- drawing
function setSize( w, h, dpr = 1 ) { // same framing for the same shape, whatever the pixel size
  renderer.setPixelRatio( dpr ); renderer.setSize( w, h, false ); post.setSize( Math.round( w * dpr ), Math.round( h * dpr ) );
  camera.aspect = w / h; camera.fov = w / h < 1 ? 24 / Math.max( 0.5, w / h ) * 0.9 : 24; camera.updateProjectionMatrix();
}
function fit() {
  if ( VIEW ) return setSize( Math.max( 50, innerWidth ), Math.max( 50, innerHeight ), Math.min( devicePixelRatio, 1.5 ) );
  const [ , sw, sh ] = SHAPES[ state.shape ], b = $( 'stage' ).getBoundingClientRect(), k = Math.min( ( b.width - 24 ) / sw, ( b.height - 24 ) / sh ), w = Math.max( 50, Math.floor( sw * k ) ), h = Math.max( 50, Math.floor( sh * k ) );
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; setSize( w, h, Math.min( devicePixelRatio, 1.5 ) );
}
function resetView() { state.auto = true; state.size = 1; camera.position.set( 0, 1.35, 6.1 ); controls.target.set( 0, 0.93, 0 ); controls.update(); aim(); }
// lowest height in the picture: the whole body, from the waist up, or the head
function lowest() { const f = avatar.face, hip = avatar.restHips?.y ?? avatar.height * 0.5; if ( state.crop === 'all' ) return undefined; if ( ! f.w ) return avatar.height * ( state.crop === 'bust' ? 0.55 : 0.78 ); return state.crop === 'bust' ? hip + ( f.y - hip ) * 0.35 : f.y - f.w * 0.75; }
function outline() { points = clipPoints( avatar, lowest() ); if ( skirt && state.crop === 'all' ) points.push( ...skirt.reach() ); stale = 0; dirty = true; }
function aim() { controls.enableZoom = ! state.auto; if ( ! avatar || ! state.auto ) return; if ( ! points ) outline(); frame( camera, controls.target, points, state.size, state.spin ); }
function pose( frame, t ) { light( frame ); if ( talk.editing || face.editing ) { avatar.atRest(); talk.apply( avatar ); } else avatar?.pose( t ); }
const span = () => talk.on ? talk.span : avatar.loopSeconds, slide = () => { $( 'time' ).value = time % span() / span() * 1000; };
// the mouth follows the voice while it is heard, and the slider while the picture stands still
const listenAt = ( t ) => { face.now = t; talk.now = talk.on && ( talk.playing || ! state.play ) ? t % talk.span : null; };
function light( frame ) {
  U.uFrame.value = frame % 100000; const f = Math.sin( frame * 127.1 ) * 43758.5; // lamp flicker between held frames
  stage.key.intensity = 3 * ( 1 + ( state.look === 'clay' ? ( f - Math.floor( f ) - 0.5 ) * 0.035 * state.boil : 0 ) );
}
function draw( angle, cut = VIEW ) {
  U.uBoil.value = state.boil; U.uPrint.value = state.print; U.uLump.value = state.lump; U.uVary.value = state.vary;
  stage.turntable.rotation.y = angle; face.apply(); post.mat.uniforms.dof.value = state.dof ? 1 : 0; const plain = state.bg === 'plain', c = new THREE.Color( state.color ).getRGB( {}, THREE.SRGBColorSpace );
  post.mat.uniforms.cut.value = cut || plain ? 1 : 0; post.mat.uniforms.plain.value.set( c.r, c.g, c.b, cut ? 0 : 1 );
  set.forEach( ( o ) => { o.visible = ! cut && ! plain; } ); stage.floor.visible = plain && ! cut && state.shadow; scene.background = cut || plain ? null : background;
  renderer.shadowMap.needsUpdate = true; post.render( scene, camera, camera.position.distanceTo( controls.target ), U.uFrame.value );
}
let last = 0;
function loop( now ) {
  requestAnimationFrame( loop ); const dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now; if ( busy || ! avatar ) return;
  if ( skirt ) return clothLoop( dt, now );
  const editor = talk.editing ? talk : face.editing ? face : null; if ( editor ) { controls.update(); if ( dirty ) { dirty = false; held = - 1; pose( 0, 0 ); } draw( 0 ); editor.dots(); return; }
  if ( state.play ) { time = talk.clock() ?? time + dt; slide(); } if ( state.spin ) spin += dt * 0.42;
  if ( stale && now > stale && state.auto ) outline(); controls.update(); aim(); const f = Math.floor( time * hold() + 1e-6 );
  if ( f !== held || dirty ) { held = f; dirty = false; listenAt( f / hold() ); pose( f, f / hold() ); }
  draw( spin );
}
// with a skirt the picture waits for the cloth: slower than real time on a busy PC, but never skipping
function clothLoop( dt, now ) {
  if ( moving ) return; const slow = Math.min( dt, 1 / 30 ), h = hold(); if ( state.play ) { time = talk.clock() ?? time + slow; calm = 0; slide(); } if ( state.spin ) spin += slow * 0.42;
  if ( stale && now > stale && state.auto ) outline(); controls.update(); aim(); if ( dirty ) { dirty = false; calm = 0; held = - 1; } if ( wear.wind ) calm = 0;
  const f = Math.floor( time * h + 1e-6 ), go = state.play ? f !== held : calm < 120; if ( ! go ) return draw( spin ); held = f; calm ++; light( f ); listenAt( f / h );
  if ( state.play && dt < 1 ) { pace = pace ? pace * 0.95 + slow / dt * 0.05 : slow / dt; $( 'skirtRate' ).textContent = pace > 0.9 ? '' : `布の計算待ちで、画面は実際の${ Math.round( pace * 100 ) }%の速さです。書き出す動画は正しい速さになります。`; }
  moving = skirt.step( f / h, state.play ? 1 / h : 1 / 60 ).then( () => { if ( ! skirt?.surf ) return; skirt.show(); if ( ! busy ) draw( spin ); if ( skirt.torn ) { skirt.torn = false; say( '布が乱れたので、整え直しました。' ); setTimeout( say, 3000 ); } } ).catch( clothFailed ).finally( () => { moving = null; } );
}
function clothFailed( e ) { console.error( e ); skirt?.dispose(); skirt = null; wear.on = false; points = null; refresh(); say( e.message === 'NO_WEBGPU' ? 'このブラウザでは布の計算ができません。新しいChromeかEdgeで開いてください。' : '布の計算が止まったため、スカートを外しました。' ); }
let asked = 0; async function dress( cut = true ) { // puts the skirt on, takes it off, or cuts it again
  const mine = ++ asked; if ( busy || ! avatar ) return; busy = true; if ( wear.on ) say( 'スカートを着せています…' );
  try {
    await moving; await new Promise( ( r ) => setTimeout( r, 30 ) );
    if ( ! wear.on ) { skirt?.dispose(); skirt = null; } else if ( ! skirt ) { skirt = await Skirt.make( avatar, stage.turntable, wear ); skirt.setLook( state.look ); skirt.show(); } else if ( cut ) await skirt.dress();
    say();
  } catch ( e ) { clothFailed( e ); } finally { busy = false; points = null; pace = 0; held = - 1; refresh(); } if ( mine !== asked ) return dress();
}

// ---------- opening a file
const NOTE = {
  bones: 'このモデルには骨（ボーン）が入っていません。見た目の変更と書き出しはできますが、足は直せません。',
  clips: 'このモデルには動きが入っていません。ゆれるだけの待機ポーズで表示しています。足を直すには、歩くなどの動きが入ったファイルを使ってください。',
  feet: '足の骨を見つけられませんでした。足直しは使えません。',
};
function why( e ) {
  if ( e.message === 'NO_MESH' ) return '形のデータ（メッシュ）が入っていないため、表示できません。';
  if ( /Failed to load buffer|load texture|fetch/i.test( e.message ) ) return '別のファイルに分かれているため読み込めません。1つにまとまったGLBファイルを使ってください。';
  return 'GLBファイルとして読み込めませんでした。壊れているか、別の形式の可能性があります。';
}
async function open( file ) {
  if ( ! file ) return; const mine = ++ chosen; while ( busy ) { await new Promise( ( r ) => setTimeout( r, 100 ) ); if ( mine !== chosen ) return; } if ( ! /\.(glb|gltf|vrm)$/i.test( file.name ) ) return say( 'GLBファイルを選んでください。' );
  say( '読み込み中…' ); busy = true; await new Promise( ( r ) => setTimeout( r, 30 ) );
  try {
    const next = await Avatar.parse( await file.arrayBuffer(), renderer ); sways.on = false; plainFile = null; after = null; if ( lending ) { lending.avatar.dispose(); lending = null; $( 'body' ).classList.remove( 'marking' ); } wig.on = false; $( 'hairMsg' ).textContent = $( 'wigMsg' ).textContent = '';
    await moving; skirt?.dispose(); skirt = null; wear.on = false; talk.opened(); face.opened(); avatar?.dispose(); avatar = next; avatar.speech = talk.apply; stage.turntable.add( avatar.root ); fileName = file.name.replace( /\.\w+$/, '' ); feetByClip = {}; time = spin = 0; state.before = false; state.crop = 'all'; avatar.setLook( state.look ); points = null; talk.opened(); resetView();
    $( 'empty' ).hidden = true; $( 'body' ).disabled = false; $( 'name' ).textContent = file.name; say();
    const notes = ! avatar.bones.length ? [ 'bones' ] : [ ...( avatar.clips.length ? [] : [ 'clips' ] ), ...( avatar.feet.found ? [] : [ 'feet' ] ) ];
    $( 'notes' ).replaceChildren( ...notes.map( ( n ) => Object.assign( document.createElement( 'p' ), { textContent: NOTE[ n ] } ) ) );
    clipList(); refresh();
  } catch ( e ) { console.warn( e ); say( why( e ) ); } finally { busy = false; dirty = true; }
}
// ---------- bones for hair that has none
let after = null; // set while the eyes are being marked for the hair: { clip: the motion to go back to, go: what comes next }
const HAIR = { SAME_COLOUR: '髪と肌の色が近く、見分けられませんでした。このモデルの髪には骨を入れられません。', NO_STRANDS: '頭から離れて垂れている髪が見つかりませんでした。', NOT_GLB: 'GLB形式のファイルを開いたときだけ使えます。', PACKED: '圧縮されたGLBのため、骨を入れられません。' };
async function swap( bytes ) { // the same character from other bytes: everything that was set stays
  const next = await Avatar.parse( bytes, renderer, avatar ), clip = avatar.clip?.name, eyes = face.held(), mouth = talk.held(); await moving; skirt?.dispose(); skirt = null; talk.opened(); face.opened(); avatar.dispose();
  avatar = next; avatar.speech = talk.apply; stage.turntable.add( avatar.root ); avatar.setLook( state.look ); avatar.setClip( clip ); talk.opened(); talk.back( mouth ); face.back( eyes ); points = null; held = - 1; clipList();
}
const wig = { on: false, taken: null, from: '', hex: null, long: 100, size: 100 }; // the hair of another character: taken: what takeHair() gave, hex: null for the colour it came with
let lending = null; // while the eyes of the other character are marked: everything of the one who gets the hair
const LEND = { NOT_GLB: HAIR.NOT_GLB, PACKED: '圧縮されたGLBのため、髪型を変えられません。', NO_NODE: '頭の骨が見つからないため、髪型を変えられません。', NO_HAIR: '髪を見分けられませんでした。髪と肌の色が近いキャラの髪は、もらえないことがあります。', NO_HEAD: 'このキャラには頭の骨がないため、髪をもらえません。' };
async function grow( kind ) { // 'bones' for the hair that is there, a 'wig' instead of it, or 'back' to the opened file
  while ( busy ) await new Promise( ( r ) => setTimeout( r, 50 ) ); const note = $( kind === 'wig' || wig.on ? 'wigMsg' : 'hairMsg' ), was = wig.on; busy = true; $( 'body' ).disabled = true; $( 'hairMsg' ).textContent = $( 'wigMsg' ).textContent = ''; say( kind === 'back' ? '元の髪に戻しています…' : kind === 'wig' ? '髪をかぶせています…' : '髪に骨を入れています…' ); await new Promise( ( r ) => setTimeout( r, 30 ) ); let fresh = null;
  try {
    if ( kind === 'back' ) { sways.on = false; await swap( plainFile ); plainFile = null; wig.on = false; } else {
      const file = plainFile ?? avatar.source.buffer; fresh = await Avatar.parse( file, renderer, avatar ); fresh.atRest(); const bare = peel( fresh, face.held().marks );
      if ( kind === 'wig' ) { const r = await wearHair( renderer, fresh, bare, wig.taken, { hex: wig.hex, long: wig.long / 100, size: wig.size / 100 } ); await swap( r.bytes.buffer ); wig.on = true; if ( ! was ) sways.on = r.chains > 0; }
      else { const r = addHairBones( fresh, bare ); await swap( r.bytes.buffer ); $( 'hairMsg' ).textContent = `髪の束${ r.chains }本に骨を入れました。`; sways.on = true; } plainFile = file;
    } say();
  } catch ( e ) { console.warn( e ); say(); note.textContent = ( kind === 'wig' ? LEND : HAIR )[ e.message ] ?? ( kind === 'wig' ? '髪型を変えられませんでした。目の位置を直すと、うまくいくことがあります。' : '髪に骨を入れられませんでした。目の位置を直すと、うまくいくことがあります。' ); } finally { fresh?.dispose(); $( 'body' ).disabled = false; busy = false; swing(); refresh(); } if ( wear.on ) await dress( false );
}
/** first the eyes, if they are not marked yet, then go() */
function ask( go ) { if ( face.held().marks ) return go(); after = { clip: avatar.clip?.name ?? STAND, go }; say( '髪と顔を見分けるため、先に目の位置を決めます。' ); face.edit(); }
function onStage( next ) { stage.turntable.remove( avatar.root ); avatar = next; avatar.speech = talk.apply; stage.turntable.add( avatar.root ); avatar.setLook( state.look ); points = null; held = - 1; }
async function borrow( file ) { // the other character comes on stage, only to have its eyes marked
  if ( ! file ) return; while ( busy ) await new Promise( ( r ) => setTimeout( r, 50 ) ); $( 'wigMsg' ).textContent = ''; if ( ! /\.(glb|gltf|vrm)$/i.test( file.name ) ) { $( 'wigMsg' ).textContent = 'GLBファイルを選んでください。'; return; }
  live.stop(); say( '髪をもらうキャラを読み込んでいます…' ); busy = true; $( 'body' ).disabled = true; const mine = chosen; await new Promise( ( r ) => setTimeout( r, 30 ) ); let donor = null;
  try { donor = await Avatar.parse( await file.arrayBuffer(), renderer ); if ( ! donor.head || ! donor.face.w ) throw new Error( 'NO_HEAD' ); if ( mine !== chosen ) throw new Error( 'LATE' ); await moving; skirt?.dispose(); skirt = null; }
  catch ( e ) { console.warn( e ); donor?.dispose(); say(); if ( e.message !== 'LATE' ) $( 'wigMsg' ).textContent = LEND[ e.message ] ?? why( e ); return; } finally { $( 'body' ).disabled = false; busy = false; }
  lending = { avatar, clip: avatar.clip?.name ?? STAND, eyes: face.held(), mouth: talk.held(), name: $( 'name' ).textContent, crop: state.crop, skirt: wear.on, file: file.name.replace( /\.\w+$/, '' ) }; wear.on = false; talk.opened(); face.opened(); onStage( donor ); $( 'name' ).textContent = `髪をもらうキャラ：${ file.name }`; say( 'このキャラの髪をもらいます。このキャラの目の位置を決めてください。' ); await face.edit();
}
async function giveBack() { // the marks are set, or given up: the first character returns, with the hair if there is any
  const L = lending, donor = avatar, marks = face.held().marks; lending = null; let taken = null, wrong = '';
  if ( marks ) try { donor.atRest(); taken = takeHair( donor, peel( donor, marks ) ); } catch ( e ) { console.warn( e ); wrong = LEND[ e.message ] ?? '髪を取り出せませんでした。目の位置を直すと、うまくいくことがあります。'; }
  talk.opened(); face.opened(); onStage( L.avatar ); donor.dispose(); talk.back( L.mouth ); face.back( L.eyes ); $( 'name' ).textContent = L.name; state.crop = L.crop; wear.on = L.skirt; $( 'body' ).classList.remove( 'marking' ); resetView(); setClip( L.clip ); clipList(); say(); $( 'wigMsg' ).textContent = wrong;
  if ( ! taken ) { refresh(); if ( wear.on ) await dress( false ); return; } Object.assign( wig, { taken, from: L.file, hex: null, long: 100, size: 100 } ); await grow( 'wig' ); $( 'wigBox' ).scrollIntoView( { block: 'nearest' } );
}
$( 'wigFile' ).onchange = ( e ) => { const f = e.target.files[ 0 ]; e.target.value = ''; if ( f ) borrow( f ); }; $( 'wigPick' ).onclick = () => ask( () => $( 'wigFile' ).click() );
$( 'wigColor' ).onchange = ( e ) => { wig.hex = e.target.value; grow( 'wig' ); }; $( 'wigPlain' ).onclick = () => { wig.hex = null; grow( 'wig' ); };
for ( const [ id, k ] of [ [ 'wigLong', 'long' ], [ 'wigSize', 'size' ] ] ) $( id ).onchange = ( e ) => { wig[ k ] = + e.target.value; grow( 'wig' ); };
$( 'wigOff' ).onclick = () => grow( 'back' );
$( 'hairGrow' ).onclick = () => ask( () => grow( 'bones' ) ); $( 'hairBack' ).onclick = () => grow( 'back' );
const STAND = '\u0000stand'; // a value no clip can have: no clip at all, just standing and breathing
function clipList() { $( 'clip' ).replaceChildren( ...avatar.clips.map( ( c ) => new Option( clipName( c.name ), c.name ) ), ...( ! avatar.clips.length ? [ new Option( '待機', STAND ) ] : talk.mouth || face.eyes ? [ new Option( '立って話す', STAND ) ] : [] ) ); $( 'clip' ).value = avatar.clip?.name ?? STAND; }
function setClip( v ) { avatar.setClip( v === STAND ? undefined : v ); time = 0; state.before = false; $( 'loops' ).value = ''; points = null; clipList(); refresh(); }
const CLIP = { walking: '歩く', running: '走る', idle: '待機', dance: 'ダンス' }, clipName = ( n ) => CLIP[ n.toLowerCase() ] ? `${ CLIP[ n.toLowerCase() ] }（${ n }）` : n;

// ---------- panel
const press = ( box, v ) => [ ...$( box ).children ].forEach( ( b ) => b.setAttribute( 'aria-pressed', b.dataset.v === v ) );
function slider( key, label, min, max, step, show, hint, set ) {
  const l = document.createElement( 'label' ), o = document.createElement( 'output' ), i = Object.assign( document.createElement( 'input' ), { type: 'range', min, max, step } );
  l.append( label, o, i ); if ( hint ) l.append( Object.assign( document.createElement( 'small' ), { textContent: hint } ) );
  i.oninput = () => { set( + i.value ); o.textContent = show( + i.value ); dirty = true; };
  return { l, put: ( v ) => { i.value = v; o.textContent = show( v ); } };
}
const feetUI = {}, setFeet = ( patch ) => { Object.assign( feet(), patch ); state.before = false; refresh(); };
for ( const [ k, label, min, max, step, show, hint ] of FEET ) { feetUI[ k ] = slider( k, label, min, max, step, show, hint, ( v ) => setFeet( { on: true, [ k ]: v } ) ); $( 'feetSliders' ).append( feetUI[ k ].l ); }
{ const l = document.createElement( 'label' ); l.className = 'check'; feetUI.plant = Object.assign( document.createElement( 'input' ), { type: 'checkbox', onchange() { setFeet( { on: true, plant: this.checked } ); } } ); l.append( feetUI.plant, 'いつも片足を地面につける（歩き向き）' ); $( 'feetSliders' ).append( l ); }
for ( const [ k, label, v ] of CLAY ) { const s = slider( k, label, 0, 100, 1, String, '', ( x ) => { state[ k ] = x / 100; } ); s.put( v * 100 ); $( 'claySliders' ).append( s.l ); }
const wearUI = {}; for ( const [ list, box ] of [ [ CUT, 'skirtMain' ], [ FINE, 'skirtFine' ] ] ) for ( const [ k, label, min, max, step, show ] of list ) {
  const cut = [ 'len', 'flare', 'waist' ].includes( k ); wearUI[ k ] = slider( k, label, min, max, step, show, '', ( v ) => { wear[ k ] = v; if ( ! cut ) { skirt?.fabric(); refresh(); } } ); if ( cut ) wearUI[ k ].l.querySelector( 'input' ).onchange = () => dress(); $( box ).append( wearUI[ k ].l );
}
const sizeUI = slider( 'size', 'キャラの大きさ', 40, 200, 1, ( v ) => Math.round( v ) + '%', '100%なら、動きの間ずっと画面からはみ出しません', ( v ) => { state.size = v / 100; } ); $( 'sizeBox' ).append( sizeUI.l );
const button = ( v, t ) => { const b = Object.assign( document.createElement( 'button' ), { type: 'button', textContent: t } ); b.dataset.v = v; return b; };
$( 'fabric' ).append( ...Object.entries( FABRIC ).map( ( [ k, [ t ] ] ) => button( k, t ) ) ); $( 'skirtColors' ).append( ...CLOTHS.map( ( [ t, c ] ) => { const b = button( c, '' ); b.title = t; b.setAttribute( 'aria-label', t ); b.style.background = c; return b; } ) );
$( 'look' ).append( ...Object.entries( LOOKS ).map( ( [ k, l ] ) => button( k, l.label ) ) ); $( 'colors' ).append( ...PLAIN.map( ( [ t, c ] ) => { const b = button( c, '' ); b.title = t; b.setAttribute( 'aria-label', t ); b.style.background = c; return b; } ) ); $( 'bg' ).append( button( 'stage', '粘土の台' ), button( 'plain', '無地' ) ); $( 'crop' ).append( button( 'all', '全身' ), button( 'bust', '上半身' ), button( 'face', '顔' ) ); $( 'shape' ).append( ...Object.entries( SHAPES ).map( ( [ k, s ] ) => button( k, `${ s[ 0 ] } ${ s[ 1 ] }×${ s[ 2 ] }` ) ) );

// ---------- talking
const near = {
  avatar: () => avatar, camera, controls, canvas, say, slider, dirty: () => { dirty = true; }, refresh: () => refresh(),
  rest() { stage.turntable.rotation.y = 0; stage.turntable.updateMatrixWorld( true ); avatar.atRest(); },
  async begin( box = 'talkBox' ) { // a close look at the face, without cloth, in the rest pose
    live.stop();    await moving; if ( skirt ) { skirt.dispose(); skirt = null; } spin = 0; state.auto = false; const f = avatar.face, y = f.w ? f.y : avatar.height * 0.85, r = f.w || 0.18; $( 'body' ).classList.add( 'marking' ); for ( const s of document.querySelectorAll( '#body section' ) ) s.classList.toggle( 'now', s.id === box );
    controls.target.set( f.x, y - r * 0.35, f.w ? f.z : 0 ); camera.position.set( f.x, y - r * 0.35, controls.target.z + r * 1.25 / Math.tan( camera.fov * Math.PI / 360 ) / Math.min( 1, camera.aspect ) ); controls.enableZoom = true; controls.update(); dirty = true;
  },
  async end( first ) { $( 'body' ).classList.remove( 'marking' ); resetView(); points = null; held = - 1; dirty = true; if ( first ) { state.crop = 'bust'; setClip( STAND ); } else { if ( ! talk.mouth && ! face.eyes && ! avatar.clip && avatar.clips.length ) avatar.setClip( avatar.clips[ 0 ].name ); clipList(); refresh(); } if ( wear.on ) await dress( false ); },
  play() { live.stop(); time = 0; state.play = true; refresh(); }, stop() { refresh(); }, tagged: ( tags ) => face.tagged( tags ),
}, talk = setupTalk( near );
const face = setupFace( {
  ...near, voiced: () => talk.on, clock: () => talk.now, span: () => span(), renderer, look: () => state.look, step: () => 1 / hold(), begin() { talk.stop(); return near.begin( 'eyeBox' ); },
  async end( first ) { if ( lending ) return giveBack(); const then = after; after = null; await near.end( first ); if ( ! then ) return; state.crop = 'all'; setClip( then.clip ); if ( face.held().marks ) await then.go(); else refresh(); },
} );
// ---------- moving with the microphone
let shown = {}; const live = talk.live = VIEW ? setupView( {
  note: ( t ) => { $( 'viewNote' ).textContent = t; },
  async load( bytes ) { await open( { name: 'live.glb', arrayBuffer: async () => bytes } ); shown = {}; },
  apply( s ) { // the settings of the other page; only what changed is worked out again
    if ( ! avatar ) return; const news = ( k ) => { const v = JSON.stringify( s[ k ] ); if ( shown[ k ] === v ) return false; shown[ k ] = v; return true; };
    if ( news( 'state' ) ) { Object.assign( state, s.state, { play: true, before: false } ); avatar.setLook( state.look ); face.wear( state.look ); points = null; }
    if ( news( 'mouth' ) ) { Object.assign( talk.set, s.mouth.set ); talk.opened(); talk.back( { ...s.mouth, voice: null, credit: '' } ); }
    if ( news( 'eyes' ) ) { face.opened(); face.back( { ...s.eyes, cues: [] } ); } if ( news( 'mood' ) ) Object.assign( face, s.mood );
    if ( news( 'clip' ) ) { avatar.setClip( s.clip ?? undefined ); points = null; } if ( news( 'feet' ) ) Object.assign( feet(), s.feet ); if ( news( 'sways' ) ) { Object.assign( sways, s.sways ); swing(); }
    if ( s.camera && news( 'camera' ) ) { camera.position.fromArray( s.camera[ 0 ] ); controls.target.fromArray( s.camera[ 1 ] ); } refresh();
  },
} ) : setupLive( {
  avatar: () => avatar, talk, face, say, slider, dirty: near.dirty, refresh: () => refresh(), idle: () => busy || talk.editing || face.editing,
  setup() {
    const { look, hold, crop, auto, size, boil, print, lump, vary } = state, { voice, credit, ...mouth } = talk.held(), { marks, blink, mood, jelly, fizz, art, power, speed, size: artSize } = face.held(), eye = { mood, blink, jelly, fizz, art, power, speed, size: artSize };
    return { state: { look, hold, crop, auto, size, boil, print, lump, vary }, mouth: { ...mouth, set: talk.set }, eyes: { marks, ...eye }, mood: eye, clip: avatar.clip?.name ?? null, feet: feet(), sways, camera: auto ? null : [ camera.position.toArray(), controls.target.toArray() ] };
  },
} );
function refresh() { // settings -> character and panel
  if ( avatar ) {
    const s = feet(), can = avatar.feet.found && !! avatar.clip; avatar.setFeet( { ...s, on: s.on && ! state.before } ); stale = performance.now() + 250;
    $( 'feet' ).hidden = ! can; $( 'glbBox' ).hidden = ! can && ! ( sways.on && avatar.clip ); $( 'glb' ).textContent = sways.on ? '髪の揺れも入れたモデルをGLBで保存' : '足を直したモデルをGLBで保存'; $( 'autoAll' ).hidden = avatar.clips.length < 2; $( 'feetOn' ).checked = s.on; for ( const [ k ] of FEET ) feetUI[ k ].put( s[ k ] ); feetUI.plant.checked = s.plant; for ( const b of $( 'compare' ).children ) b.disabled = ! s.on; // always there, so nothing below jumps
    const n = $( 'loops' ).value, D = avatar.loopSeconds; $( 'loopsLine' ).hidden = talk.on; $( 'talkOut' ).hidden = ! talk.on; if ( talk.on ) $( 'talkOut' ).textContent = `声つきの動画になります（約${ talk.span.toFixed( 1 ) }秒）`; $( 'loops' ).replaceChildren( ...[ 1, 2, 3, 4, 6, 8, 12 ].filter( ( k ) => k === 1 || k * D <= 30 ).map( ( k ) => new Option( `${ k }回（約${ ( plan( k ).frames / plan( k ).fps ).toFixed( 1 ) }秒）`, k ) ) );
    $( 'loops' ).value = n || [ 1, 2, 3, 4 ].find( ( k ) => k * D >= 3.9 ) || 4; if ( ! $( 'loops' ).value ) $( 'loops' ).selectedIndex = 0;
  }
  face.show(); live.show(); if ( avatar ) { avatar.sway.free = talk.on || live.on; const s = avatar.sway, can = !! avatar.head && avatar.face.w > 0; $( 'swayYes' ).hidden = ! s.found; $( 'hairGrow' ).hidden = ! can || !! plainFile || s.chains.some( ( c ) => c.hair ); $( 'hairBack' ).hidden = ! plainFile || !! wig.on; $( 'wigBox' ).hidden = ! can; $( 'wig' ).hidden = ! wig.on; $( 'wigHint' ).hidden = !! wig.on; $( 'wigFrom' ).textContent = `「${ wig.from }」の髪`; $( 'wigPick' ).textContent = wig.on ? '別のキャラの髪にする' : '髪をもらうキャラを選ぶ'; if ( wig.taken ) $( 'wigColor' ).value = wig.hex ?? wig.taken.hex; $( 'wigPlain' ).disabled = ! wig.hex; $( 'wigLong' ).value = wig.long; $( 'wigSize' ).value = wig.size; $( 'swayNone' ).hidden = s.found || can; $( 'hairHint' ).hidden = $( 'hairGrow' ).hidden; } $( 'swayOn' ).checked = sways.on; $( 'sway' ).hidden = ! sways.on; for ( const k in swayUI ) swayUI[ k ].put( sways[ k ] ); $( 'swayDir' ).value = sways.from; if ( avatar ) $( 'skirtBox' ).hidden = ! ( avatar.wears ??= canWear( avatar ) ); $( 'skirtOn' ).checked = wear.on; $( 'skirt' ).hidden = ! wear.on; for ( const k in wearUI ) wearUI[ k ].put( wear[ k ] ); $( 'skirtColor' ).value = wear.color; $( 'windDir' ).value = wear.dir; $( 'skirtSeg' ).value = wear.seg; $( 'skirtArms' ).checked = wear.arms;
  press( 'skirtColors', wear.color ); press( 'fabric', Object.keys( FABRIC ).find( ( k ) => Object.entries( FABRIC[ k ][ 1 ] ).every( ( [ p, v ] ) => wear[ p ] === v ) ) );
  press( 'compare', ! avatar || ! feet().on ? '' : state.before ? 'before' : 'after' ); press( 'look', state.look ); press( 'shape', state.shape ); press( 'crop', state.crop ); press( 'bg', state.bg ); press( 'colors', state.color ); $( 'plain' ).hidden = state.bg !== 'plain'; $( 'dofLine' ).hidden = state.bg === 'plain'; $( 'color' ).value = state.color; $( 'fitOn' ).checked = state.auto; sizeUI.put( state.size * 100 ); sizeUI.l.hidden = ! state.auto;
  $( 'claySliders' ).hidden = state.look !== 'clay'; $( 'hold' ).value = hold(); $( 'play' ).textContent = state.play ? '停止' : '再生'; dirty = true;
}
document.querySelectorAll( '[data-open]' ).forEach( ( b ) => { b.onclick = () => $( 'file' ).click(); } );
$( 'file' ).onchange = ( e ) => { open( e.target.files[ 0 ] ); e.target.value = ''; };
addEventListener( 'dragover', ( e ) => { e.preventDefault(); document.body.classList.add( 'drag' ); } );
addEventListener( 'dragleave', ( e ) => { if ( ! e.relatedTarget ) document.body.classList.remove( 'drag' ); } );
addEventListener( 'drop', ( e ) => { e.preventDefault(); document.body.classList.remove( 'drag' ); open( e.dataTransfer.files[ 0 ] ); } );
$( 'clip' ).onchange = ( e ) => setClip( e.target.value );
$( 'play' ).onclick = () => { state.play = ! state.play; if ( ! state.play ) talk.stop(); refresh(); };
$( 'time' ).oninput = ( e ) => { state.play = false; talk.stop(); time = Math.min( e.target.value / 1000, 0.9999 ) * span(); refresh(); };
$( 'feetOn' ).onchange = ( e ) => setFeet( { on: e.target.checked } );
$( 'feetReset' ).onclick = () => { feetByClip[ avatar.clip.name ] = { ...FEET_OFF }; state.before = false; refresh(); say(); };
$( 'auto' ).onclick = async () => { say( '足の動きを調べています…' ); await new Promise( ( r ) => setTimeout( r, 30 ) ); const r = estimate( avatar ); setFeet( r.settings ); say( r.message ); setTimeout( () => { if ( $( 'msg' ).textContent === r.message ) say(); }, 6000 ); };
$( 'autoAll' ).onclick = async () => {
  const now = avatar.clip.name; busy = true; const poor = [];
  try { for ( const c of avatar.clips ) { say( `足の動きを調べています…（${ clipName( c.name ) }）` ); await new Promise( ( r ) => setTimeout( r, 30 ) ); avatar.setClip( c.name ); avatar.setFeet( {} ); const r = estimate( avatar ); feetByClip[ c.name ] = r.settings; if ( ! r.settings.on ) poor.push( clipName( c.name ) ); } }
  finally { avatar.setClip( now ); state.before = false; busy = false; refresh(); }
  say( `${ avatar.clips.length }つの動きを調べて合わせました。${ poor.length ? `「${ poor.join( '」「' ) }」は今より良くできなかったため、元のままです。` : '' }` );
};
$( 'compare' ).onclick = ( e ) => { if ( e.target.dataset.v ) { state.before = e.target.dataset.v === 'before'; refresh(); } };
$( 'look' ).onclick = ( e ) => { if ( e.target.dataset.v ) { state.look = e.target.dataset.v; avatar.setLook( state.look ); face.wear( state.look ); skirt?.setLook( state.look ); refresh(); } };
$( 'shape' ).onclick = ( e ) => { if ( e.target.dataset.v ) { state.shape = e.target.dataset.v; refresh(); fit(); } };
const sways = { on: false, soft: 1, wind: 0, from: 'front' }; function swing() { if ( avatar ) { Object.assign( avatar.sway.set, sways ); if ( ! sways.on ) avatar.sway.still(); avatar.sway.forget(); } held = - 1; dirty = true; stale = performance.now() + 250; }
const swayUI = {}; for ( const [ k, label, lo, hi, step, show ] of [ [ 'soft', 'やわらかさ', 0.4, 2.5, 0.1, ( v ) => Math.round( v * 100 ) + '%' ], [ 'wind', '風の強さ', 0, 1.5, 0.1, ( v ) => v ? Math.round( v * 100 ) + '%' : 'なし' ] ] ) { swayUI[ k ] = slider( k, label, lo, hi, step, show, '', ( v ) => { sways[ k ] = v; } ); $( 'swayCut' ).append( swayUI[ k ].l ); swayUI[ k ].l.querySelector( 'input' ).onchange = swing; }
$( 'swayOn' ).onchange = ( e ) => { sways.on = e.target.checked; swing(); refresh(); }; $( 'swayDir' ).onchange = ( e ) => { sways.from = e.target.value; swing(); };
$( 'skirtOn' ).onchange = ( e ) => { wear.on = e.target.checked; refresh(); dress( false ); }; $( 'skirtReset' ).onclick = () => dress();
$( 'fabric' ).onclick = ( e ) => { if ( e.target.dataset.v ) { Object.assign( wear, FABRIC[ e.target.dataset.v ][ 1 ] ); skirt?.fabric(); refresh(); } };
$( 'skirtColors' ).onclick = ( e ) => { if ( e.target.dataset.v ) { wear.color = e.target.dataset.v; skirt?.color(); refresh(); } }; $( 'skirtColor' ).oninput = ( e ) => { wear.color = e.target.value; skirt?.color(); press( 'skirtColors', wear.color ); };
$( 'windDir' ).onchange = ( e ) => { wear.dir = e.target.value; refresh(); }; $( 'skirtSeg' ).onchange = ( e ) => { wear.seg = + e.target.value; dress(); }; $( 'skirtArms' ).onchange = ( e ) => { wear.arms = e.target.checked; refresh(); };
$( 'hold' ).onchange = ( e ) => { state.hold[ state.look ] = + e.target.value; refresh(); };
$( 'dof' ).onchange = ( e ) => { state.dof = e.target.checked; }; $( 'spin' ).onchange = ( e ) => { state.spin = e.target.checked; if ( ! state.spin ) spin = 0; };
$( 'view' ).onclick = () => { spin = 0; resetView(); refresh(); };
$( 'bg' ).onclick = ( e ) => { if ( e.target.dataset.v ) { state.bg = e.target.dataset.v; refresh(); } };
$( 'colors' ).onclick = ( e ) => { if ( e.target.dataset.v ) { state.color = e.target.dataset.v; refresh(); } };
$( 'color' ).oninput = ( e ) => { state.color = e.target.value; press( 'colors', state.color ); }; $( 'shadow' ).onchange = ( e ) => { state.shadow = e.target.checked; };
$( 'crop' ).onclick = ( e ) => { if ( e.target.dataset.v ) { state.crop = e.target.dataset.v; state.auto = true; points = null; refresh(); aim(); } };
$( 'fitOn' ).onchange = ( e ) => { state.auto = e.target.checked; aim(); refresh(); };
// with automatic framing the wheel changes the size; moving the picture sideways takes over by hand
canvas.addEventListener( 'wheel', ( e ) => { if ( ! state.auto || ! avatar ) return; e.preventDefault(); state.size = Math.min( 2, Math.max( 0.4, state.size * Math.exp( - e.deltaY * 0.0008 ) ) ); sizeUI.put( state.size * 100 ); }, { passive: false } );
let panning = false; canvas.addEventListener( 'pointerdown', ( e ) => { panning = e.button === 2 || e.button === 1 || e.ctrlKey || e.shiftKey || e.metaKey || ! e.isPrimary; if ( panning && state.auto && avatar ) { state.auto = false; controls.enableZoom = true; refresh(); } }, { capture: true } );

// ---------- export
const save = ( blob, name ) => { const a = Object.assign( document.createElement( 'a' ), { href: URL.createObjectURL( blob ), download: name } ); a.click(); setTimeout( () => URL.revokeObjectURL( a.href ), 60000 ); };
// whole loops in whole held frames: the clip is stretched by less than half a held frame so that the end meets the start
function plan( loops ) { const h = hold(), fps = h === 60 ? 60 : 24; if ( talk.on ) { const poses = Math.ceil( talk.span * h ); return { fps, poses, each: fps / h, frames: poses * fps / h, seconds: poses / h }; } // as long as the voice
  const seconds = avatar.loopSeconds * loops, poses = Math.max( 1, Math.round( seconds * h ) ); return { fps, poses, each: fps / h, frames: poses * fps / h, seconds }; }
async function exportVideo( loops, onProgress = () => {}, signal = {} ) {
  live.stop();  const [ , w, h ] = SHAPES[ state.shape ], p = plan( loops ), codec = await pickCodec( w, h, p.fps ); if ( ! codec ) throw new Error( 'NO_ENCODER' );
  talk.stop(); busy = true; const speaking = talk.on, at = ( t ) => { talk.now = speaking && t >= 0 ? t : null; face.now = Math.max( 0, t ); };
  try {
    face.period = p.seconds; await moving; setSize( w, h ); if ( stale ) outline(); aim(); let shown = - 1;
    // the cloth first runs through the end of the loop; its shapes there are blended into the last frames, so end and start meet
    const each = p.seconds / p.poses, tail = speaking ? 0 : Math.min( Math.round( 0.5 / each ), Math.floor( p.poses / 3 ) ), lead = [];
    if ( skirt ) { skirt.period = p.seconds; for ( let k = - Math.max( tail, Math.ceil( 2 / each ) ); k < 0; k ++ ) { if ( signal.stop ) return null; at( - 1 ); await skirt.step( k * each, each ); if ( k >= - tail ) lead.push( skirt.positions.slice() ); } }
    return await encodeVideo( { canvas, width: w, height: h, fps: p.fps, frames: p.frames, codec, signal, onProgress, sound: speaking ? talk.voice.sound : null, async draw( i ) {
      const k = Math.floor( i / p.each ); if ( k !== shown ) { shown = k; at( k / p.poses * p.seconds ); if ( ! skirt ) pose( k, k / p.poses * p.seconds ); else {
        light( k ); await skirt.step( k * each, each ); const j = k - ( p.poses - tail ), now = skirt.positions, w = THREE.MathUtils.smoothstep( ( j + 1 ) / ( tail + 1 ), 0, 1 );
        skirt.show( j < 0 ? undefined : now.map( ( v, n ) => v + ( lead[ j ][ n ] - v ) * w ) );
      } }
      draw( spin + ( state.spin ? i / p.frames * Math.PI * 2 : 0 ) );
    } } );
  } finally { face.period = 0; if ( skirt ) skirt.period = 10; busy = false; dirty = true; fit(); }
}
async function exportPng() {
  const [ , w, h ] = SHAPES[ state.shape ]; busy = true;
  try { await moving; setSize( w, h ); if ( stale ) outline(); aim(); if ( skirt ) { await skirt.step( held / hold(), 1 / 60 ); skirt.show(); } else pose( held, held / hold() ); draw( spin, true ); return await new Promise( ( r ) => canvas.toBlob( r, 'image/png' ) ); } finally { busy = false; dirty = true; fit(); }
}
$( 'video' ).onclick = async () => {
  const signal = { stop: false }; $( 'cancel' ).onclick = () => { signal.stop = true; }; $( 'busy' ).hidden = false; $( 'bar' ).value = 0; $( 'busyText' ).textContent = '動画を作っています…'; $( 'cancel' ).focus(); say();
  try {
    const t0 = performance.now(), blob = await exportVideo( + $( 'loops' ).value, ( x ) => { $( 'bar' ).value = x; const left = ( performance.now() - t0 ) / x * ( 1 - x ) / 1000; $( 'busyText' ).textContent = `動画を作っています… ${ Math.round( x * 100 ) }%（残り約${ Math.ceil( left ) }秒）`; }, signal );
    if ( blob ) { save( blob, `${ fileName }_${ talk.on ? 'talk_' : '' }${ state.shape }.mp4` ); say( '動画を保存しました。' ); } else say( '中止しました。' );
  } catch ( e ) { console.error( e ); say( e.message === 'NO_AUDIO_ENCODER' ? 'このブラウザでは声を入れられません。新しいChromeで開いてください。' : e.message === 'NO_ENCODER' ? 'このブラウザでは動画を作れません。新しいChromeかEdgeで開いてください。' : '動画を作れませんでした。くり返しを減らすか、ブラウザを開き直して試してください。' ); }
  $( 'busy' ).hidden = true;
};
$( 'png' ).onclick = async () => { const b = await exportPng(); if ( b ) { save( b, `${ fileName }.png` ); say( '画像を保存しました。' ); } else say( '画像を作れませんでした。' ); };

function exportGlb() { live.stop(); busy = true; const after = avatar.after; avatar.after = null; try { return bakeGlb( avatar, feetByClip, sways.on ); } finally { avatar.after = after; busy = false; refresh(); } }
$( 'glb' ).onclick = async () => {
  if ( ! sways.on && ! avatar.clips.some( ( c ) => feetByClip[ c.name ]?.on ) ) return say( 'まだ足を直していません。先に「自動で合わせる」を押してください。' );
  say( 'モデルを作っています…' ); await new Promise( ( r ) => setTimeout( r, 30 ) );
  try {
    const r = exportGlb(); save( new Blob( [ r.bytes ], { type: 'model/gltf-binary' } ), `${ fileName }_fixed.glb` );
    say( `モデルを保存しました。${ r.swung ? '髪や裾の揺れは、すべての動きに入っています。' : '' }${ r.fixed.length ? `足を直した動き：${ r.fixed.map( clipName ).join( '、' ) }` : '' }${ ! r.fixed.length ? '' : r.untouched.length ? `／足が元のままの動き：${ r.untouched.map( clipName ).join( '、' ) }` : '' }` );
  } catch ( e ) { console.error( e ); say( e.message === 'NOT_GLB' ? 'GLB形式のファイルを開いたときだけ保存できます。' : 'モデルを保存できませんでした。' ); }
};

renderer.domElement.addEventListener( 'webglcontextlost', ( e ) => { e.preventDefault(); say( '表示が止まりました。ページを開き直してください。' ); } );
new ResizeObserver( () => { if ( ! busy ) { fit(); dirty = true; } } ).observe( $( 'stage' ) );
fit(); resetView(); refresh(); requestAnimationFrame( loop );
window.__app = { ready: true, live, renderer, state, wear, talk, face, dress, setClip, open, get skirt() { return skirt; }, get pace() { return pace; }, feet, setFeet, measure: () => measure( avatar ), estimate: () => estimate( avatar ), exportVideo, exportPng, exportGlb, refresh, outline, aim, get points() { return points; }, pose, draw, setSize, camera, controls, get avatar() { return avatar; }, get busy() { return busy; }, set busy( v ) { busy = v; } };
