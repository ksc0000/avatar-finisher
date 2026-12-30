// Frame-by-frame encoding with WebCodecs: nothing is recorded in real time, so no frame is dropped.
import { writeMp4 } from './mp4.js';

const CODECS = [ 'avc1.64002a', 'avc1.4d002a', 'vp09.00.41.08' ]; // H.264 first: it plays everywhere
export async function pickCodec( width, height, fps ) {
  if ( ! globalThis.VideoEncoder ) return null;
  for ( const codec of CODECS ) for ( const hardwareAcceleration of [ 'no-preference', 'prefer-software' ] ) {
    const c = { codec, width, height, framerate: fps, bitrate: Math.round( width * height * ( fps > 30 ? 9 : 6 ) ), latencyMode: 'quality', hardwareAcceleration, ...( codec.startsWith( 'avc1' ) ? { avc: { format: 'avc' } } : {} ) };
    if ( ( await VideoEncoder.isConfigSupported( c ).catch( () => null ) )?.supported ) return c;
  }
  return null;
}

// The picture as limited-range BT.709 (I420), the flavour every player and site expects.
// Left to itself, a browser may write full-range video, which some players show with shifted colours.
const LIMITED = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };
function converter( w, h ) {
  const g = Object.assign( document.createElement( 'canvas' ), { width: w, height: h } ).getContext( '2d', { willReadFrequently: true, alpha: false } ), out = new Uint8Array( w * h * 3 / 2 ), U = w * h, V = U + U / 4;
  return ( canvas ) => {
    g.drawImage( canvas, 0, 0 ); const p = g.getImageData( 0, 0, w, h ).data; // BT.709 weights below are in 1/65536
    for ( let i = 0, o = 0; o < U; i += 4, o ++ ) out[ o ] = ( 11966 * p[ i ] + 40254 * p[ i + 1 ] + 4064 * p[ i + 2 ] + 1081344 ) >> 16;
    for ( let y = 0, o = 0; y < h; y += 2 ) for ( let x = 0, i = y * w * 4; x < w; x += 2, i += 8, o ++ ) {
      const j = i + w * 4, r = p[ i ] + p[ i + 4 ] + p[ j ] + p[ j + 4 ], G = p[ i + 1 ] + p[ i + 5 ] + p[ j + 1 ] + p[ j + 5 ], b = p[ i + 2 ] + p[ i + 6 ] + p[ j + 2 ] + p[ j + 6 ];
      out[ U + o ] = ( - 6596 * r - 22189 * G + 28784 * b + 33685504 ) >> 18; out[ V + o ] = ( 28784 * r - 26145 * G - 2639 * b + 33685504 ) >> 18;
    }
    return out;
  };
}

