// "Move with your voice": the microphone drives the character on screen, and a second, transparent page shows the same
// character for streaming software. The two pages talk through serve.py on this PC; only numbers are passed on, never sound.
import { openMic } from './ear.js';
import { MOODS } from './face.js';

const $ = ( id ) => document.getElementById( id );
const post = ( path, body, type = 'application/json' ) => fetch( path, { method: 'POST', headers: { 'Content-Type': type, 'X-Live': '1' }, body } ).then( ( r ) => { if ( ! r.ok ) throw new Error( 'SERVER_' + r.status ); } );

/** app: { avatar(), talk, face, say, slider, dirty(), refresh(), setup(), idle() } */
export function setupLive( app ) {
  const L = { on: false, open: 0, wide: 0, nod: 0, tilt: 0, move: 1, viewers: 0 }; let mic = null, sending = false, model = null, sent = '', check = 0, starting = 0;
  const why = ( e ) => e.name === 'NotAllowedError' ? 'マイクの使用が許可されていません。アドレスバーの近くにあるマイクの印から許可してください。' : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'マイクが見つかりませんでした。' : e.name === 'NotReadableError' ? 'マイクを使えませんでした。ほかのアプリが使っていないか確かめてください。' : 'マイクを使えませんでした。';

  async function mics() { const L = ( await navigator.mediaDevices.enumerateDevices() ).filter( ( d ) => d.kind === 'audioinput' && d.deviceId !== 'communications' ), had = $( 'mic' ).value; $( 'mic' ).replaceChildren( ...L.map( ( d, i ) => new Option( d.label || `マイク${ i + 1 }`, d.deviceId ) ) ); if ( L.some( ( d ) => d.deviceId === had ) ) $( 'mic' ).value = had; }
  function heard( ear ) {
    const m = L.move; L.open = ear.open; L.wide = ear.wide; L.nod = ear.nod * m; L.tilt = ear.tilt * m; $( 'micLevel' ).value = ear.level; $( 'micLevel' ).classList.toggle( 'on', ear.voiced ); share();
  }
  async function start() {
    const mine = ++ starting; mic?.stop(); mic = null; app.talk.stop(); if ( ! navigator.mediaDevices?.getUserMedia ) return app.say( 'このブラウザではマイクを使えません。新しいChromeかEdgeで開いてください。' );
    try { const m = await openMic( $( 'mic' ).value, heard ); if ( mine !== starting ) return m.stop(); mic = m; mic.ear.reach = L.reach; L.on = true; mic.track.onended = () => { stop(); app.say( 'マイクが外れました。' ); }; await mics(); const id = mic.track.getSettings().deviceId; if ( id ) $( 'mic' ).value = id; app.say(); } catch ( e ) { console.warn( e ); L.on = false; app.say( why( e ) ); }
    app.refresh();
  }
  function stop() { starting ++; mic?.stop(); const was = L.on; mic = null; L.on = false; L.open = L.wide = L.nod = L.tilt = 0; $( 'micLevel' ).value = 0; if ( was ) { sent = ''; share(); app.refresh(); } }

  // ---------- passing it on to the transparent page
  async function share() {
    if ( ! L.viewers || sending || ! app.avatar() || app.idle() ) return; sending = true;
    try {
      const file = app.avatar().source.buffer; if ( model !== file ) { await post( './live/model', file, 'application/octet-stream' ); model = file; sent = ''; }
      if ( performance.now() > check || ! sent ) { check = performance.now() + 250; const s = JSON.stringify( app.setup() ); if ( s !== sent ) { await post( './live/setup', s ); sent = s; } }
      await post( './live/now', JSON.stringify( [ L.open, L.wide, L.nod, L.tilt ].map( ( v ) => Math.round( v * 1000 ) / 1000 ) ) );
    } catch ( e ) { console.warn( e ); model = null; sent = ''; await new Promise( ( r ) => setTimeout( r, 1000 ) ); } finally { sending = false; }
  }
  function watch() { // how many transparent pages are open; this also tells whether serve.py knows about them
    const s = new EventSource( './live/watch' ); s.onmessage = ( e ) => { const d = JSON.parse( e.data ); L.viewers = d.viewers; if ( d.fresh ) { model = null; sent = ''; } $( 'viewers' ).textContent = L.viewers ? '配信用の画面につながっています' : '配信用の画面は、まだ開いていません'; share(); }; s.onerror = () => { L.viewers = 0; $( 'viewers' ).textContent = 'serve.pyにつながっていません'; };
  }
  $( 'liveOn' ).onclick = () => L.on ? stop() : start(); $( 'mic' ).onchange = () => { if ( L.on ) start(); };
  $( 'viewCopy' ).onclick = async () => { const u = new URL( './?view', location.href ).href; try { await navigator.clipboard.writeText( u ); app.say( 'アドレスをコピーしました。' ); } catch { app.say( u ); } setTimeout( () => app.say(), 3000 ); };
  $( 'viewOpen' ).onclick = () => window.open( './?view', '_blank' );
  L.reach = 1; const reach = app.slider( 'reach', '声への反応', 40, 250, 5, ( v ) => v + '%', '小さな声で動かないときは上げ、雑音で動くときは下げます', ( v ) => { L.reach = v / 100; if ( mic ) mic.ear.reach = L.reach; } ), move = app.slider( 'liveMove', '頭の動き', 0, 200, 5, ( v ) => v ? v + '%' : 'なし', '', ( v ) => { L.move = v / 100; } ); reach.put( 100 ); move.put( 100 ); $( 'liveSliders' ).append( reach.l, move.l );
  addEventListener( 'keydown', ( e ) => { if ( ! L.on || e.repeat || e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test( e.target.tagName ) && e.target.type !== 'checkbox' ) return; const k = Object.keys( MOODS )[ + e.key - 1 ]; if ( k && app.face.eyes ) { app.face.mood = k; app.refresh(); check = 0; share(); } } );
  setInterval( () => { if ( L.viewers ) share(); }, 250 ); // settings also travel while the microphone is off
  watch();
  Object.defineProperty( L, 'mic', { get: () => mic } ); return Object.assign( L, { start, stop, share, mics, show() { const can = !! app.talk.mouth; $( 'live' ).hidden = ! can; $( 'liveNone' ).hidden = can; $( 'liveOn' ).textContent = L.on ? 'マイクを止める' : 'マイクで動かす'; $( 'liveOn' ).setAttribute( 'aria-pressed', L.on ); $( 'liveKeys' ).hidden = ! app.face.eyes; } } );
}

/** the transparent page: receives the character, its settings and the mouth. app: { load( bytes ), apply( setup ), note( text ) } */
export function setupView( app ) {
  const L = { on: true, open: 0, wide: 0, nod: 0, tilt: 0, got: 0, stop() {}, show() {} }; let model = 0, setup = 0, work = Promise.resolve();
  const s = new EventSource( './live/stream' ); s.onerror = () => { L.open = L.nod = 0; };
  s.onmessage = ( e ) => {
    const d = JSON.parse( e.data ); if ( d.now ) { [ L.open, L.wide, L.nod, L.tilt ] = d.now; L.got ++; } if ( ! d.model ) { app.note( 'もとの画面でキャラを開くと、ここに映ります' ); return; }
    if ( d.model !== model || d.setup !== setup ) { const fresh = d.model !== model; model = d.model; setup = d.setup; work = work.then( async () => { if ( fresh ) await app.load( await ( await fetch( './live/model' ) ).arrayBuffer() ); const r = await fetch( './live/setup' ); if ( r.ok ) await app.apply( await r.json(), fresh ); app.note( '' ); } ).catch( ( x ) => { console.warn( x ); model = 0; } ); }
  };
  return L;
}
