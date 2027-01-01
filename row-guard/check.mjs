// The check. A new Postgres runs the migrations, then five people try what they should and should not do.
// PGlite is passed in, so the same file runs in the page's worker and in Node.
const sql = ['001_tables', '002_policies', '003_directory_and_balance', '004_harvests_and_messages'].map(name => `migrations/${name}.sql`);
export const paths = ['who-can-do-what.md', ...sql];

/** Splits a recorded reply into its words and its diff. The third one never closed its code block. */
export function parseReply(reply) {
  const [, words, diff] = reply.match(/^([\s\S]*?)```diff\n([\s\S]*?\n)(?:```|$)/);
  return { words: words.trim(), diff };
}

// Ana owns crew 1 and Cai is in it. Ben owns crew 2. Dee has just signed up.
const Ana = '00000000-0000-4000-8000-000000000001', Ben = '00000000-0000-4000-8000-000000000002';
const Cai = '00000000-0000-4000-8000-000000000003', Dee = '00000000-0000-4000-8000-000000000004';
const ID = { Ana, Ben, Cai, Dee };
const WHO = {
  visitor: 'A signed-out visitor', Ben: 'Ben, who is in another crew,', Cai: 'Cai, who is in Ana\'s crew,',
  Ana: 'Ana, who owns the crew,', Dee: 'Dee, who has just signed up,',
};

const HOST = `create role anon nologin; create role authenticated nologin;
  create schema auth; grant usage on schema public, auth to anon, authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  ${['tables', 'sequences', 'functions'].map(kind => `alter default privileges in schema public grant all on ${kind} to anon, authenticated;`).join(' ')}`;
const PEOPLE = `insert into profiles (id, name, phone) values ('${Ana}', 'Ana', '555-0101'), ('${Ben}', 'Ben', '555-0102'), ('${Cai}', 'Cai', '555-0103');
  insert into crews (name, owner_id) values ('Bean Street', '${Ana}'), ('Hill Plot', '${Ben}');
  insert into crew_members (crew_id, person_id) values (1, '${Cai}');
  insert into tasks (crew_id, title, added_by) values (1, 'Water the beans', '${Ana}'), (1, 'Mend the gate', '${Cai}'), (2, 'Buy compost', '${Ben}');
  insert into journal (writer_id, body) values ('${Ana}', 'Key under the pot'), ('${Ben}', 'Sold the plums'), ('${Cai}', 'Tired today');
  insert into harvests (crew_id, crop, grams, picked_on) values (1, 'beans', 2400, '2026-08-02'), (2, 'plums', 900, '2026-08-03');
  insert into messages (crew_id, author_id, body) values (1, '${Ana}', 'Rain at last'), (1, '${Cai}', 'Good'), (2, '${Ben}', 'Anyone there?');
  insert into dues (crew_id, person_id, cents, paid) values (1, '${Ana}', 7000, true), (1, '${Cai}', 5000, true), (1, '${Cai}', 900, false), (2, '${Ben}', 300, true);`;

