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

/** draw( i ) must paint frame i on the canvas synchronously. Returns a Blob, or null when signal.stop is set. */
export async function encodeVideo( { canvas, width, height, fps, frames, codec, draw, signal, onProgress } ) {
  const samples = []; let config = null, failed = null;
  const encoder = new VideoEncoder( { error: ( e ) => { failed = e; }, output: ( chunk, meta ) => {
    if ( meta?.decoderConfig ) config = meta.decoderConfig; const data = new Uint8Array( chunk.byteLength ); chunk.copyTo( data );
    if ( samples.length && chunk.timestamp <= samples.at( - 1 ).time ) failed = new Error( 'frames out of order' ); samples.push( { data, key: chunk.type === 'key', time: chunk.timestamp } );
  } } );
  try {
    encoder.configure( codec );
    for ( let i = 0; i < frames; i ++ ) {
      if ( signal.stop ) return null; if ( failed ) throw failed;
      draw( i ); const frame = new VideoFrame( canvas, { timestamp: Math.round( i * 1e6 / fps ), duration: Math.round( 1e6 / fps ) } );
      encoder.encode( frame, { keyFrame: i % ( fps * 2 ) === 0 } ); frame.close();
      do await new Promise( ( r ) => setTimeout( r, 0 ) ); while ( encoder.encodeQueueSize > 4 && ! failed );
      onProgress( ( i + 1 ) / frames );
    }
    await encoder.flush(); if ( failed ) throw failed; if ( samples.length !== frames ) throw new Error( `${ samples.length } of ${ frames } frames encoded` );
    return writeMp4( { width, height, fps, samples, config } );
  } finally { if ( encoder.state !== 'closed' ) encoder.close(); }
}
