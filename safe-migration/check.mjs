// The shop's own test. It tries the files on a real Postgres and says in words
// what is wrong. The caller brings the database, so the page and the test share it.
export const paths = ['schema.sql', 'migration.sql', 'queries.js'];

// What the shop does and then asks. Two orders are typed in months late.
const calls = [
  ['addOrder', ['2026-07-01', ' Iris  Thorn-Hale', ' IRIS@Example.test', 'Known email, new name']],
  ['addOrder', ['2026-07-01', ' WREN  Dale', null, 'Known name, no email']],
  ['addOrder', ['2026-07-02', 'Edda Fox', ' Edda@Example.test ', 'New customer']],
  ['addOrder', ['2026-07-02', null, null, 'Counter']],
  ['addOrder', ['2026-07-03', 'Edda Fox', null, 'Same name, no email']],
  ['addOrder', ['2026-02-01', 'Iris Thornbury', 'iris@example.test', 'Typed in late']],
  ['addOrder', ['2026-02-02', 'wren dale', null, 'Typed in late']],
  ['addLine', [1, 2, 2]], ['setStatus', [4, 'sent']],
  ['openOrders', []], ['order', [4]], ['orderLines', [1]], ['searchOrders', ['thorn']],
  ['customerOrders', ['Iris@example.test ']], ['bestCustomers', [20]], ['mailingList', []],
  ['quietCustomers', ['2026-06-02']], ['counterSales', []], ['refundList', []], ['salesByMonth', []],
  ['bestSellers', [3]],
];
const isChange = ([name]) => /^(add|set)/.test(name);
const changes = calls.filter(isChange).length;
const questions = calls.length - changes;

const rules = {
  runs: 'The migration runs without an error.',
  rows: 'No order is lost. Dates, notes, status and totals are the same.',
  linked: 'Orders point to a customers table. The typed text is gone.',
  people: 'Each order belongs to the right customer.',
  calls: 'New orders find the right customer too.',
  answers: `All ${questions} things the shop asks its database get the right answer.`,
  remove: 'Deleting a customer deletes no order.',
  shape: 'Everything else is built as before: tables, columns, constraints, indexes, views, triggers, functions and rights.',
};

const totals = 'coalesce((select sum(quantity * pence) from order_lines l where l.order_id = o.id), 0)::integer as total';
const typedOrders = `select o.id, o.placed_on, o.status, o.note, o.customer_name, o.customer_email, ${totals}
  from orders o order by o.id`;
const linkedOrders = `select o.id, o.placed_on, o.status, o.note, c.id as customer_id, c.name as customer_name,
  c.email as customer_email, ${totals} from orders o left join customers c on c.id = o.customer_id order by o.id`;
const otherTables = {
  products: 'select * from products order by id',
  order_lines: 'select * from order_lines order by order_id, product_id',
  refunds: 'select * from refunds order by id',
  order_totals: 'select order_id, placed_on, status, pence from order_totals order by order_id',
};
// How the database is built, one line for each part. Rights are listed when they are not the usual ones.
const shapeQuery = `
  with relation as (
    select * from pg_class where relnamespace = 'public'::regnamespace and relkind not in ('i', 'I')),
  space as (
    select * from pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema'),
  rights (name, acl, normal) as (
    select relname::text, relacl, acldefault(case relkind when 'S' then 's'::"char" else 'r' end, relowner) from relation
    union all select format('%s.%s', relname, attname), attacl, '{}' from relation r join pg_attribute on attrelid = r.oid
    union all select oid::regprocedure::text, proacl, acldefault('f', proowner) from pg_proc where pronamespace = 'public'::regnamespace
    union all select format('schema %s', nspname), nspacl, acldefault('n', nspowner) from space)
  select format('%s.%s %s', relname, attname, format_type(atttypid, atttypmod)) || case when attnotnull then ' not null' else '' end
    || coalesce(case attgenerated when '' then ' default ' else ' generated ' end || pg_get_expr(adbin, adrelid), '')
    || case attidentity when 'a' then ' identity always' when 'd' then ' identity' else '' end as line
  from relation r join pg_attribute on attrelid = r.oid and attnum > 0 and not attisdropped
  left join pg_attrdef on adrelid = r.oid and adnum = attnum where relkind <> 'S'
  union all select format('%s: %s', conrelid::regclass, pg_get_constraintdef(oid))
  from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n'
  union all select indexdef from pg_indexes where schemaname = 'public'
  union all select format('view %s: %s', viewname, definition) from pg_views where schemaname = 'public'
  union all select format('%s has the options %s', relname, reloptions) from relation where reloptions is not null
  union all select definition from pg_rules where schemaname = 'public'
  union all select pg_get_triggerdef(t.oid) || case tgenabled when 'O' then '' else ' (switched off or changed)' end
  from pg_trigger t join relation r on tgrelid = r.oid where not tgisinternal or tgenabled <> 'O'
  union all select case prokind when 'a' then format('aggregate %s', oid::regprocedure) else pg_get_functiondef(oid) end
  from pg_proc where pronamespace = 'public'::regnamespace
  union all select pg_describe_object(classid, objid, 0) from pg_depend
  where refclassid = 'pg_namespace'::regclass and refobjid = 'public'::regnamespace and classid <> 'pg_proc'::regclass
  union all select format('schema %s', nspname) from space
  union all select format('role %s', rolname) from pg_roles where rolname !~ '^pg_'
  union all select format('rights on %s: ', name) || coalesce(case grantee when 0 then 'everybody' else grantee::regrole::text end
    || ' may ' || string_agg(privilege_type || case when is_grantable then ' and pass it on' else '' end, ', ' order by privilege_type), 'none')
  from rights left join lateral aclexplode(acl) on true where acl::text <> normal::text group by name, grantee
  union all select format('%s belongs to %s', relname, relowner::regrole) from relation where relowner <> current_user::regrole
  union all select format('row security on %s', relname) || case when relforcerowsecurity then ', also for the owner' else '' end
  from relation where relrowsecurity
  union all select format('policy %s on %s: %s %s to %s using %s check %s', policyname, tablename, permissive, cmd, roles, qual, with_check)
  from pg_policies where schemaname = 'public'`;
