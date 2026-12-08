// node workout-app/test/server.test.js — exercises Code.gs against the fake Sheets.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ctx = { console, Date, Math, JSON, Number, String, isFinite, parseInt, Error, Object, Array };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'fake-gas.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8'), ctx);
const rt = v => JSON.parse(JSON.stringify(v)); // google.script.run serializes like JSON

ctx.setup(); ctx.setup(); // idempotent
let d = rt(ctx.getData());
assert.strictEqual(d.programs.length, 17);
assert.deepStrictEqual([...new Set(d.programs.map(p => p.workout))], ['Squat & Press', 'Deadlift & Bench']);
{ // a sheet with the original names (the live one) is renamed once; a name set later is left alone
  const P = ctx.__sheets.Programs.rows, old = { 'Squat & Press': 'Gym Day', 'Deadlift & Bench': 'Gym or Coop Day' };
  P.slice(1).forEach(r => { r[0] = old[r[0]]; });
  ctx.__sheets._Draft.rows[0][3] = '';
  assert.deepStrictEqual([...new Set(rt(ctx.getData()).programs.map(p => p.workout))], ['Squat & Press', 'Deadlift & Bench'], 'renamed');
  P[1][0] = 'Gym Day';
  assert.strictEqual(rt(ctx.getData()).programs[0].workout, 'Gym Day', 'later renames by the person are kept');
  P[1][0] = 'Squat & Press';
}
assert.strictEqual(d.programs.find(p => p.exercise === 'Dead Start Pushups').altFor, 'Med Ball Overhead Slam + Chest Slam');
assert.strictEqual(d.programs.find(p => p.exercise === 'Glute Bridge Walkouts').type, 'time');
// Rep ranges stay text: "6-8" is not June 8
assert.strictEqual(d.programs.find(p => p.exercise === 'Scap Pullups').target, '6-8');
assert.strictEqual(typeof ctx.__sheets.Programs.rows.find(r => r[2] === 'Scap Pullups')[6], 'string', 'seeded as text');
{ // a sheet where Sheets already turned ranges into dates (the live one): shown right, and repaired in the sheet
  const rows = ctx.__sheets.Programs.rows, scap = rows.find(r => r[2] === 'Scap Pullups'), row = rows.find(r => r[2] === 'Single Arm Row Supine Grip');
  scap[6] = new Date(2026, 5, 8); row[6] = new Date(2026, 9, 12);
  const t = rt(ctx.getData()).programs;
  assert.strictEqual(t.find(p => p.exercise === 'Scap Pullups').target, '6-8');
  assert.strictEqual(t.find(p => p.exercise === 'Single Arm Row Supine Grip').target, '10-12');
  assert.strictEqual(scap[6], '6-8', 'cell repaired'); assert.strictEqual(row[6], '10-12');
  assert.strictEqual(t.find(p => p.exercise === 'Seated Rear Delt Fly').target, '12', 'plain numbers untouched');
}
assert.strictEqual(d.log.length, 0);

const session = { id: 'S1', date: '2026-12-01', workout: 'Gym Day', entries: [
  { exercise: 'Seated Lat Pull', category: 'Pull', type: 'weight', notes: 'felt good', sets: [{ reps: 8, weight: 100, rpe: 8 }, { reps: 7, weight: 100, rpe: 8.5 }] },
  { exercise: 'Side Plank Hip Dips (elbow plank)', category: 'Core', type: 'bodyweight', perSide: true, sets: [{ reps: 8 }, { weight: 5 }] }, // 2nd set has no reps → skipped
  { exercise: 'Glute Bridge Walkouts', category: 'Glutes', type: 'time', sets: [{ seconds: 30 }] }
] };
assert.deepStrictEqual(rt(ctx.saveSession(session)), { ok: true, rows: 4 });
assert.deepStrictEqual(rt(ctx.saveSession(session)), { ok: true, duplicate: true, rows: 0 }); // retry-safe
ctx.saveSession({ id: 'S2', date: '2026-12-03', workout: 'Gym Day', entries: [{ exercise: 'Seated Lat Pull', category: 'Pull', type: 'weight', sets: [{ reps: 8, weight: 105 }] }] });

d = rt(ctx.getData());
assert.strictEqual(d.log.length, 5);
const r0 = d.log[0];
assert.strictEqual(r0.date, '2026-12-01');
assert.strictEqual(r0.notes, 'felt good');
assert.strictEqual(d.log[1].notes, '');
assert.strictEqual(d.log[2].perSide, true);
assert.strictEqual(d.log[3].seconds, 30); assert.strictEqual(d.log[3].reps, null);
assert.ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r0.loggedAt));

assert.throws(() => ctx.saveSession({ id: 'S3', date: '2026-12-03', entries: [{ exercise: 'X', sets: [{}] }] }), /No sets/);
assert.throws(() => ctx.saveSession({ id: 'S4', date: 'bad', entries: [] }), /Invalid/);

