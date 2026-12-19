import { lazy } from "react";

// Load a page only when it is opened. If its file cannot be fetched (typically right after a new release
// replaced the old files, or a flaky connection), reload the app once to pick up the new version instead of
// showing a broken screen. The reload guard is per tab and expires, so it can never loop.
import { isChunkLoadError, shouldReloadAfterChunkError } from "./chunkReload";

export function lazyPage(factory) {
  return lazy(() =>
    factory().catch((error) => {
      if (isChunkLoadError(error) && shouldReloadAfterChunkError()) {
        window.location.reload();
        return new Promise(() => {}); // keep the loader on screen while the page reloads
      }
      throw error;
    }),
  );
}
