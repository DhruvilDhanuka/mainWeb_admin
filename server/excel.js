// Excel templates and imports, built from the schema, so they work for every content type.
//
// Template: one sheet with a column per field. Every Category / Day / Venue / Status / Time cell is a dropdown filled from the
// panel's current lists (a hidden "Lists" sheet), so a file filled from the template only ever holds names the panel knows.
// Import: reads that sheet back, turns names into the panel's values (a venue name into that venue, "7:30 PM" into 19:30, ...),
// and checks every row exactly as the form does. A row matching an existing item on the collection's `importKey` updates it.
import ExcelJS from 'exceljs';
import { COLLECTIONS } from './schema.js';
import { items } from './db.js';
import { validate, shown, norm } from './validate.js';

const MAX_ROWS = 2000;
const TEMPLATE_ROWS = 500;          // rows that get dropdowns in a blank template
const TIME_STEP = 5;                // minutes between the times offered in time dropdowns

const titleOf = (name, data) => String(data[COLLECTIONS[name].titleField] ?? '');
const toAmPm = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const TIMES = Array.from({ length: (24 * 60) / TIME_STEP }, (_, i) => toAmPm(`${String(Math.floor((i * TIME_STEP) / 60)).padStart(2, '0')}:${String((i * TIME_STEP) % 60).padStart(2, '0')}`));
const colName = (n) => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

/** The columns of a collection's sheet: every field except the ones Excel can't hold well (images go in as links). */
function columns(name) {
  return Object.entries(COLLECTIONS[name].fields).map(([key, f]) => ({ key, f, header: f.label + (f.required ? ' *' : '') }));
}

/** The choices of a select / ref field as shown in Excel (labels and names, never internal ids). */
function choices(f) {
  if (f.type === 'select') return f.options.map((o) => o.label);
  if (f.type === 'ref') return items.list(f.collection).map((it) => titleOf(f.collection, it.data));
  if (f.type === 'time') return TIMES;
  return null;
}

/** A field's stored value as written into Excel. */
function toCell(f, v) {
  if (v === undefined || v === null || v === '') return null;
  if (f.type === 'select') return f.options.find((o) => o.value === v)?.label ?? v;
  if (f.type === 'ref') { const it = items.get(f.collection, v); return it ? titleOf(f.collection, it.data) : null; }
  if (f.type === 'time') return toAmPm(v);
  if (f.type === 'list') return v.join('; ');
  return v;
}

