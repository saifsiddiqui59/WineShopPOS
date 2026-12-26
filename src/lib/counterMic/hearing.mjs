// Always-on hearing: finds where each sentence starts and ends in the microphone sound,
// then lets the speech model guess its sounds. Runs in a worker; `ort` is ONNX Runtime.
import { soundPieces } from "./reading.mjs";
import { speechFeatures } from "./speechFeatures.mjs";

export const RATE = 16000, FRAME = 512;
const seconds = (s) => Math.round((s * RATE) / FRAME);
// Chosen on unbroken test recordings with shop noise: 0.45 s keeps nearly all sentences apart.
const START = 0.5, STOP = 0.35, PAUSE = seconds(0.45), SHORTEST = seconds(0.2), LONGEST = seconds(9), BEFORE = seconds(0.3), AFTER = seconds(0.2);
// Without some silence around it the model loses short sentences such as "दो बड".
const SILENCE = 0.6 * RATE;

const HISTORY = seconds(10), NEARBY = 0.4, USUAL = -20;

/** Tells people at the counter from people talking further away: they are louder than most of the last 10 seconds. */
class Loudness {
  constructor() { this.levels = []; this.limit = -Infinity; this.gain = 1; }
  near(frame) {
    this.levels.push(10 * Math.log10(frame.reduce((sum, x) => sum + x * x, 0) / frame.length + 1e-10));
    if (this.levels.length > HISTORY) this.levels.shift();
    if (this.levels.length % 8 === 0 || this.levels.length === HISTORY) {
      const sorted = [...this.levels].sort((a, b) => a - b), noise = sorted[Math.floor(sorted.length * 0.1)], loud = sorted[Math.floor(sorted.length * 0.95)];
      this.limit = noise + NEARBY * (loud - noise);
      // The voice model misses quiet voices, so a weak microphone is made louder for it.
      this.gain = Math.min(30, Math.max(1, 10 ** ((USUAL - loud) / 20)));
    }
    return Math.max(...this.levels.slice(-3)) >= this.limit;
  }
}

/** Cuts a stream of frames into sentences, given how likely each frame is speech. */
export class SentenceCutter {
  constructor() { this.count = 0; this.loudness = new Loudness(); this.reset(); }
  reset() { this.frames = []; this.chances = []; this.speaking = false; this.voiced = 0; this.quiet = 0; }
  /** Returns { start, frames } when a sentence has ended (start = frame number), otherwise null. */
  push(frame, chance) {
    this.count += 1;
    if (!this.loudness.near(frame)) chance = 0;
    this.frames.push(frame); this.chances.push(chance);
    if (!this.speaking) {
      if (chance < START) { if (this.frames.length > BEFORE) { this.frames.shift(); this.chances.shift(); } return null; }
      this.speaking = true;
    }
    if (chance >= STOP) { this.voiced += 1; this.quiet = 0; } else this.quiet += 1;
    if (this.quiet >= PAUSE) {
      const keep = this.frames.length - this.quiet + AFTER, sentence = this.voiced >= SHORTEST ? this.cut(keep) : null;
      this.reset();
      return sentence;
    }
    if (this.frames.length < LONGEST) return null;
    // Nobody paused: cut at the quietest moment of the second half and carry on.
    let at = LONGEST >> 1;
    for (let i = at; i < LONGEST; i += 1) if (this.chances[i] <= this.chances[at]) at = i;
    const sentence = this.cut(at + 1);
    this.frames = this.frames.slice(at + 1); this.chances = this.chances.slice(at + 1);
    this.voiced = this.chances.filter((c) => c >= STOP).length;
    return sentence;
  }
  cut(length) { return { start: this.count - this.frames.length, frames: this.frames.slice(0, length) }; }
}

export async function createHearing(ort, { speechModel, voiceModel, tokens }) {
  const one = { intraOpNumThreads: 1, interOpNumThreads: 1 }, list = tokens.trimEnd().split("\n").map((l) => l.slice(0, l.lastIndexOf(" ")));
  const voice = await ort.InferenceSession.create(voiceModel, one), speech = await ort.InferenceSession.create(speechModel, one);
  const rate = new ort.Tensor("int64", BigInt64Array.of(BigInt(RATE)), []), cutter = new SentenceCutter();
  let state = new ort.Tensor("float32", new Float32Array(256), [2, 1, 128]), tail = new Float32Array(64);
  return {
    /** One frame of 512 samples in; { start, frames } out when a sentence has ended. */
    async listen(frame) {
      const input = new Float32Array(64 + FRAME);
      input.set(tail); input.set(frame, 64); tail = frame.slice(-64);
      const { gain } = cutter.loudness;
      if (gain > 1) for (let i = 0; i < input.length; i += 1) input[i] = Math.max(-1, Math.min(1, input[i] * gain));
      const out = await voice.run({ input: new ort.Tensor("float32", input, [1, input.length]), state, sr: rate });
      state = out.stateN;
      return cutter.push(frame, out.output.data[0]);
    },
    /** A new customer: forget the sentence that is being spoken. */
    restart() { cutter.reset(); },
    /** The sounds of one sentence, for readUtterance. */
    async understand(frames) {
      const samples = new Float32Array(2 * SILENCE + frames.length * FRAME);
      frames.forEach((f, i) => samples.set(f, SILENCE + i * FRAME));
      const x = speechFeatures(samples);
      const out = await speech.run({ processed_signal: new ort.Tensor("float32", x.data, [1, 80, x.frames]), processed_signal_length: new ort.Tensor("int64", BigInt64Array.of(BigInt(x.frames)), [1]) });
      const [, pieces, size] = out.log_probs.dims;
      return soundPieces(out.log_probs.data, pieces, size, list);
    },
  };
}
