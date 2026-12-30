// "Make it talk": marking the mouth on the picture, getting a voice, and playing both together.
import * as THREE from 'three';
import { Mouth, lipCurve } from './mouth.js';
import { restPositions } from './geometry.js';
import { voices, speak, decode, listen, RATE } from './voice.js';

const $ = ( id ) => document.getElementById( id ), TAIL = 0.5, LONGEST = 180;
const ASK = {
  shut: [ '口の左はしをクリックしてください', '口の右はしをクリックしてください', '唇の合わせ目の、まん中をクリックしてください' ],
  open: [ '開いた口の左はしをクリックしてください', '開いた口の右はしをクリックしてください', '上の唇（くちばし）のふちの、まん中をクリックしてください', '下の唇（くちばし）のふちの、まん中をクリックしてください' ],
};

/** app: { avatar(), stage, camera, controls, canvas, say, slider, dirty(), begin(), end( done ), play(), stop(), refresh() } */
export function setupTalk( app ) {
  const T = { editing: false, mouth: null, now: null, set: { size: 1, move: 1, arms: 0, teeth: true, speed: 1 }, voice: null, label: '', live: null }; // live: the microphone, see live.js
  let kind = 'shut', marks = [], line = null, lower = null, skin = null, before = null, preview = 0, audio = null, source = null, started = 0, mode = 'text', people = null, turn = 0;
  const say = app.say, wait = () => new Promise( ( r ) => setTimeout( r, 30 ) );

  // ---------- marking the mouth
  function restSkin() { // what the mouse can hit: the untouched skin, in the rest pose
    const g = new THREE.Group(); for ( const { mesh, sourceGeometry: s } of app.avatar().parts ) { const had = mesh.geometry, b = new THREE.BufferGeometry(); mesh.geometry = s; b.setAttribute( 'position', new THREE.BufferAttribute( restPositions( mesh ), 3 ) ); mesh.geometry = had; b.setIndex( s.index ); g.add( new THREE.Mesh( b, new THREE.MeshBasicMaterial( { side: THREE.DoubleSide } ) ) ); } g.updateMatrixWorld( true ); return g;
  }
  const ray = new THREE.Raycaster(), hit = () => ray.intersectObjects( skin.children )[ 0 ]?.point.toArray() ?? null;
  const under = ( e ) => { const r = app.canvas.getBoundingClientRect(); ray.setFromCamera( new THREE.Vector2( ( e.clientX - r.left ) / r.width * 2 - 1, 1 - ( e.clientY - r.top ) / r.height * 2 ), app.camera ); return hit(); };
  const front = ( x, y, z ) => { ray.set( new THREE.Vector3( x, y, 9 ), new THREE.Vector3( 0, 0, - 1 ) ); return hit() ?? [ x, y, z ]; };
  function complete() { // the points in between follow from the ones that were clicked
    const [ l, r ] = [ marks[ 0 ], marks[ 1 ] ].sort( ( a, b ) => a[ 0 ] - b[ 0 ] ), fill = ( c ) => { const f = lipCurve( [ l, c, r ] ), m = ( a ) => { const x = ( a[ 0 ] + c[ 0 ] ) / 2; return front( x, f( x ), ( a[ 2 ] + c[ 2 ] ) / 2 ); }; return [ m( l ), c, m( r ) ]; };
    if ( r[ 0 ] - l[ 0 ] < 0.006 ) { marks = []; say( '左はしと右はしが近すぎます。もう一度クリックしてください。' ); return; }
    const inside = ( c ) => { const g = ( r[ 0 ] - l[ 0 ] ) * 0.15, x = THREE.MathUtils.clamp( c[ 0 ], l[ 0 ] + g, r[ 0 ] - g ); return x === c[ 0 ] ? c : front( x, c[ 1 ], c[ 2 ] ); };
    line = [ l, ...fill( inside( marks[ 2 ] ) ), r ]; lower = kind === 'open' ? fill( inside( marks[ 3 ] ) ).map( ( p, i ) => { const e = i === 1 ? null : i ? r : l; return e ? front( p[ 0 ], e[ 1 ] + ( marks[ 3 ][ 1 ] - e[ 1 ] ) * 0.7, p[ 2 ] ) : p; } ) : null; preview = kind === 'open' ? 0 : 0.7; build();
  }
  function build() {
    T.mouth?.dispose(); T.mouth = null; app.rest();
    try { T.mouth = new Mouth( app.avatar(), { open: kind === 'open', line, lower, teeth: T.set.teeth } ); T.mouth.size = T.set.size; } catch ( e ) { console.warn( e ); say( e.message === 'NO_SKIN' ? 'そこには口を作れませんでした。やり直してください。' : '口を作れませんでした。' ); }
    app.dirty(); show();
  }
  const handles = () => line ? [ ...line.map( ( p, i ) => [ line, i ] ), ...( lower ? lower.map( ( p, i ) => [ lower, i ] ) : [] ) ] : marks.map( ( p, i ) => [ marks, i ] );
  function dots() { // keeps the round handles on top of the picture
    const box = $( 'dots' ), H = T.editing ? handles() : []; while ( box.children.length > H.length ) box.lastChild.remove(); while ( box.children.length < H.length ) box.append( grip() );
    const r = app.canvas.getBoundingClientRect(), s = $( 'stage' ).getBoundingClientRect(), v = new THREE.Vector3(); H.forEach( ( [ list, i ], k ) => { v.fromArray( list[ i ] ).project( app.camera ); const b = box.children[ k ]; b.style.left = r.left - s.left + ( v.x + 1 ) / 2 * r.width + 'px'; b.style.top = r.top - s.top + ( 1 - v.y ) / 2 * r.height + 'px'; b.classList.toggle( 'low', list === lower ); } );
  }
  function grip() {
    const b = Object.assign( document.createElement( 'button' ), { type: 'button', ariaLabel: '口の点' } ), mine = () => handles()[ [ ...$( 'dots' ).children ].indexOf( b ) ];
    const put = ( p ) => { const [ list, i ] = mine(); if ( ! p || ! line ) return; const L = line, all = list === line ? L : [ L[ 0 ], ...lower, L[ 4 ] ], k = list === line ? i : i + 1, g = 0.001; if ( k && p[ 0 ] < all[ k - 1 ][ 0 ] + g || k < 4 && p[ 0 ] > all[ k + 1 ][ 0 ] - g ) return; if ( lower && list === line && ( i === 0 && p[ 0 ] > lower[ 0 ][ 0 ] - g || i === 4 && p[ 0 ] < lower[ 2 ][ 0 ] + g ) ) return; list[ i ] = p; };
    b.onpointerdown = ( e ) => { e.preventDefault(); b.focus(); b.setPointerCapture( e.pointerId ); b.onpointermove = ( m ) => put( under( m ) ); b.onpointerup = b.onpointercancel = () => { b.onpointermove = b.onpointerup = b.onpointercancel = null; if ( line ) build(); }; };
    b.onkeydown = ( e ) => { const d = { ArrowLeft: [ - 1, 0 ], ArrowRight: [ 1, 0 ], ArrowUp: [ 0, 1 ], ArrowDown: [ 0, - 1 ] }[ e.key ]; if ( ! d || ! line ) return; e.preventDefault(); const [ list, i ] = mine(), p = list[ i ], s = ( line[ 4 ][ 0 ] - line[ 0 ][ 0 ] ) * 0.01; put( front( p[ 0 ] + d[ 0 ] * s, p[ 1 ] + d[ 1 ] * s, p[ 2 ] ) ); }; b.onkeyup = ( e ) => { if ( e.key.startsWith( 'Arrow' ) && line ) build(); };
    return b;
  }
  let down = null; app.canvas.addEventListener( 'pointerdown', ( e ) => { down = e.button === 0 ? [ e.clientX, e.clientY ] : null; } );
  app.canvas.addEventListener( 'pointerup', ( e ) => { // a click, not a turn of the camera
    if ( ! T.editing || ! down || line || Math.hypot( e.clientX - down[ 0 ], e.clientY - down[ 1 ] ) > 5 ) return; const p = under( e ); if ( ! p ) return; marks.push( p ); say(); if ( marks.length === ASK[ kind ].length ) complete(); show();
  } );
  async function edit() {
    if ( T.editing ) return; stop(); await app.begin(); before = T.mouth ? { kind, line, lower } : null; T.mouth?.dispose(); T.mouth = null; T.editing = true; app.rest(); skin = restSkin(); marks = []; preview = 0;
    if ( line ) build(); show(); $( 'talkBox' ).scrollIntoView( { block: 'nearest' } );
  }
  async function finish( keep ) {
    if ( ! keep ) { T.mouth?.dispose(); T.mouth = null; line = lower = null; if ( before ) { ( { kind, line, lower } = before ); build(); } } const first = keep && ! before;
    T.editing = false; skin.traverse( ( o ) => o.geometry?.dispose() ); skin = null; marks = []; preview = 0; say(); await app.end( first ); show(); dots();
  }
  $( 'mouthSet' ).onclick = edit; $( 'mouthDone' ).onclick = () => finish( true ); $( 'mouthQuit' ).onclick = () => finish( false );
  $( 'mouthAgain' ).onclick = () => { T.mouth?.dispose(); T.mouth = null; marks = []; line = lower = null; app.dirty(); show(); };
  $( 'mouthKind' ).onclick = ( e ) => { if ( e.target.dataset.v && e.target.dataset.v !== kind ) { kind = e.target.dataset.v; $( 'mouthAgain' ).onclick(); } };
  $( 'mouthOff' ).onclick = async () => { stop(); await app.begin(); app.rest(); T.mouth?.dispose(); T.mouth = null; line = lower = null; await app.end( false ); show(); };
  $( 'mouthTry' ).oninput = ( e ) => { preview = e.target.value / 100; app.dirty(); };

  // ---------- the voice
  async function use( make, label, note = '' ) {
    const mine = ++ turn; stop(); say( '声を用意しています…' ); $( 'say' ).disabled = true; await wait();
    try { const v = await make(); if ( mine !== turn ) return; if ( v.sound.duration > LONGEST ) return say( `長すぎます。${ LONGEST / 60 }分までの声を使ってください。` ); T.voice = v; T.label = label; app.tagged?.( v.tags ?? [] ); $( 'credit' ).textContent = note; say(); app.refresh(); } catch ( e ) { console.warn( e ); if ( mine === turn ) say( e.message === 'NO_WORDS' ? '話す言葉を書いてください。' : e.message.startsWith( 'ENGINE' ) || e instanceof TypeError ? 'VOICEVOXで声を作れませんでした。VOICEVOXが起動しているか確かめてください。' : 'この音声ファイルは読み込めませんでした。' ); } finally { $( 'say' ).disabled = false; show(); }
  }
  async function engine() { if ( people ) return; try { people = await voices(); $( 'who' ).replaceChildren( ...people.map( ( p ) => new Option( p.name, p.id ) ) ); } catch { people = null; } show(); }
  $( 'voiceKind' ).onclick = ( e ) => { if ( e.target.dataset.v ) { mode = e.target.dataset.v; if ( mode === 'text' ) engine(); show(); } }; $( 'engineTry' ).onclick = engine;
  $( 'say' ).onclick = () => { const text = $( 'words' ).value.trim(), id = + $( 'who' ).value, p = people?.find( ( x ) => x.id === id ); if ( ! text ) return say( '話す言葉を書いてください。' ); if ( p ) use( () => speak( text, id, T.set.speed ), p.name, `公開するときは「VOICEVOX:${ p.who }」と書いてください。使ってよい範囲は声ごとに違うので、その声の利用規約も確かめてください。` ); };
  $( 'soundPick' ).onclick = () => $( 'soundFile' ).click(); $( 'soundFile' ).onchange = ( e ) => { const f = e.target.files[ 0 ]; e.target.value = ''; if ( f ) file( f ); };
  const file = ( f ) => use( async () => { const sound = await decode( await f.arrayBuffer() ); return { sound, track: listen( sound ) }; }, f.name );

  // ---------- playing
  function play() {
    if ( ! T.on ) return; stop(); audio ??= new AudioContext( { sampleRate: RATE } ); audio.resume(); source = audio.createBufferSource(); source.buffer = T.voice.sound; source.connect( audio.destination ); started = audio.currentTime + 0.12; source.start( started ); app.play(); show();
  }
  function stop() { if ( ! source ) return; try { source.stop(); } catch {} source = null; show(); }
  $( 'hear' ).onclick = () => { if ( source ) { stop(); app.stop(); } else play(); };

  const size = app.slider( 'talkSize', '口の開き具合', 30, 200, 1, ( v ) => Math.round( v ) + '%', '', ( v ) => { T.set.size = v / 100; if ( T.mouth ) { T.mouth.size = T.set.size; T.mouth.set( T.mouth.open, T.mouth.wide, true ); } } );
  const move = app.slider( 'talkMove', '頭の動き', 0, 200, 1, ( v ) => v ? Math.round( v ) + '%' : 'なし', '', ( v ) => { T.set.move = v / 100; } );
  const arms = app.slider( 'talkArms', '腕を下ろす', 0, 80, 1, ( v ) => v ? v + '°' : 'なし', '「立って話す」のときの腕です', ( v ) => { T.set.arms = v; app.avatar().arms = v; } );
  const pace = app.slider( 'talkSpeed', '話す速さ', 60, 150, 1, ( v ) => v + '%', '', ( v ) => { T.set.speed = v / 100; } );
  $( 'talkSliders' ).append( size.l, move.l, arms.l ); $( 'paceBox' ).append( pace.l ); $( 'teeth' ).onchange = ( e ) => { T.set.teeth = e.target.checked; if ( T.mouth ) { T.mouth.withTeeth = T.set.teeth; T.mouth.shape.teeth = T.set.teeth; T.mouth.set( T.mouth.open, T.mouth.wide, true ); } app.dirty(); };

  function show() {
    const E = T.editing, done = !! line, asks = ASK[ kind ]; $( 'mouthEdit' ).hidden = ! E; $( 'mouthLine' ).hidden = E; $( 'mouthSet' ).textContent = T.mouth ? '口の位置を直す' : '口の位置を決める'; $( 'mouthOff' ).hidden = ! T.mouth; $( 'talk' ).hidden = E || ! T.mouth; document.body.classList.toggle( 'marking', E );
    $( 'mouthAsk' ).textContent = done ? '白い点を動かして、唇に合わせられます。' : asks[ Math.min( marks.length, asks.length - 1 ) ]; $( 'mouthTryBox' ).hidden = ! done; $( 'mouthTry' ).value = preview * 100; $( 'mouthDone' ).disabled = ! T.mouth; $( 'mouthAgain' ).disabled = ! marks.length && ! done;
    for ( const b of $( 'mouthKind' ).children ) b.setAttribute( 'aria-pressed', b.dataset.v === kind ); for ( const b of $( 'voiceKind' ).children ) b.setAttribute( 'aria-pressed', b.dataset.v === mode );
    $( 'voiceText' ).hidden = mode !== 'text' || ! people; $( 'voiceNone' ).hidden = mode !== 'text' || !! people; $( 'voiceFile' ).hidden = mode !== 'file'; if ( mode !== 'text' ) $( 'credit' ).hidden = true; else $( 'credit' ).hidden = ! $( 'credit' ).textContent;
    $( 'hear' ).disabled = ! T.voice; $( 'hear' ).textContent = source ? '止める' : '聞いてみる'; $( 'voiceName' ).textContent = T.voice ? `${ T.label }・${ T.voice.sound.duration.toFixed( 1 ) }秒` : 'まだ声がありません'; size.put( T.set.size * 100 ); move.put( T.set.move * 100 ); arms.put( T.set.arms ); pace.put( T.set.speed * 100 ); $( 'teeth' ).checked = T.set.teeth; $( 'teethLine' ).hidden = kind === 'open';
  }

  Object.defineProperties( T, Object.getOwnPropertyDescriptors( { // keeps the getters
    edit, finish, build, play, stop, show, dots, use, file, engine,
    mark: ( k, points ) => { kind = k; marks = points; line = lower = null; complete(); show(); }, // for tests
    get line() { return line; }, get lower() { return lower; },
    get on() { return !! T.mouth && !! T.voice && ! T.editing && ! T.live?.on; }, get span() { return T.voice.sound.duration + TAIL; }, get playing() { return !! source; },
    /** seconds into the voice while it is heard, else null */
    clock() { if ( ! source ) return null; const t = audio.currentTime - started - ( audio.outputLatency || 0 ); if ( t < T.span ) return Math.max( 0, t ); stop(); return null; },
    /** mouth and head for the moment T.now; called for every pose */
    apply( avatar ) {
      if ( ! T.mouth ) return; if ( T.live?.on && ! T.editing ) { T.mouth.set( T.live.open, T.live.wide ); avatar.lean( T.live.nod, T.live.tilt ); return; } const t = T.now, k = T.voice?.track; if ( T.editing || t === null || ! k ) { T.mouth.set( preview, 0 ); return; }
      T.mouth.set( ...k.at( t ) ); const b = k.body( t ), on = Math.min( 1, Math.max( 0, Math.min( t / 0.4, ( k.end + 0.5 - t ) / 0.4 ) ) ); avatar.lean( b.nod * T.set.move, ( b.tilt + 1.2 * on * Math.sin( t * 5.2 ) ) * T.set.move );
    },
    held: () => ( { kind, line: T.mouth ? line : null, lower, voice: T.voice, credit: $( 'credit' ).textContent, arms: T.set.arms } ), back( h ) { T.voice = h.voice; $( 'credit' ).textContent = h.credit; T.set.arms = app.avatar().arms = h.arms; if ( h.line ) { kind = h.kind; line = h.line; lower = h.lower; build(); } show(); },
    opened() { stop(); T.mouth?.box?.removeFromParent(); T.mouth = null; T.editing = false; kind = 'shut'; line = lower = null; marks = []; T.voice = null; T.now = null; app.tagged?.( [] ); $( 'credit' ).textContent = ''; T.set.arms = app.avatar()?.armsDown() ?? 0; if ( app.avatar() ) app.avatar().arms = T.set.arms; show(); },
  } ) );
  return T;
}
