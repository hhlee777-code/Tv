/**
 * Workout Log — Google Apps Script backend.
 *
 * Lives inside a Google Sheet (Extensions → Apps Script). The sheet is the
 * database:
 *   Programs — one row per exercise in each workout. Edit this tab to add or
 *              change workouts; the app picks changes up on next load.
 *   Log      — one row per logged set. Never edited by the app except when you
 *              delete a whole session from the History screen.
 *
 * Run setup() once from the editor, then Deploy → New deployment → Web app.
 */

var UNIT = 'lb';

// Leave blank when the script is bound to the sheet (Extensions → Apps Script).
// For a standalone script, put the spreadsheet's ID (from its URL) here.
var SHEET_ID = '';

function ss_() {
  return SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActive();
}

var PROGRAM_HEADERS = ['Workout', 'Group', 'Exercise', 'Category', 'Type', 'Sets',
  'Target', 'Per Side', 'Notes', 'Alternative For'];

var LOG_HEADERS = ['Date', 'Session ID', 'Workout', 'Exercise', 'Category', 'Type',
  'Set', 'Reps', 'Weight', 'Seconds', 'RPE', 'Per Side', 'Notes', 'Logged At', 'Duration (min)'];

// Exercises tab: one row per exercise name. Category here wins over the copy on each
// Log row; "Same As" makes an exercise share another one's history (renamed lifts).
var EXERCISE_HEADERS = ['Exercise', 'Category', 'Same As', 'Volume ×'];

/**
 * Volume × = how many times the logged weight is moved per logged rep, so
 * volume = weight × reps × this. Weights are logged per dumbbell and reps per side,
 * so: 2 dumbbells → ×2, each side → ×2, both → ×4. A best guess from the name and
 * notes fills the column; edit it in the Exercises tab where it's wrong.
 */
function defaultVolumeX_(name, notes, perSide) {
  var n = String(name).toLowerCase(), x = 1;
  if (/single-single-double/.test(n)) return 4; // R, L, then both = 4 dumbbell lifts per rep
  if (/^2\s*(db|dumbbells?)\b/.test(n) || /per dumbbell/i.test(notes || '')) x = 2;
  if (perSide || /single[\s-](leg|arm)\b/.test(n)) x *= 2;
  return x;
}

// Links applied when one of these names is first added to the Exercises tab.
// Only true renames at similar loads; variations stay separate.
var SEED_SAME_AS = {
  'Lat Pulldown (Cable)': 'Seated Lat Pull',
  'Rear Delt Reverse Fly (Dumbbell)': 'Seated Rear Delt Fly',
  'Skullcrusher (Dumbbell)': 'Skull Crushers',
  'Preacher Preacher Curl (Barbell) 45 bar': 'Preacher Curl (Barbell)'
};

