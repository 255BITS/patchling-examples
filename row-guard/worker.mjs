// Postgres runs here, so the page stays usable during a check.
// An import map does not reach a worker, which is why the address is written out.
import { PGlite } from 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.4/dist/index.js';
import { check } from './check.mjs';

onmessage = async ({ data: files }) => {
  try {
    postMessage({ result: await check(PGlite, files, attempt => postMessage({ attempt })) });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
