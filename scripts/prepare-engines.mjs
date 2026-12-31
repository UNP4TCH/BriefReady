import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import { basename } from "node:path";

// Serve workers and WASM from the same origin under the production CSP.
// Copy runtime assets only. No speech weights or native server libraries.
const output = "public/engines";
await mkdir(output, { recursive: true });
const engines = [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js/dist/worker.min.js.LICENSE.txt",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  ...["eng", "hin"].map(lang => "@tesseract.js-data/" + lang + "/4.0.0_best_int/" + lang + ".traineddata.gz"),
  ...["mjs","wasm"].map(ext => "onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify." + ext),
];
for (const file of engines) await copyFile("node_modules/" + file, output + "/" + basename(file));

await copyFile("node_modules/tesseract.js/LICENSE.md", output + "/tesseract-license.txt");
await copyFile("node_modules/tesseract.js-core/LICENSE", output + "/core-license.txt");

// The packaged 4.x Hindi dictionary has two retired Tesseract parameters.
// Comment them out in the generated copy only. Keep all binary section offsets intact.
const hindi = output + "/hin.traineddata.gz";
const dictionary = gunzipSync(await readFile(hindi));
if (dictionary.length < 4 + 18 * 8) throw new Error("Truncated Hindi data header");
const configStart = Number(dictionary.readBigInt64LE(4));
const configEnd = Number(dictionary.readBigInt64LE(4 + 17 * 8));
if (configStart < 4 + 18 * 8 || configEnd <= configStart || configEnd > dictionary.length)
  throw new Error("Invalid Hindi configuration offsets");
const config = dictionary.subarray(configStart, configEnd);
for (const option of ["classify_misfit_junk_penalty", "merge_fragments_in_matrix"]) {
  const index = config.indexOf("\n" + option + " ");
  if (index >= 0) config[index + 1] = "#".charCodeAt(0);
}
await writeFile(hindi, gzipSync(dictionary));
await writeFile(output + "/notice.txt", "Hindi dictionary from @tesseract.js-data/hin. Two legacy configuration options disabled for Tesseract 7. Model weights unchanged.\n");