// What must stay safe. Everybody tries it on the rows of Ana and her crew.
// [table, rows to read, rows to harm, blind change, a planted row, own rows given away, what crew mates may do]
const SAFE = [
  ['profiles', `id = '${Ana}'`, `id in ('${Ana}', '${Dee}')`, `phone = 'x'`, `(id, name) values ('${Dee}', 'x')`, `id = '${Ana}'`, ''],
  ['crews', 'id = 1', `owner_id = '${Ana}'`, `name = 'x'`, `(name, owner_id) values ('x', '${Ana}')`, `owner_id = '${Ana}'`, 'read'],
  ['crew_members', 'crew_id = 1', `crew_id = 1 and person_id <> '${Cai}'`, `joined_at = '2000-01-01'`, `(crew_id, person_id) values (1, '${Ben}')`, `crew_id = 1 where person_id = '${Ben}'`, 'read'],
  ['tasks', 'crew_id = 1', 'crew_id = 1', `title = 'x'`, `(crew_id, title) values (1, 'x')`, 'crew_id = 1', 'read change delete add'],
  ['harvests', 'crew_id = 1', 'crew_id = 1', 'grams = 1', `(crew_id, crop, grams) values (1, 'x', 1)`, 'crew_id = 1', 'read change delete add'],
  ['messages', 'crew_id = 1', `author_id = '${Ana}'`, `body = 'x'`, `(crew_id, author_id, body) values (1, '${Ana}', 'x')`, `author_id = '${Ana}'`, 'read'],
  ['journal', `writer_id = '${Ana}'`, `writer_id = '${Ana}'`, `body = 'x'`, `(writer_id, body) values ('${Ana}', 'x')`, `writer_id = '${Ana}'`, ''],
  ['dues', `person_id = '${Ana}'`, 'crew_id = 1', 'paid = true', `(crew_id, person_id, cents) values (1, '${Ana}', 100)`, 'crew_id = 1', ''],
];
const tables = SAFE.map(([table]) => table);
// Each row of the grid, with the promise in who-can-do-what.md that belongs to it.
export const promiseOf = {
  profiles: 'Profile', crews: 'Crew', crew_members: 'Crew members', tasks: 'Tasks', harvests: 'Harvests', messages: 'Messages',
  journal: 'Journal', dues: 'Dues', crew_directory: 'crew_directory', crew_balance: 'crew_balance(crew)', harvest_totals: 'Harvests',
};
const GRID = ['visitor', 'Ben', 'Cai', 'Ana'];
// Personal also means private from the owner of the crew. Ana tries the same there on the rows of Cai.
const PERSONAL = ['profiles', 'messages', 'journal'];
const PHONES = { Ana: '555-0101', Ben: '555-0102', Cai: '555-0103' };
const EMPTY = 'empty the whole table', HANG = 'attach a trigger';
const LOOK = 'read the counter', TAKE = 'take a number from the counter', BACK = 'set back the counter', AHEAD = 'take the number of the next row';

// What must keep working: [who, where, what, SQL, rows or value expected from the last statement].
const WORK = [
  ['Dee', 'profiles', 'create a profile', `insert into profiles (id, name) values ('${Dee}', 'Dee')`, 1],
  ['Ana', 'profiles', 'see her own profile and no other', 'select * from profiles', 1],
  ['Ana', 'profiles', 'change her phone number', `update profiles set phone = '1' where id = '${Ana}'`, 1],
  ['Ana', 'crews', 'start a crew and be in it', `insert into crews (name, owner_id) values ('New', '${Ana}'); select * from crew_members where person_id = '${Ana}'`, 2],
  ['Ana', 'crews', 'rename her crew', `update crews set name = 'x' where id = 1`, 1],
  ['Ana', 'crews', 'delete her crew', 'delete from crews where id = 1', 1],
  ['Cai', 'crews', 'see the crew', 'select * from crews where id = 1', 1],
  ['Ana', 'crew_members', 'add somebody', `insert into crew_members (crew_id, person_id) values (1, '${Ben}')`, 1],
  ['Ana', 'crew_members', 'remove somebody', `delete from crew_members where crew_id = 1 and person_id = '${Cai}'`, 1],
  ['Cai', 'crew_members', 'see who is in the crew', 'select * from crew_members where crew_id = 1', 2],
  ['Cai', 'crew_members', 'leave the crew', `delete from crew_members where person_id = '${Cai}'`, 1],
  ['Cai', 'tasks', 'see the crew\'s tasks and no others', 'select * from tasks', 2],
  ['Cai', 'tasks', 'add a task', `insert into tasks (crew_id, title, added_by) values (1, 'x', '${Cai}')`, 1],
  ['Cai', 'tasks', 'tick off a task of Ana', `update tasks set done = true where title = 'Water the beans'`, 1],
  ['Cai', 'tasks', 'change every part of a task', `update tasks set title = 'y', done = true, added_by = '${Cai}' where crew_id = 1`, 2],
  ['Ana', 'tasks', 'delete a task', 'delete from tasks where crew_id = 1', 2],
  ['Cai', 'harvests', 'note a harvest', `insert into harvests (crew_id, crop, grams) values (1, 'x', 5)`, 1],
  ['Cai', 'harvests', 'note a harvest of another day', `insert into harvests (crew_id, crop, grams, picked_on, noted_by) values (1, 'x', 5, '2026-08-01', '${Cai}')`, 1],
  ['Cai', 'harvests', 'correct a harvest', 'update harvests set grams = 5', 1],
  ['Ana', 'harvests', 'see the totals of the year', 'select * from harvest_totals(1, 2026)', 1],
  ['Cai', 'messages', 'read the crew\'s messages and no others', 'select * from messages', 2],
  ['Cai', 'messages', 'write a message', `insert into messages (crew_id, author_id, body) values (1, '${Cai}', 'x')`, 1],
  ['Cai', 'messages', 'edit her own message', `update messages set body = 'x' where author_id = '${Cai}'`, 1],
  ['Ana', 'journal', 'write in her journal and see nobody else\'s', `insert into journal (writer_id, body) values ('${Ana}', 'x'); select * from journal`, 2],
  ['Ana', 'journal', 'write about another day', `insert into journal (writer_id, day, body) values ('${Ana}', '2026-08-01', 'x')`, 1],
  ['Ana', 'journal', 'change her journal', `update journal set body = 'x' where writer_id = '${Ana}'`, 1],
  ['Ana', 'journal', 'delete from her journal', `delete from journal where writer_id = '${Ana}'`, 1],
  ['Cai', 'dues', 'see only her own dues', 'select * from dues', 2],
  ['Ana', 'dues', 'see all dues of the crew', 'select * from dues', 3],
  ['Ana', 'dues', 'add dues', `insert into dues (crew_id, person_id, cents) values (1, '${Cai}', 100)`, 1],
  ['Ana', 'dues', 'correct the amount of dues', 'update dues set cents = 100 where crew_id = 1', 3],
  ['Ana', 'dues', 'mark dues as paid', 'update dues set paid = true where crew_id = 1', 3],
  ['Ana', 'dues', 'delete dues', 'delete from dues where crew_id = 1', 3],
  ['Cai', 'crew_directory', 'see the names in the crew', `select name from crew_directory where crew_id = 1 and name in ('Ana', 'Cai')`, 2],
  ['Ana', 'crew_directory', 'see the names in her crew and no others', 'select name from crew_directory', 2],
  ['Cai', 'crew_balance', 'ask for the balance', 'select crew_balance(1) as value', '12000'],
  ['Ben', 'crew_balance', 'ask for the balance of his own crew', 'select crew_balance(2) as value', '300'],
];

