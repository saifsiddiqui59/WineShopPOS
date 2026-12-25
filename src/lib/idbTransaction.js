/**
 * Wait until IndexedDB has really saved a transaction. put() only queues a write;
 * a full disk or a closing browser can still drop it until "complete" fires.
 * Call it right after the last put(), with no await in between.
 */
export function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Browser storage could not save this record."));
    tx.onabort = () => reject(tx.error || new Error("Browser storage could not save this record."));
  });
}
