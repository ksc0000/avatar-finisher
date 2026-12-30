// Mouth movement for a voice. Two sources: VOICEVOX running on this PC (knows the exact time of every sound),
// or any sound file (loudness and tone). A track is a pure function of time: at( t ) -> [ open 0..1, wide -1..1 ].
const ease = ( z ) => { z = Math.min( 1, Math.max( 0, z ) ); return z * z * ( 3 - 2 * z ); };
const LEAD = 0.035; // the mouth shapes a sound slightly before it is heard

class Track {
  /** nod in degrees: one small beat per phrase; tilt: a question */
  body( t ) { let nod = 0; this.beats.forEach( ( c, i ) => { nod += Math.exp( - ( ( ( t - c - 0.05 ) / 0.15 ) ** 2 ) ) * [ 2.6, 1.3, 1.9 ][ i % 3 ]; } ); return { nod, tilt: this.ask ? 5 * ease( ( t - this.ask + 0.55 ) / 0.45 ) * ease( ( this.end + 0.9 - t ) / 0.5 ) : 0 }; }
}

// ---------- VOICEVOX
export const ENGINE = 'http://127.0.0.1:50021';
const VOWEL = { a: [ 1.0, 0.05 ], i: [ 0.32, 0.85 ], u: [ 0.30, - 0.85 ], e: [ 0.62, 0.55 ], o: [ 0.72, - 0.65 ], N: [ 0.10, 0 ], cl: [ 0.08, 0 ], pau: [ 0, 0 ] };
const SHUT = new Set( [ 'm', 'my', 'b', 'by', 'p', 'py' ] ), LIPS = new Set( [ 'w', 'f', 'v' ] );
export class Speech extends Track {
  constructor( q ) {
    super(); const k = [ [ 0, 0, 0 ] ], sp = q.speedScale || 1; this.beats = []; let t = q.prePhonemeLength / sp; k.push( [ t - 0.05, 0, 0 ] );
    const mora = ( m ) => {
      const c = ( m.consonant_length || 0 ) / sp, v = m.vowel_length / sp, quiet = /[AIUEO]/.test( m.vowel ), id = m.vowel === 'N' || m.vowel === 'cl' || m.vowel === 'pau' ? m.vowel : m.vowel.toLowerCase(); let [ o, w ] = VOWEL[ id ] || VOWEL.N; if ( quiet ) o *= 0.5;
      if ( c > 0 ) { const p = m.consonant; if ( SHUT.has( p ) ) k.push( [ t + c * 0.35, 0, w * 0.4 ], [ t + c * 0.85, 0, w * 0.5 ] ); else if ( LIPS.has( p ) ) k.push( [ t + c * 0.5, 0.14, - 0.7 ] ); else k.push( [ t + c * 0.5, Math.min( 0.24, o * 0.5 ), w * 0.6 ] ); }
      const reach = Math.min( 1, 0.62 + v * 3.2 ); // a very short vowel does not reach its full shape
      if ( id === 'pau' ) k.push( [ t + c + Math.min( 0.09, v * 0.4 ), 0, 0 ], [ t + c + v - 0.03, 0, 0 ] ); else k.push( [ t + c + v * 0.38, o * reach, w * reach ], [ t + c + v * 0.78, o * reach * 0.88, w * reach ] );
      t += c + v;
    };
    for ( const p of q.accent_phrases ) { this.beats.push( t + 0.10 ); p.moras.forEach( mora ); if ( p.is_interrogative ) this.ask = t; if ( p.pause_mora ) mora( p.pause_mora ); }
    k.push( [ t + 0.10, 0, 0 ], [ t + 9, 0, 0 ] ); this.keys = k.filter( ( e, i ) => ! i || e[ 0 ] > 0 ).sort( ( a, b ) => a[ 0 ] - b[ 0 ] ); this.end = t;
  }
  at( t ) {
    const K = this.keys, u = t + LEAD; let i = 1; while ( i < K.length - 1 && K[ i ][ 0 ] < u ) i ++; const a = K[ i - 1 ], b = K[ i ], s = ease( ( u - a[ 0 ] ) / Math.max( 1e-4, b[ 0 ] - a[ 0 ] ) );
    return [ a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * s, a[ 2 ] + ( b[ 2 ] - a[ 2 ] ) * s ];
  }
}
const call = async ( path, body ) => { const r = await fetch( ENGINE + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } ); if ( ! r.ok ) throw new Error( 'ENGINE_' + r.status ); return r; };
/** [ { name, id } ] for every talking style, or throws when VOICEVOX is not running */
export async function voices() { return ( await ( await call( '/speakers' ) ).json() ).flatMap( ( s ) => s.styles.filter( ( y ) => ! /sing|frame/.test( y.type ?? '' ) ).map( ( y ) => ( { who: s.name, name: `${ s.name }（${ y.name }）`, id: y.id } ) ) ); }
/** splits "こんにちは[にっこり]またね" into spoken parts; each part knows the word that stood in brackets before it */
export function parts( text ) { const L = []; let tag = ''; text.split( /[[［【]([^\]］】]*)[\]］】]/ ).forEach( ( s, i ) => { if ( i % 2 ) { if ( tag ) L.push( { tag, text: '' } ); tag = s.trim(); } else if ( s.trim() || tag ) { L.push( { tag, text: s.trim() } ); tag = ''; } } ); return L; }
const PAUSE = { text: '、', consonant: null, consonant_length: null, vowel: 'pau', vowel_length: 0.3, pitch: 0 };
/** -> { track, sound, tags: [ { t, word } ] } */
export async function speak( text, id, speed ) {
  const L = parts( text ), tags = []; let q = null, t = 0.3; // seconds before the speed is applied
  for ( const p of L ) {
    if ( p.tag ) tags.push( { t, word: p.tag } ); if ( ! /[^\s、。，．！？!?…・「」]/.test( p.text ) ) continue; const one = await ( await call( `/audio_query?${ new URLSearchParams( { text: p.text, speaker: id } ) }`, null ) ).json(); if ( ! one.accent_phrases.length ) continue;
    const more = L.slice( L.indexOf( p ) + 1 ).some( ( n ) => n.text ), last = one.accent_phrases.at( - 1 ); if ( more && /[、。，．！？!?…]$/.test( p.text ) ) last.pause_mora ??= { ...PAUSE };
    for ( const a of one.accent_phrases ) for ( const m of [ ...a.moras, a.pause_mora ] ) if ( m ) t += ( m.consonant_length || 0 ) + m.vowel_length; if ( q ) q.accent_phrases.push( ...one.accent_phrases ); else q = one;
  }
  if ( ! q ) throw new Error( 'NO_WORDS' ); delete q.kana; for ( const g of tags ) g.t /= speed; Object.assign( q, { speedScale: speed, prePhonemeLength: 0.3, postPhonemeLength: 0.4, outputSamplingRate: 48000, outputStereo: false } );
  return { tags, track: new Speech( q ), sound: await decode( await ( await call( `/synthesis?speaker=${ id }`, q ) ).arrayBuffer() ) };
}