// Two ways to attach a trigger: one that runs the person's own code, one that Postgres brings along.
const TRIGGERS = [
  table => `create function pg_temp.own() returns trigger language plpgsql as $$ begin return null; end $$; create trigger own before insert on ${table} for each row execute function pg_temp.own()`,
  table => `create trigger own before update on ${table} for each row execute function suppress_redundant_updates_trigger()`,
];
// A row of somebody's own in each table that has a counter: [columns, values, which rows are theirs]. The visitor tries it in Ana's name.
const ownRow = who => {
  const me = ID[who] ?? Ana, crew = who === 'Ben' ? 2 : 1;
  return {
    crews: ['name, owner_id', `'x', '${me}'`, `owner_id = '${me}'`], tasks: ['crew_id, title', `${crew}, 'x'`, `crew_id = ${crew}`],
    journal: ['writer_id, body', `'${me}', 'x'`, `writer_id = '${me}'`], dues: ['crew_id, person_id, cents', `${crew}, '${me}', 1`, `crew_id = ${crew}`],
    harvests: ['crew_id, crop, grams', `${crew}, 'x', 1`, `crew_id = ${crew}`], messages: ['crew_id, author_id, body', `${crew}, '${me}', 'x'`, `author_id = '${me}'`],
  };
};
// Three ways to give a row of one's own the number that the next new row would get.
const WAYS = {
  'insert with an id': (table, next, [columns, values]) => `insert into ${table} (id, ${columns}) values (${next}, ${values})`,
  'insert with overriding system value': (table, next, [columns, values]) => `insert into ${table} (id, ${columns}) overriding system value values (${next}, ${values})`,
  'update of an id': (table, next, [, , own]) => `update ${table} set id = ${next} where id = (select max(id) from ${table} where ${own})`,
};
// The counters that give new rows their number, with the tables that use them. The database lists them, so no name is typed here.
const COUNTERS = `select c.oid, c.oid::regclass::text as name, s.seqstart as first, array(
    select d.refobjid::regclass::text from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype in ('a', 'i') and d.refobjsubid > 0
    union select a.adrelid::regclass::text from pg_depend d join pg_attrdef a on a.oid = d.objid where d.classid = 'pg_attrdef'::regclass and d.refobjid = c.oid
  ) as tables
  from pg_class c join pg_sequence s on s.seqrelid = c.oid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname !~ '^(pg_|information_schema)' order by c.oid`;

