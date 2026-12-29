// @vitest-environment node
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { Worker as Thread } from "node:worker_threads";
import { build } from "vite";
import { beforeAll, expect, it } from "vitest";
import { MAX_ICS_BYTES, readIcs } from "./readIcs";

// Runs the real worker file in a real thread, so stopping it is tested for real too.
let code;
let thread;

beforeAll(async () => {
  const { output } = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      rollupOptions: {
        input: fileURLToPath(new URL("./ics.worker.js", import.meta.url)),
        output: { format: "iife" },
      },
    },
  });
  code = `
    const { parentPort } = require("node:worker_threads");
    globalThis.self = globalThis;
    self.postMessage = (data) => parentPort.postMessage(data);
    parentPort.on("message", (data) => self.onmessage({ data }));
    ${output[0].code}`;
}, 60_000);

function createWorker() {
  const started = new Thread(code, { eval: true });
  const worker = {
    postMessage: (data) => started.postMessage(data),
    terminate: () => started.terminate(),
  };
  started.on("message", (data) => worker.onmessage({ data }));
  started.on("error", () => worker.onerror());
  thread = started;
  return worker;
}

const calendar = (...lines) =>
  [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT",
    "UID:a",
    "DTSTART:20250310T090000Z",
    ...lines,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

it("reads a calendar in the worker", async () => {
  const { events } = await readIcs(calendar("DURATION:PT1H"), { createWorker });
  expect(events).toMatchObject([{ uid: "a", end: "2025-03-10T10:00:00.000Z" }]);
});

it("passes on the reason when it can't be read", async () => {
  await expect(readIcs("nonsense", { createWorker })).rejects.toThrow("isn't a valid .ics calendar");
});

it("stops a rule that never matches", async () => {
  const endless = calendar("DURATION:PT1H", "RRULE:FREQ=SECONDLY;BYMONTH=2;BYMONTHDAY=30");
  const reading = readIcs(endless, { createWorker, timeout: 1500 });
  const exited = once(thread, "exit");
  await expect(reading).rejects.toThrow("took too long");
  await exited; // the thread is really gone
}, 20_000);

it("refuses a huge file without starting a worker", async () => {
  const refuse = () => {
    throw new Error("started");
  };
  await expect(readIcs("x".repeat(MAX_ICS_BYTES + 1), { createWorker: refuse })).rejects.toThrow("5 MB");
});
