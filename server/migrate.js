// One-time data migrations, run on start. Each runs once (the version is kept in the `meta` table), after a backup copy of the
// database is written next to it (data/backup-before-v<N>-<time>.db).
import path from 'node:path';
import { config } from './config.js';
import { db, items } from './db.js';
import { norm } from './validate.js';
import { parseTime } from './excel.js';

db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
const getVersion = () => Number(db.prepare("SELECT value FROM meta WHERE key = 'version'").get()?.value ?? 1);
const setVersion = (v) => db.prepare("INSERT INTO meta (key, value) VALUES ('version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(v));

// small edit distance, to match a typed venue such as "Gymkhanna" to "Gymkhana Ground"
function close(a, b) {
  a = norm(a); b = norm(b);
  if (!a || !b) return false;
  if (b.startsWith(a) || a.startsWith(b)) return true;
  const first = b.split(' ')[0];
  const d = (x, y) => { const m = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array(y.length).fill(0)]); for (let j = 1; j <= y.length; j++) m[0][j] = j;
    for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); return m[x.length][y.length]; };
  return d(a, b) <= 2 || d(a, first) <= 2;
}

const MIGRATIONS = {
  // v2: the Schedule list is merged into Events. An event now has its day, start/end time and venue (picked from the lists),
  // and appears on both the Events page and Live Now. Free-text venues and times are matched to the lists where possible.
  2(log) {
    const days = items.list('days'), venues = items.list('venues');
    const CAT = { Concerts: 'concerts', Workshops: 'workshops', Proshows: 'proshows', Competitions: 'competitions', Informals: 'imf' };
    const events = items.list('events');
    const upd = db.prepare("UPDATE items SET data = ? WHERE collection = 'events' AND id = ?");

    for (const ev of events) {
      const d = { ...ev.data };
      if (!d.name && d.headliner) d.name = d.headliner;
      delete d.headliner;
      if (typeof d.venue === 'string' && !venues.some((v) => v.id === d.venue)) {
        const v = venues.find((v) => norm(v.data.name) === norm(d.venue)) ?? venues.find((v) => close(d.venue, v.data.name));
        log(v ? `event "${d.name}": venue "${d.venue}" -> ${v.data.name}` : `event "${d.name}": venue "${d.venue}" not found, pick it in the panel`);
        if (v) d.venue = v.id; else delete d.venue;
      }
      if (typeof d.time === 'string') {
        const n = d.time.match(/day\s*(\d+)/i), t = d.time.replace(/day\s*\d+/i, '').replace(/[·,|-]/g, ' ').trim();
        if (n && days[Number(n[1]) - 1] && !d.day) d.day = days[Number(n[1]) - 1].id;
        const start = parseTime(t);
        if (start && !d.start) d.start = start;
        log(`event "${d.name}": time "${d.time}" -> ${d.day ? `day ${days.findIndex((x) => x.id === d.day) + 1}` : 'no day'}, ${d.start ?? 'no start time'}`);
        delete d.time;
      }
      upd.run(JSON.stringify(d), ev.id);
      ev.data = d;
    }

    // each schedule entry: merged into the event it describes (same artist or name), else added as a new event
    for (const s of items.list('schedule')) {
      const d = s.data, cat = CAT[d.category] ?? 'imf';
      const ev = events.find((e) => [d.artist, d.title].some((x) => x && norm(x) === norm(e.data.name)) || (d.title && e.data.name && norm(d.title).startsWith(norm(e.data.name))));
      const timing = Object.fromEntries(['day', 'start', 'end', 'venue', 'report', 'status'].filter((k) => d[k]).map((k) => [k, d[k]]));
      if (ev) {
        if (ev.data.day && ev.data.day !== d.day || ev.data.start && ev.data.start !== d.start) log(`event "${ev.data.name}": its own day/time differed from the schedule entry "${d.title}"; the schedule's ${d.start}–${d.end} is kept`);
        const merged = { ...ev.data, ...timing, ...(d.artist && norm(d.artist) !== norm(ev.data.name) ? { artist: d.artist } : {}) };
        upd.run(JSON.stringify(merged), ev.id);
        ev.data = merged;
        log(`schedule "${d.title}" merged into event "${ev.data.name}"`);
      } else {
        const created = items.create('events', { category: cat, name: d.title, ...timing, ...(d.artist ? { artist: d.artist } : {}) }, { hidden: s.hidden, user: 'migration' });
        events.push(created);
        log(`schedule "${d.title}" added as a new ${cat} event`);
      }
      items.remove('schedule', s.id);
    }
  },

  // v3: a "No heading" sponsor tier (heading hidden, small cards) right after the co-title tier, for sponsors shown with no
  // title above them. Sponsors that had no tier move into it, so they show there instead of at the very end.
  3(log) {
    const tiers = items.list('sponsorTiers');
    let tier = tiers.find((t) => t.id === 'noheading' || norm(t.data.name) === 'no heading');
    if (!tier) {
      db.prepare("INSERT INTO items (id, collection, data, position, hidden, updated_by) VALUES ('noheading', 'sponsorTiers', ?, ?, 0, 'migration')")
        .run(JSON.stringify({ name: 'No heading', size: 'partner', heading: 'hide' }), Math.max(0, ...tiers.map((t) => t.position)) + 1);
      tier = items.get('sponsorTiers', 'noheading');
      // place it straight after the (last) co-title tier, or first if there is none
      const ids = tiers.map((t) => t.id);
      const co = [...tiers].reverse().find((t) => t.id === 'cotitle' || t.data.size === 'cotitle');
      ids.splice(co ? ids.indexOf(co.id) + 1 : 0, 0, tier.id);
      items.reorder('sponsorTiers', ids);
      log(`added the "No heading" sponsor tier${co ? ` after "${co.data.name}"` : ''}`);
    }
    tierlessToNoHeading(tier.id, log);
  },

  // v4: a sponsor's tier is required again (an empty tier looked like the "No heading" tier but showed at the very end);
  // sponsors saved with no tier in the meantime move into "No heading"
  4(log) {
    const tier = items.list('sponsorTiers').find((t) => t.id === 'noheading' || norm(t.data.name) === 'no heading');
    if (tier) tierlessToNoHeading(tier.id, log);
  },
};

function tierlessToNoHeading(tierId, log) {
  const known = new Set(items.list('sponsorTiers').map((t) => t.id));
  const upd = db.prepare("UPDATE items SET data = ? WHERE collection = 'sponsors' AND id = ?");
  for (const s of items.list('sponsors')) {
    if (s.data.tier && known.has(s.data.tier)) continue;
    upd.run(JSON.stringify({ ...s.data, tier: tierId }), s.id);
    log(`sponsor "${s.data.name}" had no tier: moved to "No heading"`);
  }
}

export function migrate() {
  const pending = Object.keys(MIGRATIONS).map(Number).filter((v) => v > getVersion()).sort((a, b) => a - b);
  if (!pending.length) return;
  const hasContent = db.prepare('SELECT COUNT(*) AS n FROM items').get().n > 0;
  for (const v of pending) {
    if (hasContent) {
      const file = path.join(config.dataDir, `backup-before-v${v}-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
      db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
      console.log(`[migrate] backup written: ${file}`);
    }
    const lines = [];
    db.transaction(() => { MIGRATIONS[v]((m) => lines.push(m)); setVersion(v); })();
    console.log(`[migrate] v${v} done${lines.length ? ':\n  ' + lines.join('\n  ') : ''}`);
  }
}