// Type: weight = load × reps (+RPE) · bodyweight = reps (+RPE) · time = seconds (+optional load)
var SEED_PROGRAMS = [
  // Workout, Group, Exercise, Category, Type, Sets, Target, Per Side, Notes, Alternative For
  ['Squat & Press', 'Prep (superset OK)', 'Side Plank Hip Dips (elbow plank)', 'Core', 'bodyweight', 2, '6-8', 'Yes', 'When it gets easy, elevate your feet more', ''],
  ['Squat & Press', 'Prep (superset OK)', 'Scap Pullups', 'Pull', 'bodyweight', 2, '6-8', '', '', ''],
  ['Squat & Press', 'Main', 'Seated Lat Pull', 'Pull', 'weight', 3, '6-8 @ RPE 8', '', '', ''],
  ['Squat & Press', 'Main', 'Heels Elevated Goblet Squat', 'Squat', 'weight', 4, '6-8 @ RPE 8', '', '2 sec down, 1 sec pause at bottom, fast up', ''],
  ['Squat & Press', 'Main', '2 Dumbbell Push Press', 'Push', 'weight', 3, '8-10', '', 'Weight = per dumbbell', ''],
  ['Squat & Press', 'Main', 'Single Leg RDL Stagger Stance with Rotation', 'Hinge', 'weight', 3, '8-10 @ RPE 8', '', '', ''],
  ['Squat & Press', 'Superset', 'Seated Rear Delt Fly', 'Shoulders', 'weight', 3, '12', '', '', ''],
  ['Squat & Press', 'Superset', 'Seated DB Front Raise', 'Shoulders', 'weight', 3, '12', '', '', ''],

  ['Deadlift & Bench', 'Prep (superset OK)', 'Glute Bridge Walkouts', 'Glutes', 'time', 2, '30s', '', 'Start with bodyweight', ''],
  ['Deadlift & Bench', 'Prep (superset OK)', 'Med Ball Overhead Slam + Chest Slam', 'Power', 'time', 2, '30s', '', '', ''],
  ['Deadlift & Bench', 'Prep (superset OK)', 'Dead Start Pushups', 'Push', 'bodyweight', 2, 'AMAP', '', 'Coop swap for med ball slams', 'Med Ball Overhead Slam + Chest Slam'],
  ['Deadlift & Bench', 'Main', 'Sumo Deadlift', 'Hinge', 'weight', 5, '3 @ RPE 6→8', '', 'Work up from RPE 6 to RPE 8 (last reps much slower, 1-2 left if you really fought)', ''],
  ['Deadlift & Bench', 'Main', 'DB Bench Press Single-Single-Double', 'Push', 'weight', 3, '6-8', '', 'R-L-both = 1 rep. Weight = per dumbbell', ''],
  ['Deadlift & Bench', 'Main', '2 DB Front Foot Elevated Split Squat', 'Single Leg', 'weight', 3, '10-12', 'Yes', '3 sec lowering. Weight = per dumbbell', ''],
  ['Deadlift & Bench', 'Main', 'Single Arm Row Supine Grip', 'Pull', 'weight', 3, '10-12', 'Yes', '', ''],
  ['Deadlift & Bench', 'Superset (15-30s rest)', '2 DB Biceps Curl', 'Arms', 'weight', 3, '12', '', '2-4 sets. Weight you could do 15 with', ''],
  ['Deadlift & Bench', 'Superset (15-30s rest)', 'Skull Crushers', 'Arms', 'weight', 3, '12', '', '2-4 sets. Weight you could do 15 with', '']
];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Workout Log')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .addMetaTag('apple-mobile-web-app-capable', 'yes');
}

/** Run once from the editor. Safe to re-run: never overwrites existing data. */
function setup() {
  ensureSheets_();
}

function ensureSheets_() {
  var ss = ss_();
  var programs = ss.getSheetByName('Programs');
  if (!programs) {
    programs = ss.insertSheet('Programs');
    writeHeader_(programs, PROGRAM_HEADERS);
    // Targets like "6-8" must stay text, or Sheets turns them into dates (June 8).
    programs.getRange(2, PROGRAM_HEADERS.indexOf('Target') + 1, SEED_PROGRAMS.length + 200, 1).setNumberFormat('@');
    programs.getRange(2, 1, SEED_PROGRAMS.length, PROGRAM_HEADERS.length).setValues(SEED_PROGRAMS);
  }
  var log = ss.getSheetByName('Log');
  if (!log) {
    log = ss.insertSheet('Log');
    writeHeader_(log, LOG_HEADERS);
  }
  var exercises = ss.getSheetByName('Exercises');
  if (!exercises) {
    exercises = ss.insertSheet('Exercises');
    writeHeader_(exercises, EXERCISE_HEADERS);
  }
  return { programs: programs, log: log, exercises: exercises };
}

/**
 * Append any exercise named in Programs or Log that the Exercises tab lacks.
 * Append-only: existing rows (the person's edits) are never rewritten.
 */
