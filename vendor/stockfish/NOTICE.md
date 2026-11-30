Stockfish 19 "lite", single-threaded WebAssembly build (`stockfish-19-lite-single.js` and `.wasm`),
from the `stockfish` npm package 19.0.1 (stockfish.js by Nathan Rugg / Chess.com), unchanged.
Based on Stockfish by T. Romstad, M. Costalba, J. Kiiski, G. Linscott and other contributors.

License: GNU General Public License v3 (see Copying.txt).
Source code: https://github.com/nmrugg/stockfish.js and https://github.com/official-stockfish/Stockfish

The app runs it in a Web Worker and talks to it over the UCI protocol; it is only downloaded when an
evaluation is first asked for.
