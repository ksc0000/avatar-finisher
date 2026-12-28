// Smallest useful MP4 writer: one video track, constant frame rate, index first.
const enc = new TextEncoder();
const u8 = ( ...v ) => Uint8Array.from( v ), u16 = ( v ) => u8( v >> 8 & 255, v & 255 ), u32 = ( v ) => u8( v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255 );
const cat = ( list ) => { const o = new Uint8Array( list.reduce( ( s, a ) => s + a.length, 0 ) ); let i = 0; for ( const a of list ) { o.set( a, i ); i += a.length; } return o; };
const box = ( type, ...body ) => { const b = cat( body ); return cat( [ u32( b.length + 8 ), enc.encode( type ), b ] ); };
const full = ( type, version, flags, ...body ) => box( type, u32( version << 24 | flags ), ...body );
const zero = ( n ) => new Uint8Array( n ), MATRIX = cat( [ u32( 0x10000 ), zero( 12 ), u32( 0x10000 ), zero( 12 ), u32( 0x40000000 ) ] );

const PRIM = { bt709: 1, bt470bg: 5, smpte170m: 6 }, TRC = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }, MAT = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };

/** samples: [{ data: Uint8Array, key: boolean }]; config: VideoDecoderConfig from the encoder */
export function writeMp4( { width, height, fps, samples, config } ) {
  const n = samples.length, scale = fps * 512, total = n * 512, c = config.colorSpace || {};
  const vp9 = config.codec.startsWith( 'vp09' ), desc = config.description ? new Uint8Array( config.description.buffer ?? config.description, config.description.byteOffset ?? 0, config.description.byteLength ) : null;
  let codec;
  if ( vp9 ) { const [ , profile, level, depth ] = config.codec.split( '.' ).map( Number ); codec = full( 'vpcC', 1, 0, u8( profile, level, depth << 4 | 1 << 1 | ( c.fullRange ? 1 : 0 ), PRIM[ c.primaries ] || 1, TRC[ c.transfer ] || 1, MAT[ c.matrix ] ?? 1 ), u16( 0 ) ); }
  else codec = box( 'avcC', desc );
  const colr = box( 'colr', enc.encode( 'nclx' ), u16( PRIM[ c.primaries ] || 1 ), u16( TRC[ c.transfer ] || 1 ), u16( MAT[ c.matrix ] ?? 1 ), u8( c.fullRange ? 128 : 0 ) );
  const entry = box( vp9 ? 'vp09' : 'avc1', zero( 6 ), u16( 1 ), zero( 16 ), u16( width ), u16( height ), u32( 0x480000 ), u32( 0x480000 ), u32( 0 ), u16( 1 ), zero( 32 ), u16( 24 ), u16( 0xffff ), codec, colr );
  const keys = samples.flatMap( ( s, i ) => s.key ? [ u32( i + 1 ) ] : [] );
  const ftyp = box( 'ftyp', enc.encode( 'isom' ), u32( 512 ), enc.encode( 'isomiso2mp41' + ( vp9 ? '' : 'avc1' ) ) );
  const moov = ( offset ) => box( 'moov',
    full( 'mvhd', 0, 0, u32( 0 ), u32( 0 ), u32( scale ), u32( total ), u32( 0x10000 ), u16( 0x100 ), zero( 10 ), MATRIX, zero( 24 ), u32( 2 ) ),
    box( 'trak', full( 'tkhd', 0, 3, u32( 0 ), u32( 0 ), u32( 1 ), u32( 0 ), u32( total ), zero( 16 ), MATRIX, u32( width * 65536 ), u32( height * 65536 ) ),
      box( 'mdia', full( 'mdhd', 0, 0, u32( 0 ), u32( 0 ), u32( scale ), u32( total ), u16( 0x55c4 ), u16( 0 ) ), full( 'hdlr', 0, 0, u32( 0 ), enc.encode( 'vide' ), zero( 12 ), enc.encode( 'video\0' ) ),
        box( 'minf', full( 'vmhd', 0, 1, zero( 8 ) ), box( 'dinf', full( 'dref', 0, 0, u32( 1 ), full( 'url ', 0, 1 ) ) ),
          box( 'stbl', full( 'stsd', 0, 0, u32( 1 ), entry ), full( 'stts', 0, 0, u32( 1 ), u32( n ), u32( 512 ) ), full( 'stss', 0, 0, u32( keys.length ), ...keys ),
            full( 'stsc', 0, 0, u32( 1 ), u32( 1 ), u32( n ), u32( 1 ) ), full( 'stsz', 0, 0, u32( 0 ), u32( n ), ...samples.map( ( s ) => u32( s.data.length ) ) ), full( 'stco', 0, 0, u32( 1 ), u32( offset ) ) ) ) ) ) );
  const head = ftyp.length + moov( 0 ).length + 8, size = samples.reduce( ( s, a ) => s + a.data.length, 8 );
  return new Blob( [ ftyp, moov( head ), u32( size ), enc.encode( 'mdat' ), ...samples.map( ( s ) => s.data ) ], { type: 'video/mp4' } );
}
