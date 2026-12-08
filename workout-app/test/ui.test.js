// node workout-app/test/ui.test.js [outdir] — runs Index.html + Code.gs (on fake Sheets) in a phone-sized browser.
const fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium, devices } = require('playwright');
const dir = path.join(__dirname, '..');
const out = process.argv[2] || path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });

const seed = `
// The fake sheet survives reloads (sessionStorage), like the real one would.
var __saved = sessionStorage.getItem('fake-sheets');
function __persistSheets() {
  var o = {}; Object.keys(__sheets).forEach(function (k) { o[k] = __sheets[k].rows; });
  sessionStorage.setItem('fake-sheets', JSON.stringify(o));
}
if (__saved) {
  var o = JSON.parse(__saved, function (k, v) { return typeof v === 'string' && /^\\d{4}-\\d{2}-\\d{2}T/.test(v) ? new Date(v) : v; });
  Object.keys(o).forEach(function (k) { SpreadsheetApp.getActive().insertSheet(k).rows = o[k]; });
} else {
setup();
(function () {
  // ~12 weeks of history with steady progression, so stats have something to show.
  var plans = getData().programs, days = [1, 3, 5], n = 0;
  var start = new Date(); start.setDate(start.getDate() - 84);
  for (var d = new Date(start); d < new Date(Date.now() - 864e5); d.setDate(d.getDate() + 1)) {
    if (days.indexOf(d.getDay()) < 0 || (n % 7 === 4 && d.getDay() === 5)) { continue; }
    var w = n % 2 ? 'Deadlift & Bench' : 'Squat & Press', k = Math.floor(n / 2); n++;
    var ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var entries = plans.filter(function (p) { return p.workout === w && !p.altFor; }).map(function (p, i) {
      var base = { 'Sumo Deadlift': 135, 'Seated Lat Pull': 90, 'Heels Elevated Goblet Squat': 35, 'DB Bench Press Single-Single-Double': 30 }[p.exercise] || 15 + i * 5;
      var sets = []; for (var s = 0; s < p.sets; s++) sets.push(p.type === 'time' ? { seconds: 30 } :
        p.type === 'bodyweight' ? { reps: 6 + (k % 3), rpe: 7 } : { weight: base + 5 * Math.floor(k / 2), reps: 6 + ((k + s) % 3), rpe: 8 });
      return { exercise: p.exercise, category: p.category, type: p.type, perSide: p.perSide, sets: sets };
    });
    // logged under the workouts' original names, like the real sheet: the app matches them by exercises
    saveSession({ id: 'seed' + n, date: ymd, workout: { 'Squat & Press': 'Gym Day', 'Deadlift & Bench': 'Gym or Coop Day' }[w], entries: entries });
  }
})();
__persistSheets();
}
window.__offline = false;
window.google = { script: { get run() {
  var ok, fail; var h = {
    withSuccessHandler(f) { ok = f; return h; }, withFailureHandler(f) { fail = f; return h; } };
  ['getData', 'saveSession', 'deleteSession', 'saveDraft', 'clearDraft'].forEach(function (fn) { h[fn] = function () {
    var args = JSON.parse(JSON.stringify([].slice.call(arguments)));
    setTimeout(function () {
      if (window.__offline) return fail(new Error('NetworkError'));
      try { var res = window[fn].apply(null, args); __persistSheets(); ok(JSON.parse(JSON.stringify(res))); } catch (e) { fail(e); }
    }, 30);
  }; });
  return h; } } };
`;
let html = fs.readFileSync(path.join(dir, 'Index.html'), 'utf8');
const inject = '<script>' + fs.readFileSync(path.join(__dirname, 'fake-gas.js'), 'utf8') + '</script><script>' +
  fs.readFileSync(path.join(dir, 'Code.gs'), 'utf8') + '</script><script>' + seed + '</script>';
html = html.replace('<main id="app">', inject + '<main id="app">');

