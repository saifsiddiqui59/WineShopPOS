import { useRef, useState } from "react";
import { clampZone } from "../../lib/vision/cameraConfig";

// Draw, move or resize the billing-counter rectangle on top of the live frame.
// Coordinates are fractions (0..1) of the camera frame, so they survive any
// screen size or camera resolution.
export default function CounterZoneEditor({ zone, onChange }) {
  const layerRef = useRef(null);
  const dragRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const shown = draft || zone;

  function point(ev) {
    const box = layerRef.current.getBoundingClientRect();
    return {
      x: Math.min(Math.max((ev.clientX - box.left) / box.width, 0), 1),
      y: Math.min(Math.max((ev.clientY - box.top) / box.height, 0), 1),
    };
  }

  function begin(ev, kind) {
    ev.preventDefault();
    ev.stopPropagation();
    layerRef.current.setPointerCapture?.(ev.pointerId);
    dragRef.current = { kind, start: point(ev), origin: zone ? { ...zone } : null };
  }

  function move(ev) {
    const drag = dragRef.current;
    if (!drag) return;
    const p = point(ev);
    const { start, origin, kind } = drag;
    let next;
    if (kind === "draw" || !origin) {
      next = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
    } else if (kind === "move") {
      const dx = p.x - start.x, dy = p.y - start.y;
      next = { ...origin, x: Math.min(Math.max(origin.x + dx, 0), 1 - origin.w), y: Math.min(Math.max(origin.y + dy, 0), 1 - origin.h) };
    } else {
      // Resize from a corner: the opposite corner stays where it is.
      const fixedX = kind.includes("w") ? origin.x + origin.w : origin.x;
      const fixedY = kind.includes("n") ? origin.y + origin.h : origin.y;
      next = { x: Math.min(fixedX, p.x), y: Math.min(fixedY, p.y), w: Math.abs(p.x - fixedX), h: Math.abs(p.y - fixedY) };
    }
    setDraft(next);
  }

  function end() {
    if (!dragRef.current) return;
    dragRef.current = null;
    const next = clampZone(draft);
    setDraft(null);
    if (next) onChange(next);
  }

  return <div ref={layerRef} className="vision-zone-editor" onPointerDown={(ev) => begin(ev, "draw")} onPointerMove={move} onPointerUp={end} onPointerCancel={end} aria-label="Drag to mark the billing counter area">
    {shown ? <div className="vision-zone-box" style={{ left: `${shown.x * 100}%`, top: `${shown.y * 100}%`, width: `${shown.w * 100}%`, height: `${shown.h * 100}%` }} onPointerDown={(ev) => begin(ev, "move")}>
      <span>Billing counter</span>
      {["nw", "ne", "sw", "se"].map((corner) => <b key={corner} className={`vision-zone-handle ${corner}`} onPointerDown={(ev) => begin(ev, corner)}/>)}
    </div> : <div className="vision-zone-hint">Drag over the counter top where products are placed</div>}
  </div>;
}
