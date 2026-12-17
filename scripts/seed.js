// Fills an empty database with the structure the website already uses: the 4 festival days, the 5 venues and the 11 contact teams.
// Only collections that are still empty are touched, so it is safe to run again.  Usage: npm run seed
import { items } from '../server/db.js';

const maps = (q) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q + ' IIT Bombay');
const SEED = {
  days: [['2026-12-21', 'Dec 21'], ['2026-12-22', 'Dec 22'], ['2026-12-23', 'Dec 23'], ['2026-12-24', 'Dec 24']].map(([date, label]) => ({ date, label })),
  venues: [['Gymkhana Ground', 'Gymkhana Ground'], ['OAT', 'Open Air Theatre'], ['Convocation Hall', 'Convocation Hall'], ['SAC', 'Student Activity Centre'], ['LHC', 'Lecture Hall Complex']]
    .map(([name, q]) => ({ name, maps: maps(q) })),
  teams: ['Competitions and LYPS', 'Creatives', 'Food and Beverages', 'Proshows', 'Hospitality, Assistance and Public Relations', 'Informals, Streets and Workshops',
    'Marketing', 'Media, Publicity and Alumni Relations', 'Operations and Logistics', 'Pronites', 'Overall Coordinators'].map((name) => ({ name })),
};

for (const [c, list] of Object.entries(SEED)) {
  if (items.list(c).length) { console.log(`${c}: already has items, skipped`); continue; }
  for (const data of list) items.create(c, data, { user: 'seed' });
  console.log(`${c}: added ${list.length}`);
}
