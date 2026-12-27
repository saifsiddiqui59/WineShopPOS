// The picture of the sound that the speech model expects, exactly as in its training
// (NVIDIA NeMo): 16 kHz, a 25 ms window every 10 ms, 80 Slaney mel bands, each band normalised.
const RATE = 16000, WINDOW = 400, HOP = 160, FFT = 512, BINS = FFT / 2 + 1, MELS = 80;
const hann = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)));
const toMel = (hz) => (hz < 1000 ? (hz * 3) / 200 : 15 + (Math.log(hz / 1000) * 27) / Math.log(6.4));
const toHz = (mel) => (mel < 15 ? (mel * 200) / 3 : 1000 * Math.exp(((mel - 15) * Math.log(6.4)) / 27));
const edges = Array.from({ length: MELS + 2 }, (_, i) => toHz((toMel(RATE / 2) * i) / (MELS + 1)));
const bands = Array.from({ length: MELS }, (_, m) => {
  const [low, middle, high] = edges.slice(m, m + 3), weights = [];
  for (let k = 0; k < BINS; k += 1) {
    const hz = (k * RATE) / FFT, w = Math.min((hz - low) / (middle - low), (high - hz) / (high - middle));
    if (w > 0) weights.push([k, (w * 2) / (high - low)]);
  }
  return weights;
});
const cos = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT));
const sin = Float64Array.from({ length: FFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / FFT));

function fft(re, im) {
  for (let i = 1, j = 0; i < FFT; i += 1) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let n = 2; n <= FFT; n <<= 1) {
    const half = n >> 1, step = FFT / n;
    for (let i = 0; i < FFT; i += n) for (let k = 0; k < half; k += 1) {
      const c = cos[k * step], s = sin[k * step], a = i + k, b = a + half, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}

/** 16 kHz samples (-1..1) to { data, frames }, data laid out as [80][frames]. */
export function speechFeatures(samples) {
  const frames = Math.floor(samples.length / HOP) + 1, data = new Float32Array(MELS * frames);
  const re = new Float64Array(FFT), im = new Float64Array(FFT), offset = (FFT - WINDOW) / 2;
  const sample = (i) => (i < 0 || i >= samples.length ? 0 : samples[i] - (i ? 0.97 * samples[i - 1] : 0));
  for (let t = 0; t < frames; t += 1) {
    re.fill(0); im.fill(0);
    for (let i = 0; i < WINDOW; i += 1) re[offset + i] = sample(t * HOP - FFT / 2 + offset + i) * hann[i];
    fft(re, im);
    for (let m = 0; m < MELS; m += 1) {
      let power = 0;
      for (const [k, w] of bands[m]) power += (re[k] * re[k] + im[k] * im[k]) * w;
      data[m * frames + t] = Math.log(power + 2 ** -24);
    }
  }
  for (let m = 0; m < MELS; m += 1) {
    const band = data.subarray(m * frames, (m + 1) * frames), mean = band.reduce((a, b) => a + b, 0) / frames;
    const spread = Math.sqrt(band.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, frames - 1)) + 1e-5;
    for (let t = 0; t < frames; t += 1) band[t] = (band[t] - mean) / spread;
  }
  return { data, frames };
}
