// Smallest useful MP4 writer: one video track at a constant frame rate, one optional sound track, index first.
const enc = new TextEncoder();
const u8 = ( ...v ) => Uint8Array.from( v ), u16 = ( v ) => u8( v >> 8 & 255, v & 255 ), u32 = ( v ) => u8( v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255 );
const cat = ( list ) => { const o = new Uint8Array( list.reduce( ( s, a ) => s + a.length, 0 ) ); let i = 0; for ( const a of list ) { o.set( a, i ); i += a.length; } return o; };
const box = ( type, ...body ) => { const b = cat( body ); return cat( [ u32( b.length + 8 ), enc.encode( type ), b ] ); };
const full = ( type, version, flags, ...body ) => box( type, u32( version << 24 | flags ), ...body );
const zero = ( n ) => new Uint8Array( n ), MATRIX = cat( [ u32( 0x10000 ), zero( 12 ), u32( 0x10000 ), zero( 12 ), u32( 0x40000000 ) ] );

const PRIM = { bt709: 1, bt470bg: 5, smpte170m: 6 }, TRC = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }, MAT = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };

const descriptor = ( tag, body ) => cat( [ u8( tag, 128, 128, 128, body.length ), body ] );
const edits = ( start, length ) => box( 'edts', full( 'elst', 0, 0, u32( 1 ), u32( length ), u32( start ), u32( 0x10000 ) ) );

/** samples: [{ data: Uint8Array, key: boolean }]; config: VideoDecoderConfig from the encoder
 *  audio (optional): { samples: [{ data }], size: sound samples per packet, rate, channels, delay: silent samples the encoder adds in front, config: AudioDecoderConfig } */