assert.strictEqual(rt(ctx.deleteSession('S1')).rows, 4);
d = rt(ctx.getData());
assert.deepStrictEqual(d.log.map(r => r.sessionId), ['S2']);
// Duration: saved once per session (first row), read back per row
ctx.saveSession({ id: 'S5', date: '2026-12-04', workout: 'Gym Day', durationMin: 52, entries: [{ exercise: 'Seated Lat Pull', category: 'Pull', type: 'weight', sets: [{ reps: 8, weight: 110 }, { reps: 8, weight: 110 }] }] });
d = rt(ctx.getData());
assert.deepStrictEqual(d.log.filter(r => r.sessionId === 'S5').map(r => r.durationMin), [52, null]);

// An older sheet whose Log tab predates "Duration (min)" (14 columns, like the live one):
// the column is appended to the header and rows land under the right headings.
const log = ctx.__sheets.Log;
log.rows = log.rows.map(r => r.slice(0, 14));
ctx.saveSession({ id: 'S6', date: '2026-12-05', workout: 'Gym Day', durationMin: 47, entries: [{ exercise: 'Scap Pullups', category: 'Pull', type: 'bodyweight', notes: 'easy', sets: [{ reps: 8 }] }] });
assert.strictEqual(log.rows[0][14], 'Duration (min)');
assert.strictEqual(log.rows[0].length, 15);
const last = log.rows[log.rows.length - 1];
assert.strictEqual(last[3], 'Scap Pullups'); assert.strictEqual(last[12], 'easy'); assert.strictEqual(last[14], 47);
d = rt(ctx.getData());
assert.strictEqual(d.log.find(r => r.sessionId === 'S6').durationMin, 47);
assert.strictEqual(d.log.find(r => r.sessionId === 'S2').durationMin, null);

// In-progress backup (_Draft tab)
const draft = id => JSON.stringify({ id, date: '2026-12-07', workout: 'Gym Day', entries: [{ exercise: 'Scap Pullups', sets: [{ reps: '6' }] }], savedAt: 1 });
assert.deepStrictEqual(rt(ctx.saveDraft(draft('D1'))), { ok: true });
assert.strictEqual(ctx.__sheets._Draft.hidden, true, 'draft tab hidden');
assert.strictEqual(JSON.parse(rt(ctx.getData()).draft).id, 'D1');
ctx.saveSession({ id: 'D1', date: '2026-12-07', workout: 'Gym Day', entries: [{ exercise: 'Scap Pullups', category: 'Pull', type: 'bodyweight', sets: [{ reps: 6 }] }] });
assert.strictEqual(rt(ctx.getData()).draft, '', 'finishing clears the backup');
assert.deepStrictEqual(rt(ctx.saveDraft(draft('D1'))), { ok: true, skipped: true }, 'late backup of a saved workout refused');
ctx.saveDraft(draft('D2')); ctx.clearDraft('D2');
assert.strictEqual(rt(ctx.getData()).draft, '', 'discard clears the backup');
assert.deepStrictEqual(rt(ctx.saveDraft(draft('D2'))), { ok: true, skipped: true }, 'late backup of a discarded workout refused');
ctx.saveDraft(draft('D3')); ctx.clearDraft('D4');
assert.strictEqual(JSON.parse(rt(ctx.getData()).draft).id, 'D3', 'clearing another id leaves the current backup');
assert.throws(() => ctx.saveDraft('{}'), /Invalid draft/);

// Volume ×: per-exercise multiplier for total volume (2 dumbbells, each side, single-single-double)
const ex = () => rt(ctx.getData()).exercises;
const vx = name => ex().find(e => e.exercise === name).volumeX;
assert.strictEqual(vx('DB Bench Press Single-Single-Double'), 4, 'R + L + both = 4 dumbbell lifts per rep');
assert.strictEqual(vx('2 DB Front Foot Elevated Split Squat'), 4, '2 dumbbells × each side');
assert.strictEqual(vx('Single Arm Row Supine Grip'), 2, 'each side');
assert.strictEqual(vx('Single Leg RDL Stagger Stance with Rotation'), 2, 'single leg');
assert.strictEqual(vx('2 Dumbbell Push Press'), 2);
assert.strictEqual(vx('Sumo Deadlift'), 1);
// an older 3-column Exercises tab (like the live one) gets the column appended once, with guesses, and keeps edits
const exs = ctx.__sheets.Exercises;
exs.rows = exs.rows.map(r => r.slice(0, 3));
exs.rows[1][2] = 'kept';
assert.strictEqual(vx('2 DB Biceps Curl'), 2, 'guess filled into old tab');
assert.deepStrictEqual(rt(exs.rows[0]), ['Exercise', 'Category', 'Same As', 'Volume ×']);
assert.strictEqual(exs.rows[1][2], 'kept');
const curl = exs.rows.findIndex(r => r[0] === '2 DB Biceps Curl');
exs.rows[curl][3] = 1; // person edits the multiplier
rt(ctx.getData());
assert.strictEqual(vx('2 DB Biceps Curl'), 1, 'edited multiplier kept');
assert.strictEqual(exs.rows[0].length, 4, 'column added only once');
// a new exercise from a logged workout gets a guess too
ctx.saveSession({ id: 'S7', date: '2026-12-06', workout: 'Gym Day', entries: [{ exercise: '2 DB Walking Lunge', category: 'Single Leg', type: 'weight', perSide: true, sets: [{ weight: 30, reps: 8 }] }] });
assert.strictEqual(vx('2 DB Walking Lunge'), 4);

console.log('server tests passed');
