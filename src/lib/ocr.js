// Reads the text in a photo on this device with Tesseract (WebAssembly). The photo is never uploaded,
// and the engine and English data ship with the app (public/ocr, see scripts/copy-ocr.mjs), so it works offline.

const MAX_SIDE = 2200;

// Scale large photos down and boost contrast in greyscale: faster, and easier to read.
async function prepare(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.filter = 'grayscale(1) contrast(1.35)';
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  return canvas;
}

let workerPromise = null;
let report = () => {};

function worker() {
  // Absolute URLs: the worker runs from a blob URL, where relative paths would not resolve.
  const local = new URL(`${import.meta.env.BASE_URL}ocr/`, window.location.href).href;
  workerPromise ||= import('tesseract.js').then(({createWorker}) => createWorker('eng', 1, {
    workerPath: `${local}worker.min.js`,
    corePath: local,
    langPath: local,
    logger: message => {
      if (message.status === 'recognizing text') report(0.35 + message.progress * 0.65);
      else if (typeof message.progress === 'number') report(message.progress * 0.35);
    },
  })).catch(error => {
    workerPromise = null; // allow a retry, e.g. after coming back online
    throw error;
  });
  return workerPromise;
}

/**
 * @param {Blob} file The photo.
 * @param {(fraction: number) => void} [onProgress] 0 → 1 while loading and reading.
 * @returns {Promise<string>} The text found, possibly empty.
 */
export async function readText(file, onProgress = () => {}) {
  report = onProgress;
  try {
    const [reader, image] = await Promise.all([worker(), prepare(file)]);
    const {data} = await reader.recognize(image);
    onProgress(1);
    return data.text || '';
  } finally {
    report = () => {};
  }
}