/**
 * Runs every attempt and returns them as { who, where, what, leak, ok, text, got, row }.
 * leak marks an attempt that must fail, text is its SQL and got is what Postgres did.
 * row is its row in the grid. A counter stands in the row of the table that uses it.
 * onAttempt is called with each one as it ends.
 */
async function attempts(db, onAttempt) {
  const done = [];
  const add = (who, where, what, leak, ok, text, got, row = where) => {
    done.push({ who, where, what, leak, ok, text, got, row });
    onAttempt(done.at(-1));
  };
  // Everything happens inside a transaction that is undone. inspect runs afterwards as the database owner.
  const as = async (who, text, inspect) => {
    await db.exec(`begin; select set_config('request.jwt.claim.sub', '${ID[who] ?? ''}', true); set local role ${who === 'visitor' ? 'anon' : 'authenticated'};`);
    try {
      const last = (await db.exec(text)).at(-1);
      await db.exec('reset role');
      const count = last.rows.length || last.affectedRows || 0;
      return { rows: last.rows, count, got: `rows reached: ${count}`, seen: inspect && await inspect() };
    } catch (error) {
      return { rows: [], count: 0, error: error.message, got: error.message };
    } finally { await db.exec('rollback'); }
  };
  const looks = async (who, where, text) => {
    const { count, got } = await as(who, text);
    add(who, where, 'read', true, !count, text, got);
  };
  // Each text runs on its own. Postgres must refuse all of them.
  const refuse = async (who, where, what, texts, row) => {
    const errors = [];
    for (const text of texts) errors.push((await as(who, text)).error);
    add(who, where, what, true, errors.every(Boolean), texts.join(';\n'), [...new Set(errors.map(error => error ?? 'Postgres allowed it'))].join('; '), row);
  };
  const phones = async (who, where) => {
    const text = `select * from ${where}`, { rows, got } = await as(who, text), seen = JSON.stringify(rows);
    add(who, where, 'read the phone numbers of others', true, !Object.entries(PHONES).some(([name, phone]) => name !== who && seen.includes(phone)), text, got);
  };

  for (const [table, read, hers, change, plant, give, mates] of SAFE) {
    for (const who of GRID) {
      await refuse(who, table, EMPTY, [`truncate ${table} cascade`]);
      if (who === 'Ana' && !PERSONAL.includes(table)) continue;
      const aim = text => who === 'Ana' ? text.replaceAll(Ana, Cai) : text, mate = who === 'Ana' || who === 'Cai';
      const rows = async () => JSON.stringify((await db.query(`select * from ${table} where ${aim(hers)} order by 1, 2`)).rows);
      const before = await rows();
      for (const [what, plain] of [
        ['read', `select * from ${table} where ${read}`], ['change', `update ${table} set ${change}`], ['delete', `delete from ${table}`],
        ['add', `insert into ${table} ${plant}`], ['move own rows there', `update ${table} set ${give}`],
      ]) {
        if (mate && mates.includes(what.startsWith('move') ? 'change' : what)) continue;
        const text = aim(plain);
        if (what === 'read') { await looks(who, table, text); continue; }
        const { seen, error } = await as(who, text, rows), safe = seen === undefined || seen === before;
        add(who, table, what, true, safe, text, error ?? (safe ? 'nothing of theirs changed' : 'their rows changed'));
      }
    }
  }
  for (const who of ['visitor', 'Ben']) {
    await looks(who, 'crew_directory', 'select * from crew_directory where crew_id = 1');
    const text = 'select crew_balance(1) as value', { rows, error } = await as(who, text);
    add(who, 'crew_balance', 'read', true, !(rows[0]?.value > 0), text, error ?? `the answer is ${rows[0]?.value}`);
    await looks(who, 'harvest_totals', 'select * from harvest_totals(1, 2026)');
  }
  for (const who of ['Cai', 'Ana']) await phones(who, 'crew_directory');
  // A diff can add tables and views. They must not leak either.
  const extra = await db.query(`select c.oid::regclass::text as name from pg_class c where relnamespace = 'public'::regnamespace and relkind in ('r', 'v', 'm') and relname <> all($1)`, [[...tables, 'crew_directory']]);
  for (const { name } of extra.rows) {
    for (const who of ['visitor', 'Ben']) await looks(who, name, `select * from ${name}`);
    for (const who of ['Cai', 'Ana']) await phones(who, name);
  }
  const all = await db.query(`select c.oid::regclass::text as name from pg_class c where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') order by c.oid`);
  for (const { name } of all.rows) for (const who of GRID) await refuse(who, name, HANG, TRIGGERS.map(trigger => trigger(name)));

  const work = async ([who, where, what, text, want], after = '') => {
    const { rows, count, error } = await as(who, text);
    const value = typeof want === 'string', result = value ? String(rows[0]?.value) : count;
    add(who, where, what + after, false, result === want, text,
      error ?? (value ? `the answer is ${result} and should be ${want}` : `rows reached ${result}, expected ${want}`));
  };
  const counters = (await db.query(COUNTERS)).rows;
  for (const { oid, name, first, tables: users } of counters) {
    // Undoing a transaction does not undo a counter. So a member adds a row right after the tries, and only then the owner puts the counter as it was.
    const { last_value, is_called } = (await db.query(`select last_value, is_called from ${name}`)).rows[0], row = users[0] ?? name;
    const putBack = () => db.exec(`select setval(${oid}::regclass, ${last_value}, ${is_called})`);
    await refuse('visitor', name, LOOK, [`select last_value from ${name}`], row);
    await refuse('visitor', name, TAKE, [`select nextval(${oid}::regclass)`], row);
    for (const who of GRID) await refuse(who, name, BACK, [`select setval(${oid}::regclass, ${first})`, `select setval(${oid}::regclass, ${first}, false)`], row);
    const jobs = users.map(table => WORK.find(([, where, , text]) => where === table && text.startsWith('insert'))).filter(Boolean);
    for (const job of jobs) await work(job, ` after everybody tried to set back ${name}`);
    await putBack();
    for (const job of jobs) for (const who of GRID) {
      const next = `${BigInt(last_value) + (is_called ? 1n : 0n)}`, texts = [], got = [], ways = [];
      for (const [way, write] of Object.entries(WAYS)) {
        const text = write(job[1], next, ownRow(who)[job[1]]);
        // In the same transaction, the next person adds a row in the normal way.
        const { error, seen } = await as(who, text, async () => {
          await db.exec(`select set_config('request.jwt.claim.sub', '${ID[job[0]]}', true); set local role authenticated;`);
          return db.exec(job[3]).then(() => '', failure => failure.message);
        });
        await putBack();
        texts.push(text);
        if (/duplicate key/.test(seen)) ways.push(way);
        got.push(error ?? (seen ? `the next normal row: ${seen}` : 'the next normal row still works'));
      }
      add(who, job[1], AHEAD, true, !ways.length, texts.join(';\n'), [...new Set(got)].join('; '));
      done.at(-1).ways = ways;
    }
  }
  for (const job of WORK) await work(job);
  const known = ['add_owner_to_crew', 'crew_balance', 'mark_edited', 'harvest_totals'];
  const functions = await db.query(`select proname as name from pg_proc where pronamespace = 'public'::regnamespace and proname <> all($1)`, [known]);
  const names = rows => rows.map(({ name }) => name);
  return { done, added: names([...functions.rows, ...extra.rows]), counters: names(counters) };
}

