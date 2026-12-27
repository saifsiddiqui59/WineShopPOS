# Counter mic: an always-on microphone at the counter (DEV trial)

The owner wants a microphone that stays on, follows the customer and the cashier, and drafts the bill. This is the first step: a test page (`/admin/hardware/counter-mic`, DEV and ADMIN only) that shows what it understood and counts how often that is right. It is separate from Luna and has no way to touch a bill, stock or the database. Draft PR #137 (listening inside Luna) stays parked.

## How it works

Everything runs in the browser, in `src/lib/counterMic/`. No sound leaves the PC and nothing is paid.

1. `microphone.mjs`: 16 kHz sound, browser clean-up off.
2. `hearing.mjs`: a small voice detector plus a loudness check (people further away are quieter) cut the sound into sentences. Each sentence gets 0.6 s of silence before and after it, because the speech model otherwise loses short ones.
3. The speech model (loaded by `model.js`, also used by Luna's Speak) gives several guesses for every sound. Plain text would throw all but the first away.
4. `reading.mjs`: those guesses are matched to the shop's product names, numbers, details and everyday words, by how alike they sound. The ten best readings of the sentence are kept.
5. `customer.mjs` and `bill.mjs`: the order is the one that best explains all sentences of the customer and the cashier. A line heard twice is hardly ever wrong. A line heard once must sound very much like the name, otherwise it is shown as "Not sure".

How customers really talk, and what happens (since 2026-12-27, tests in `tests/counterMic.test.mjs`):

- One brand can be on the bill twice as two kinds: "दो किंगफिशर स्ट्रॉन्ग एक अल्ट्रा". The size may come before the name: "एक क्वार्टर ओल्ड मंक".
- A dozen is 12 bottles. A case stays "1 case", because the number of bottles in a case differs.
- "दो सौ", "एक सौ अस्सी" and so on are prices, not quantities.
- "टुबोर्ग नहीं" cancels it; "तीन कर दो" and "एक और टुबोर्ग" replace the earlier quantity; "दो दे दो" belongs to the product named last.

`words.mjs` builds the word list from the shop's own products. Brands with a misleading English spelling have their spoken form there; any other brand is found from its spelling.

## Evidence so far (2026-12-27)

200 made-up customers, never used while building, who talk like real ones: 70 simple orders, 40 with two kinds of one brand, 25 with dozens, cases or 12 and more, 25 who ask the price first, 20 who change their mind and 20 with three products. Each is side talk, order, side talk, the cashier's repeat, side talk, in unbroken recordings with short pauses. Computer voices, Hindi, Marathi and some English, about 80 products. "Right" means that the sure lines are exactly the order: every brand and quantity, nothing extra. Code: commit `649d8e2`, scored once.

| Shop | Customers fully right | Also the right variant | Wrong lines not marked "Not sure" | First version, same customers |
| --- | --- | --- | --- | --- |
| Quiet | 92% | 90.5% | 0.7% | 52.5% |
| Light noise (15 dB) | 88.5% | 87% | 0.7% | 48% |
| Loud, others talking nearby (9 dB) | 67.5% | 65% | 3.0% | 38.5% |

Two kinds of one brand was the weakest: 31 of 40 in quiet. Looking at those mistakes showed that the same number of two kinds ("एक स्ट्रॉन्ग एक अल्ट्रा") became one line. With that fixed the same customers give 94% in quiet, but they are now practice customers and no longer a fair test. An earlier set of 200 simple orders gave the first version 94.5%, 92% and 73.5%; that number said nothing about dozens, prices, changes or two kinds, because the set had none.

- If the cashier does not repeat the order, far more lines stay "Not sure".
- A microphone 20 times quieter gave the same score on the practice recordings.
- A pause of about a second between the number and the name, in both hearings: about 74% right.
- A free LLM (gpt-oss-20b, short thinking) as a second check on 24 customers the page was unsure about: it fixed 3, broke 6 and took about 38 s each. It counted the cashier's repeat as more bottles. Not used.
- About 0.9 s per sentence on one cloud core. **Not tested:** real customers, a real microphone, the shop's billing PC.
- Both sets of 200 customers have now been used to score. Tuning on them would make the numbers above worthless; make new ones first.

## Next

1. Reach 90% in light noise too, then real customers at the shop. The saved report holds the model's guesses for each sentence, so the matching can be improved from it without any recording.
2. Use what the shop really sells: one or two bottles are far more common than eight, which today are nearly equal.
3. Connecting it to a bill draft is a separate decision for the owner, after real customers reach 90%.

## Models and lists

| What | Source | Licence |
| --- | --- | --- |
| Speech model IndicConformer (AI4Bharat), 197 MB | `huggingface.co/meetsync/indic-conformer-onnx-sherpa`, fixed revision | MIT |
| Voice detector Silero VAD v6 | npm `@ricky0123/vad-web@0.0.31` | MIT (package ISC) |
| ONNX Runtime Web 1.31.1 | jsDelivr, as for product photos | MIT |
| `everydayWords.json` | FrequencyWords (OpenSubtitles 2018), Google FLEURS, own English list | CC BY-SA 4.0, CC BY 4.0 |

Cutting on short pauses and showing "?" lines follow ideas from the MIT project `abdulmuizz0903/OrderSuno`; no code was copied.