function syncExercises_(sheet, programs, log) {
  var wanted = {}, order = [];
  function want(name, category) {
    var k = name.toLowerCase();
    if (!wanted[k]) { wanted[k] = { name: name, category: '' }; order.push(k); }
    if (!wanted[k].category && category) wanted[k].category = category;
  }
  programs.forEach(function (p) { want(p.exercise, p.category); });
  for (var i = log.length - 1; i >= 0; i--) want(log[i].exercise, log[i].category); // later rows win

  // What the volume guess needs: Programs notes, and whether reps are logged per side.
  var hints = {};
  programs.forEach(function (p) { var k = p.exercise.toLowerCase(); hints[k] = { notes: p.notes, perSide: p.perSide }; });
  log.forEach(function (r) { var k = r.exercise.toLowerCase(); if (!hints[k]) hints[k] = { notes: '', perSide: r.perSide }; });
  var guess = function (name) { var h = hints[name.toLowerCase()] || {}; return defaultVolumeX_(name, h.notes, h.perSide); };

  // Older tab without the Volume × column: add it once, with a guess for every row.
  var head = headerRow_(sheet);
  if (head.indexOf('Volume ×') < 0) {
    var lock0 = LockService.getScriptLock();
    lock0.waitLock(20000);
    try {
      head = headerRow_(sheet); // re-check under the lock: another load may have just added it
      if (head.indexOf('Volume ×') < 0) {
      var col = head.length + 1; // appended, so no column anyone added gets overwritten
      sheet.getRange(1, col).setValue('Volume ×').setFontWeight('bold');
      head.push('Volume ×');
      var n = sheet.getLastRow() - 1;
      if (n > 0) {
        var names = sheet.getRange(2, 1, n, 1).getValues();
        sheet.getRange(2, col, n, 1).setValues(names.map(function (r) { return [r[0] ? guess(String(r[0])) : '']; }));
      }
      }
    } finally {
      lock0.releaseLock();
    }
  }

  var known = {};
  readTable_(sheet).forEach(function (r) { known[str_(r['Exercise']).toLowerCase()] = 1; });
  if (order.every(function (k) { return known[k]; })) return;

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    known = {};
    readTable_(sheet).forEach(function (r) { known[str_(r['Exercise']).toLowerCase()] = 1; });
    var rows = order.filter(function (k) { return !known[k]; }).map(function (k) {
      var w = wanted[k];
      var o = { 'Exercise': w.name, 'Category': w.category || 'Other', 'Same As': SEED_SAME_AS[w.name] || '', 'Volume ×': guess(w.name) };
      return head.map(function (h) { return h in o ? o[h] : ''; });
    });
    if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, head.length).setValues(rows);
  } finally {
    lock.releaseLock();
  }
}

function writeHeader_(sheet, headers) {
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sheet.setFrozenRows(1);
}

/** Everything the app needs in one round trip. */
function getData() {
  var sheets = ensureSheets_();
  var tz = ss_().getSpreadsheetTimeZone();
  repairTargets_(sheets.programs, tz);
  renameWorkouts_(sheets.programs);

  var programs = readTable_(sheets.programs).map(function (r) {
    return {
      workout: str_(r['Workout']),
      group: str_(r['Group']),
      exercise: str_(r['Exercise']),
      category: str_(r['Category']) || 'Other',
      type: normType_(r['Type']),
      sets: Math.max(1, Math.min(10, parseInt(r['Sets'], 10) || 3)),
      target: target_(r['Target'], tz),
      perSide: yes_(r['Per Side']),
      notes: str_(r['Notes']),
      altFor: str_(r['Alternative For'])
    };
  }).filter(function (p) { return p.workout && p.exercise; });

  var log = readTable_(sheets.log).map(function (r) {
    return {
      date: fmtDate_(r['Date'], tz, 'yyyy-MM-dd'),
      sessionId: str_(r['Session ID']),
      workout: str_(r['Workout']),
      exercise: str_(r['Exercise']),
      category: str_(r['Category']) || 'Other',
      type: normType_(r['Type']),
      set: num_(r['Set']),
      reps: num_(r['Reps']),
      weight: num_(r['Weight']),
      seconds: num_(r['Seconds']),
      rpe: num_(r['RPE']),
      perSide: yes_(r['Per Side']),
      notes: str_(r['Notes']),
      loggedAt: fmtDate_(r['Logged At'], tz, 'yyyy-MM-dd HH:mm'),
      durationMin: num_(r['Duration (min)'])
    };
  }).filter(function (r) { return r.date && r.exercise; });

  syncExercises_(sheets.exercises, programs, log);
  var exercises = readTable_(sheets.exercises).map(function (r) {
    return { exercise: str_(r['Exercise']), category: str_(r['Category']), sameAs: str_(r['Same As']), volumeX: num_(r['Volume ×']) };
  }).filter(function (x) { return x.exercise; });

  var draftSheet = ss_().getSheetByName(DRAFT_SHEET);
  var draft = draftSheet ? str_(draftSheet.getRange(1, 1).getValue()) : '';

  return { unit: UNIT, programs: programs, log: log, exercises: exercises, draft: draft };
}