// Reps and RPE are scroll wheels (index 0 = empty). A wheel only scrolls after a tap.
const wheel = (card, n, f = 'rpe') => card.locator('.wheel[data-field="' + f + '"]').nth(n);
const scrollTo = (loc, v) => loc.evaluate((w, v) => { w.scrollTop = v * w.clientHeight; w.dispatchEvent(new Event('scroll')); }, v);
const idle = page => page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))); // tap elsewhere
const tapSpin = async (loc, v) => {
  await loc.evaluate(w => w.scrollIntoView({ block: 'center' })); // keep clear of the sticky bars
  await loc.click({ force: true }); // force: locked wheels are aria-disabled but still tappable
  await scrollTo(loc, v);
  await loc.page().waitForTimeout(30);
  await idle(loc.page());
};
const spin = (card, n, v) => tapSpin(wheel(card, n), v);
const setReps = (card, n, v) => tapSpin(wheel(card, n, 'reps'), v);
const repsOf = (card, n) => wheel(card, n, 'reps').evaluate(w => +w.dataset.idx);
// A real finger swipe (CDP touch events) starting on loc; returns how far the page scrolled.
const swipe = async (loc, dy = 240) => {
  const page = loc.page(), cdp = await page.context().newCDPSession(page);
  await loc.evaluate(e => e.scrollIntoView({ block: 'center' }));
  const b = await loc.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2, y0 = await page.evaluate(() => scrollY);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let k = 1; k <= 12; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - k * dy / 12 }] }); await page.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(400); await cdp.detach();
  return (await page.evaluate(() => scrollY)) - y0;
};
// Type a weight like a person: tap the box (which takes last time's weight, selected), then type over it.
const typeWeight = async (loc, v) => {
  await loc.click();
  await loc.evaluate(e => e.select());
  await loc.page().keyboard.press('Backspace');
  if (v) await loc.page().keyboard.type(v);
};
const locked = (card, n) => wheel(card, n).evaluate(w => w.parentNode.classList.contains('locked'));
const rpeOf = (card, n) => wheel(card, n).evaluate(w => +w.dataset.idx);

