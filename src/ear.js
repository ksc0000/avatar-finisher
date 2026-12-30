// The microphone, turned into a mouth while the words are being said. Only the past is known here, so the usual level of
// the voice, the noise of the room and the usual tone are learnt along the way. The sound itself is never kept.
import { fft } from './voice.js';
const N = 1024, clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );
export class Ear {
  /** pieces of 10 ms go into hear(); open 0..1, wide -1..1, nod and tilt in degrees come out */
  constructor( rate ) { this.rate = rate; this.win = Float32Array.from( { length: N }, ( _, i ) => 0.5 - 0.5 * Math.cos( 2 * Math.PI * i / N ) ); this.reach = 1; this.reset(); }
  reset() { this.past = new Float32Array( N ); this.room = - 60; this.top = - 28; this.mid = null; this.heard = 0; this.open = this.wide = this.nod = this.tilt = this.level = 0; this.voiced = false; this.now = 0; this.quiet = 99; this.beat = - 9; this.beats = 0; this.lean = 0; }
  hear( piece ) {
    const p = this.past, n = piece.length; p.copyWithin( 0, n ); p.set( piece, N - n ); this.now += n / this.rate;
    let e = 0; const from = N - Math.min( N, 2 * n ); for ( let i = from; i < N; i ++ ) e += p[ i ] * p[ i ]; const loud = 10 * Math.log10( e / ( N - from ) + 1e-10 );
    this.room = loud < this.room ? Math.max( - 75, this.room + ( loud - this.room ) * 0.1 ) : this.room + ( this.now < 0.5 ? ( loud - this.room ) * 0.15 : Math.min( 0.03, ( loud - this.room ) * 0.002 ) ); // sinks fast, rises slowly: speech must not count as room noise. The first half second listens to the room
    const over = loud - this.room, need = 11 / this.reach, on = over > need && loud > - 58; this.voiced = on;
    if ( on ) this.top += loud > this.top ? ( loud - this.top ) * 0.15 : - 0.02; this.top = clamp( this.top, Math.max( - 48, this.room + 16 ), 0 );
    let open = 0, wide = 0;
    if ( on ) {
      const re = new Float32Array( N ), im = new Float32Array( N ); for ( let i = 0; i < N; i ++ ) re[ i ] = p[ i ] * this.win[ i ]; fft( re, im );
      const band = ( a, b ) => { let s = 1e-9; for ( let k = Math.round( a * N / this.rate ); k < b * N / this.rate; k ++ ) s += re[ k ] ** 2 + im[ k ] ** 2; return Math.log10( s ); };
      const jaw = band( 550, 1100 ) - band( 200, 450 ), stretch = band( 1900, 3400 ) - band( 700, 1500 ); // the same two signs of a vowel as in voice.js
      const k = 1 / Math.min( 150, ++ this.heard ); this.mid ??= [ - 0.4, - 0.6 ]; if ( loud > this.top - 18 ) { this.mid[ 0 ] += ( jaw - this.mid[ 0 ] ) * k; this.mid[ 1 ] += ( stretch - this.mid[ 1 ] ) * k; }
      const l = clamp( ( loud - this.top + 22 ) / 20, 0, 1 ) * clamp( ( over - need ) / 5, 0, 1 ); open = l * clamp( 0.6 + 0.45 * ( jaw - this.mid[ 0 ] ), 0.25, 1 ); wide = l * clamp( 0.7 * ( stretch - this.mid[ 1 ] ), - 0.9, 0.9 );
    }
    const dt = n / this.rate, to = ( was, x, s ) => was + ( x - was ) * ( 1 - Math.exp( - dt / s ) ); this.open = to( this.open, open, open > this.open ? 0.018 : 0.04 ); if ( this.open < 0.004 ) this.open = 0; this.wide = to( this.wide, wide, 0.05 ); this.level = clamp( ( loud + 65 ) / 60, 0, 1 );
    if ( on && ( this.quiet > 12 || this.now - this.beat > 1.1 ) && this.now - this.beat > 0.55 ) { this.beat = this.now; this.beats ++; } this.quiet = on ? 0 : this.quiet + 1; // a small nod as a phrase starts
    this.nod = Math.exp( - ( ( ( this.now - this.beat - 0.14 ) / 0.13 ) ** 2 ) ) * [ 2.6, 1.3, 1.9 ][ this.beats % 3 ]; this.lean = to( this.lean, this.quiet < 40 ? 1 : 0, 0.3 ); this.tilt = 1.4 * this.lean * Math.sin( this.now * 4.4 );
    return this;
  }
}

/** opens a microphone; heard( ear ) is called every 10 ms, also while the page is in the background. -> { ear, name, delay, stop() } */
export async function openMic( deviceId, heard ) {
  const stream = await navigator.mediaDevices.getUserMedia( { audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: true, autoGainControl: false, channelCount: 1 } } ); let ctx;
  try {
    ctx = new AudioContext( { latencyHint: 'interactive' } ); await ctx.audioWorklet.addModule( new URL( './ear.worklet.js', import.meta.url ) ); await ctx.resume();
    const track = stream.getAudioTracks()[ 0 ], ear = new Ear( ctx.sampleRate ), node = new AudioWorkletNode( ctx, 'ear', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' } ); ctx.createMediaStreamSource( stream ).connect( node );
    node.port.onmessage = ( { data } ) => heard( ear.hear( data.piece ) );
    return { ear, track, delay: track.getSettings().latency ?? null, stop() { node.port.onmessage = null; stream.getTracks().forEach( ( t ) => t.stop() ); ctx.close(); } };
  } catch ( e ) { stream.getTracks().forEach( ( t ) => t.stop() ); ctx?.close(); throw e; }
}