/** Builds the workbook: blank (a template) or with the current items in it (an export you can edit and import back). */
export async function buildWorkbook(name, { withData = false } = {}) {
  const c = COLLECTIONS[name];
  const cols = columns(name);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mood Indigo admin';
  const ws = wb.addWorksheet(c.label, { views: [{ state: 'frozen', ySplit: 1 }] });
  const lists = wb.addWorksheet('Lists', { state: 'hidden' });
  const help = wb.addWorksheet('How to fill');

  ws.columns = cols.map(({ header, f }) => ({ header, width: f.type === 'textarea' ? 50 : f.type === 'time' ? 12 : Math.max(16, header.length + 4) }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3B2C8F' } };
  head.height = 22;

  const rows = withData ? items.list(name) : [];
  rows.forEach((it) => ws.addRow(cols.map(({ key, f }) => (shown(f, it.data) ? toCell(f, it.data[key]) : null))));
  const last = Math.max(TEMPLATE_ROWS, rows.length + 200) + 1;

  cols.forEach(({ key, f }, i) => {
    const col = colName(i);
    // text cells everywhere: Excel must not turn "7:30 PM" or "1/2" into a number behind your back
    ws.getColumn(i + 1).numFmt = f.type === 'date' ? 'yyyy-mm-dd' : f.type === 'number' ? 'General' : '@';
    const notes = [f.help, f.showIf && `Only for: ${Object.values(f.showIf).flat().map((v) => COLLECTIONS[name].fields[Object.keys(f.showIf)[0]].options?.find((o) => o.value === v)?.label ?? v).join(', ')}`,
      f.type === 'list' && 'Separate entries with ;', f.type === 'image' && 'A link to the image (https://...). Or leave empty and upload it in the panel.'].filter(Boolean);
    if (notes.length) ws.getCell(`${col}1`).note = notes.join('\n');
    const opts = choices(f);
    if (opts) {
      lists.getColumn(i + 1).values = [f.label, ...opts];
      if (opts.length) {
        ws.dataValidations.add(`${col}2:${col}${last}`, {
          type: 'list', allowBlank: !f.required, formulae: [`Lists!$${col}$2:$${col}$${opts.length + 1}`],
          showErrorMessage: f.type !== 'time', errorStyle: 'stop', errorTitle: f.label, error: `Pick a ${f.label.toLowerCase()} from the list.`,
          showInputMessage: true, promptTitle: f.label, prompt: f.type === 'time' ? 'Pick a time or type one like 7:30 PM' : 'Pick from the list',
        });
      }
    } else if (f.type === 'date') {
      ws.dataValidations.add(`${col}2:${col}${last}`, { type: 'date', operator: 'greaterThan', allowBlank: !f.required, formulae: [new Date(2000, 0, 1)], showErrorMessage: true, error: 'Enter a date like 2026-12-21' });
    }
  });

  help.columns = [{ width: 110 }];
  [
    `How to fill the ${c.label} sheet`, '',
    '• One row per ' + c.singular.toLowerCase() + '. Columns with * are required.',
    '• Columns with a dropdown only accept values from the list. They are filled from the admin panel, so add a new venue / day / team there first and download a fresh template.',
    '• Times: pick from the list or type them like 7:30 PM or 19:30.',
    '• Leave a column empty when it does not apply (for example Top tracks for a workshop).',
    c.importKey ? `• A row with the same ${c.importKey.map((k) => c.fields[k].label).join(' + ')} as an existing ${c.singular.toLowerCase()} updates it; other rows are added.` : '• Every row is added as a new ' + c.singular.toLowerCase() + '.',
    '• Upload the file in the admin panel (Import from Excel). You will see every row checked before anything is saved.',
  ].forEach((t, i) => { help.getCell(`A${i + 1}`).value = t; if (i === 0) help.getCell('A1').font = { bold: true, size: 14 }; });

  return wb.xlsx.writeBuffer();
}

// ------------------------------------------------------------------- reading

/** The plain value of a cell (hyperlinks, rich text and formulas reduced to what they show). */
function cellValue(cell) {
  let v = cell.value;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('result' in v) v = v.result;
    else if ('richText' in v) v = v.richText.map((r) => r.text).join('');
    else if ('hyperlink' in v) v = v.hyperlink || v.text;
    else if ('text' in v) v = v.text;
    else if ('error' in v) v = null;
  }
  return typeof v === 'string' ? v.trim() : v;
}

/** "7:30 PM", "7 pm", "19:30", "1930", an Excel time (fraction of a day) or a Date -> "19:30". null when it is not a time. */
export function parseTime(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return `${String(v.getUTCHours()).padStart(2, '0')}:${String(v.getUTCMinutes()).padStart(2, '0')}`;
  if (typeof v === 'number') { const m = Math.round((v % 1) * 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  const s = String(v).trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  const m = s.match(/^(\d{1,2})(?:[:h ]?(\d{2}))?\s*(am|pm|a|p)?$/);
  if (!m) return null;
  let h = Number(m[1]); const min = Number(m[2] ?? 0), ap = m[3];
  if (min > 59) return null;
  if (ap) { if (h < 1 || h > 12) return null; h = (h % 12) + (ap.startsWith('p') ? 12 : 0); } else if (h > 23) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function parseDate(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') return new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10);
  const s = String(v).trim();
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(s)) { const [y, m, d] = s.split('-'); return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`; }
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);   // Indian order: day/month/year
  return dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : s;
}

/**
 * Turns one sheet value into the stored value for field `f`. Returns { value } or { error }.
 * Names (venues, days, categories) are matched ignoring case and spaces; a day can also be given as its date or "Day 2".
 */
function fromCell(f, raw) {
  if (raw === null || raw === undefined || raw === '') return { value: undefined };
  switch (f.type) {
    case 'select': {
      const o = f.options.find((o) => norm(o.label) === norm(raw) || norm(o.value) === norm(raw));
      return o ? { value: o.value } : { error: `"${raw}" is not one of: ${f.options.map((o) => o.label).join(', ')}` };
    }
    case 'ref': {
      const list = items.list(f.collection);
      let it = list.find((x) => norm(titleOf(f.collection, x.data)) === norm(raw instanceof Date ? parseDate(raw) : raw));
      if (!it && f.collection === 'days') {
        const date = parseDate(raw), n = String(raw).match(/^day\s*(\d+)$/i);
        it = list.find((x) => x.data.date === date) ?? (n ? list[Number(n[1]) - 1] : undefined);
      }
      return it ? { value: it.id } : { error: `No ${COLLECTIONS[f.collection].singular.toLowerCase()} called "${raw}" in the panel` };
    }
    case 'time': { const t = parseTime(raw); return t ? { value: t } : { error: `"${raw}" is not a time (use 7:30 PM or 19:30)` }; }
    case 'date': return { value: parseDate(raw) };
    case 'number': return { value: Number(raw) };
    case 'list': return { value: String(raw).split(/[;\n]/).map((s) => s.trim()).filter(Boolean) };
    default: return { value: String(raw) };
  }
}

/**
 * Reads an uploaded workbook and checks every row. Returns { rows: [{ row, action: 'create'|'update'|'error', title, errors, data, id }], problems }.
 * Nothing is saved here.
 */
export async function readWorkbook(name, buffer) {
  const c = COLLECTIONS[name];
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buffer); } catch { return { problems: ['That file could not be read as an Excel (.xlsx) file.'], rows: [] }; }
  const ws = wb.worksheets.find((w) => norm(w.name) === norm(c.label)) ?? wb.worksheets.find((w) => w.state === 'visible');
  if (!ws) return { problems: ['The file has no sheets.'], rows: [] };

  // header row -> fields (by label, with or without the *, or by the field's key)
  const byHeader = new Map();
  for (const [key, f] of Object.entries(c.fields)) { byHeader.set(norm(f.label), key); byHeader.set(norm(key), key); }
  const colKey = {};
  ws.getRow(1).eachCell((cell, n) => { const k = byHeader.get(norm(String(cellValue(cell) ?? '').replace(/\*/g, ''))); if (k) colKey[n] = k; });
  const missing = Object.entries(c.fields).filter(([k, f]) => f.required && !f.showIf && !Object.values(colKey).includes(k)).map(([, f]) => f.label);
  if (missing.length) return { problems: [`The sheet "${ws.name}" is missing these columns: ${missing.join(', ')}. Use the template from the panel.`], rows: [] };

  const existing = items.list(name);
  const keyOf = (d) => (c.importKey ?? []).map((k) => norm(d[k])).join('|');
  const seen = new Map(), pending = [], rows = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const input = {}, errors = {};
    let any = false;
    for (const [n, key] of Object.entries(colKey)) {
      const raw = cellValue(row.getCell(Number(n)));
      if (raw !== null && raw !== undefined && raw !== '') any = true;
      const { value, error } = fromCell(c.fields[key], raw);
      if (error) errors[key] = error; else if (value !== undefined) input[key] = value;
    }
    if (!any) continue;                                          // blank row
    if (rows.length >= MAX_ROWS) return { problems: [`Too many rows: at most ${MAX_ROWS} per file.`], rows: [] };

    const match = c.importKey ? existing.find((it) => keyOf(it.data) === keyOf(input)) : null;
    const v = validate(name, input, match?.id ?? null, pending);
    for (const [k, m] of Object.entries(v.errors ?? {})) if (!errors[k]) errors[k] = m;   // the cell's own problem ("Dec 30" is not a day) is clearer than "required"
    for (const k of Object.keys(errors)) if (!shown(c.fields[k], input) && !v.errors?.[k]) delete errors[k];   // a bad value in a column that does not apply
    const title = String(input[c.titleField] ?? '') || `(row ${r})`;
    if (c.importKey && !Object.keys(errors).length) {
      const k = keyOf(v.data);
      if (seen.has(k)) errors._row = `Same ${c.importKey.map((k) => c.fields[k].label).join(' + ')} as row ${seen.get(k)}`;
      else seen.set(k, r);
    }
    const errs = Object.fromEntries(Object.entries(errors).map(([k, m]) => [k === '_row' ? 'Row' : c.fields[k]?.label ?? k, m]));
    if (Object.keys(errs).length) rows.push({ row: r, action: 'error', title, errors: errs });
    else { rows.push({ row: r, action: match ? 'update' : 'create', title, data: v.data, id: match?.id }); if (!match) pending.push(v.data); }
  }
  return { rows, problems: rows.length ? [] : ['No filled-in rows found under the header row.'] };
}
