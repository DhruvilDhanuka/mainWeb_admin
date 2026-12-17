import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAdmin } from '../ctx.js';

const ago = (t) => {
  if (!t) return 'never';
  const s = (Date.now() - Date.parse(t)) / 1000;
  return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(t).toLocaleDateString();
};

export default function Dashboard() {
  const { schema } = useAdmin();
  const [stats, setStats] = useState(null);
  useEffect(() => { api.stats().then(setStats); }, []);
  return (
    <>
      <header className="page-h"><h1>Overview</h1></header>
      <p className="muted">Everything on the website that changes during the fest is edited here. Changes appear on the site within about a minute.</p>
      <div className="tiles">
        {Object.entries(schema).map(([k, c]) => (
          <Link key={k} to={`/c/${k}`} className="card tile">
            <strong>{c.label}</strong>
            <span className="big">{stats ? stats[k].total : '–'}</span>
            <span className="muted small">{stats && stats[k].hidden ? `${stats[k].hidden} hidden · ` : ''}updated {stats ? ago(stats[k].updatedAt) : '…'}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
