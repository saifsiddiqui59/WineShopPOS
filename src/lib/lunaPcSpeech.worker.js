// The heavy work of Luna's Speak on this PC, away from the screen.
import everyday from "./counterMic/everydayWords.json";
import { loadHearing } from "./counterMic/model.js";
import { speakText, speakWords } from "./lunaPcSpeech.mjs";

const known = new Set(everyday.words);
let hearing = null, words = [], queue = Promise.resolve();

onmessage = ({ data }) => {
  queue = queue.then(async () => {
    if (data.products) words = speakWords(data.products);
    if (data.type === "start") hearing = await loadHearing((percent) => postMessage({ type: "download", percent }), () => postMessage({ type: "preparing" }));
    if (data.type === "start") postMessage({ type: "ready" });
    if (data.type === "sentence") postMessage({ type: "text", id: data.id, choices: speakText(await hearing.understand(data.frames), words, known).choices });
  }).catch((error) => postMessage({ type: "failed", message: error?.message || String(error) }));
};
