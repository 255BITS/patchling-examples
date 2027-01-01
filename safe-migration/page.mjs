import { applyRecorded, diffLines, readText } from '../recorded-diff.mjs';
import { paths, readOrders } from './check.mjs';

const $ = id => document.getElementById(id);
const read = path => readText(path, import.meta.url);
const money = pence => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(pence / 100);
const day = date => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function cell(className, ...children) {
  const node = element('td', '', className);
  node.setAttribute('role', 'cell');
  node.append(...children);
  return node;
}

// before comes from the sample file until Postgres has read it. after comes from the new database.
function showOrders(before, after, text) {
  const now = new Map(after?.orders.map(order => [order.id, order]));
  $('orders').classList.toggle('migrated', !!after);
  $('orders').tBodies[0].replaceChildren(...before.map(order => {
    const row = element('tr'), typed = [order.customer_name, order.customer_email].filter(text => text !== null);
    row.setAttribute('role', 'row');
    row.append(
      cell('order', element('b', String(order.id)), element('small', day(order.placed_on))),
      cell('typed', ...(typed.length ? typed.map(text => element('code', text)) : [element('span', 'Nothing typed')])),
    );
    const found = now.get(order.id);
    if (after) {
      const customer = cell('now');
      if (!found) customer.append(element('strong', 'This order is gone'));
      else if (found.customer_id === null) customer.append(element('span', 'Sold at the counter'));
      else {
        const id = element('span', `No. ${found.customer_id}`, 'customer');
        id.style.setProperty('--n', found.customer_id);
        customer.append(id, element('b', found.customer_name ?? ''), element('small', found.customer_email ?? 'No email'));
      }
      row.append(customer);
    }
    const total = after ? found?.total : order.total;
    row.append(cell('total', total === undefined ? 'Gone' : money(total)));
    return row;
  }));
  $('count').textContent = text;
  $('orders').hidden = false;
}

const list = texts => texts.map(text => element('li', text));
function showCheck({ done, problems, rules, tried, old }) {
  $('check').hidden = false;
  $('verdict').textContent = done ? 'Every rule holds.' : 'Something is wrong:';
  $('problems').replaceChildren(...list(problems));
  $('rules').replaceChildren(...rules.map(({ state, text }) => {
    const item = element('li', '', state === 'Passed' ? 'passed' : state === 'Failed' ? 'failed' : '');
    item.append(element('b', state), ` ${text}`);
    return item;
  }));
  $('tried').textContent = done
    ? `Tried on these orders and on ${tried.others} others the model never saw, then again after ${tried.changes} new orders and changes. Not tried: an order with an email and no name, a name or email left empty, and how long a big shop has to wait.`
    : '';
  $('old').replaceChildren(...list(old.problems));
}

// Postgres starts here, in a worker, and ends with it.
function tryFiles(files) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('worker.mjs', import.meta.url), { type: 'module' });
    const end = (settle, value) => { worker.terminate(); settle(value); };
    worker.onerror = () => end(reject, new Error('Postgres could not load. Check your connection and try again.'));
    worker.onmessage = ({ data: { step, result, error } }) => {
      if (result) end(resolve, result);
      else if (error) end(reject, new Error(error));
      else $('status').textContent = step;
    };
    worker.postMessage({ start, sample, others, files });
  });
}

const [sample, others, diff, ...sources] = await Promise.all(
  ['seed/sample.sql', 'seed/other-rows.sql', 'sample.diff', ...paths.map(path => `seed/${path}`)].map(read));
const start = Object.fromEntries(paths.map((path, i) => [path, sources[i]]));

function reset(message) {
  try {
    const orders = readOrders(sample);
    showOrders(orders, null, `${count(orders.length, 'order')} in the sample file. The same person is typed in different ways. The shaded text shows stray spaces.`);
  } catch (error) { $('count').textContent = error.message; }
  $('check').hidden = true;
  $('files').textContent = 'It changes three files. Patchling applies it in this page.';
  $('status').textContent = message;
  $('sample').textContent = 'Apply sample · no key';
}

let busy = false, applied = false;
async function run() {
  $('sample').textContent = 'Working…';
  $('status').textContent = 'Applying the diff…';
  const next = await applyRecorded(diff, start, 'The diff did not fit');
  const changed = paths.filter(path => next[path] !== start[path]);
  if (!changed.length) throw new Error('The diff changed nothing.');
  $('files').textContent = `Patchling applied it to ${changed.join(', ')}.`;
  $('status').textContent = 'Starting Postgres…';
  const result = await tryFiles(next), { before, after } = result;
  showOrders(before, after, after
    ? `${count(before.length, 'order')} before, ${count(after.orders.length, 'order')} after, ${count(after.customers, 'customer')}. The same number means the same person.`
    : 'These are the orders before the migration. The check says what went wrong.');
  showCheck(result);
  $('status').textContent = result.done ? 'Done. The customers have their own table and no order was lost.' : 'The check found something wrong.';
}

// The button keeps the focus through a run, so it is not disabled while it works.
$('sample').addEventListener('click', async () => {
  if (busy) return;
  if (applied) { applied = false; return reset('Ready.'); }
  busy = true;
  $('sample').setAttribute('aria-disabled', 'true');
  try {
    await run();
    applied = true;
    $('sample').textContent = 'Start again';
  } catch (error) { reset(error.message); }
  $('sample').removeAttribute('aria-disabled');
  busy = false;
});
$('diff').append(...diffLines(diff));
reset('Ready.');
$('sample').disabled = false;
