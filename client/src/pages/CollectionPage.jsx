import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAdmin } from '../ctx.js';
import { groupsOf, itemSummary, itemTitle, missingFields, useRefs } from '../content.js';

export default function CollectionPage() {
  const { collection } = useParams();
  const { schema, toast } = useAdmin();
  const c = schema[collection];
  const refs = useRefs(schema, c ?? { fields: {} });
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');

  const load = useCallback(() => api.list(collection).then((r) => setList(r.items)), [collection]);
  useEffect(() => { setList(null); setQ(''); load(); }, [load]);

  if (!c) return <p>Unknown section.</p>;
  if (!list || !refs) return <p className="muted">Loading…</p>;

  const orderable = c.orderable !== false;
  const sorted = orderable ? list : [...list].sort((a, b) => c.sortBy.map((k) => String(a.data[k] ?? '').localeCompare(String(b.data[k] ?? ''))).find((d) => d) || 0);
  const needle = q.trim().toLowerCase();
  const visible = needle ? sorted.filter((it) => JSON.stringify(it.data).toLowerCase().includes(needle)) : sorted;

  // the order is saved as the whole collection's id list; moving within a group keeps the other groups where they are
  const saveOrder = async (groupValue, groupIds, inGroupOf) => {
    const inGroup = inGroupOf ?? ((it) => !c.groupBy || (it.data[c.groupBy] ?? null) === groupValue);
    let gi = 0;
    const ids = list.map((it) => (inGroup(it) ? groupIds[gi++] : it.id));
    const byId = Object.fromEntries(list.map((it) => [it.id, it]));
    setList(ids.map((id) => byId[id]));   // show it at once
    try { setList((await api.reorder(collection, ids)).items); toast('Order saved'); }
    catch (e) { toast(e.message, 'err'); load(); }
  };
  const toggle = async (it) => {
    try { const { item } = await api.setHidden(collection, it.id, !it.hidden); setList((l) => l.map((x) => (x.id === it.id ? item : x))); toast(item.hidden ? 'Hidden from the site' : 'Shown on the site'); }
    catch (e) { toast(e.message, 'err'); }
  };
  const remove = async (it) => {
    if (!confirm(`Delete "${itemTitle(c, it.data)}"? This cannot be undone.`)) return;
    try { await api.remove(collection, it.id); setList((l) => l.filter((x) => x.id !== it.id)); toast('Deleted'); }
    catch (e) { toast(e.message, 'err'); }
  };

  const groups = groupsOf(schema, c, refs);
  const known = new Set(groups.map((g) => g.value));
  const orphans = c.groupBy ? visible.filter((it) => !known.has(it.data[c.groupBy] ?? null)) : [];

  return (
    <>
      <header className="page-h">
        <h1>{c.label}</h1>
        <span className="toolbar">
          <Link className="btn" to={`/c/${collection}/import`}>Import from Excel</Link>
          <a className="btn" href={`/api/admin/c/${collection}/excel?data=1`} download>Export to Excel</a>
          <Link className="btn primary" to={`/c/${collection}/new`}>+ Add {c.singular.toLowerCase()}</Link>
        </span>
      </header>
      {c.help && <p className="muted">{c.help}</p>}
      {list.length > 6 && <input className="search" type="search" placeholder={`Search ${c.label.toLowerCase()}…`} value={q} onChange={(e) => setQ(e.target.value)} />}
      {orderable && !needle && list.length > 1 && <p className="muted small">Drag the ⠿ handle (or use the arrows) to change the order on the site.</p>}

      {list.length === 0 && <div className="card empty">Nothing here yet. <Link to={`/c/${collection}/new`}>Add the first {c.singular.toLowerCase()}</Link>.</div>}

      {groups.map((g) => {
        const rows = visible.filter((it) => !c.groupBy || (it.data[c.groupBy] ?? null) === g.value);
        if (c.groupBy && !rows.length) return null;
        return <Group key={String(g.value)} label={g.label} groupValue={g.value} rows={rows} c={c} collection={collection} refs={refs}
          sortable={orderable && !needle} onOrder={(ids) => saveOrder(g.value, ids)} onToggle={toggle} onRemove={remove} />;
      })}
      {/* items with no group: allowed when the group field is optional (e.g. sponsors shown with no heading), else a problem to fix */}
      {orphans.length > 0 && (c.fields[c.groupBy].required
        ? <Group label="Needs a group" rows={orphans} c={c} collection={collection} refs={refs} onToggle={toggle} onRemove={remove} />
        : <Group label={c.fields[c.groupBy].emptyLabel ?? 'None'} rows={orphans} c={c} collection={collection} refs={refs}
            sortable={orderable && !needle} onOrder={(ids) => saveOrder(null, ids, (it) => !known.has(it.data[c.groupBy] ?? null))} onToggle={toggle} onRemove={remove} />)}
    </>
  );
}

