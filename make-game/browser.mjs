/**
 * Opens pages in Chromium. A page holds code that a model wrote, so Chromium's own sandbox stays on,
 * every request is refused and each play gets a fresh browser context.
 */
import { chromium } from 'playwright-core';

const ADDRESS = 'http://game.invalid/';
const SLOTS = 4; // Pages at once. One long play sets the pace, so more do not help.
const PATIENCE = 90_000;

/** Chromium plays a model's code, so it does not get the API key that the script uses. */
export const withoutSecrets = env => Object.fromEntries(Object.entries(env).filter(([name]) => !/KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL/i.test(name)));

/** three: the pages draw in 3D. Chromium then does that on the processor, which it does not offer by itself. */
export async function openBrowser({ three = false } = {}) {
  // Only for a container of its own: there Chromium cannot start a second sandbox.
  const contained = process.env.MAKE_GAME_IN_CONTAINER === '1';
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROME_BIN || undefined,
      chromiumSandbox: !contained,
      env: withoutSecrets(process.env),
      args: [...(three ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []), '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
    });
  } catch (error) {
    if (/sandbox/i.test(error.message)) {
      throw new Error('Chromium could not start its sandbox, and code written by a model is not run without one.\n'
        + 'Allow unprivileged user namespaces, or run this in a container and set MAKE_GAME_IN_CONTAINER=1 there.');
    }
    throw new Error(`Chromium did not start: ${error.message.split('\n')[0]}\n`
      + 'Run "npx playwright-core install chromium", or set CHROME_BIN to a Chrome or Chromium program.');
  }

  let busy = 0;
  const waiting = [];
  const enter = () => (busy < SLOTS ? (busy++, Promise.resolve()) : new Promise(go => waiting.push(go)));
  const leave = () => { const next = waiting.shift(); if (next) next(); else busy--; };

  /** Opens the page fresh and answers window.__kit[method](...args). */
  async function play(html, method, args = []) {
    await enter();
    let context, timer;
    try {
      context = await browser.newContext({ viewport: { width: 1100, height: 700 }, serviceWorkers: 'block' });
      await context.route('**/*', route => (route.request().url() === ADDRESS
        ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : route.abort()));
      const late = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('the page stopped answering (an endless loop?)')), PATIENCE);
      });
      const run = async () => {
        const page = await context.newPage();
        await page.goto(ADDRESS, { waitUntil: 'commit' });
        await page.waitForFunction(() => window.__kit, null, { polling: 20 });
        return page.evaluate(([name, values]) => window.__kit[name](...values), [method, args]);
      };
      return await Promise.race([run(), late]);
    } finally {
      clearTimeout(timer);
      await context?.close().catch(() => {});
      leave();
    }
  }
  return { play, close: () => browser.close() };
}