/**
 * Append one finished session. Idempotent on session.id so a retried upload
 * (flaky gym signal) never double-logs.
 */
function saveSession(session) {
  if (!session || !session.id || !/^\d{4}-\d{2}-\d{2}$/.test(session.date)) {
    throw new Error('Invalid session');
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = ensureSheets_().log;
    if (findRows_(sheet, session.id).length) return { ok: true, duplicate: true, rows: 0 };

    var now = new Date();
    var duration = num_(session.durationMin);
    var rows = [];
    (session.entries || []).forEach(function (e) {
      var setNo = 0;
      (e.sets || []).forEach(function (s) {
        var reps = num_(s.reps), seconds = num_(s.seconds);
        if (reps === null && seconds === null) return; // unlogged set
        setNo++;
        rows.push({
          'Date': session.date, 'Session ID': session.id, 'Workout': str_(session.workout), 'Exercise': str_(e.exercise),
          'Category': str_(e.category) || 'Other', 'Type': normType_(e.type), 'Set': setNo,
          'Reps': blank_(reps), 'Weight': blank_(num_(s.weight)), 'Seconds': blank_(seconds), 'RPE': blank_(num_(s.rpe)),
          'Per Side': e.perSide ? 'Yes' : '', 'Notes': setNo === 1 ? str_(e.notes) : '', 'Logged At': now,
          // once per session (first row) so summing the column in the sheet gives real totals
          'Duration (min)': rows.length === 0 && duration !== null ? duration : ''
        });
      });
    });
    if (!rows.length) throw new Error('No sets to save');
    var head = logHeaders_(sheet);
    var values = rows.map(function (o) { return head.map(function (h) { return h in o ? o[h] : ''; }); });
    sheet.getRange(sheet.getLastRow() + 1, 1, values.length, head.length).setValues(values);
    clearDraft_(session.id); // it's in the Log now
    return { ok: true, rows: rows.length };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- in-progress workout backup ----------
 * A hidden "_Draft" tab holds the one workout in progress as JSON (A1), when it was
 * backed up (B1), and the id of the last workout finished or discarded (C1), so a
 * backup that arrives late can't bring that workout back.
 */
var DRAFT_SHEET = '_Draft';

function draftSheet_() {
  var ss = ss_();
  var sh = ss.getSheetByName(DRAFT_SHEET);
  if (!sh) {
    sh = ss.insertSheet(DRAFT_SHEET);
    sh.getRange(1, 1).setNumberFormat('@'); // keep the JSON as plain text
    try { sh.hideSheet(); } catch (e) {}
  }
  return sh;
}

function saveDraft(json) {
  json = String(json || '');
  if (json.length > 45000) return { ok: false, tooBig: true }; // a cell holds 50k characters
  var id = String(JSON.parse(json).id || '');
  if (!id) throw new Error('Invalid draft');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = draftSheet_();
    if (str_(sh.getRange(1, 3).getValue()) === id || findRows_(ensureSheets_().log, id).length) return { ok: true, skipped: true };
    sh.getRange(1, 1, 1, 2).setValues([[json, new Date()]]);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Called when a workout is discarded. Finishing clears it via saveSession. */
function clearDraft(sessionId) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { clearDraft_(String(sessionId || '')); return { ok: true }; } finally { lock.releaseLock(); }
}

function clearDraft_(sessionId) {
  var sh = ss_().getSheetByName(DRAFT_SHEET);
  if (!sh) return;
  var cur = str_(sh.getRange(1, 1).getValue()), curId = '';
  try { curId = cur ? String(JSON.parse(cur).id || '') : ''; } catch (e) {}
  if (!cur || curId === sessionId) sh.getRange(1, 1, 1, 2).setValues([['', '']]);
  sh.getRange(1, 3).setValue(sessionId);
}

/**
 * The Log tab's header row, adding any column this version writes that an older
 * sheet lacks (e.g. "Duration (min)"). Rows are written by header name, so a column
 * someone moved or added by hand stays intact.
 */
function headerRow_(sheet) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var head = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); });
  while (head.length && head[head.length - 1] === '') head.pop();
  return head;
}

