import { useState } from "react";
import { Camera, X } from "lucide-react";
import PhotoMatcher from "./PhotoMatcher";
import { useVisionSamples } from "./useVisionSamples";
import { addSample } from "../../lib/vision/productVision.js";
import { PHOTO_PICK_EVENT } from "../../lib/vision/saleEvents.js";
import "./vision.css";

// Billing screen "Photo bill": photo → suggestions → cashier taps → product added like a
// scan (price from WineShopPOS). The confirmed photo is saved as a new example, so
// recognition gets better with every bill. Barcode scanning keeps working as before.
export default function PhotoToBill({ shopId, products }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { samples, error } = useVisionSamples();

  function pick(product, ctx) {
    let answered = false;
    window.dispatchEvent(new CustomEvent(PHOTO_PICK_EVENT, {
      detail: {
        productId: product.id,
        respond: (ok) => {
          answered = true;
          if (!ok) { setNote(`${product.name} was not added. See the message on the billing screen.`); return; }
          setNote("");
          setOpen(false);
          // Learn from the confirmed photo; failures here never touch the bill.
          addSample({ shopId, productId: product.id, model: ctx.model, vector: ctx.vector, blob: ctx.blob, source: "CONFIRMED" })
            .catch((e) => console.warn("[vision] could not save confirmed photo", e));
        },
      },
    }));
    if (!answered) setNote("Open the billing screen to add products.");
  }

  return <>
    <button type="button" className="vision-photo-fab no-print" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => { setNote(""); setOpen(true); }} title="Add a product from a photo">
      <Camera size={18}/> Photo bill
    </button>
    {open ? <div className="modal-backdrop no-print" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="modal-card vision-photo-modal" role="dialog" aria-modal="true" aria-label="Photo bill">
        <div className="modal-header">
          <div><h3>Photo bill</h3><p className="muted-text">Photo of one product → tap the right one → it is added to the bill at its WineShopPOS price.</p></div>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => setOpen(false)}><X size={18}/></button>
        </div>
        {error ? <div className="purchase-message error">{error}</div> : null}
        {note ? <div className="purchase-message error">{note}</div> : null}
        <PhotoMatcher products={products} samples={samples} onPick={pick} autoFocus/>
      </div>
    </div> : null}
  </>;
}
