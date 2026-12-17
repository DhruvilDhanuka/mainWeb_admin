// Helpers shared by the list and the editor: item titles, group labels, and the items of referenced collections.
import { useEffect, useState } from 'react';
import { api, fmtTime, shown } from './api.js';

/** The name of an item as shown in lists: its title field, else the first filled-in text field. */
export function itemTitle(c, data) {
  if (data[c.titleField]) return data[c.titleField];
  const f = Object.entries(c.fields).find(([k, f]) => f.type === 'text' && data[k] && shown(f, data));
  return f ? data[f[0]] : '(untitled)';
}

/** A short second line for a list row: a couple of the item's other filled-in fields. */
export function itemSummary(c, data, refs) {
  const skip = new Set([c.titleField, c.groupBy]);
  const parts = [];
  for (const [k, f] of Object.entries(c.fields)) {
    if (skip.has(k) || data[k] === undefined || data[k] === '' || !shown(f, data)) continue;
    if (data[k] === itemTitle(c, data)) continue;
    if (f.type === 'time') parts.push(fmtTime(data[k]));
    else if (f.type === 'text' || f.type === 'date') parts.push(data[k]);
    else if (f.type === 'select') parts.push(f.options.find((o) => o.value === data[k])?.label ?? data[k]);
    else if (f.type === 'ref') parts.push(refs[f.collection]?.label(data[k]) ?? '');
    if (parts.length === 3) break;
  }
  // events: show the time span as one piece
  if (data.start && data.end) { const t = [fmtTime(data.start), fmtTime(data.end)]; return [`${t[0]}–${t[1]}`, ...parts.filter((p) => !t.includes(p))].join(' · '); }
  return parts.filter(Boolean).join(' · ');
}

/**
 * Loads the collections that `c`'s ref fields point at. Returns { [collection]: { items, label(id) } }.
 * `schema` is the whole schema, `c` the collection being shown.
 */
export function useRefs(schema, c) {
  const names = [...new Set(Object.values(c.fields).filter((f) => f.type === 'ref').map((f) => f.collection))];
  const key = names.join(',');
  const [refs, setRefs] = useState({});
  useEffect(() => {
    let live = true;
    Promise.all(names.map((n) => api.list(n).then((r) => [n, r.items]))).then((pairs) => {
      if (!live) return;
      setRefs(Object.fromEntries(pairs.map(([n, list]) => [n, { items: list, label: (id) => { const it = list.find((i) => i.id === id); return it ? itemTitle(schema[n], it.data) : '(missing)'; } }])));
    });
    return () => { live = false; };
  }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps
  return names.every((n) => refs[n]) ? refs : null;
}

/** The groups of a grouped collection, in display order: [{ value, label }]. */
export function groupsOf(schema, c, refs) {
  if (!c.groupBy) return [{ value: null, label: null }];
  const f = c.fields[c.groupBy];
  if (f.type === 'select') return f.options.map((o) => ({ value: o.value, label: o.label }));
  if (f.type === 'ref') return (refs?.[f.collection]?.items ?? []).map((it) => ({ value: it.id, label: itemTitle(schema[f.collection], it.data) }));
  return [];
}

/** Labels of required fields this item is missing (e.g. events from before they had a day and time). */
export const missingFields = (c, data) => Object.entries(c.fields).filter(([k, f]) => f.required && shown(f, data) && (data[k] ?? '') === '').map(([, f]) => f.label);
