/** Starts the workers. Cancelling an analysis simply terminates them. */
import * as Comlink from "comlink";
import type { BallWorker } from "../../workers/ball.worker";
import type { PoseWorker } from "../../workers/pose.worker";

export interface Handle<T> {
  api: Comlink.Remote<T>;
  stop: () => void;
}

function wrap<T>(worker: Worker): Handle<T> {
  let fail: (reason: Error) => void = () => {};
  const failed = new Promise<never>((_, reject) => (fail = reject));
  failed.catch(() => {});
  worker.addEventListener("error", (e) => fail(new Error(e.message || "A background task failed to start.")));
  const remote = Comlink.wrap<T>(worker);
  // Reject calls if the worker dies, instead of waiting for ever.
  const api = new Proxy(remote, {
    get(target, key) {
      const method = Reflect.get(target, key) as (...args: unknown[]) => Promise<unknown>;
      return (...args: unknown[]) => Promise.race([method(...args), failed]);
    },
  }) as Comlink.Remote<T>;
  return {
    api,
    stop: () => {
      fail(new DOMException("Cancelled", "AbortError"));
      worker.terminate();
    },
  };
}

export const startPoseWorker = () =>
  wrap<PoseWorker>(new Worker(new URL("../../workers/pose.worker.ts", import.meta.url), { type: "module" }));

export const startBallWorker = () =>
  wrap<BallWorker>(new Worker(new URL("../../workers/ball.worker.ts", import.meta.url), { type: "module" }));
