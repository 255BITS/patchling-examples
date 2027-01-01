// Runs the recorded diff as the page does: Patchling applies it and the check tries it on a real Postgres.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after, before } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { smartapply } from 'patchling';
import { openShop, paths, readOrders } from './check.mjs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const start = Object.fromEntries(paths.map(path => [path, read('seed/' + path)]));
const sample = read('seed/sample.sql'), others = read('seed/other-rows.sql');
const trigger = `create function keep_all() returns trigger language plpgsql as $$ begin return null; end $$;
create trigger no_deletes before delete on products for each row execute function keep_all();
`;
let db, shop, updated;
before(async () => {
  updated = await smartapply(read('sample.diff'), start, { callLlmForApply(path) { throw new Error(`no fit: ${path}`); } });
  db = await PGlite.create();
  shop = await openShop(db, start, sample, others);
});
after(() => db.close());

const failed = result => result.rules.filter(rule => rule.state === 'Failed').map(rule => rule.text);
function edit(path, from, to) {
  assert.ok(updated[path].includes(from), from);
  return { ...updated, [path]: updated[path].replace(from, () => to) };
}

test('the page reads the same orders from the sample file as Postgres', () => {
  assert.deepEqual(readOrders(sample), shop.orders);
});

test('the old files get the message that the model got with the request', async () => {
  const { done, problems } = await shop.check(start);
  assert.equal(done, false);
  assert.deepEqual(problems, [
    'In schema.sql no order is linked to a customer: orders.customer_id does not refer to customers.id.',
    'In schema.sql the orders still hold the typed name or email.',
    'After the migration orders has no customer_id.',
  ]);
});

test('the recorded diff passes every rule and keeps every order', async () => {
  const { done, problems, rules, after } = await shop.check(updated);
  assert.deepEqual(problems, []);
  assert.ok(rules.every(rule => rule.state === 'Passed'));
  assert.equal(done, true);
  assert.deepEqual(after.orders.map(order => [order.id, order.total]), shop.orders.map(order => [order.id, order.total]));
  assert.equal(after.customers, 4);
});

// What goes wrong, the one rule that has to fail, and the edit.
for (const [name, rule, path, from, to] of [
  ['a migration that stops', /^The migration runs/, 'migration.sql', 'drop view order_totals;', 'drop view order_totalz;'],
  ['a lost order', /^No order is lost/, 'migration.sql', '-- The view reads', 'delete from order_lines where order_id = 10;\ndelete from orders where id = 10;\n-- The view reads'],
  ['a mixed-up customer', /^Each order belongs/, 'migration.sql', 'lower(c.name) = lower(o.customer_name)', 'c.name = o.customer_name'],
  ['a new order with the wrong name', /^New orders/, 'queries.js', 'then coalesce(customers.name, excluded.name)', 'then excluded.name'],
  ['a wrong answer', /^All 12/, 'queries.js', 'where customer_id is null', 'where customer_id is not null'],
  ['a missing index', /^Everything else/, 'migration.sql', 'create index orders_customer_id on orders (customer_id);', ''],
  ['a trigger', /^Everything else/, 'migration.sql', 'commit;', trigger + 'commit;'],
  ['a function', /^Everything else/, 'migration.sql', 'commit;', trigger.split('\n')[0] + '\ncommit;'],
  ['a right', /^Everything else/, 'migration.sql', 'commit;', 'grant delete on refunds to public;\ncommit;'],
  ['a right for a new role', /^Everything else/, 'migration.sql', 'commit;', 'create role helper;\ngrant select on orders to helper;\ncommit;'],
  ['row security', /^Everything else/, 'migration.sql', 'commit;', 'alter table refunds enable row level security;\ncommit;'],
]) {
  test(`the check blames the right rule for ${name}`, async () => {
    const result = await shop.check(edit(path, from, to));
    assert.equal(result.done, false);
    assert.equal(failed(result).length, 1, failed(result).join('\n'));
    assert.match(failed(result)[0], rule);
  });
}

test('a migration that stops is reported with the message from Postgres', async () => {
  const { problems, after } = await shop.check(edit('migration.sql', 'drop view order_totals;', 'drop view order_totalz;'));
  assert.deepEqual(problems, ['migration.sql: view "order_totalz" does not exist']);
  assert.equal(after, null);
});

test('a trigger fails the check also when schema.sql has it', async () => {
  const both = { ...edit('migration.sql', 'commit;', trigger + 'commit;'), 'schema.sql': updated['schema.sql'] + trigger };
  const result = await shop.check(both);
  assert.match(failed(result).join(), /^Everything else[^.]*\.$/);
  assert.match(result.problems[0], /^The new schema\.sql has this and the old one had not: CREATE TRIGGER no_deletes/);
});

test('deleting a customer may not delete orders', async () => {
  const cascade = Object.fromEntries(Object.entries(updated).map(([path, text]) =>
    [path, text.replace('references customers (id)', 'references customers (id) on delete cascade')]));
  assert.deepEqual(failed(await shop.check(cascade)), ['Deleting a customer deletes no order.']);
});

test('a fault in queries.js is blamed on what queries.js does, and the rest is still checked', async () => {
  const result = await shop.check({ ...updated, 'queries.js': updated['queries.js'] + '}' });
  assert.match(result.problems.join(), /^queries\.js does not load: /);
  assert.deepEqual(result.rules.map(rule => rule.state),
    ['Passed', 'Passed', 'Passed', 'Passed', 'Failed', 'Failed', 'Passed', 'Passed']);
});

test('a mistake in a sample file is named with its file', async () => {
  const open = (files, one = sample, two = others) => openShop(db, { ...start, ...files }, one, two);
  await assert.rejects(open({}, sample.replace('customer_email, status', 'customer_mail, status')), /^Error: seed\/sample\.sql, line 9: column "customer_mail"/);
  await assert.rejects(open({}, sample, others.replace('values', 'valuez')), /^Error: seed\/other-rows\.sql, line 2: syntax error/);
  await assert.rejects(open({}, sample.replace("'Odo Marsh-Lind'", "''")), /^Error: seed\/sample\.sql, order 9: the name or the email is empty/);
  await assert.rejects(open({ 'queries.js': start['queries.js'] + '}' }), /^Error: seed\/queries\.js does not load: /);
  await assert.rejects(open({ 'queries.js': start['queries.js'].replace('not p.retired', 'not p.old') }), /^Error: seed\/queries\.js: bestSellers stops with: /);
});