// AAC plays everywhere; Opus is the fallback. delay: silent samples the encoder puts in front, which the file tells players to skip
const SOUND = [ [ 'mp4a.40.2', 1024, 2112 ], [ 'opus', 960, 312 ] ];
async function encodeChunks( wish, tracks, total ) {
  const chunks = [], rate = wish.sampleRate, channels = tracks.length, B = 48000; let config = null, failed = null;
  const encoder = new AudioEncoder( { error: ( e ) => { failed = e; }, output: ( chunk, meta ) => { if ( meta?.decoderConfig ) config = meta.decoderConfig; chunks.push( chunk ); } } );
  try {
    encoder.configure( wish );
    for ( let at = 0; at < total && ! failed; at += B ) { const n = Math.min( B, total - at ), d = new Float32Array( n * channels ); tracks.forEach( ( t, c ) => d.set( t.subarray( at, at + n ), c * n ) ); const a = new AudioData( { format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: channels, timestamp: Math.round( at / rate * 1e6 ), data: d } ); encoder.encode( a ); a.close(); }
    await encoder.flush(); if ( failed ) throw failed; if ( ! config || wish.codec !== 'opus' && ! config.description ) throw new Error( 'sound without a description' );
    return { chunks, config };
  } finally { if ( encoder.state !== 'closed' ) encoder.close(); }
}
// The AAC delay differs between systems (0 on some, 2112 samples on others), so encode a short noise, decode it and see how far it moved. null: could not tell
async function measureDelay( wish ) {
  const L = 12000, from = 6000, len = 2048, probe = new Float32Array( L ); let seed = 1; for ( let i = 0; i < len; i ++ ) { seed = seed * 16807 % 2147483647; probe[ from + i ] = ( seed / 2147483647 - 0.5 ) * 0.8 + ( i ? probe[ from + i - 1 ] * 0.7 : 0 ); }
  let decoder = null;
  try {
    const { chunks, config } = await encodeChunks( wish, Array( wish.numberOfChannels ).fill( probe ), L ), out = []; let failed = null;
    decoder = new AudioDecoder( { error: ( e ) => { failed = e; }, output: ( a ) => { const d = new Float32Array( a.numberOfFrames ); a.copyTo( d, { planeIndex: 0, format: 'f32-planar' } ); out.push( d ); a.close(); } } );
    decoder.configure( config ); for ( const c of chunks ) decoder.decode( c ); await decoder.flush(); if ( failed ) throw failed;
    const all = new Float32Array( out.reduce( ( n, d ) => n + d.length, 0 ) ); let at = 0; for ( const d of out ) { all.set( d, at ); at += d.length; }
    let best = 0, lag = 0, own = 0; for ( let i = 0; i < len; i ++ ) own += probe[ from + i ] ** 2;
    for ( let k = 0; k <= 4096 && from + k + len <= all.length; k ++ ) { let c = 0; for ( let i = 0; i < len; i ++ ) c += probe[ from + i ] * all[ from + k + i ]; if ( c > best ) { best = c; lag = k; } }
    return best > own * 0.5 ? lag : null;
  } catch ( e ) { console.warn( e ); return null; } finally { if ( decoder && decoder.state !== 'closed' ) decoder.close(); }
}
async function encodeSound( buffer, seconds ) {
  if ( ! globalThis.AudioEncoder ) throw new Error( 'NO_AUDIO_ENCODER' ); const rate = buffer.sampleRate, channels = buffer.numberOfChannels;
  for ( const [ codec, size, usual ] of SOUND ) {
    const wish = { codec, sampleRate: rate, numberOfChannels: channels, bitrate: 96000 * channels }; if ( ! ( await AudioEncoder.isConfigSupported( wish ).catch( () => null ) )?.supported ) continue;
    try {
      const delay = codec === 'opus' ? usual : await measureDelay( wish ) ?? usual, tracks = Array.from( { length: channels }, ( _, c ) => buffer.getChannelData( c ) );
      const { chunks, config } = await encodeChunks( wish, tracks, Math.ceil( Math.min( buffer.length, seconds * rate ) + delay ) );
      return { samples: chunks.map( ( c ) => { const data = new Uint8Array( c.byteLength ); c.copyTo( data ); return { data }; } ), size, rate, channels, delay, config: { ...config, codec } };
    } catch ( e ) { console.warn( e ); }
  }
  throw new Error( 'NO_AUDIO_ENCODER' );
}

/** draw( i ) paints frame i on the canvas; it may be async. sound: an AudioBuffer that starts with frame 0. Returns a Blob, or null when signal.stop is set. */
export async function encodeVideo( { canvas, width, height, fps, frames, codec, draw, signal, onProgress, sound = null } ) {
  const samples = [], limited = converter( width, height ), audio = sound && await encodeSound( sound, frames / fps ); let config = null, failed = null;
  const encoder = new VideoEncoder( { error: ( e ) => { failed = e; }, output: ( chunk, meta ) => {
    if ( meta?.decoderConfig ) config = meta.decoderConfig; const data = new Uint8Array( chunk.byteLength ); chunk.copyTo( data );
    if ( samples.length && chunk.timestamp <= samples.at( - 1 ).time ) failed = new Error( 'frames out of order' ); samples.push( { data, key: chunk.type === 'key', time: chunk.timestamp } );
  } } );
  try {
    encoder.configure( codec );
    for ( let i = 0; i < frames; i ++ ) {
      if ( signal.stop ) return null; if ( failed ) throw failed;
      await draw( i ); const frame = new VideoFrame( limited( canvas ), { format: 'I420', codedWidth: width, codedHeight: height, colorSpace: LIMITED, timestamp: Math.round( i * 1e6 / fps ), duration: Math.round( 1e6 / fps ) } );
      encoder.encode( frame, { keyFrame: i % ( fps * 2 ) === 0 } ); frame.close();
      do await new Promise( ( r ) => setTimeout( r, 0 ) ); while ( encoder.encodeQueueSize > 4 && ! failed );
      onProgress( ( i + 1 ) / frames );
    }
    await encoder.flush(); if ( failed ) throw failed; if ( samples.length !== frames ) throw new Error( `${ samples.length } of ${ frames } frames encoded` );
    return writeMp4( { width, height, fps, samples, config: { ...config, colorSpace: LIMITED }, audio } );
  } finally { if ( encoder.state !== 'closed' ) encoder.close(); }
}