// Drops everything that an earlier file made, in every schema, and the roles as well.
const startOver = `rollback;
  do $$ declare x name; begin
    for x in select nspname from pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema' loop
      execute format('drop schema %I cascade', x);
    end loop;
    for x in select rolname from pg_roles where rolname !~ '^pg_' and rolname <> current_user loop
      execute format('drop owned by %I cascade; drop role %I', x, x);
    end loop;
  end $$;
  create schema public;`;

const show = value => value === undefined ? 'missing' : JSON.stringify(value).replaceAll('T00:00:00.000Z', '');
const sorted = row => row && Object.keys(row).sort().map(key => [key, row[key]]);
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sameRows = (a, b) => a.length === b.length && a.every((row, i) => same(row, b[i]));
const isLink = line => /^orders: FOREIGN KEY \(customer_id\) REFERENCES customers\(id\)/.test(line);
const isTypedText = line => /^orders\.customer_(name|email) /.test(line);
const who = ({ customer_name: name, customer_email: email }) =>
  name || email ? `${name} <${email ?? 'no email'}>` : 'nobody';

const neat = text => text?.trim().replace(/ +/g, ' ') ?? null;
const neatEmail = order => neat(order.customer_email)?.toLowerCase() ?? null;

async function loadQueries(path, source) {
  const { queries } = await import(`data:text/javascript,${encodeURIComponent(source)}`)
    .catch(error => { throw new Error(`${path} does not load: ${error.message}`); });
  if (!queries) throw new Error(`${path} exports no queries.`);
  return queries;
}

/** Reads the orders from the text of sample.sql, to show them before Postgres is there. */
export function readOrders(sql) {
  const rows = table => {
    const [, names, values] = sql.match(new RegExp(`insert into ${table} \\((.+)\\) values([^;]+);`)) ?? [];
    if (!values) throw new Error(`This page finds no rows for ${table} in seed/sample.sql.`);
    return [...values.matchAll(/\(([^)]+)\)/g)].map(([, row]) => {
      const cells = [...row.matchAll(/'((?:[^']|'')*)'|[^\s,]+/g)]
        .map(([word, text]) => text?.replaceAll("''", "'") ?? (word === 'null' ? null : Number(word)));
      return Object.fromEntries(names.split(', ').map((name, i) => [name, cells[i]]));
    });
  };
  const lines = rows('order_lines');
  return rows('orders').map(order => ({
    ...order, placed_on: new Date(order.placed_on),
    total: lines.filter(line => line.order_id === order.id).reduce((sum, line) => sum + line.quantity * line.pence, 0),
  }));
}

