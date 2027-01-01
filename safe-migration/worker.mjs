// Postgres runs here, so the page stays usable while it works.
// An import map does not reach a worker, which is why the address is written out.
import { PGlite } from 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.4/dist/index.js';
import { openShop } from './check.mjs';

// PGlite gives no answer when one of its files does not load.
onunhandledrejection = ({ reason }) => postMessage({ error: `Postgres could not load: ${reason.message}. Check your connection and try again.` });

onmessage = async ({ data: { start, sample, others, files } }) => {
  const because = text => error => { throw new Error(`${text} ${error.message}`); };
  try {
    const db = await PGlite.create().catch(because('Postgres did not start.'));
    postMessage({ step: 'Trying the old files…' });
    const shop = await openShop(db, start, sample, others).catch(because('The sample files have a mistake.'));
    const old = await shop.check(start);
    postMessage({ step: 'Running the migration and checking every order…' });
    postMessage({ result: { before: shop.orders, old, ...await shop.check(files) } });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
