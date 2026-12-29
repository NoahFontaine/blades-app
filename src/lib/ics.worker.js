import { parseIcs } from "./ics";

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ result: parseIcs(data) });
  } catch (err) {
    self.postMessage({ error: err.message });
  }
};
