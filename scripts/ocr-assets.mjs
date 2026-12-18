import { cpSync, mkdirSync } from "node:fs";

const out = "public/ocr";
mkdirSync(out, { recursive: true });
function copy(from, to) {
  cpSync("node_modules/" + from, out + "/" + to, { recursive: true });
}
copy("tesseract.js/dist/worker.min.js", "worker.min.js");
copy("tesseract.js/dist/worker.min.js.LICENSE.txt", "worker.min.js.LICENSE.txt");
for (const variant of ["", "simd-", "relaxedsimd-"]) {
  const name = "tesseract-core-" + variant + "lstm.wasm.js";
  copy("tesseract.js-core/" + name, name);
}
for (const lang of ["eng", "kan", "hin"]) {
  const name = lang + ".traineddata.gz";
  copy("@tesseract.js-data/" + lang + "/4.0.0_best_int/" + name, name);
}
copy("pdfjs-dist/build/pdf.worker.min.mjs", "pdf.worker.min.mjs");
for (const dir of ["wasm", "standard_fonts", "cmaps"]) copy("pdfjs-dist/" + dir, dir);
