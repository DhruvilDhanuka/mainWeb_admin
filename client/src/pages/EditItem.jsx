import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, shown } from '../api.js';
import { useAdmin } from '../ctx.js';
import { itemTitle, useRefs } from '../content.js';
import Field from '../components/Field.jsx';

export default function EditItem() {
  const { collection, id } = useParams();
  const isNew = !id;
  const { schema, toast } = useAdmin();
  const c = schema[collection];
  const refs = useRefs(schema, c ?? { fields: {} });
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [data, setData] = useState(null);
  const [hidden, setHidden] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setErrors({}); setDirty(false);
    if (isNew) {
      // defaults, plus ?group=value to start in the group the admin came from
      const d = {};
      for (const [k, f] of Object.entries(c?.fields ?? {})) if (f.default !== undefined) d[k] = f.default;
      if (c?.groupBy && params.get('group')) d[c.groupBy] = params.get('group');
      setData(d); setHidden(false);
    } else {
      api.list(collection).then((r) => {
        const it = r.items.find((x) => x.id === id);
        if (!it) { toast('That item no longer exists', 'err'); nav(`/c/${collection}`); return; }
        setData(it.data); setHidden(it.hidden);
      });
    }
  }, [collection, id]);   // eslint-disable-line react-hooks/exhaustive-deps

  // warn before leaving with unsaved changes (closing the tab)
  useEffect(() => {
    if (!dirty) return;
    const h = (e) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  if (!c) return <p>Unknown section.</p>;
  if (!data || !refs) return <p className="muted">Loading…</p>;

  const set = (k, v) => { setData((d) => ({ ...d, [k]: v })); setDirty(true); setErrors((e) => ({ ...e, [k]: undefined })); };

  const save = async (e, andNew = false) => {
    e?.preventDefault();
    setBusy(true); setErrors({});
    // only send fields that apply (showIf); the server drops the rest anyway
    const clean = Object.fromEntries(Object.entries(data).filter(([k]) => c.fields[k] && shown(c.fields[k], data)));
    try {
      if (isNew) await api.create(collection, clean, hidden); else await api.update(collection, id, clean, hidden);
      setDirty(false);
      toast(isNew ? `${c.singular} added` : 'Saved');
      if (andNew) { nav(`/c/${collection}/new`, { replace: true }); const d = {}; for (const [k, f] of Object.entries(c.fields)) if (f.default !== undefined) d[k] = f.default; if (c.groupBy) d[c.groupBy] = data[c.groupBy]; setData(d); }
      else nav(`/c/${collection}`);
    } catch (x) {
      setErrors(x.errors ?? {});
      toast(x.message, 'err');
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={save} className="editor">
      <header className="page-h">
        <div>
          <Link to={`/c/${collection}`} className="muted small">← {c.label}</Link>
          <h1>{isNew ? `New ${c.singular.toLowerCase()}` : itemTitle(c, data)}</h1>
        </div>
      </header>
      <div className="card form">
        {Object.entries(c.fields).filter(([, f]) => shown(f, data)).map(([k, f]) => (
          <Field key={k} name={k} field={f} value={data[k]} error={errors[k]} onChange={(v) => set(k, v)} refs={refs} schema={schema} />
        ))}
        <label className="check">
          <input type="checkbox" checked={hidden} onChange={(e) => { setHidden(e.target.checked); setDirty(true); }} />
          Hide from the website (keep it here as a draft)
        </label>
      </div>
      <div className="actions">
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : isNew ? `Add ${c.singular.toLowerCase()}` : 'Save changes'}</button>
        {isNew && <button type="button" className="btn" disabled={busy} onClick={(e) => save(e, true)}>Add and add another</button>}
        <Link className="btn ghost" to={`/c/${collection}`} onClick={(e) => { if (dirty && !confirm('Discard your changes?')) e.preventDefault(); }}>Cancel</Link>
      </div>
    </form>
  );
}
