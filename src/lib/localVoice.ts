import type { Progress } from "./localOcr";

import type { Language } from "@/data/voiceLanguages";
export { languages, type Language } from "@/data/voiceLanguages";
export const voiceLanguage = (language: Language) => language === "auto" ? undefined : language;

export function validateDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 300)
    throw new Error("Choose a playable voice note up to 5 minutes long.");
}

export async function transcribe(file: File, language: Language, update: Progress, signal: AbortSignal) {
  if (file.size > 25_000_000) throw new Error("Choose a voice note no larger than 25 MB.");
  if (!globalThis.WebAssembly || !globalThis.AudioContext || !globalThis.OfflineAudioContext)
    throw new Error("This browser lacks audio or WebAssembly support. Try a current browser or paste a transcript.");
  update("Decoding audio on this device…");
  const context = new AudioContext({ sampleRate: 16000 });
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error("Cannot decode this recording. Try exporting it as MP3 or WAV.");
  } finally {
    await context.close();
  }
  signal.throwIfAborted();
  validateDuration(decoded.duration);
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0).slice();
  signal.throwIfAborted();
  update("Loading Whisper on this device…");
  const worker = new Worker(new URL("../workers/whisper.worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise<string>((resolve,reject) => {
      const failure = () => reject(new Error("Whisper couldn’t load or transcribe. Connect for the first download or paste a transcript."));
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      worker.onerror = event => { event.preventDefault(); failure(); };
      let last = -Infinity;
      worker.onmessage = ({ data }) => {
        if (data.error) return failure();
        if (typeof data.text === "string") return resolve(data.text.trim());
        if (data.status === "loading") {
          const now = performance.now();
          if (now - last < 150) return;
          last = now;
          update("Loading Whisper " + data.percent + "%",data.percent);
        } else update("Transcribing audio…");
      };
      worker.postMessage({ samples, language: voiceLanguage(language) },[samples.buffer]);
    });
  } finally { worker.terminate(); }
}
