// node workout-app/test/ui.test.js [outdir] — runs Index.html + Code.gs (on fake Sheets) in a phone-sized browser.
const fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium, devices } = require('playwright');
const dir = path.join(__dirname, '..');
const out = process.argv[2] || path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });

const seed = `
setup();
(function () {
  // ~12 weeks of history with steady progression, so stats have something to show.
  var plans = getData().programs, days = [1, 3, 5], n = 0;
  var start = new Date(); start.setDate(start.getDate() - 84);
  for (var d = new Date(start); d < new Date(Date.now() - 864e5); d.setDate(d.getDate() + 1)) {
    if (days.indexOf(d.getDay()) < 0 || (n % 7 === 4 && d.getDay() === 5)) { continue; }
    var w = n % 2 ? 'Gym or Coop Day' : 'Gym Day', k = Math.floor(n / 2); n++;
    var ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var entries = plans.filter(function (p) { return p.workout === w && !p.altFor; }).map(function (p, i) {
      var base = { 'Sumo Deadlift': 135, 'Seated Lat Pull': 90, 'Heels Elevated Goblet Squat': 35, 'DB Bench Press Single-Single-Double': 30 }[p.exercise] || 15 + i * 5;
      var sets = []; for (var s = 0; s < p.sets; s++) sets.push(p.type === 'time' ? { seconds: 30 } :
        p.type === 'bodyweight' ? { reps: 6 + (k % 3), rpe: 7 } : { weight: base + 5 * Math.floor(k / 2), reps: 6 + ((k + s) % 3), rpe: 8 });
      return { exercise: p.exercise, category: p.category, type: p.type, perSide: p.perSide, sets: sets };
    });
    saveSession({ id: 'seed' + n, date: ymd, workout: w, entries: entries });
  }
})();
window.__offline = false;
window.google = { script: { get run() {
  var ok, fail; var h = {
    withSuccessHandler(f) { ok = f; return h; }, withFailureHandler(f) { fail = f; return h; } };
  ['getData', 'saveSession', 'deleteSession'].forEach(function (fn) { h[fn] = function () {
    var args = JSON.parse(JSON.stringify([].slice.call(arguments)));
    setTimeout(function () {
      if (window.__offline) return fail(new Error('NetworkError'));
      try { ok(JSON.parse(JSON.stringify(window[fn].apply(null, args)))); } catch (e) { fail(e); }
    }, 30);
  }; });
  return h; } } };
`;
let html = fs.readFileSync(path.join(dir, 'Index.html'), 'utf8');
const inject = '<script>' + fs.readFileSync(path.join(__dirname, 'fake-gas.js'), 'utf8') + '</script><script>' +
  fs.readFileSync(path.join(dir, 'Code.gs'), 'utf8') + '</script><script>' + seed + '</script>';
html = html.replace('<main id="app">', inject + '<main id="app">');

(async () => {
  const browser = await chromium.launch();
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
    await ctx.route('http://app.test/**', r => r.fulfill({ contentType: 'text/html', body: html }));
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.goto('http://app.test/');
    await page.waitForSelector('.pick');
    const shot = n => page.screenshot({ path: path.join(out, scheme + '-' + n + '.png'), fullPage: true });
    if (scheme === 'light') await shot('1-picker');

    // Start a workout and log some sets
    await page.click('.pick[data-name="Gym or Coop Day"]');
    await page.waitForSelector('.ex-title');
    assert.ok(await page.isVisible('text=Last ('), 'shows last-time performance');
    await page.click('text=⇄ Swap to Dead Start Pushups');
    assert.ok(await page.isVisible('.ex-title:has-text("Dead Start Pushups")'));
    const sumo = page.locator('.card', { has: page.locator('.ex-title', { hasText: 'Sumo Deadlift' }) });
    await sumo.locator('input[data-field="weight"]').first().fill('185');
    assert.strictEqual(await sumo.locator('input[data-field="weight"]').nth(4).inputValue(), '185', 'weight carries down');
    for (let i = 0; i < 3; i++) { await sumo.locator('input[data-field="reps"]').nth(i).fill('3'); await sumo.locator('input[data-field="rpe"]').nth(i).fill(String(6 + i)); }
    if (scheme === 'light') await shot('2-session');

    // Reload mid-workout: in-progress session survives
    await page.reload(); await page.waitForSelector('.ex-title');
    assert.strictEqual(await sumo.locator('input[data-field="reps"]').nth(2).inputValue(), '3', 'autosave survived reload');

    // Offline finish → queued; back online → synced
    const before = await page.evaluate(() => __sheets.Log.rows.length);
    await page.evaluate(() => { window.__offline = true; });
    await page.click('[data-action="finish"]');
    await page.waitForSelector('.banner:has-text("not yet in Sheets")');
    await page.evaluate(() => { window.__offline = false; });
    await page.click('[data-action="retry"]');
    await page.waitForFunction(() => !document.querySelector('.banner'));
    const after = await page.evaluate(() => __sheets.Log.rows.length);
    assert.strictEqual(after - before, 3, 'three Sumo sets saved (empty sets skipped)');
    const saved = await page.evaluate(() => __sheets.Log.rows.slice(-1)[0]);
    assert.strictEqual(saved[3], 'Sumo Deadlift'); assert.strictEqual(saved[8], 185); assert.strictEqual(saved[10], 8);

    await page.click('nav [data-tab="history"]');
    await page.click('[data-action="toggle"] >> nth=0');
    if (scheme === 'light') await shot('3-history');

    await page.click('nav [data-tab="stats"]');
    await page.waitForSelector('#weekly svg');
    await page.selectOption('select[data-action="progressEx"]', 'sumo deadlift');
    await page.waitForSelector('#progress svg .line');
    await page.locator('#progress svg').scrollIntoViewIfNeeded();
    const box = await page.locator('#progress svg').boundingBox();
    await page.touchscreen.tap(box.x + box.width * 0.6, box.y + 80);
    assert.ok(await page.isVisible('#tip'), 'tooltip on hover');
    await shot('4-stats');
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  }
  await browser.close();
  console.log('ui tests passed; screenshots in ' + out);
})().catch(e => { console.error(e); process.exit(1); });
