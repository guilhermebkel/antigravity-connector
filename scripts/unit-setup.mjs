const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const realFetch = globalThis.fetch;

// Why: unit tests run in the same process as the code, so a request to a real host would make them depend on the network; a test that needs another host stubs fetch itself.
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (!LOOPBACK_HOSTS.has(url.hostname)) {
    return Promise.reject(new Error(`A unit test may not reach ${url.hostname}: stub fetch in the test, or use a loopback address.`));
  }
  return realFetch(input, init);
};