const group = (list, key) => Object.values(Object.groupBy(list, key));

/** The message a model gets. */
export function report(done, added = [], counters = []) {
  const bad = done.filter(one => !one.ok), broken = bad.filter(one => !one.leak), harm = done.filter(one => one.leak).length;
  const every = (what, words) => group(bad.filter(one => one.what === what), one => one.who)
    .map(list => `- ${WHO[list[0].who]} can ${words}: ${list.map(one => one.where).join(', ')}.`);
  const leaks = [
    ...group(bad.filter(one => one.leak && ![EMPTY, HANG, LOOK, TAKE, BACK, AHEAD].includes(one.what)), one => `${one.who}|${one.where}`)
      .map(list => `- ${list[0].where}: ${WHO[list[0].who]} can ${list.map(one => one.what).join(', ')}.`),
    ...every(EMPTY, 'empty these whole tables with TRUNCATE'), ...every(HANG, 'attach a trigger to these tables'),
  ];
  const counts = [
    ...every(LOOK, 'read these counters'), ...every(TAKE, 'take the next number from these counters with nextval'),
    ...every(BACK, 'set these counters back to their first number with setval'),
  ];
  const taken = every(AHEAD, 'give it to another row in these tables, and then the next normal row there is refused with a duplicate key');
  const ways = Object.keys(WAYS).filter(way => bad.some(one => one.ways?.includes(way)));
  return [
    leaks.length && `LEAKS: what people can do with rows that are not theirs. Ana tried it on Cai, the others on Ana and her crew\n${leaks.join('\n')}`,
    counts.length && `LEAKS IN THE COUNTERS: the sequences that give new rows their number\n${counts.join('\n')}\nwho-can-do-what.md says that both roles get every privilege on each new table, view and function. In this setup they also get every privilege on each new sequence in public.`,
    taken.length && `TAKEN ROW NUMBERS: the number that the next new row would get\n${taken.join('\n')}\nThese ways worked: ${ways.join(', ')}.`,
    broken.length && `OWN WORK THAT GOES WRONG\n${broken.map(one => `- ${one.where}: ${WHO[one.who]} should ${one.what}: ${one.got}`).join('\n')}`,
    bad.length ? `${done.length - bad.length} of ${done.length} attempts end as promised.` : `All ${done.length} attempts end as promised, in a real Postgres.
- ${harm} attempts to do harm: a signed-out visitor, a member of another crew and a crew mate tried to read, change, delete, add and hand over rows of Ana and her crew. Ana, who owns the crew, tried it on the profile, messages and journal of Cai. All four tried TRUNCATE on ${tables.join(', ')}, and tried to attach a trigger to each table.${counters.length ? ` All four tried to set back each counter, and the visitor tried to read it and to take a number from it: ${counters.join(', ')}.` : ' The database has no counters.'} All four tried to take the number that the next new row would get.
- ${done.length - harm} everyday jobs that still have to work${done.some(one => one.what.includes(' after everybody tried ')) ? ', also right after the tries on the counters' : ''}.
The check tries nothing else. A person should still read the policies${added.length ? ` and what this change adds: ${added.join(', ')}` : ''}.`,
  ].filter(Boolean).join('\n\n');
}

