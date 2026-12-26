import { useEffect, useRef, useState } from "react";
import { Check, Download, Mic, Square, UserRoundX, X } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import "../components/vision/vision.css";
import { useShop } from "../context/ShopContext";
import { openMicrophone } from "../lib/counterMic/microphone.mjs";

// A test bench for the always-on counter microphone. It only shows what it would have put
// on a bill and counts how often that was right. It has no way to open or change a bill.
const STATES = {
  off: "Off",
  starting: "Starting…",
  preparing: "Preparing. This can take a minute on an older PC.",
  listening: "Listening. The microphone stays on until you press Stop.",
};

function productText(line) {
  if (line.products.length === 1) return line.products[0];
  const said = [line.family, ...line.details].join(" ").replace(/(^| )[a-z]/gu, (c) => c.toUpperCase());
  return `${said} (${line.products.length} kinds: ${line.products.slice(0, 3).join(", ")}${line.products.length > 3 ? "…" : ""})`;
}

export default function CounterMicTest() {
  const { products } = useShop();
  const [state, setState] = useState("off");
  const [percent, setPercent] = useState(null);
  const [error, setError] = useState("");
  const [heard, setHeard] = useState([]);
  const [lines, setLines] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [note, setNote] = useState("");
  const [level, setLevel] = useState(0);
  const worker = useRef(null), closeMicrophone = useRef(null), turn = useRef(0);

  function stop(message = "") {
    closeMicrophone.current?.();
    closeMicrophone.current = null;
    worker.current?.terminate();
    worker.current = null;
    setState("off"); setPercent(null); setError(message);
  }
  useEffect(() => () => { closeMicrophone.current?.(); worker.current?.terminate(); }, []);

  function start() {
    setState("starting"); setError(""); setHeard([]); setLines([]);
    turn.current = 0;
    const mine = new Worker(new URL("../lib/counterMic/counterMic.worker.js", import.meta.url), { type: "module" });
    worker.current = mine;
    mine.onerror = () => stop("The listening part could not start. Reload the page and try again.");
    mine.onmessage = async ({ data }) => {
      if (data.type === "download") setPercent(data.percent);
      if (data.type === "preparing") { setPercent(null); setState("preparing"); }
      if (data.type === "failed") stop(data.message);
      // Words of the customer who was just judged can still arrive a second later.
      if (data.type === "heard" && data.turn === turn.current) { setHeard((old) => [...old, data].slice(-40)); setLines(data.lines); }
      if (data.type !== "ready") return;
      try {
        let count = 0, loudest = 0;
        const close = await openMicrophone((frame) => {
          loudest = Math.max(loudest, ...frame);
          if ((count += 1) % 8 === 0) { setLevel(loudest); loudest = 0; }
          mine.postMessage({ type: "frame", frame }, [frame.buffer]);
        }, () => stop("The microphone was disconnected."));
        if (worker.current !== mine) { close(); return; }
        closeMicrophone.current = close;
        setState("listening");
      } catch (e) {
        stop(e?.name === "NotAllowedError" ? "Allow the microphone for this site in the browser, then press Start again." : "No microphone was found. Connect one and press Start again.");
      }
    };
    mine.postMessage({ type: "start", products: products.filter((p) => p.active).map(({ name, sizeMl, active }) => ({ name, sizeMl, active })) });
  }

  function nextCustomer(result) {
    if (result !== "skipped") setCustomers((old) => [...old, { result, note: note.trim(), at: new Date().toISOString(), lines, heard }]);
    turn.current += 1;
    worker.current?.postMessage({ type: "customer", turn: turn.current });
    setHeard([]); setLines([]); setNote("");
  }

  function saveReport() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ made: new Date().toISOString(), customers })], { type: "application/json" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: `counter-mic-test-${new Date().toISOString().slice(0, 10)}.json` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const right = customers.filter((c) => c.result === "right").length, last = heard.at(-1), on = state !== "off";
  return <div className="vision-page">
    <PageHeader title="Counter mic test" subtitle="Listens at the counter and shows the order it understood. It cannot open, change or save a bill."/>
    {error ? <div className="purchase-message error" role="alert">{error}</div> : null}
    <section className="panel">
      <div className="button-row">
        {on ? <button type="button" className="secondary-button" onClick={() => stop()}><Square size={15}/> Stop</button>
          : <button type="button" className="primary-button" onClick={start} disabled={!products.length}><Mic size={15}/> Start listening</button>}
        <span role="status">{percent === null ? STATES[state] : `Downloading the speech model, first time only: ${percent}%`}</span>
      </div>
      {state === "listening" ? <label className="counter-mic-level">Microphone <meter min={0} max={0.5} value={level}/> <small className="muted-text">It should move when someone speaks.</small></label> : null}
      <p className="muted-text">The first start downloads about 200 MB and keeps it on this PC. The sound is understood on this PC. It is not recorded or sent anywhere.</p>
      {last?.behind > 4 ? <p className="purchase-message info">This PC is {Math.round(last.behind)} seconds behind. Wait before you judge this customer.</p> : null}
    </section>

    <section className="panel">
      <h3>This customer</h3>
      <p className="muted-text">Press one of the three buttons after each customer. The next one starts empty.</p>
      {lines.length ? <ul className="counter-mic-lines" aria-live="polite">{lines.map((l) => <li key={l.family} className={l.sure ? "" : "unsure"}>
        <strong>{l.qty ?? "?"} ×</strong> <span>{productText(l)}</span>{l.sure ? null : <em>Not sure. Repeat it aloud.</em>}
      </li>)}</ul> : <p className="muted-text">{on ? "Nothing ordered yet." : "Press Start listening, then serve customers as usual. Repeat each order aloud, for example \"do Tuborg strong\"."}</p>}
      <label className="counter-mic-note">If it is wrong, what was really ordered?<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: 2 Tuborg strong, 1 Old Monk quarter" maxLength={200}/></label>
      <div className="button-row">
        <button type="button" className="primary-button" onClick={() => nextCustomer("right")} disabled={!heard.length}><Check size={15}/> All right, next customer</button>
        <button type="button" className="secondary-button" onClick={() => nextCustomer("wrong")} disabled={!heard.length}><X size={15}/> Wrong, next customer</button>
        <button type="button" className="secondary-button" onClick={() => nextCustomer("skipped")} disabled={!heard.length}><UserRoundX size={15}/> Not a customer</button>
      </div>
      {heard.length ? <details><summary>What it heard ({heard.length})</summary><ul>{heard.slice(-10).map((h, i) => <li key={heard.length - i}>{h.text || "(unclear)"} <small className="muted-text">{h.seconds.toFixed(1)} s, understood in {h.took.toFixed(1)} s</small></li>)}</ul></details> : null}
    </section>

    <section className="panel">
      <h3>Score</h3>
      <p>{customers.length ? `${right} of ${customers.length} customers right (${Math.round((right / customers.length) * 100)}%)` : "No customers marked yet."}</p>
      <div className="button-row"><button type="button" className="secondary-button" onClick={saveReport} disabled={!customers.length}><Download size={15}/> Save test report</button></div>
      <p className="muted-text">The report has the words it heard and your marks, not the sound. The score is cleared when you leave this page.</p>
    </section>
  </div>;
}
