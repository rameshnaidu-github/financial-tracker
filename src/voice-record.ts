/*
 * The microphone, from opening it to letting it go.
 *
 * Its own module, apart from the screens, because a microphone left on is a fault nothing on the
 * screen would show. Here it can be checked by itself.
 */
import { VOICE_MAX_SECONDS, pauseDetector } from "../shared/voice.ts";

/* In order of preference. An iPhone's MP4 recording is written in fragments that some decoders
   refuse, so WebM goes first wherever the browser can make it. */
const RECORDINGS = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];
const LEVEL_EVERY_MS = 80;

/**
 * One recording, from the microphone opening to it being let go.
 *
 * The microphone is released on every way out -- finished, failed or left -- because a phone shows
 * a recording light for as long as it is held, and a light left on after closing reads as spying.
 */
export async function recordClip(
  leaving: AbortSignal,
  onListening: (stop: () => void) => void,
  onLevel: (level: number, elapsedMs: number) => void
): Promise<Blob> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    throw new Error("This browser cannot record here. Add it by hand instead.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  });
  let context: AudioContext | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    leaving.throwIfAborted();
    context = new AudioContext();
    const mimeType = RECORDINGS.find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    /* Made outside a tap, it can start out paused. Without it there is no level and so no stopping
       by itself, but the recording and Done both still work. */
    void context.resume().catch(() => undefined);

    const clip = await new Promise<Blob>((resolve, reject) => {
      const parts: Blob[] = [];
      const stop = () => {
        if (recorder.state !== "inactive") recorder.stop();
      };
      recorder.ondataavailable = (event) => parts.push(event.data);
      recorder.onstop = () => resolve(new Blob(parts, { type: recorder.mimeType || mimeType }));
      recorder.onerror = () => reject(new Error("The recording stopped. Try again."));
      leaving.addEventListener("abort", () => reject(leaving.reason), { once: true });

      const samples = new Float32Array(analyser.fftSize);
      const finished = pauseDetector();
      const began = performance.now();
      recorder.start();
      onListening(stop);
      timer = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const level = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
        const elapsed = performance.now() - began;
        onLevel(level, elapsed);
        if (finished.push(level, elapsed) || elapsed >= VOICE_MAX_SECONDS * 1000) stop();
      }, LEVEL_EVERY_MS);
    });
    if (clip.size === 0) throw new Error("Nothing was recorded. Try again.");
    return clip;
  } finally {
    clearInterval(timer);
    for (const track of stream.getTracks()) track.stop();
    void context?.close().catch(() => undefined);
  }
}
