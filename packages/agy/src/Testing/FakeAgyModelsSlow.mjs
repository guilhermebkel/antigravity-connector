#!/usr/bin/env node
const KEEP_ALIVE_MS = 1000;
process.stderr.write(`fake-agy-pid=${process.pid}\n`);
setInterval(() => undefined, KEEP_ALIVE_MS);
