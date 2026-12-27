import { Link } from "react-router-dom";
import { Camera, Cctv, Film, LayoutGrid, Mic, Printer, ScanBarcode, Tags } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { sakshAvailable } from "../lib/sakshMode";
export default function HardwareSetup() {
  return <div><PageHeader title="Hardware & Device Setup" subtitle="Keep scanner, printer and camera setup in one predictable place."/>
    <div className="capability-grid">
      <Link className="capability-card" to="/admin/hardware/scanner"><ScanBarcode/><div><strong>Barcode Scanner</strong><span>Detection speed, global listener and beep tests.</span></div></Link>
      <Link className="capability-card" to="/admin/hardware/printer"><Printer/><div><strong>Receipt Printer</strong><span>58/80mm receipt settings and print test.</span></div></Link>
      <Link className="capability-card" to="/admin/hardware/cameras"><Cctv/><div><strong>CCTV Cameras · Vision Checkout</strong><span>Live counter camera, counter area, no-bill and camera-offline alerts.</span></div></Link>
      <Link className="capability-card" to="/admin/hardware/camera-wall"><LayoutGrid/><div><strong>Camera Wall</strong><span>Watch all shop cameras live in one screen.</span></div></Link>
      <Link className="capability-card" to="/admin/hardware/counter-recordings"><Film/><div><strong>Counter Clips</strong><span>Counter clips saved on this PC, with the bills made at that time.</span></div></Link>
      <Link className="capability-card" to="/admin/hardware/product-photos"><Camera/><div><strong>Product Photos · Photo to Bill</strong><span>Teach products from phone photos; billing suggests the product from a photo.</span></div></Link>
      {sakshAvailable ? <Link className="capability-card" to="/admin/hardware/counter-mic"><Mic/><div><strong>Counter Mic Test</strong><span>Try the always-on counter microphone. It shows the order it hears and cannot touch a bill.</span></div></Link> : null}
      <Link className="capability-card" to="/products/labels"><Tags/><div><strong>Barcode Labels</strong><span>Generate and print product barcode labels.</span></div></Link>
    </div>
  </div>;
}
