import { useEffect, useRef, useState } from "react";
import { Check, Download, Mic, Square, X } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import "../components/vision/vision.css";
import { useShop } from "../context/ShopContext";
import { openMicrophone } from "../lib/counterMic/microphone.mjs";

// The always-on counter microphone, on trial. It only shows what it would have put on a bill
// and counts how often the cashier agreed. It has no way to open or change a bill.
const STATES = {
  off: "Microphone off",
  starting: "Starting…",
  preparing: "Getting ready. This can take a minute on an older PC.",
  listening: "Listening",
};
const LEVELS = [0.01, 0.04, 0.09, 0.18, 0.3];

const capital = (text) => text.replace(/(^| )[a-z]/gu, (c) => c.toUpperCase());
const summary = (lines) => lines.map((l) => `${l.qty ?? "?"} ${capital([l.family, ...l.details].join(" "))}`).join(", ") || "Nothing on the order";

function OrderLine({ line }) {
  const many = line.products.length > 1;
  const name = many ? capital(line.family) : line.products[0];
  const size = line.details.map((d) => (/^\d+$/u.test(d) ? `${d} ml` : capital(d))).join(" · ");
  return <li className={line.sure ? "" : "unsure"}>
    <span className="counter-mic-qty">{line.qty ?? "?"}<small>×</small></span>
    <span className="counter-mic-item"><strong>{name}</strong>
      {size ? <span>{size}</span> : null}
      {many ? <span>{line.products.length} possible: {line.products.slice(0, 3).join(", ")}{line.products.length > 3 ? "…" : ""}</span> : null}
    </span>
    {line.sure ? null : <em>Not sure. Say it again.</em>}
  </li>;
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
  const [fixing, setFixing] = useState(false);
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
    setState("starting"); setError(""); setHeard([]); setLines([]); setFixing(false);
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
    setHeard([]); setLines([]); setNote(""); setFixing(false);
  }

  function saveReport() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ made: new Date().toISOString(), customers })], { type: "application/json" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: `counter-mic-test-${new Date().toISOString().slice(0, 10)}.json` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const right = customers.filter((c) => c.result === "right").length, last = heard.at(-1), on = state !== "off";
  return <div className="vision-page counter-mic">
    <PageHeader title="Counter Mic" subtitle="Lists the bottles ordered at the counter. On trial: it does not add them to a bill."
      actions={on ? <button type="button" className="secondary-button" onClick={() => stop()}><Square size={15}/> Stop</button>
        : <button type="button" className="primary-button" onClick={start} disabled={!products.length}><Mic size={15}/> Start listening</button>}/>
    {error ? <div className="purchase-message error" role="alert">{error}</div> : null}
    <div className={`counter-mic-status ${state}`}>
      <i aria-hidden="true"/>
      <strong role="status">{percent === null ? STATES[state] : `Downloading the speech model, first time only: ${percent}%`}</strong>
      {percent === null ? null : <progress max={100} value={percent} aria-label="Download"/>}
      {state === "listening" ? <span className="counter-mic-level" role="img" aria-label="Microphone level">{LEVELS.map((t) => <b key={t} className={level > t ? "on" : ""}/>)}</span> : null}
      <small>Sound stays on this PC and is not recorded. The first start downloads about 200 MB.</small>
    </div>
    {last?.behind > 4 ? <p className="purchase-message info">This PC is {Math.round(last.behind)} seconds behind. Wait a moment before you confirm.</p> : null}

    <div className="counter-mic-grid">
      <section className="panel">
        <div className="panel-header"><h3>Current order</h3>{lines.length ? <span className="muted-text">{lines.length === 1 ? "1 item" : `${lines.length} items`}</span> : null}</div>
        {lines.length ? <ul className="counter-mic-lines" aria-live="polite">{lines.map((l) => <OrderLine key={l.family} line={l}/>)}</ul>
          : <div className="counter-mic-empty"><Mic size={28} aria-hidden="true"/><strong>{on ? "Waiting for an order" : "Press Start listening"}</strong><span>Serve as usual and repeat each order aloud, for example "do Tuborg strong".</span></div>}
        {fixing ? <form className="counter-mic-note" onSubmit={(e) => { e.preventDefault(); nextCustomer("wrong"); }}>
          <label>What was actually ordered?<input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: 2 Tuborg strong, 1 Old Monk quarter" maxLength={200}/></label>
          <div className="button-row"><button type="submit" className="primary-button">Save and next customer</button><button type="button" className="secondary-button" onClick={() => setFixing(false)}>Back</button></div>
        </form> : <div className="button-row counter-mic-actions">
          <button type="button" className="primary-button" onClick={() => nextCustomer("right")} disabled={!heard.length}><Check size={15}/> Order is correct</button>
          <button type="button" className="secondary-button" onClick={() => setFixing(true)} disabled={!heard.length}><X size={15}/> Not correct</button>
          <button type="button" className="counter-mic-skip" onClick={() => nextCustomer("skipped")} disabled={!heard.length}>Not a customer</button>
        </div>}
        {heard.length ? <details className="counter-mic-heard"><summary>Transcript</summary><ul>{heard.slice(-10).map((h, i) => <li key={heard.length - i}>{h.text || "(unclear)"}</li>)}</ul></details> : null}
      </section>

      <aside className="panel">
        <div className="panel-header"><h3>This session</h3></div>
        <div className="counter-mic-score"><strong>{customers.length ? `${Math.round((right / customers.length) * 100)}%` : "–"}</strong><span>{customers.length ? `${right} of ${customers.length} orders correct` : "No orders checked yet"}</span></div>
        {customers.length ? <ul className="counter-mic-recent">{customers.slice(-5).reverse().map((c) => <li key={c.at} className={c.result}>
          {c.result === "right" ? <Check size={15} aria-label="Correct"/> : <X size={15} aria-label="Not correct"/>}<span>{summary(c.lines)}</span>
        </li>)}</ul> : null}
        <button type="button" className="secondary-button" onClick={saveReport} disabled={!customers.length}><Download size={15}/> Download report</button>
        <small className="muted-text">The report has the words heard and your marks, not the sound. It is cleared when you leave this page.</small>
      </aside>
    </div>
  </div>;
}
