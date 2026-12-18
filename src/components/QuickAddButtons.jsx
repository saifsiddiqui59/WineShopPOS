// Quick-add buttons for the billing screen. Display only: POS.jsx decides what a press does
// (it goes through the normal add() path, so stock, shift and checkout rules all apply).
export default function QuickAddButtons({ items, disabled, message, onPress }) {
  return (
    <section aria-label="Quick add" className="pos-quick-add">
      <strong className="pos-quick-add-title">Quick Add</strong>
      <div className="pos-v5h-payment-methods pos-quick-add-grid">
        {items.map((item) => {
          const ready = item.status === "READY";
          const stocked = item.source === "STOCK";
          let sub = "Not set up";
          if (item.status === "AMBIGUOUS") sub = "Several match";
          else if (ready && stocked) sub = `${item.stock} left · ${item.product.name}`;
          else if (ready) sub = "No stock tracking";
          const className = [
            "pos-v5h-payment-button",
            "pos-quick-add-button",
            ready ? "" : "is-unavailable",
            ready && stocked && item.low ? "is-low" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <button
              key={item.price}
              type="button"
              className={className}
              aria-label={`Add ₹${item.price} ${item.label}`}
              onClick={() => onPress(item)}
              disabled={disabled}
            >
              <span className="pos-quick-add-price">+ ₹{item.price}</span>
              <span className="pos-quick-add-sub">{sub}</span>
            </button>
          );
        })}
      </div>
      {message ? (
        <div role="status" className="muted-text pos-quick-add-message">
          {message}
        </div>
      ) : null}
    </section>
  );
}
