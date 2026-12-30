// Runs on the audio thread: hands the page the microphone sound in pieces of 10 ms.
registerProcessor( 'ear', class extends AudioWorkletProcessor {
  constructor() { super(); this.size = Math.round( sampleRate / 100 ); this.piece = new Float32Array( this.size ); this.n = 0; }
  process( [ input ] ) {
    const x = input[ 0 ]; if ( ! x ) return true;
    for ( let i = 0; i < x.length; i ++ ) { this.piece[ this.n ++ ] = x[ i ]; if ( this.n === this.size ) { this.port.postMessage( { piece: this.piece, at: currentTime + ( i + 1 ) / sampleRate }, [ this.piece.buffer ] ); this.piece = new Float32Array( this.size ); this.n = 0; } }
    return true;
  }
} );
