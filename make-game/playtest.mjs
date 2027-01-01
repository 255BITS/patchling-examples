/** Plays a game in a real browser and says what holds. None of the checks ask a model. */
import { playKit } from './play-kit.mjs';

const CHECKS = {
  runs: 'the page loads and answers',
  clean: 'no errors',
  painted: 'the canvas is painted',
  alive: 'something moves without input',
  answers: 'the arrow keys change something after Enter and Space',
  map: 'show("map") draws a picture',
  cast: 'show("cast") draws a picture',
  plays: 'at least 3 plays, all pass',
  winnable: 'the recorded keys of the win play win again on a fresh page',
};

/** Nothing in a page may load or send anything. */
export const RULES = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:";

/** The game with its rules in front, and with the play kit for a playtest. */
export function gamePage(html, { kit = false } = {}) {
  const doctype = /^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype[^>]*>/i.exec(html);
  const cut = doctype ? doctype[0].length : 0;
  return (cut ? html.slice(0, cut) : '<!doctype html>')
    + `<meta http-equiv="Content-Security-Policy" content="${RULES}">`
    + (kit ? `<script>(${playKit})()</script>` : '') + html.slice(cut);
}

/** @param {(html: string, method: string, args?: any[]) => Promise<any>} play from openBrowser() */
export async function playtest(play, html) {
  const page = gamePage(html, { kit: true });
  const call = async (method, ...args) => {
    try { return (await play(page, method, args)) || { failed: true, errors: ['the page gave no answer'] }; }
    catch (error) { return { failed: true, errors: [String(error?.message || error).slice(0, 300)] }; }
  };
  const info = await call('info');
  if (info.failed) return { checks: { runs: false }, score: 0, basics: {}, map: {}, cast: {}, plays: [], errors: info.errors };

  const count = Math.min(8, info.plays?.length || 0);
  const [basics, map, cast, ...plays] = await Promise.all([call('basics'), call('view', 'map'), call('view', 'cast'),
    ...Array.from({ length: count }, async (_, i) => {
      const p = await call('play', i);
      // A win counts when its recorded keys win again without the autopilot.
      if (p.log?.length && p.after?.scene === 'won') p.again = await call('replay', p.log);
      return p;
    })]);
  // The page is a model's work: take pictures from it only as pictures.
  const picture = src => (typeof src === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src) ? src : null);
  for (const r of [basics, map, cast, ...plays]) for (const key of ['title', 'start', 'end', 'picture']) if (key in r) r[key] = picture(r[key]);
  plays.forEach((p, i) => {
    p.name = String(p.name ?? info.plays[i]).slice(0, 80);
    if (p.failed) { p.ok = false; p.why = p.errors[0]; }
  });

  const errors = [...new Set([info, basics, map, cast, ...plays].flatMap(r => r.errors || []))].slice(0, 12);
  const checks = {
    runs: !basics.failed,
    clean: !errors.length,
    painted: (basics.colors || 0) >= 12,
    alive: (basics.idle || 0) > 0.002,
    answers: (basics.moved || 0) > 0 || (basics.seen || 0) > 0,
    map: !!map.ok && map.colors >= 8,
    cast: !!cast.ok && cast.colors >= 6,
    plays: count >= 3 && plays.every(p => p.ok),
    winnable: plays.some(p => p.again?.state?.scene === 'won'),
  };
  // Partly passed plays count too, so that fixing one of two broken plays is progress.
  const score = Object.values(checks).filter(Boolean).length + (count ? plays.filter(p => p.ok).length / count : 0);
  return { checks, score, basics, map, cast, plays, errors };
}

export const finished = result => Object.keys(CHECKS).every(name => result.checks[name]);

/** What the playtest found, in words. The model reads this. */
export function report(result) {
  return [
    ...Object.keys(result.checks).map(name => `${result.checks[name] ? 'ok  ' : 'FAIL'}  ${CHECKS[name]}`),
    ...result.plays.map(p => `${p.ok ? 'ok  ' : 'FAIL'}  play "${p.name}"${p.ok ? '' : ': ' + p.why}`
      + (p.log ? ` (autopilot, ${Math.round(p.seconds)} s, ended in scene ${p.after?.scene})` : '')),
    ...result.errors.map(error => 'error: ' + error),
  ].join('\n');
}

export const failures = result => report(result).split('\n').filter(line => /^(?:FAIL|error)/.test(line));

/** One picture of what the playtest saw, for the model to look at. */
export async function contactSheet(play, result) {
  const all = [['title screen', result.basics.title], ['after Enter + Space', result.basics.start],
    ...result.plays.map(p => [(p.ok ? 'PASS ' : 'FAIL ') + p.name, p.picture]),
    ['show(map)', result.map.picture], ['show(cast)', result.cast.picture]].filter(([, src]) => src);
  const tiles = all.length > 9 ? [...all.slice(0, 7), ...all.slice(-2)] : all;
  return tiles.length ? play(gamePage('', { kit: true }), 'sheet', [tiles]).catch(() => null) : null;
}
