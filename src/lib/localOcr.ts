export type Progress = (message: string, percent?: number) => void;

export async function readScreenshot(file: File, language: string, update: Progress, signal: AbortSignal) {
  if (!/\.(png|jpe?g|webp)$/i.test(file.name) || (file.type && !/^image\/(png|jpeg|webp)$/i.test(file.type)))
    throw new Error("Choose a PNG, JPEG or WebP screenshot.");
  if (file.size > 10 * 1024 ** 2) throw new Error("Choose a screenshot no larger than 10 MB.");
  update("Loading OCR engine…");
  signal.throwIfAborted();
  const { createWorker } = await import("tesseract.js");
  signal.throwIfAborted();
  const root = location.origin + "/engines";
  const worker = await createWorker(language, 1, {
    cachePath: "briefready-v7", workerBlobURL: false, workerPath: root + "/worker.min.js", langPath: root,
    corePath: root + "/tesseract-core-lstm.wasm.js",
    errorHandler: () => {},
    logger: ({ status, progress }) => {
      if (signal.aborted) return;
      const number = Math.round(progress * 100);
      update(status === "recognizing text" ? "Reading text " + number + "%" : "Loading OCR engine…",number);
    },
  });
  let closing: ReturnType<typeof worker.terminate> | undefined;
  const cancel = () => { closing ??= worker.terminate(); };
  try {
    signal.throwIfAborted();
    signal.addEventListener("abort", cancel, { once: true });
    const { data } = await worker.recognize(file);
    return data.text.trim();
  } finally {
    signal.removeEventListener("abort",cancel);
    cancel();
    await closing;
  }
}
