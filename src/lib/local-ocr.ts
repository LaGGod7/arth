import { readFields, type CertificateKind } from "./certificate-fields";

async function* pages(file: Blob) {
  const canvas = document.createElement("canvas");
  if (file.type !== "application/pdf") {
    const image = await createImageBitmap(file);
    try {
      const scale = Math.min(2, 2400 / Math.max(image.width, image.height));
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      const context = canvas.getContext("2d")!;
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    } finally {
      image.close();
    }
    yield canvas;
    return;
  }
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = "/ocr/pdf.worker.min.mjs";
  const task = pdf.getDocument({
    data: await file.arrayBuffer(), wasmUrl: "/ocr/wasm/",
    cMapUrl: "/ocr/cmaps/", standardFontDataUrl: "/ocr/standard_fonts/",
  });
  try {
    const doc = await task.promise;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 2400 / Math.max(width, height) });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      page.cleanup();
      yield canvas;
    }
  } finally {
    await task.destroy();
  }
}

export async function scanCertificate(file: Blob, kind: CertificateKind, language: string, notify: (message: string) => void) {
  notify("Loading the local scanner…");
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  let page = 0;
  const worker = await createWorker(language, OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js", workerBlobURL: false,
    corePath: "/ocr", langPath: "/ocr",
    logger: ({ status, progress }) => {
      if (status === "recognizing text") notify("Reading page " + page + " · " + Math.round(progress * 100) + "%");
    },
    errorHandler: () => notify("Could not read this file."),
  });
  try {
    let text = "";
    let alternative = "";
    for await (const canvas of pages(file)) {
      page++;
      notify("Reading page " + page + "…");
      const { data } = await worker.recognize(canvas);
      text += data.text + "\n";
      const fields = readFields(text, kind);
      if (fields.name && fields.value && fields.expiry) break;
      if (!fields.name || !fields.value || (!fields.expiry && /ಮಾನ್ಯತೆ|वैधता|valid until|valid till/i.test(data.text))) {
        // Sparse text segmentation can recover separated labels and values in forms.
        const primaryLanguage = /(?:this is to certify|annual income certificate|income from|government of)/i.test(data.text)
          ? "eng" : language.split("+")[0];
        try {
          if (primaryLanguage !== language) await worker.reinitialize(primaryLanguage);
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
          const smaller = document.createElement("canvas");
          const scale = Math.min(1, 1500 / Math.max(canvas.width, canvas.height));
          smaller.width = Math.round(canvas.width * scale);
          smaller.height = Math.round(canvas.height * scale);
          smaller.getContext("2d")!.drawImage(canvas, 0, 0, smaller.width, smaller.height);
          const retry = await worker.recognize(smaller);
          alternative += retry.data.text + "\n";
        } catch {
          // Keep the first pass usable when the optional second pass fails.
        } finally {
          if (primaryLanguage !== language) await worker.reinitialize(language);
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
        }
      }
    }
    const primary = readFields(text, kind);
    const fallback = readFields(alternative, kind);
    return {
      fields: {
        name: primary.name || fallback.name,
        value: primary.value || fallback.value,
        // A retry may silently drop a digit from an invalid date. Leave it for review.
        expiry: primary.expiry && fallback.expiry && primary.expiry !== fallback.expiry ? "" : primary.expiry,
      },
      transcript: [text, alternative].filter(Boolean).join("\n— Second scan —\n"),
    };
  } finally {
    await worker.terminate();
  }
}
