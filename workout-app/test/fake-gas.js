// Minimal in-memory stand-ins for the Apps Script services Code.gs uses.
// Mimics Sheets turning 'yyyy-MM-dd' strings into Date objects on write, and (like a US-locale
// sheet) turning ranges such as '6-8' into dates (June 8) unless the cell is formatted as text ('@').
(function (g) {
  function Sheet(name) { this.name = name; this.rows = []; this.fmt = {}; }
  Sheet.prototype.getLastRow = function () { return this.rows.length; };
  Sheet.prototype.getLastColumn = function () { return Math.max(0, ...this.rows.map(r => r.length)); };
  Sheet.prototype.setFrozenRows = function () {};
  Sheet.prototype.hideSheet = function () { this.hidden = true; };
  Sheet.prototype.getDataRange = function () { return this.getRange(1, 1, Math.max(1, this.rows.length), Math.max(1, ...this.rows.map(r => r.length))); };
  Sheet.prototype.deleteRows = function (start, n) { this.rows.splice(start - 1, n); };
  Sheet.prototype.getRange = function (r, c, nr, nc) {
    const sh = this; nr = nr || 1; nc = nc || 1;
    const rng = {
      getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = sh.rows[r - 1 + i] || []; const o = []; for (let j = 0; j < nc; j++) o.push(row[c - 1 + j] === undefined ? '' : row[c - 1 + j]); out.push(o); } return out; },
      setValues(v) {
        if (v.length !== nr || v.some(x => x.length !== nc)) throw new Error('setValues dimension mismatch');
        v.forEach((row, i) => { const t = sh.rows[r - 1 + i] = sh.rows[r - 1 + i] || []; row.forEach((x, j) => {
          if (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)) { const p = x.split('-'); x = new Date(+p[0], +p[1] - 1, +p[2]); }
          else if (typeof x === 'string' && /^\d{1,2}-\d{1,2}$/.test(x) && sh.fmt[(r + i) + ',' + (c + j)] !== '@') {
            const p = x.split('-'); if (+p[0] >= 1 && +p[0] <= 12 && +p[1] >= 1 && +p[1] <= 31) x = new Date(new Date().getFullYear(), +p[0] - 1, +p[1]);
          }
          t[c - 1 + j] = x; }); });
        return rng;
      },
      setFontWeight() { return rng; },
      setNumberFormat(f) { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) sh.fmt[(r + i) + ',' + (c + j)] = f; return rng; },
      getValue() { return rng.getValues()[0][0]; },
      setValue(v) { return rng.setValues([[v]]); }
    };
    return rng;
  };
  const sheets = {};
  const ss = {
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = new Sheet(n)),
    getSpreadsheetTimeZone: () => 'UTC'
  };
  g.__sheets = sheets;
  g.SpreadsheetApp = { getActive: () => ss, openById: () => ss };
  g.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
  g.Utilities = { formatDate(d, tz, p) {
    const pad = n => String(n).padStart(2, '0');
    return p.replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate()))
      .replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes()));
  } };
  g.HtmlService = {};
})(typeof window !== 'undefined' ? window : globalThis);
