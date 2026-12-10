import type { Outcome } from "./execute";
import type { Job, Reply } from "./worker";

const RUN_LIMIT_MS = 8000;
const LOAD_LIMIT_MS = 90000;

/** Runs jobs in a Web Worker. The Python worker is kept alive so Python downloads once. */
export function createRunner() {
  let worker: Worker | undefined;
  let language: string | undefined;
  let cancel: (() => void) | undefined;

  const stop = () => {
    worker?.terminate();
    worker = undefined;
  };

  return {
    run(job: Job, onReady: () => void): Promise<Outcome[]> {
      cancel?.();
      if (!worker || language !== job.language || job.language === "javascript") {
        stop();
        worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
        language = job.language;
      }
      const active = worker;
      return new Promise((resolve) => {
        const outcomes: Outcome[] = [];
        let timer: ReturnType<typeof setTimeout>;
        const done = () => {
          clearTimeout(timer);
          cancel = undefined;
          resolve(outcomes);
        };
        const fail = (error: string) => {
          while (outcomes.length < job.tests.length) outcomes.push({ error, logs: "" });
          stop();
          done();
        };
        const limit = (ms: number, error: string) => {
          clearTimeout(timer);
          timer = setTimeout(() => fail(error), ms);
        };
        cancel = () => fail("Stopped.");
        limit(LOAD_LIMIT_MS, "Python took too long to load. Check your connection and try again.");
        active.onerror = (e) => fail(e.message || "The code could not be run.");
        active.onmessage = ({ data }: MessageEvent<Reply>) => {
          if (data.type === "ready") {
            onReady();
            limit(RUN_LIMIT_MS, `Time limit exceeded (${RUN_LIMIT_MS / 1000} s).`);
          } else if (data.type === "fatal") {
            fail(`Could not start: ${data.error}`);
          } else {
            outcomes.push(data.outcome);
            if (outcomes.length === job.tests.length) done();
          }
        };
        active.postMessage(job);
      });
    },
    dispose() {
      cancel?.();
      stop();
    },
  };
}
