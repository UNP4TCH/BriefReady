// Only the voice worker imports Transformers. No audio leaves this worker.
self.onmessage = async ({ data: { samples, language } }) => {
  try {
    const { pipeline, env, LogLevel } = await import("@huggingface/transformers");
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    env.useWasmCache = true;
    env.logLevel = LogLevel.WARNING;
    const wasm = env.backends.onnx.wasm;
    if (wasm) {
      wasm.numThreads = 1;
      wasm.proxy = false;
      // Use a same-origin module instead of importing executable blob URLs.
      wasm.wasmPaths = self.location.origin + "/engines/";
    }
    let last = -Infinity;
    const recognize = await pipeline("automatic-speech-recognition","onnx-community/whisper-tiny", {
      device: "wasm", dtype: "q8",
      progress_callback: event => {
        if (event.status !== "progress_total") return;
        const now = performance.now();
        if (now - last < 150) return;
        last = now;
        self.postMessage({ status: "loading", percent: Math.round(event.progress) });
      },
    });
    self.postMessage({ status: "transcribing" });
    const output = await recognize(samples as Float32Array, {
      language, task: "transcribe", chunk_length_s: 30, stride_length_s: 5,
    });
    self.postMessage({ text: (Array.isArray(output) ? output[0] : output).text });
  } catch {
    self.postMessage({ error: true });
  }
};
export {};
