import { useCallback, useEffect, useState } from "react";
import { DEFAULT_VISION_MODEL } from "../../lib/vision/productEmbedder.js";
import { SAMPLES_CHANGED_EVENT, loadSamples } from "../../lib/vision/productVision.js";

/** Taught photo vectors of this shop, reloaded whenever a photo is added or removed. */
export function useVisionSamples(model = DEFAULT_VISION_MODEL) {
  const [state, setState] = useState({ loading: true, samples: [], error: "" });
  const reload = useCallback(async () => {
    try {
      setState({ loading: false, samples: await loadSamples(model), error: "" });
    } catch (error) {
      setState({ loading: false, samples: [], error: /does not exist|schema cache/i.test(error?.message || "") ? "Photo-to-bill is being switched on for your shop. Check back shortly." : error?.message || "Could not load product photos." });
    }
  }, [model]);
  useEffect(() => {
    reload();
    window.addEventListener(SAMPLES_CHANGED_EVENT, reload);
    return () => window.removeEventListener(SAMPLES_CHANGED_EVENT, reload);
  }, [reload]);
  return { ...state, reload };
}