function logHeaders_(sheet) {
  var head = headerRow_(sheet);
  var missing = LOG_HEADERS.filter(function (h) { return head.indexOf(h) < 0; });
  if (missing.length) {
    sheet.getRange(1, head.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    head = head.concat(missing);
  }
  return head;
}

function deleteSession(sessionId) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = ensureSheets_().log;
    var rows = findRows_(sheet, String(sessionId));
    // Delete contiguous runs bottom-up so earlier row numbers stay valid.
    for (var i = rows.length - 1; i >= 0;) {
      var end = rows[i], start = end;
      while (i > 0 && rows[i - 1] === start - 1) { i--; start--; }
      sheet.deleteRows(start, end - start + 1);
      i--;
    }
    return { ok: true, rows: rows.length };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- helpers ---------- */

function findRows_(sheet, sessionId) {
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var col = LOG_HEADERS.indexOf('Session ID') + 1;
  var ids = sheet.getRange(2, col, last - 1, 1).getValues();
  var out = [];
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === sessionId) out.push(i + 2);
  return out;
}

function readTable_(sheet) {
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  var headers = values[0].map(function (h) { return String(h).trim(); });
  return values.slice(1).filter(function (row) {
    return row.some(function (c) { return c !== '' && c !== null; });
  }).map(function (row) {
    var o = {};
    headers.forEach(function (h, i) { o[h] = row[i]; });
    return o;
  });
}

function fmtDate_(v, tz, pattern) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, pattern);
  return str_(v);
}

function normType_(v) {
  var t = str_(v).toLowerCase();
  if (t.indexOf('time') === 0 || t === 'seconds') return 'time';
  if (t.indexOf('body') === 0 || t === 'bw' || t === 'reps') return 'bodyweight';
  return 'weight';
}

/**
 * One-time rename of the original workout names to names that say what each day trains.
 * Only the Programs tab changes; logged sessions keep their old name, and the app matches
 * them to their workout by exercises. Done once (marked in the hidden _Draft tab), so a
 * name you set yourself later is never touched.
 */
var WORKOUT_RENAMES = { 'Gym Day': 'Squat & Press', 'Gym or Coop Day': 'Deadlift & Bench' };
var RENAME_MARK = 'renamed-workouts-v1';
function renameWorkouts_(sheet) {
  var mark = draftSheet_().getRange(1, 4);
  if (str_(mark.getValue()) === RENAME_MARK) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (str_(mark.getValue()) === RENAME_MARK) return;
    var col = headerRow_(sheet).indexOf('Workout') + 1, n = sheet.getLastRow() - 1;
    if (col && n > 0) {
      var rng = sheet.getRange(2, col, n, 1), vals = rng.getValues(), changed = false;
      vals = vals.map(function (r) { var to = WORKOUT_RENAMES[str_(r[0])]; if (to) { changed = true; return [to]; } return r; });
      if (changed) rng.setValues(vals);
    }
    mark.setValue(RENAME_MARK);
  } finally {
    lock.releaseLock();
  }
}

function isDate_(v) { return v !== null && typeof v === 'object' && typeof v.getTime === 'function'; }

/** A rep range Sheets turned into a date ("6-8" → June 8) back to "6-8". */
function target_(v, tz) {
  if (!isDate_(v)) return str_(v);
  var p = Utilities.formatDate(v, tz, 'MM-dd').split('-');
  return (+p[0]) + '-' + (+p[1]);
}

/**
 * Fix Programs Target cells that Sheets turned into dates: write the range back as text
 * and format the column as text so ranges typed later stay ranges.
 */
function repairTargets_(sheet, tz) {
  var col = headerRow_(sheet).indexOf('Target') + 1, n = sheet.getLastRow() - 1;
  if (!col || n < 1) return;
  var vals = sheet.getRange(2, col, n, 1).getValues();
  if (!vals.some(function (r) { return isDate_(r[0]); })) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    vals = sheet.getRange(2, col, n, 1).getValues();
    sheet.getRange(2, col, n + 200, 1).setNumberFormat('@');
    vals.forEach(function (r, i) { if (isDate_(r[0])) sheet.getRange(2 + i, col).setValue(target_(r[0], tz)); });
  } finally {
    lock.releaseLock();
  }
}

function str_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function yes_(v) { return v === true || /^(y|yes|true|x|1)$/i.test(str_(v)); }
function blank_(v) { return v === null ? '' : v; }
function num_(v) {
  if (v === '' || v === null || v === undefined) return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}