function Group({ label, groupValue, rows, c, collection, refs, sortable, onOrder, onToggle, onRemove }) {
  const [drag, setDrag] = useState(null);       // { id, over } while dragging
  const ids = rows.map((r) => r.id);
  const listRef = useRef(null);

  const move = (from, to) => { if (to < 0 || to >= ids.length || from === to) return; const next = [...ids]; next.splice(to, 0, next.splice(from, 1)[0]); onOrder(next); };
  const preview = drag && drag.over !== null ? (() => { const n = ids.filter((x) => x !== drag.id); n.splice(drag.over, 0, drag.id); return n; })() : ids;
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));

  return (
    <section className="group">
      {label && <h2>{label} <span className="muted small">({rows.length})</span>{groupValue != null && <Link className="btn sm ghost" to={`/c/${collection}/new?group=${encodeURIComponent(groupValue)}`}>+ Add here</Link>}</h2>}
      <ol className="rows card" ref={listRef}>
        {preview.map((id, i) => {
          const it = byId[id];
          const img = c.imageField && it.data[c.imageField];
          return (
            <li key={id} className={`row ${it.hidden ? 'is-hidden' : ''} ${drag?.id === id ? 'dragging' : ''}`}
              draggable={sortable}
              onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); setDrag({ id, over: null }); }}
              onDragOver={(e) => { if (!drag) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2;
                const others = ids.filter((x) => x !== drag.id); const at = others.indexOf(id); const over = at < 0 ? drag.over : at + (after ? 1 : 0); if (over !== drag.over) setDrag({ ...drag, over }); }}
              onDrop={(e) => { e.preventDefault(); if (drag && drag.over !== null) onOrder(preview); setDrag(null); }}
              onDragEnd={() => setDrag(null)}>
              {sortable && <span className="handle" aria-hidden="true" title="Drag to reorder">⠿</span>}
              {c.imageField && <span className="thumb">{img ? <img src={img} alt="" loading="lazy" /> : null}</span>}
              <Link className="row-main" to={`/c/${collection}/${id}`}>
                <strong>{itemTitle(c, it.data)}</strong>
                <span className="muted small">{itemSummary(c, it.data, refs)}</span>
              </Link>
              {missingFields(c, it.data).length > 0 && <span className="badge warn" title={`Missing: ${missingFields(c, it.data).join(', ')}`}>Needs {missingFields(c, it.data).join(', ').toLowerCase()}</span>}
              {it.hidden && <span className="badge">Hidden</span>}
              <span className="row-actions">
                {sortable && <>
                  <button className="icon" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label="Move up" title="Move up">↑</button>
                  <button className="icon" onClick={() => move(i, i + 1)} disabled={i === ids.length - 1} aria-label="Move down" title="Move down">↓</button>
                </>}
                <button className="btn sm" onClick={() => onToggle(it)}>{it.hidden ? 'Show' : 'Hide'}</button>
                <Link className="btn sm" to={`/c/${collection}/${id}`}>Edit</Link>
                <button className="btn sm danger" onClick={() => onRemove(it)}>Delete</button>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
