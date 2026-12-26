// The counter microphone as a stream of 512-sample frames at 16 kHz. The browser's own
// clean-up is off: it is made for calls and cuts off people who stand a little further away.
import { FRAME, RATE } from "./hearing.mjs";

const WORKLET = `registerProcessor("counter-frames", class extends AudioWorkletProcessor {
  constructor() { super(); this.frame = new Float32Array(${FRAME}); this.filled = 0; }
  process([input]) {
    for (const x of input[0] || []) {
      this.frame[this.filled++] = x;
      if (this.filled === ${FRAME}) { this.port.postMessage(this.frame, [this.frame.buffer]); this.frame = new Float32Array(${FRAME}); this.filled = 0; }
    }
    return true;
  }
});`;

/** Starts the microphone; onLost is called when it is unplugged. Returns a function that stops it. */
export async function openMicrophone(onFrame, onLost) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const context = new AudioContext({ sampleRate: RATE });
  const stop = () => { stream.getTracks().forEach((t) => t.stop()); void context.close(); };
  try {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    try { await context.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    const node = new AudioWorkletNode(context, "counter-frames", { numberOfOutputs: 0 });
    node.port.onmessage = (e) => onFrame(e.data);
    context.createMediaStreamSource(stream).connect(node);
    stream.getAudioTracks()[0].addEventListener("ended", onLost);
    await context.resume();
  } catch (error) { stop(); throw error; }
  return stop;
}
