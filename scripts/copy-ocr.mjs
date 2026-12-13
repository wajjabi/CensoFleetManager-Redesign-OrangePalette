// Copies the on-device text reader (Tesseract.js worker, WebAssembly core and English data)
// into public/ocr so scanning works offline and loads nothing from a CDN. Runs before dev and build.
import {copyFileSync, mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'ocr');
const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // LSTM-only cores: plain, SIMD and relaxed SIMD. The worker picks the fastest the device supports.
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
];
mkdirSync(out, {recursive: true});
for (const [from, to] of files) copyFileSync(join(root, from), join(out, to));
console.log(`[ocr] copied ${files.length} files to public/ocr`);