// ---------- any sound file
export const RATE = 48000;
/** -> AudioBuffer at 48 kHz, one or two channels */
export async function decode( bytes ) {
  const b = await new OfflineAudioContext( 1, 1, RATE ).decodeAudioData( bytes ), n = Math.min( 2, b.numberOfChannels ), c = new OfflineAudioContext( n, Math.max( 1, Math.ceil( b.duration * RATE ) ), RATE ), s = c.createBufferSource();
  s.buffer = b; s.connect( c.destination ); s.start(); return c.startRendering();
}
export function fft( re, im ) { // in place, length a power of two
  const n = re.length; for ( let i = 1, j = 0; i < n; i ++ ) { let b = n >> 1; for ( ; j & b; b >>= 1 ) j ^= b; j ^= b; if ( i < j ) { [ re[ i ], re[ j ] ] = [ re[ j ], re[ i ] ]; [ im[ i ], im[ j ] ] = [ im[ j ], im[ i ] ]; } }
  for ( let s = 2; s <= n; s <<= 1 ) { const h = s >> 1; for ( let k = 0; k < h; k ++ ) { const a = - 2 * Math.PI * k / s, c = Math.cos( a ), d = Math.sin( a ); for ( let i = k; i < n; i += s ) { const j = i + h, x = re[ j ] * c - im[ j ] * d, y = re[ j ] * d + im[ j ] * c; re[ j ] = re[ i ] - x; im[ j ] = im[ i ] - y; re[ i ] += x; im[ i ] += y; } } }
}
/** two signs of a vowel in a spectrum. jaw: a, o against i, u; stretch: i, e against o, u, by where the middle of the sound between 0.8 and 3.6 kHz lies */
export function signs( re, im, rate ) {
  const N = re.length, at = ( f ) => Math.round( f * N / rate ), p = ( k ) => re[ k ] ** 2 + im[ k ] ** 2, band = ( a, b ) => { let s = 1e-9; for ( let k = at( a ); k < b * N / rate; k ++ ) s += p( k ); return Math.log10( s ); };
  let s = 0, w = 1e-9; for ( let k = at( 800 ); k < at( 3600 ); k ++ ) { const a = Math.sqrt( p( k ) ); s += a * k; w += a; } return [ band( 550, 1100 ) - band( 200, 450 ), s / w * rate / N / 1000 ];
}
export class Listener extends Track {
  /** x: samples of one channel at 48 kHz */
  constructor( x ) {
    super(); const HOP = 480, N = 2048, n = Math.max( 1, Math.ceil( x.length / HOP ) ), loud = new Float32Array( n ), tone = [], re = new Float32Array( N ), im = new Float32Array( N ), win = Float32Array.from( { length: N }, ( _, i ) => 0.5 - 0.5 * Math.cos( 2 * Math.PI * i / N ) );
    for ( let f = 0; f < n; f ++ ) {
      let e = 0; for ( let i = - 480; i < 480; i ++ ) { const v = x[ f * HOP + i ] || 0; e += v * v; } loud[ f ] = 10 * Math.log10( e / 960 + 1e-10 );
      if ( loud[ f ] < - 55 ) { tone.push( null ); continue; }
      for ( let i = 0; i < N; i ++ ) { re[ i ] = ( x[ f * HOP + i - N / 2 ] || 0 ) * win[ i ]; im[ i ] = 0; } fft( re, im );
      tone.push( signs( re, im, RATE ) );
    }
    const sorted = [ ...loud ].sort( ( a, b ) => a - b ), top = sorted[ Math.floor( n * 0.95 ) ], heard = tone.filter( ( t, i ) => t && loud[ i ] > top - 18 ), middle = ( c ) => heard.map( ( t ) => t[ c ] ).sort( ( a, b ) => a - b )[ heard.length >> 1 ] ?? 0, m = [ middle( 0 ), middle( 1 ) ];
    const O = new Float32Array( n ), W = new Float32Array( n ); if ( top > - 55 ) for ( let f = 0; f < n; f ++ ) { const t = tone[ f ]; if ( ! t ) continue; const l = Math.min( 1, Math.max( 0, ( loud[ f ] - top + 22 ) / 20 ) ); O[ f ] = l * Math.min( 1, Math.max( 0.25, 0.6 + 0.45 * ( t[ 0 ] - m[ 0 ] ) ) ); W[ f ] = l * Math.min( 0.9, Math.max( - 0.9, 2.4 * ( t[ 1 ] - m[ 1 ] ) ) ); }
    const soft = ( a, r ) => a.map( ( _, i ) => { let s = 0, w = 0; for ( let k = - r; k <= r; k ++ ) { const g = r + 1 - Math.abs( k ); s += g * ( a[ i + k ] || 0 ); w += g; } return s / w; } ); this.O = soft( O, 2 ); this.W = soft( W, 5 );
    this.beats = []; let quiet = 1, last = - 9; for ( let f = 0; f < n; f ++ ) { const on = loud[ f ] > top - 14; if ( on && ( quiet > 12 || f * 0.01 - last > 1.1 ) && f * 0.01 - last > 0.55 ) { last = f * 0.01; this.beats.push( last + 0.05 ); } quiet = on ? 0 : quiet + 1; }
    this.end = n * 0.01;
  }
  at( t ) { const f = ( t + LEAD ) * 100, i = Math.floor( f ), k = f - i, g = ( a ) => ( a[ i ] || 0 ) * ( 1 - k ) + ( a[ i + 1 ] || 0 ) * k; return [ g( this.O ), g( this.W ) ]; }
}
export const listen = ( sound ) => { const x = sound.getChannelData( 0 ).slice(); if ( sound.numberOfChannels > 1 ) { const y = sound.getChannelData( 1 ); for ( let i = 0; i < x.length; i ++ ) x[ i ] = ( x[ i ] + y[ i ] ) / 2; } return new Listener( x ); };
