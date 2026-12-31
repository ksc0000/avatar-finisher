// "Eyes and expressions": marking both eyes on the picture, blinking on its own, and a few expressions.
import * as THREE from 'three';
import { Eyes } from './eyes.js';

const $ = ( id ) => document.getElementById( id ), EVERY = 3.4;
const ASK = [ 'の、左はしをクリックしてください', 'の、右はしをクリックしてください', 'の、上のふちのまん中をクリックしてください（まつげのすぐ下）', 'の、下のふちのまん中をクリックしてください' ];
// [ name, left, right, smile ]: how far each eye is shut, and whether the lids meet in an arch
export const MOODS = { open: [ 'ふつう', 0, 0, 0 ], happy: [ 'にっこり', 1, 1, 1 ], half: [ '半目', 0.42, 0.42, 0 ], wink: [ 'ウインク', 0, 1, 1 ], shut: [ '閉じる', 1, 1, 0 ] };
const rough = ( i ) => { const f = Math.sin( i * 127.1 + 3.7 ) * 43758.5453; return f - Math.floor( f ); };

/** 0 open … 1 shut at t seconds. period: the blinks fit a loop of that length; step: seconds one pose is held, so that no blink falls between two poses */
const ARTS = [ '元のまま', 'ハート', '星', '桜', '銀河', 'ぐるぐる', 'ラメ', '虹色ラメ', 'のぼる', 'ほのお', 'ひろがる', 'ふりそそぐ' ];
export function blinkAt( t, period, step = 1 / 60 ) {
  const n = Math.max( 1, Math.round( period / EVERY ) ), slot = period / n, i = Math.floor( ( ( t % period ) + period ) % period / slot ), u = ( ( t % period ) + period ) % period - slot * ( i + 0.25 + 0.4 * rough( i ) );
  const down = 0.07, hold = Math.max( 0.05, step * 1.01 ), up = 0.13, v = u < 0 ? 0 : u < down ? u / down : u < down + hold ? 1 : Math.max( 0, 1 - ( u - down - hold ) / up ); return v * v * ( 3 - 2 * v );
}

/** lids [ left, right, smile ] at t, for a list of changes [ { t, mood } ] in order of time; before the first one the mood is `first` */
export function moodAt( cues, first, t ) {
  let was = first, now = first, from = - 9; for ( const c of cues ) if ( c.t - 0.06 <= t ) { was = now; now = c.mood; from = c.t - 0.06; }
  const a = MOODS[ was ].slice( 1 ), b = MOODS[ now ].slice( 1 ); let k = Math.min( 1, ( t - from ) / 0.13 ); if ( k === 1 ) return b; k = k * k * ( 3 - 2 * k ); const at = ( i ) => a[ i ] + ( b[ i ] - a[ i ] ) * k;
  return [ at( 0 ), at( 1 ), ! ( b[ 0 ] + b[ 1 ] ) ? a[ 2 ] : ! ( a[ 0 ] + a[ 1 ] ) ? b[ 2 ] : at( 2 ) ]; // an opening eye keeps the shape it had
}
const named = ( word ) => Object.keys( MOODS ).find( ( k ) => MOODS[ k ][ 0 ] === word || word && MOODS[ k ][ 0 ].startsWith( word ) );

