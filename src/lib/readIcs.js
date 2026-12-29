export const MAX_ICS_BYTES = 5 * 1024 * 1024;
export const TOO_LARGE = "That calendar is larger than 5 MB. Export a shorter period and import that.";
const TIMEOUT_MS = 8000;

const startWorker = () =>
  new Worker(new URL("./ics.worker.js", import.meta.url), { type: "module" });

/**
 * Reads .ics text, see parseIcs for the result. It runs in a worker, which is stopped when a
 * calendar takes too long, so a broken or hostile file can't freeze the page.
 */
export async function readIcs(text, { createWorker = startWorker, timeout = TIMEOUT_MS } = {}) {
  if (text.length > MAX_ICS_BYTES) throw new Error(TOO_LARGE);
  const worker = createWorker();
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      const fail = (message) => reject(new Error(message));
      timer = setTimeout(
        fail,
        timeout,
        "Reading that calendar took too long, so nothing was imported. It may contain a repeating event that never takes place."
      );
      worker.onmessage = ({ data }) => (data.error ? fail(data.error) : resolve(data.result));
      worker.onerror = () => fail("The calendar reader couldn't start. Reload the page and try again.");
      worker.postMessage(text);
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}