export function writeMp4( { width, height, fps, samples, config, audio = null } ) {
  const n = samples.length, scale = fps * 512, total = n * 512, c = config.colorSpace || {}, bytes = ( d ) => new Uint8Array( d.buffer ?? d, d.byteOffset ?? 0, d.byteLength );
  const vp9 = config.codec.startsWith( 'vp09' ), desc = config.description ? bytes( config.description ) : null;
  let codec;
  if ( vp9 ) { const [ , profile, level, depth ] = config.codec.split( '.' ).map( Number ); codec = full( 'vpcC', 1, 0, u8( profile, level, depth << 4 | 1 << 1 | ( c.fullRange ? 1 : 0 ), PRIM[ c.primaries ] || 1, TRC[ c.transfer ] || 1, MAT[ c.matrix ] ?? 1 ), u16( 0 ) ); }
  else codec = box( 'avcC', desc );
  const colr = box( 'colr', enc.encode( 'nclx' ), u16( PRIM[ c.primaries ] || 1 ), u16( TRC[ c.transfer ] || 1 ), u16( MAT[ c.matrix ] ?? 1 ), u8( c.fullRange ? 128 : 0 ) );
  const entry = box( vp9 ? 'vp09' : 'avc1', zero( 6 ), u16( 1 ), zero( 16 ), u16( width ), u16( height ), u32( 0x480000 ), u32( 0x480000 ), u32( 0 ), u16( 1 ), zero( 32 ), u16( 24 ), u16( 0xffff ), codec, colr );
  const keys = samples.flatMap( ( s, i ) => s.key ? [ u32( i + 1 ) ] : [] );
  const ftyp = box( 'ftyp', enc.encode( 'isom' ), u32( 512 ), enc.encode( 'isomiso2mp41' + ( vp9 ? '' : 'avc1' ) ) );
  // picture and sound take turns in the file, half a second each
  const step = Math.max( 1, Math.round( fps / 2 ) ), chunks = [], m = audio?.samples.length ?? 0, turns = audio ? Math.ceil( n / step ) : 1;
  for ( let k = 0; k < turns; k ++ ) { chunks.push( { of: samples, from: k * step, to: audio ? Math.min( n, ( k + 1 ) * step ) : n } ); if ( audio ) { const a = ( j ) => j >= turns ? m : Math.min( m, Math.round( j * step / fps * audio.rate / audio.size ) ); if ( a( k + 1 ) > a( k ) ) chunks.push( { of: audio.samples, from: a( k ), to: a( k + 1 ) } ); } }
  let size = 0; for ( const k of chunks ) { k.at = size; for ( let i = k.from; i < k.to; i ++ ) size += k.of[ i ].data.length; }
  const tables = ( list, base ) => { const mine = chunks.filter( ( k ) => k.of === list ), runs = []; mine.forEach( ( k, i ) => { const c = k.to - k.from; if ( runs.at( - 1 )?.[ 1 ] !== c ) runs.push( [ i + 1, c ] ); } ); return [ full( 'stsc', 0, 0, u32( runs.length ), ...runs.flatMap( ( [ a, b ] ) => [ u32( a ), u32( b ), u32( 1 ) ] ) ), full( 'stsz', 0, 0, u32( 0 ), u32( list.length ), ...list.map( ( s ) => u32( s.data.length ) ) ), full( 'stco', 0, 0, u32( mine.length ), ...mine.map( ( k ) => u32( base + k.at ) ) ) ]; };
  const trak = ( id, length, wide, high, volume, edit, time, units, kind, head, name, stbl ) => box( 'trak', full( 'tkhd', 0, 3, u32( 0 ), u32( 0 ), u32( id ), u32( 0 ), u32( length ), zero( 8 ), u16( 0 ), u16( 0 ), u16( volume ), u16( 0 ), MATRIX, u32( wide * 65536 ), u32( high * 65536 ) ), ...edit,
    box( 'mdia', full( 'mdhd', 0, 0, u32( 0 ), u32( 0 ), u32( units ), u32( time ), u16( 0x55c4 ), u16( 0 ) ), full( 'hdlr', 0, 0, u32( 0 ), enc.encode( kind ), zero( 12 ), enc.encode( name + '\0' ) ), box( 'minf', head, box( 'dinf', full( 'dref', 0, 0, u32( 1 ), full( 'url ', 0, 1 ) ) ), box( 'stbl', ...stbl ) ) ) );
  const sound = ( base ) => {
    const { rate, channels, delay, config: g } = audio, opus = g.codec === 'opus', d = g.description ? bytes( g.description ) : null, long = Math.round( ( m * audio.size - delay ) / rate * scale );
    const extra = opus ? box( 'dOps', u8( 0, channels ), u16( delay ), u32( rate ), u16( 0 ), u8( 0 ) )
      : full( 'esds', 0, 0, descriptor( 3, cat( [ u16( 0 ), u8( 0 ), descriptor( 4, cat( [ u8( 0x40, 0x15 ), zero( 3 ), u32( 0 ), u32( 0 ), descriptor( 5, d ) ] ) ), descriptor( 6, u8( 2 ) ) ] ) ) );
    return trak( 2, Math.min( total, long ), 0, 0, 0x100, [ edits( delay, Math.min( total, long ) ) ], m * audio.size, rate, 'soun', full( 'smhd', 0, 0, u32( 0 ) ), 'sound', [
      full( 'stsd', 0, 0, u32( 1 ), box( opus ? 'Opus' : 'mp4a', zero( 6 ), u16( 1 ), zero( 8 ), u16( channels ), u16( 16 ), u32( 0 ), u32( rate * 65536 ), extra ) ), full( 'stts', 0, 0, u32( 1 ), u32( m ), u32( audio.size ) ), ...tables( audio.samples, base ) ] );
  };
  const moov = ( base ) => box( 'moov',
    full( 'mvhd', 0, 0, u32( 0 ), u32( 0 ), u32( scale ), u32( total ), u32( 0x10000 ), u16( 0x100 ), zero( 10 ), MATRIX, zero( 24 ), u32( audio ? 3 : 2 ) ),
    trak( 1, total, width, height, 0, [], total, scale, 'vide', full( 'vmhd', 0, 1, zero( 8 ) ), 'video', [ full( 'stsd', 0, 0, u32( 1 ), entry ), full( 'stts', 0, 0, u32( 1 ), u32( n ), u32( 512 ) ), full( 'stss', 0, 0, u32( keys.length ), ...keys ), ...tables( samples, base ) ] ),
    ...( audio ? [ sound( base ) ] : [] ) );
  const head = ftyp.length + moov( 0 ).length + 8;
  return new Blob( [ ftyp, moov( head ), u32( size + 8 ), enc.encode( 'mdat' ), ...chunks.flatMap( ( k ) => k.of.slice( k.from, k.to ).map( ( s ) => s.data ) ) ], { type: 'video/mp4' } );
}
