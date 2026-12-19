import { useEffect, useRef, useState } from "react";
import { LiveStreamPlayer } from "../../lib/vision/liveStreamPlayer";
import { liveSocketUrl, snapshotUrl } from "../../lib/vision/go2rtcClient";

const STATE_LABEL = {
  connecting: "Connecting to camera…",
  reconnecting: "Reconnecting…",
  error: "Camera not reachable",
  stopped: "Stopped",
};

/**
 * Live picture from one relay stream.
 * crop=true shows only the counter area (zone), so the billing screen never
 * shows faces or the rest of the shop. children are drawn over the full frame.
 */
export default function LiveCameraView({ relayUrl, streamName, mode = "auto", zone = null, crop = false, showZone = false, onStatus, mediaRef, className = "", children }) {
  const videoRef = useRef(null);
  const imgRef = useRef(null);
  const [status, setStatus] = useState({ state: "connecting" });
  const [frameSize, setFrameSize] = useState({ width: 16, height: 9 });
  const [snapshotSrc, setSnapshotSrc] = useState("");
  const onStatusRef = useRef(onStatus);
  useEffect(() => { onStatusRef.current = onStatus; }, [onStatus]);
  // Counter watch reads frames from these elements (same picture, no second stream).
  useEffect(() => {
    if (!mediaRef) return undefined;
    mediaRef.current = { video: () => videoRef.current, image: () => imgRef.current };
    return () => { mediaRef.current = null; };
  }, [mediaRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !relayUrl || !streamName) return undefined;
    const player = new LiveStreamPlayer(video, {
      wsUrl: liveSocketUrl(relayUrl, streamName),
      snapshotUrl: snapshotUrl(relayUrl, streamName),
      mode,
      onSnapshot: setSnapshotSrc,
      onStatus: (next) => {
        setStatus(next);
        if (next.width && next.height) setFrameSize({ width: next.width, height: next.height });
        onStatusRef.current?.(next);
      },
    });
    player.start();
    return () => player.stop();
  }, [relayUrl, streamName, mode]);

  const useCrop = crop && zone;
  const aspect = useCrop
    ? (zone.w * frameSize.width) / (zone.h * frameSize.height)
    : frameSize.width / frameSize.height;
  const frameStyle = useCrop
    ? { width: `${100 / zone.w}%`, height: `${100 / zone.h}%`, left: `${(-zone.x / zone.w) * 100}%`, top: `${(-zone.y / zone.h) * 100}%` }
    : { width: "100%", height: "100%", left: 0, top: 0 };
  const playing = status.state === "playing";

  return <div className={`vision-live ${className}`} style={{ aspectRatio: `${aspect}` }} data-state={status.state}>
    <div className="vision-live-frame" style={frameStyle}>
      <video ref={videoRef} muted playsInline autoPlay disablePictureInPicture style={{ visibility: status.mode === "snapshot" ? "hidden" : "visible" }}/>
      {snapshotSrc ? <img ref={imgRef} src={snapshotSrc} crossOrigin="anonymous" alt="Counter camera still"/> : null}
      {showZone && zone && !useCrop ? <div className="vision-zone-outline" style={{ left: `${zone.x * 100}%`, top: `${zone.y * 100}%`, width: `${zone.w * 100}%`, height: `${zone.h * 100}%` }}><span>Billing counter</span></div> : null}
      {!useCrop ? children : null}
    </div>
    {!playing ? <div className="vision-live-status" role="status"><strong>{STATE_LABEL[status.state] || "Connecting…"}</strong>{status.message ? <span>{status.message}</span> : null}</div> : null}
    {playing ? <div className="vision-live-badge"><i/> LIVE{status.mode ? ` · ${status.mode.toUpperCase()}` : ""}</div> : null}
  </div>;
}
