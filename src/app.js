// The app: wires the pure modules (src/*.js) to the page through the UI modules in src/ui/.
import './ui/dom.js';
import './ui/player.js';
import './ui/eval.js';
import './ui/repertoire.js';
import './ui/board.js';
import './ui/games.js';
import './ui/tree.js';
import './ui/book.js';
import './ui/stats.js';
import './ui/offline.js';
import './ui/practice.js';
import './ui/sync.js';
import './ui/sections.js';
import './ui/mistakes.js';
import { TX, impStatus, start } from './ui/repertoire.js';
import { rvFetch } from './ui/games.js';

try { if (TX.w || TX.b) start(undefined, undefined, true); else impStatus(); } catch (e) { console.error(e); }
rvFetch(true);
