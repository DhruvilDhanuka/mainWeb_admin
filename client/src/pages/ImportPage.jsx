import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAdmin } from '../ctx.js';

/** Excel import: download the template, upload the filled-in file, check every row, then save them all at once. */
export default function ImportPage() {
  const { collection } = useParams();
  const { schema, toast } = useAdmin();
  const c = schema[collection];
  const nav = useNavigate();
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [report, setReport] = useState(null);     // { rows, summary, problems? }
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  if (!c) return <p>Unknown section.</p>;

  const check = async (f) => {
    if (!f) return;
    setFile(f); setReport(null); setBusy(true);
    try { setReport(await api.importExcel(collection, f, true)); }
    catch (x) { setReport(x.body?.rows ? x.body : { rows: [], summary: { create: 0, update: 0, error: 0 }, problems: [x.message] }); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.importExcel(collection, file, false);
      toast(`Imported: ${r.summary.create} added, ${r.summary.update} updated`);
      nav(`/c/${collection}`);
    } catch (x) { toast(x.message, 'err'); if (x.body?.rows) setReport(x.body); }
    finally { setBusy(false); }
  };

  const s = report?.summary;
  const ok = report && !report.problems?.length && s && !s.error && s.create + s.update > 0;

  return (
    <>
      <header className="page-h">
        <div><Link to={`/c/${collection}`} className="muted small">← {c.label}</Link><h1>Import {c.label.toLowerCase()} from Excel</h1></div>
      </header>
      <div className="steps">
        <section className="card step">
          <h2>1. Download the template</h2>
          <p className="muted">One row per {c.singular.toLowerCase()}. Category, Day, Venue, Status and Time cells are dropdowns filled from this panel's current lists,
            so names always match. Add new venues or days here first, then download a fresh template.{c.importKey && <> A row with the same {c.importKey.map((k) => c.fields[k].label).join(' + ')} as an existing {c.singular.toLowerCase()} updates it instead of adding a copy.</>}</p>
          <div className="toolbar">
            <a className="btn primary" href={`/api/admin/c/${collection}/excel`} download>Download blank template</a>
            <a className="btn" href={`/api/admin/c/${collection}/excel?data=1`} download>Download with current {c.label.toLowerCase()}</a>
          </div>
        </section>

        <section className="card step">
          <h2>2. Upload the filled-in file</h2>
          <div className={`drop ${over ? 'over' : ''}`} role="button" tabIndex={0}
            onClick={() => input.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); check(e.dataTransfer.files?.[0]); }}>
            {busy && !report ? 'Checking…' : file ? <>Checking <strong>{file.name}</strong>. Click or drop to choose another file.</> : <>Drop the .xlsx file here, or <u>choose a file</u></>}
          </div>
          <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => check(e.target.files?.[0])} />
        </section>

        {report && (
          <section className="card step">
            <h2>3. Check and import</h2>
            {report.problems?.map((p, i) => <p key={i} className="error">{p}</p>)}
            {s && (s.create + s.update + s.error > 0) && (
              <div className="summary">
                <span className="pill create">{s.create} new</span>
                <span className="pill update">{s.update} update{s.update === 1 ? '' : 's'}</span>
                {s.error > 0 && <span className="pill error">{s.error} with problems</span>}
              </div>
            )}
            {s?.error > 0 && <p className="muted">Fix the rows below in Excel and upload the file again. Nothing is saved until every row is right.</p>}
            {report.rows.length > 0 && (
              <div className="report-wrap">
                <table className="report">
                  <thead><tr><th>Row</th><th>{c.fields[c.titleField]?.label ?? 'Name'}</th><th>Result</th></tr></thead>
                  <tbody>
                    {report.rows.map((r) => (
                      <tr key={r.row}>
                        <td>{r.row}</td><td>{r.title}</td>
                        <td>{r.action === 'error'
                          ? <ul>{Object.entries(r.errors).map(([k, m]) => <li key={k}><strong>{k}:</strong> {m}</li>)}</ul>
                          : <span className={`pill ${r.action}`}>{r.action === 'create' ? 'Will be added' : 'Will update the existing one'}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="actions">
              <button className="btn primary" disabled={!ok || busy} onClick={save}>{busy ? 'Importing…' : ok ? `Import ${s.create + s.update} ${c.label.toLowerCase()}` : 'Import'}</button>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