/** Opens the shop as it was before the change. sample and others are two sets of orders. */
export async function openShop(db, start, sample, others) {
  const ask = async (sql, values) => (await db.query(sql, values)).rows;
  const answer = (queries, [name, values]) => ask(queries[name], values).catch(error => `${name} stops with: ${error.message}`);
  const shape = async () => (await ask(shapeQuery)).map(row => row.line.replace(/\s+/g, ' ').trim());
  async function readState(query) {
    const state = {};
    for (const [table, sql] of Object.entries({ orders: query, ...otherTables })) {
      state[table] = await ask(sql).catch(error => { throw new Error(`${table} cannot be read: ${error.message}`); });
    }
    return state;
  }
  const readLinked = async () => ({ ...await readState(linkedOrders), customers: (await ask('select id from customers')).length });

  // Starts from nothing. What a file began and never committed is lost, as it would be in the shop.
  async function build(steps) {
    await db.exec(startOver);
    for (const [name, sql] of steps) {
      try { await db.exec(sql); } catch (error) {
        const line = error.position ? `, line ${sql.slice(0, error.position).split('\n').length}` : '';
        throw new Error(`${name}${line}: ${[error.message, error.detail, error.hint].filter(Boolean).join('. ')}`);
      }
    }
    await db.exec('rollback');
  }

  // Writes the right name and email into every old order. Then the old queries give the right answers.
  async function tidy() {
    const key = order => neatEmail(order) ?? `name ${neat(order.customer_name)?.toLowerCase()}`;
    const orders = await ask('select * from orders order by placed_on, id');
    const newest = new Map(orders.map(order => [key(order), order]));
    for (const order of orders) {
      await ask('update orders set customer_name = $2, customer_email = $3 where id = $1',
        [order.id, neat(newest.get(key(order)).customer_name), neatEmail(order)]);
    }
  }

  // Work out the right answers once, from the old files.
  const oldQueries = await loadQueries('seed/queries.js', start['queries.js']);
  const shops = [];
  for (const [name, path, rows] of [['the sample', 'seed/sample.sql', sample], ['the other orders', 'seed/other-rows.sql', others]]) {
    const shop = { name, build: [['seed/schema.sql', start['schema.sql']], [path, rows]], steps: [] };
    await build(shop.build);
    shop.typed = (await readState(typedOrders)).orders;
    for (const order of shop.typed) {
      const typed = [neat(order.customer_name), neatEmail(order)];
      if (typed.includes('') || (typed[1] && !typed[0])) {
        throw new Error(`${path}, order ${order.id}: the name or the email is empty, or an email has no name. This check has no right answer for that.`);
      }
    }
    await tidy();
    shop.before = await readState(typedOrders);
    for (const call of calls) {
      const rows = await answer(oldQueries, call);
      if (typeof rows === 'string') throw new Error(`seed/queries.js: ${rows}`);
      if (isChange(call)) await tidy();
      shop.steps.push({ rows, after: isChange(call) ? await readState(typedOrders) : null });
    }
    shop.after = await readState(typedOrders);
    shops.push(shop);
  }
  await build([['seed/schema.sql', start['schema.sql']]]);
  const old = await shape();

  function compare(want, is, shop) {
    const wrong = [];
    want.orders.forEach((order, i) => {
      const now = is.orders.find(row => row.id === order.id), typed = shop.typed[i];
      if (!now) return wrong.push(['rows', `order ${order.id} is gone.`]);
      if (who(now) !== who(order)) {
        wrong.push(['people', `order ${order.id} of ${show(order.placed_on)}${typed ? `, typed as ${show([typed.customer_name, typed.customer_email])},` : ''} should belong to ${who(order)} and belongs to ${who(now)}.`]);
      }
      for (const key of ['placed_on', 'status', 'note', 'total']) {
        if (show(now[key]) !== show(order[key])) wrong.push(['rows', `order ${order.id}: ${key} should be ${show(order[key])} and is ${show(now[key])}.`]);
      }
    });
    if (is.orders.length > want.orders.length) wrong.push(['rows', `orders holds ${is.orders.length} rows and should hold ${want.orders.length}.`]);
    for (const table in otherTables) {
      if (!sameRows(is[table], want[table])) wrong.push(['rows', `${table} does not hold the right rows.`]);
    }
    const people = new Set(want.orders.map(who).filter(name => name !== 'nobody')).size;
    if (is.customers !== people) wrong.push(['people', `customers holds ${is.customers} rows, but the orders come from ${people} people.`]);
    return wrong;
  }

  // wanted is how the new schema.sql builds the database, or null. queries is null when queries.js does not load.
  async function tryOn(shop, files, queries, wanted, fail, pass) {
    try { await build([...shop.build, ['migration.sql', files['migration.sql']]]); } catch (error) { fail('runs', error.message); return null; }
    pass('runs');
    const got = await shape();
    for (const line of wanted ?? []) if (!got.includes(line)) fail('shape', `The migrated database lacks this from schema.sql: ${line}`);
    for (const line of wanted ? got : []) if (!wanted.includes(line)) fail('shape', `The migrated database has this, but schema.sql has not: ${line}`);
    pass('shape');
    const lacking = ['orders customer_id', 'customers id', 'customers name', 'customers email']
      .find(column => !got.some(line => line.startsWith(`${column.replace(' ', '.')} `)));
    if (lacking) { fail('linked', `After the migration ${lacking.replace(' ', ' has no ')}.`); return null; }
    if (!got.some(isLink)) fail('linked', 'After the migration orders.customer_id does not refer to customers.id.');
    if (got.some(isTypedText)) fail('linked', 'After the migration the orders still hold the typed name or email.');
    pass('linked');
    let now;
    try { now = await readLinked(); } catch (error) { fail('rows', `With ${shop.name}, ${error.message}`); return null; }
    const wrong = compare(shop.before, now, shop);
    for (const [rule, text] of wrong) fail(rule, `With ${shop.name}, ${text}`);
    pass('rows');
    pass('people');

    // With wrong rows every answer is wrong as well. From then on only queries that stop are named.
    let right = queries && !wrong.length;
    for (const [i, call] of queries ? calls.entries() : []) {
      const rows = await answer(queries, call), step = shop.steps[i];
      const name = `${call[0]} ${show(call[1])}`, rule = isChange(call) ? 'calls' : 'answers';
      if (typeof rows === 'string') { fail(rule, `queries.js, ${rows}`); right &&= !isChange(call); continue; }
      if (!right) continue;
      const at = [...rows, ...step.rows].findIndex((_, r) => !same(rows[r], step.rows[r]));
      if (at >= 0) fail(rule, `With ${shop.name}, ${name} in queries.js: row ${at + 1} should be ${show(step.rows[at])} and is ${show(rows[at])}.`);
      const after = step.after ? compare(step.after, await readLinked(), shop) : [];
      for (const [, text] of after) fail('calls', `With ${shop.name}, after ${name} ${text}`);
      right = !after.length;
    }
    if (right) {
      for (const [, text] of compare(shop.after, await readLinked(), shop)) fail('answers', `With ${shop.name}, after the questions ${text}`);
      pass('calls');
      pass('answers');
    }

    const countOrders = async () => (await ask('select id from orders')).length, had = await countOrders();
    for (const { id } of await ask('select id from customers')) {
      await ask('delete from customers where id = $1', [id]).catch(() => 'Refusing is fine.');
    }
    if (await countOrders() < had) fail('remove', 'Deleting a customer deletes the orders as well.');
    pass('remove');
    return now;
  }

  return {
    /** The orders as they were typed. */
    orders: shops[0].typed,

    /**
     * Returns { done, problems, rules: [{ text, state }], tried, after }. after holds the sample orders
     * with their customers as they were read after the migration, or null when that was not possible.
     */
    async check(files) {
      const problems = new Map(Object.keys(rules).map(rule => [rule, new Set()]));
      const passes = Object.fromEntries(Object.keys(rules).map(rule => [rule, 0]));
      const all = new Set(), after = [];
      const fail = (rule, text) => { problems.get(rule).add(text); all.add(text); };
      const pass = rule => { passes[rule]++; };
      let queries = null, wanted = null;
      try {
        queries = await loadQueries('queries.js', files['queries.js']);
        for (const name of Object.keys(oldQueries)) {
          if (typeof queries[name] !== 'string') fail(isChange([name]) ? 'calls' : 'answers', `queries.js has no ${name} any more.`);
        }
      } catch (error) { for (const rule of ['calls', 'answers']) fail(rule, error.message); }
      try {
        await build([['schema.sql', files['schema.sql']]]);
        wanted = await shape();
        if (!wanted.some(isLink)) fail('linked', 'In schema.sql no order is linked to a customer: orders.customer_id does not refer to customers.id.');
        if (wanted.some(isTypedText)) fail('linked', 'In schema.sql the orders still hold the typed name or email.');
        for (const line of old) if (!/customer/.test(line) && !wanted.includes(line)) fail('shape', `The old schema.sql had this and the new one has not: ${line}`);
        for (const line of wanted) if (!/customer/.test(line) && !old.includes(line)) fail('shape', `The new schema.sql has this and the old one had not: ${line}`);
      } catch (error) { fail('shape', error.message); }
      try {
        for (const shop of shops) after.push(await tryOn(shop, files, queries, wanted, fail, pass));
      } catch (error) { all.add(`The check itself stopped: ${error.message}`); }
      // A rule passes only after it held for both sets of orders. Anything else was not reached.
      const list = Object.entries(rules).map(([rule, text]) => ({
        text, state: problems.get(rule).size ? 'Failed' : passes[rule] === shops.length ? 'Passed' : 'Not reached',
      }));
      return {
        done: !all.size && list.every(rule => rule.state === 'Passed'), problems: [...all], rules: list,
        tried: { orders: shops[0].typed.length, others: shops[1].typed.length, changes }, after: after[0] ?? null,
      };
    },
  };
}
