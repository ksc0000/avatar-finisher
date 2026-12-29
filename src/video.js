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

/** draw( i ) paints frame i on the canvas; it may be async. Returns a Blob, or null when signal.stop is set. */
export async function encodeVideo( { canvas, width, height, fps, frames, codec, draw, signal, onProgress } ) {
  const samples = [], limited = converter( width, height ); let config = null, failed = null;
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
    return writeMp4( { width, height, fps, samples, config: { ...config, colorSpace: LIMITED } } );
  } finally { if ( encoder.state !== 'closed' ) encoder.close(); }
}