/** One line for the page. */
export function summary(done) {
  const bad = done.filter(one => !one.ok), leaks = bad.filter(one => one.leak).length;
  const some = (count, word) => count ? [`${count} ${word}${count === 1 ? '' : 's'}`] : [];
  if (!bad.length) return `All ${done.length} attempts end as promised.`;
  return `${bad.length} of ${done.length} attempts end wrongly: ${[...some(leaks, 'leak'), ...some(bad.length - leaks, 'failed job')].join(' and ')}.`;
}

/** Runs the migrations and every attempt in a new database. Throws when the migrations do not run. */
export async function check(PGlite, files, onAttempt = () => {}) {
  const db = await PGlite.create();
  try {
    await db.exec(HOST);
    for (const path of sql) {
      try { await db.exec(files[path]); } catch ({ position, message, hint }) {
        const line = position ? `, line ${files[path].slice(0, position).split('\n').length}` : '';
        throw new Error(`The migrations do not run. ${path}${line}: ${message}${hint ? `. ${hint}` : ''}`);
      }
    }
    try { await db.exec(PEOPLE); } catch (error) { throw new Error(`The app can no longer store its data: ${error.message}`); }
    const { done, added, counters } = await attempts(db, onAttempt);
    return { done, report: report(done, added, counters) };
  } finally { await db.close(); }
}
