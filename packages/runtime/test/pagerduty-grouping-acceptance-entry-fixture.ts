// Test-only network replacement. The actual entrypoint runs unchanged; every
// fetch remains synthetic and waits for shutdown instead of using the network.
export {};
globalThis.fetch = async input => {
  if (!(input instanceof Request)) throw Error("invalid_synthetic_request");
  process.stderr.write("HUGR_TEST_FETCH_STARTED\n");
  return new Promise<Response>((_resolve, reject) => {
    const abort = () => {
      process.stderr.write("HUGR_TEST_FETCH_ABORTED\n");
      reject(Error("synthetic_abort"));
    };
    if (input.signal.aborted) abort();
    else input.signal.addEventListener("abort", abort, { once: true });
  });
};
await import("../src/acceptance/pagerduty-grouping-entry.js");