(async () => {
  const browser = await chromium.launch();
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
    await ctx.route('http://app.test/**', r => r.fulfill({ contentType: 'text/html', body: html }));
    const page = await ctx.newPage();
    await page.clock.install();
    const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.goto('http://app.test/');
    await page.waitForSelector('.pick');
    const shot = n => page.screenshot({ path: path.join(out, scheme + '-' + n + '.png'), fullPage: true });
    if (scheme === 'light') await shot('1-picker');
    // Numbered workouts, each matched to its history (logged under the old names), with this week's status
    assert.deepStrictEqual(await page.locator('.pick .num').allTextContents(), ['1', '2']);
    assert.ok(/last|Done/.test(await page.textContent('.pick[data-name="Squat & Press"] .when')), 'old sessions count as this workout');
    const lede = await page.textContent('.lede'), doneN = await page.locator('.pick.done').count();
    assert.ok(new RegExp('This week: ' + doneN + ' of 2 done|All 2 done').test(lede), 'week summary matches cards: ' + lede);
    assert.strictEqual(await page.locator('.pick.next').count(), doneN < 2 ? 1 : 0, 'one workout is up next');
    assert.ok(/Lat Pull/.test(await page.textContent('.pick[data-name="Squat & Press"] .lifts')), 'main lifts listed');

    // Start a workout and log some sets
    await page.click('.pick[data-name="Deadlift & Bench"]');
    await page.waitForSelector('.ex-title');
    assert.ok(await page.isVisible('text=Last time,'), 'shows last-time performance');
    assert.ok(await page.isVisible('.tip'), 'first-run tip');
    await page.click('[data-action="tip-done"]');
    assert.strictEqual(await page.locator('.tip').count(), 0, 'tip dismissed');
    // Whole-workout clock: starts on open, pauses, and can be corrected
    await page.clock.fastForward(125000);
    await page.waitForFunction(() => /^2:0\d$/.test(document.getElementById('wclock-t').textContent));
    await page.click('[data-action="wclock"]'); // pause
    const held = await page.textContent('#wclock-t');
    await page.clock.fastForward(60000);
    assert.strictEqual(await page.textContent('#wclock-t'), held, 'paused clock holds');
    await page.click('[data-action="wclock"]'); // resume
    await page.click('[data-action="wclock-edit"]');
    await page.fill('#wclock-min', '50');
    await page.click('[data-action="wclock-save"]');
    assert.ok(/^50:0\d$/.test(await page.textContent('#wclock-t')), 'edited clock');
    if (scheme === 'light') await page.screenshot({ path: path.join(out, 'light-clock.png') });
    await page.click('text=⇄ Swap to Dead Start Pushups');
    assert.ok(await page.isVisible('.ex-title:has-text("Dead Start Pushups")'));
    const sumo = page.locator('.card', { has: page.locator('.ex-title', { hasText: 'Sumo Deadlift' }) });
    // Tapping an empty weight takes last time's weight for that set; typing replaces it; neither leaks into other sets
    const row1 = page.locator('.card', { has: page.locator('.ex-title', { hasText: 'Single Arm Row Supine Grip' }) });
    {
      const lw = n => row1.locator('input[data-field="weight"]').nth(n);
      assert.ok(await lw(1).getAttribute('placeholder'), 'has last time\'s weight');
      const ghost1 = await lw(1).getAttribute('placeholder');
      await lw(1).click();
      assert.strictEqual(await lw(1).inputValue(), ghost1, 'tap takes last time\'s weight');
      assert.strictEqual(await lw(2).inputValue(), '', 'accepting a weight doesn\'t fill other sets');
      await lw(0).click();
      await page.keyboard.type('95');
      assert.strictEqual(await lw(0).inputValue(), '95', 'typing replaces the suggested weight');
      assert.strictEqual(await lw(2).inputValue(), '95', 'a typed weight still carries down to empty sets');
      assert.strictEqual(await lw(1).inputValue(), await lw(1).getAttribute('placeholder'), '...but not over an accepted one');
      const split = page.locator('.card', { has: page.locator('.ex-title', { hasText: 'Split Squat' }) }).locator('input[data-field="weight"]').first();
      await split.evaluate(e => e.scrollIntoView({ block: 'center' }));
      await split.tap();
      assert.strictEqual(await split.inputValue(), await split.getAttribute('placeholder'), 'finger tap takes last time\'s weight');
      await page.keyboard.type('80');
      assert.strictEqual(await split.inputValue(), '80', 'typing after a finger tap replaces it');
    }
    await typeWeight(sumo.locator('input[data-field="weight"]').first(), '185');
    assert.strictEqual(await sumo.locator('input[data-field="weight"]').nth(4).inputValue(), '185', 'weight carries down');
    // RPE locked until weight AND reps are in
    assert.ok(await locked(sumo, 3), 'RPE locked with weight only');
    await spin(sumo, 3, 7); await page.waitForTimeout(50);
    assert.strictEqual(await rpeOf(sumo, 3), 0, 'locked wheel ignores scrolling');
    assert.ok(await page.isVisible('text=Enter weight and reps first'), 'tapping a locked wheel explains why');
    // an untapped wheel doesn't grab the scroll: page scrolls past it
    assert.strictEqual(await wheel(sumo, 0, 'reps').evaluate(w => getComputedStyle(w).overflowY), 'hidden', 'idle wheel lets the page scroll');
    await scrollTo(wheel(sumo, 0, 'reps'), 9); await page.waitForTimeout(50);
    assert.strictEqual(await repsOf(sumo, 0), 0, 'idle reps wheel ignores scrolling');
    // a swipe that starts on an idle wheel scrolls the page and leaves the number alone
    for (const [f, n] of [['reps', 0], ['rpe', 0], ['rpe', 3]]) {
      const moved = await swipe(wheel(sumo, n, f));
      assert.ok(moved > 150, 'swipe starting on an idle ' + f + ' wheel scrolls the page, moved ' + moved);
    }
    assert.strictEqual(await repsOf(sumo, 0), 0, 'swipe left reps alone');
    // once tapped, the same swipe spins the wheel instead of the page
    await wheel(sumo, 4, 'reps').evaluate(e => e.scrollIntoView({ block: 'center' }));
    await wheel(sumo, 4, 'reps').tap(); await page.waitForTimeout(100);
    const r0 = await repsOf(sumo, 4), moved = await swipe(wheel(sumo, 4, 'reps'), 90);
    assert.ok(Math.abs(moved) < 20, 'active wheel holds the page still, moved ' + moved);
    assert.ok(await repsOf(sumo, 4) > r0, 'swipe spins the active wheel');
    await idle(page); await setReps(sumo, 4, 0);
    assert.strictEqual(await repsOf(sumo, 4), 0);
    await setReps(sumo, 0, 3);
    assert.strictEqual(await repsOf(sumo, 0), 3, 'tap + scroll sets reps');
    assert.ok(!(await locked(sumo, 0)), 'RPE unlocks with weight + reps');
    assert.strictEqual(await wheel(sumo, 0).evaluate(w => getComputedStyle(w).overflowY), 'hidden', 'RPE still needs its own tap');
    await setReps(sumo, 0, 0);
    assert.ok(await locked(sumo, 0), 'RPE relocks when reps cleared');
    // tapping an empty reps wheel jumps to last time's reps
    await wheel(sumo, 0, 'reps').click(); await page.waitForTimeout(50); await idle(page);
    assert.ok(await repsOf(sumo, 0) >= 6, 'one tap picks last time\'s reps');
    for (let i = 0; i < 3; i++) { await setReps(sumo, i, 3); await spin(sumo, i, 6 + i); }
    await page.waitForTimeout(50);
    assert.strictEqual(await rpeOf(sumo, 2), 8, 'wheel sets RPE');
    // Volume: weight × reps × the exercise's multiplier, live
    assert.ok(/1,665 lb/.test(await sumo.locator('.ex-vol').textContent()), 'per-exercise volume');
    assert.ok(/^1,665 lb lifted$/.test(await page.textContent('#vol-total')), 'session volume');
    assert.strictEqual(await page.textContent('#sets-done'), '3 of 24 sets', 'sets tally in the timer band');
    // bodyweight: reps alone unlock RPE
    const push = page.locator('.card', { has: page.locator('.ex-title', { hasText: 'Dead Start Pushups' }) });
    assert.ok(await locked(push, 0));
    await setReps(push, 0, 12);
    assert.ok(!(await locked(push, 0)), 'bodyweight RPE unlocks with reps');
    // a locked RPE is never saved: bench 70×7 @8, then weight cleared → saved as 7 reps, no RPE
    const bench = page.locator('.card', { has: page.locator('.ex-title', { hasText: 'DB Bench Press' }) });
    await typeWeight(bench.locator('input[data-field="weight"]').first(), '70');
    await setReps(bench, 0, 7);
    await spin(bench, 0, 8); await page.waitForTimeout(50);
    assert.strictEqual(await rpeOf(bench, 0), 8);
    assert.ok(/Volume ×4/.test(await bench.textContent()), 'single-single-double counts 4 dumbbell lifts per rep');
    assert.ok(/^3,625 lb lifted$/.test(await page.textContent('#vol-total')), '1,665 + 70×7×4');
    await typeWeight(bench.locator('input[data-field="weight"]').first(), '');
    assert.ok(await locked(bench, 0));

    // Timer on a timed exercise (target 30s)
    const glute = page.locator('.card', { has: page.locator('.ex-title', { hasText: 'Glute Bridge Walkouts' }) });
    const gSec = n => glute.locator('input[data-field="seconds"]').nth(n);
    assert.ok(await glute.locator('text=Sec (goal 30)').isVisible(), 'shows goal');
    await glute.locator('.timer-btn').first().click();
    assert.ok(await glute.locator('.set-row.running').count() === 1, 'timer running');
    await page.clock.fastForward(31000);
    await page.waitForFunction(() => document.querySelector('input[data-field="seconds"]').value >= 31);
    assert.strictEqual(await glute.locator('.set-row.goal').count(), 1, 'goal reached state');
    await glute.locator('.timer-btn').first().click();
    const paused = +(await gSec(0).inputValue());
    await page.clock.fastForward(5000);
    assert.strictEqual(+(await gSec(0).inputValue()), paused, 'paused timer holds');
    assert.ok(paused >= 31 && paused <= 33, 'counted ~31s, got ' + paused);
    // typing over a running timer stops it and keeps the typed value
    await glute.locator('.timer-btn').nth(1).click();
    await page.clock.fastForward(4000);
    await gSec(1).fill('25');
    await page.clock.fastForward(4000);
    assert.strictEqual(await gSec(1).inputValue(), '25', 'typed value wins');
    assert.strictEqual(await glute.locator('.set-row.running').count(), 0);
    // resume from the edited value, and survive a reload while running
    await glute.locator('.timer-btn').nth(1).click();
    await page.clock.fastForward(2000);
    if (scheme === 'light') await shot('2-session');

    // Reload mid-workout: in-progress session survives
    await page.reload(); await page.waitForSelector('.ex-title');
    assert.strictEqual(await repsOf(sumo, 2), 3, 'autosave survived reload');
    assert.ok(!(await locked(sumo, 0)) && await locked(bench, 0), 'RPE locks restored on reload');
    assert.strictEqual(await rpeOf(sumo, 1), 7, 'wheel value restored on reload');
    await page.clock.fastForward(3000);
    await page.waitForFunction(() => document.querySelectorAll('input[data-field="seconds"]')[1].value >= 30);
    assert.strictEqual(await glute.locator('.set-row.running').count(), 1, 'timer still running after reload');

    // Backup to Sheets: written a few seconds after a change; restores the workout if the phone's copy is gone
    await page.clock.fastForward(4000);
    await page.waitForFunction(() => /Backed up to Google Sheets/.test(document.getElementById('draft-status').textContent));
    const draftId = await page.evaluate(() => JSON.parse(__sheets._Draft.rows[0][0]).id);
    await page.evaluate(() => localStorage.clear());
    await page.reload(); await page.waitForSelector('.ex-title');
    assert.ok(await page.isVisible('text=Restored your workout in progress'), 'restore toast');
    assert.strictEqual(await repsOf(sumo, 2), 3, 'sets restored from Sheets');
    assert.strictEqual(await rpeOf(sumo, 1), 7, 'RPE restored from Sheets');
    assert.strictEqual(await glute.locator('.set-row.running').count(), 1, 'running set timer restored');
    assert.ok(/^5\d:\d\d$/.test(await page.textContent('#wclock-t')), 'workout clock restored');

    // Offline finish → queued; back online → synced
    const before = await page.evaluate(() => __sheets.Log.rows.length);
    await page.evaluate(() => { window.__offline = true; });
    await page.click('[data-action="finish"]');
    await page.waitForSelector('.banner:has-text("not yet in Sheets")');
    await page.evaluate(() => { window.__offline = false; });
    await page.click('[data-action="retry"]');
    await page.waitForFunction(() => !document.querySelector('.banner'));
    const after = await page.evaluate(() => __sheets.Log.rows.length);
    const rows = await page.evaluate(n => __sheets.Log.rows.slice(-n), after - before);
    const by = ex => rows.filter(r => r[3] === ex);
    assert.strictEqual(by('Sumo Deadlift').length, 3, 'three Sumo sets saved (empty sets skipped)');
    assert.deepStrictEqual(by('Sumo Deadlift').map(r => [r[8], r[7], r[10]]), [[185, 3, 6], [185, 3, 7], [185, 3, 8]]);
    assert.deepStrictEqual(by('DB Bench Press Single-Single-Double').map(r => [r[8], r[7], r[10]]), [['', 7, '']], 'locked RPE not saved');
    assert.deepStrictEqual(by('Dead Start Pushups').map(r => [r[7], r[10]]), [[12, '']]);
    assert.deepStrictEqual(rows.map(r => r[14]).filter(x => x !== ''), [51], 'duration saved once, ~50 min + set timers');
    const gs = by('Glute Bridge Walkouts').map(r => r[9]);
    assert.strictEqual(gs.length, 2); assert.strictEqual(gs[0], paused);
    assert.ok(gs[1] >= 30 && gs[1] <= 42, 'running timer banked on finish, got ' + gs[1]);
    assert.deepStrictEqual(await page.evaluate(() => __sheets._Draft.rows[0].slice(0, 2)), ['', ''], 'finish clears the backup');
    assert.strictEqual(await page.evaluate(() => __sheets._Draft.rows[0][2]), draftId);

    await page.click('nav [data-tab="history"]');
    await page.click('[data-action="toggle"] >> nth=0');
    assert.ok(!(await page.textContent('#app')).includes('Gym or Coop Day'), 'history shows current workout names');
    assert.ok(await page.isVisible('.hist-head .figs:has-text("in 51 min")'), 'history shows duration');
    assert.ok(await page.isVisible('.hist-head .figs:has-text("1,665 lb")'), 'history shows volume (bench weight was cleared)');
    if (scheme === 'light') await shot('3-history');

    await page.click('nav [data-tab="stats"]');
    await page.waitForSelector('#weekly svg');
    assert.ok(await page.isVisible('.tile:has-text("Avg workout")'), 'duration tiles');
    assert.ok(/K lb|\d lb/.test(await page.textContent('.tile:has-text("Volume lifted")')), 'volume tile');
    await page.selectOption('select[data-action="progressEx"]', 'sumo deadlift');
    await page.waitForSelector('#progress svg .line');
    await page.locator('#progress svg').scrollIntoViewIfNeeded();
    const box = await page.locator('#progress svg').boundingBox();
    await page.touchscreen.tap(box.x + box.width * 0.6, box.y + 80);
    assert.ok(await page.isVisible('#tip'), 'tooltip on hover');
    await shot('4-stats');

    // Discarding clears the backup, and a reload doesn't bring it back
    await page.click('nav [data-tab="log"]');
    assert.ok(await page.isVisible('.pick.done[data-name="Deadlift & Bench"]'), 'today\'s workout shows as done this week');
    assert.ok(/Done \w{3}/.test(await page.textContent('.pick[data-name="Deadlift & Bench"] .when')));
    await page.click('.pick[data-name="Squat & Press"]');
    await tapSpin(page.locator('.wheel[data-field="reps"]').first(), 5);
    await page.clock.fastForward(4000);
    await page.waitForFunction(() => /Backed up/.test(document.getElementById('draft-status').textContent));
    await page.click('[data-action="discard"]'); await page.click('[data-action="discard"]');
    await page.waitForSelector('.pick');
    await page.waitForFunction(() => __sheets._Draft.rows[0][0] === '');
    await page.reload(); await page.waitForSelector('.pick');
    assert.strictEqual(await page.locator('.ex-title').count(), 0, 'discarded workout stays gone');
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  }
  await browser.close();
  console.log('ui tests passed; screenshots in ' + out);
})().catch(e => { console.error(e); process.exit(1); });