/** app: { voiced(), clock(), span(), avatar(), renderer, camera, canvas, say, look(), step(), dirty(), rest(), begin(), end( done ) } */
export function setupFace( app ) {
  const F = { editing: false, eyes: null, now: 0, period: 0, blink: true, jelly: 0, fizz: 0, art: 0, power: 1, size: 1, speed: 0.3, mood: 'open', cues: [] }; let marks = [], before = null, skin = null, preview = 0;
  const ray = new THREE.Raycaster(), hit = () => ray.intersectObjects( skin.children )[ 0 ]?.point.toArray() ?? null, done = () => marks.length === 8;
  const under = ( e ) => { const r = app.canvas.getBoundingClientRect(); ray.setFromCamera( new THREE.Vector2( ( e.clientX - r.left ) / r.width * 2 - 1, 1 - ( e.clientY - r.top ) / r.height * 2 ), app.camera ); return hit(); };
  function build() {
    F.eyes?.dispose(); F.eyes = null; app.rest(); const pair = [ marks.slice( 0, 4 ), marks.slice( 4 ) ];
    const bad = pair.some( ( [ l, r, t, b ] ) => r[ 0 ] - l[ 0 ] < 0.004 || t[ 1 ] - b[ 1 ] < 0.002 ) || Math.max( pair[ 0 ][ 0 ][ 0 ], pair[ 1 ][ 0 ][ 0 ] ) < Math.min( pair[ 0 ][ 1 ][ 0 ], pair[ 1 ][ 1 ][ 0 ] );
    if ( bad ) app.say( '2つの目の点の並びが合いません。点をやり直してください。' );
    else try { F.eyes = new Eyes( app.avatar(), app.renderer, pair ); F.eyes.wear( app.look() ); app.say(); } catch ( e ) { console.warn( e ); app.say( 'そこには目を作れませんでした。点をやり直してください。' ); }
    app.dirty(); show();
  }
  function dots() {
    const box = $( 'eyeDots' ), H = F.editing ? marks : [], v = new THREE.Vector3(); while ( box.children.length > H.length ) box.lastChild.remove(); while ( box.children.length < H.length ) box.append( grip() );
    const r = app.canvas.getBoundingClientRect(), s = $( 'stage' ).getBoundingClientRect(); H.forEach( ( p, k ) => { v.fromArray( p ).project( app.camera ); const b = box.children[ k ]; b.style.left = r.left - s.left + ( v.x + 1 ) / 2 * r.width + 'px'; b.style.top = r.top - s.top + ( 1 - v.y ) / 2 * r.height + 'px'; b.classList.toggle( 'low', k > 3 ); } );
  }
  function grip() {
    const b = Object.assign( document.createElement( 'button' ), { type: 'button', ariaLabel: '目の点' } ), at = () => [ ...$( 'eyeDots' ).children ].indexOf( b ), put = ( p ) => { if ( p ) { marks[ at() ] = p; app.dirty(); } };
    b.onpointerdown = ( e ) => { e.preventDefault(); b.focus(); b.setPointerCapture( e.pointerId ); b.onpointermove = ( m ) => put( under( m ) ); b.onpointerup = b.onpointercancel = () => { b.onpointermove = b.onpointerup = b.onpointercancel = null; if ( done() ) build(); }; };
    b.onkeydown = ( e ) => { const d = { ArrowLeft: [ - 1, 0 ], ArrowRight: [ 1, 0 ], ArrowUp: [ 0, 1 ], ArrowDown: [ 0, - 1 ] }[ e.key ]; if ( ! d ) return; e.preventDefault(); const p = marks[ at() ]; ray.set( new THREE.Vector3( p[ 0 ] + d[ 0 ] * 0.0008, p[ 1 ] + d[ 1 ] * 0.0008, 9 ), new THREE.Vector3( 0, 0, - 1 ) ); put( hit() ); }; b.onkeyup = ( e ) => { if ( e.key.startsWith( 'Arrow' ) && done() ) build(); };
    return b;
  }
  let down = null; app.canvas.addEventListener( 'pointerdown', ( e ) => { down = e.button === 0 ? [ e.clientX, e.clientY ] : null; } );
  app.canvas.addEventListener( 'pointerup', ( e ) => { if ( ! F.editing || ! down || done() || Math.hypot( e.clientX - down[ 0 ], e.clientY - down[ 1 ] ) > 5 ) return; const p = under( e ); if ( ! p ) return; marks.push( p ); app.say(); if ( done() ) { preview = 1; build(); } app.dirty(); show(); } );

  async function edit() {
    if ( F.editing ) return; await app.begin(); before = F.eyes ? marks.map( ( p ) => [ ...p ] ) : null; F.editing = true; app.rest(); preview = 0;
    skin = new THREE.Group(); for ( const { sourceGeometry: s } of app.avatar().parts ) { const g = new THREE.BufferGeometry(); g.setAttribute( 'position', s.attributes.aRest ); g.setIndex( s.index ); skin.add( new THREE.Mesh( g, new THREE.MeshBasicMaterial( { side: THREE.DoubleSide } ) ) ); }
    if ( ! F.eyes ) marks = []; show(); $( 'eyeBox' ).scrollIntoView( { block: 'nearest' } );
  }
  async function finish( keep ) {
    if ( ! keep ) { F.eyes?.dispose(); F.eyes = null; marks = before ?? []; if ( before ) build(); } const first = keep && ! before; F.editing = false; skin = null; app.say(); await app.end( first ); show(); dots();
  }
  $( 'eyeSet' ).onclick = edit; $( 'eyeDone' ).onclick = () => finish( true ); $( 'eyeQuit' ).onclick = () => finish( false ); $( 'eyeTry' ).oninput = ( e ) => { preview = e.target.value / 100; app.dirty(); };
  $( 'eyeAgain' ).onclick = () => { F.eyes?.dispose(); F.eyes = null; marks = []; preview = 0; app.say(); app.dirty(); show(); };
  $( 'eyeOff' ).onclick = () => { F.eyes?.dispose(); F.eyes = null; marks = []; app.dirty(); show(); };
  for ( const k of [ 'jelly', 'fizz' ] ) $( k ).oninput = ( e ) => { F[ k ] = e.target.value / 100; app.dirty(); };
  $( 'arts' ).replaceChildren( ...ARTS.map( ( t, i ) => { const b = Object.assign( document.createElement( 'button' ), { type: 'button', textContent: t } ); b.dataset.v = i; return b; } ) ); $( 'arts' ).onclick = ( e ) => { if ( e.target.dataset.v ) { const fast = ( a ) => a === 6 || a === 7, was = F.art; F.art = + e.target.dataset.v; if ( fast( F.art ) !== fast( was ) ) F.speed = fast( F.art ) ? 0.6 : 0.3; /* the whirlpool wants to run */ app.dirty(); show(); } };
  for ( const k of [ 'power', 'size', 'speed' ] ) $( 'art-' + k ).oninput = ( e ) => { F[ k ] = e.target.value / 100; app.dirty(); };
  $( 'blink' ).onchange = ( e ) => { F.blink = e.target.checked; app.dirty(); }; $( 'moods' ).onclick = ( e ) => { if ( e.target.dataset.v ) { F.mood = e.target.dataset.v; app.dirty(); show(); } };
  $( 'moods' ).replaceChildren( ...Object.entries( MOODS ).map( ( [ k, [ t ] ] ) => { const b = Object.assign( document.createElement( 'button' ), { type: 'button', textContent: t } ); b.dataset.v = k; return b; } ) );

  // ---------- changes while talking
  $( 'cueAdd' ).replaceChildren( ...Object.entries( MOODS ).map( ( [ k, [ name ] ] ) => { const b = Object.assign( document.createElement( 'button' ), { type: 'button', textContent: name } ); b.dataset.v = k; return b; } ) ); $( 'tagAdd' ).replaceChildren( ...[ ...$( 'cueAdd' ).children ].map( ( b ) => b.cloneNode( true ) ) );
  $( 'cueAdd' ).onclick = ( e ) => { const mood = e.target.dataset.v; if ( ! mood ) return; const t = F.now % app.span(); F.cues = [ ...F.cues.filter( ( c ) => Math.abs( c.t - t ) > 0.15 ), { t, mood } ].sort( ( a, b ) => a.t - b.t ); app.dirty(); show(); };
  $( 'tagAdd' ).onclick = ( e ) => { const mood = e.target.dataset.v, w = $( 'words' ); if ( ! mood ) return; w.setRangeText( `[${ MOODS[ mood ][ 0 ] }]`, w.selectionStart, w.selectionEnd, 'end' ); w.focus(); };
  const cueList = () => $( 'cues' ).replaceChildren( ...F.cues.map( ( c ) => { const li = document.createElement( 'li' ), b = Object.assign( document.createElement( 'button' ), { type: 'button', textContent: '消す', ariaLabel: `${ c.t.toFixed( 1 ) }秒の表情を消す`, onclick() { F.cues = F.cues.filter( ( x ) => x !== c ); app.dirty(); show(); } } ); li.append( `${ c.t.toFixed( 1 ) }秒から ${ MOODS[ c.mood ][ 0 ] }`, b ); return li; } ) );

  function show() {
    const voiced = app.voiced(); $( 'cueBox' ).hidden = ! voiced; $( 'tagBox' ).hidden = ! F.eyes; $( 'moodName' ).textContent = voiced ? '話し始めの表情' : '表情'; cueList();
    const n = marks.length; document.body.classList.toggle( 'marking', F.editing ); $( 'eyeEdit' ).hidden = ! F.editing; $( 'eyeLine' ).hidden = F.editing; $( 'eyeSet' ).textContent = F.eyes ? '目の位置を直す' : '目の位置を決める'; $( 'eyeOff' ).hidden = ! F.eyes; $( 'face' ).hidden = F.editing || ! F.eyes;
    $( 'eyeAsk' ).textContent = done() ? '白い点を動かして、目のふちに合わせられます。' : `${ n < 4 ? '画面の左にある目' : '次は、もう片方の目' }${ ASK[ n % 4 ] }（${ n + 1 }/8）`; $( 'eyeTryBox' ).hidden = ! F.eyes; $( 'eyeTry' ).value = preview * 100; $( 'eyeDone' ).disabled = ! F.eyes; $( 'eyeAgain' ).disabled = ! n;
    $( 'blink' ).checked = F.blink; $( 'jelly' ).value = F.jelly * 100; $( 'fizz' ).value = F.fizz * 100; $( 'artBox' ).hidden = ! F.art; $( 'art-power' ).value = F.power * 100; $( 'art-size' ).value = F.size * 100; $( 'art-speed' ).value = F.speed * 100; for ( const b of $( 'arts' ).children ) b.setAttribute( 'aria-pressed', + b.dataset.v === F.art ); for ( const b of $( 'moods' ).children ) b.setAttribute( 'aria-pressed', b.dataset.v === F.mood );
  }
  return Object.assign( F, {
    edit, finish, show, dots, build, mark: ( points ) => { marks = points; build(); }, wear: ( look ) => F.eyes?.wear( look ),
    /** lids for the moment F.now; called before every drawing */
    apply() {
      if ( ! F.eyes ) return; F.eyes.follow( app.camera, F.now, F.editing ? 0 : F.jelly, F.editing ? 0 : F.fizz, F.period, F.editing ? null : { kind: F.art, power: F.power, size: F.size, speed: F.speed } ); if ( F.editing ) return F.eyes.set( preview );
      const t = app.clock(), [ l, r, smile ] = moodAt( t === null ? [] : F.cues, F.mood, t ?? 0 ), b = F.blink && l < 0.6 && r < 0.6 && ! smile ? blinkAt( F.now, F.period || ( app.voiced() ? app.span() : 3400 ), app.step() ) : 0; F.eyes.set( l + ( 1 - l ) * b, r + ( 1 - r ) * b, smile );
    },
    /** words in brackets from the text, turned into changes */
    tagged( tags ) { F.cues = tags.map( ( g ) => ( { t: g.t, mood: named( g.word ) } ) ).filter( ( c ) => c.mood ); show(); },
    /** what was set for this face, to be put back on another copy of the same character */
    held: () => ( { marks: F.eyes ? marks : null, blink: F.blink, jelly: F.jelly, fizz: F.fizz, art: F.art, power: F.power, size: F.size, speed: F.speed, mood: F.mood, cues: F.cues } ), back( h ) { F.blink = h.blink; F.jelly = h.jelly ?? 0; F.fizz = h.fizz ?? 0; F.art = h.art ?? 0; F.power = h.power ?? 1; F.size = h.size ?? 1; F.speed = h.speed ?? 0.3; F.mood = h.mood; F.cues = h.cues; if ( h.marks ) { marks = h.marks; build(); } else show(); },
    opened() { F.eyes?.dispose(); F.eyes = null; F.editing = false; F.jelly = F.fizz = F.art = 0; F.power = F.size = 1; F.speed = 0.3; F.mood = 'open'; F.cues = []; marks = []; before = null; show(); },
  } );
}
