import { useState } from 'react';
import { api } from '../api.js';
import { useAdmin } from '../ctx.js';

export default function Account() {
  const { user, toast } = useAdmin();
  const [cur, setCur] = useState(''), [next, setNext] = useState(''), [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (next !== again) { toast('The new passwords do not match', 'err'); return; }
    setBusy(true);
    try { await api.changePassword(cur, next); toast('Password changed. Other devices were signed out.'); setCur(''); setNext(''); setAgain(''); }
    catch (x) { toast(x.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <>
      <header className="page-h"><h1>My account</h1></header>
      <p className="muted">Signed in as {user.email}.</p>
      <h2>Change password</h2>
      <form className="card form narrow" onSubmit={submit}>
        <div className="field"><label htmlFor="pw-cur">Current password</label><input id="pw-cur" type="password" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} /></div>
        <div className="field"><label htmlFor="pw-new">New password</label><input id="pw-new" type="password" autoComplete="new-password" required minLength={10} value={next} onChange={(e) => setNext(e.target.value)} /></div>
        <div className="field"><label htmlFor="pw-again">New password again</label><input id="pw-again" type="password" autoComplete="new-password" required minLength={10} value={again} onChange={(e) => setAgain(e.target.value)} /></div>
        <button className="btn primary" disabled={busy}>Change password</button>
      </form>
    </>
  );
}
