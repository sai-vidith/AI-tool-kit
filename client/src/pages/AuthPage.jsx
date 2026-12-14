import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Brand } from '../App';
import { api, auth } from '../api';

export default function AuthPage({ mode }) {
  const isLogin = mode === 'login';
  const nav = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = k => e => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const body = isLogin ? { email: form.email, password: form.password } : form;
      const data = await api(`/api/auth/${isLogin ? 'login' : 'register'}`, { method: 'POST', body });
      auth.set(data.token);
      auth.setUser(data.user || { name: form.name || form.email });
      nav(isLogin ? '/app' : '/app/new');
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  return (
    <>
      <nav className="nav"><div className="container nav-inner"><Brand /></div></nav>
      <div className="auth-wrap">
        <form className="card auth-card" onSubmit={submit}>
          <h1>{isLogin ? 'Welcome back' : 'Create your account'}</h1>
          <p className="muted" style={{ marginTop: 6 }}>{isLogin ? 'Log in to see your websites.' : 'Free. Your first website takes about a minute.'}</p>
          {!isLogin && (
            <div className="field"><label htmlFor="name">Your name</label>
              <input id="name" className="input" value={form.name} onChange={set('name')} required minLength={2} autoComplete="name" /></div>
          )}
          <div className="field"><label htmlFor="email">Email</label>
            <input id="email" type="email" className="input" value={form.email} onChange={set('email')} required autoComplete="email" /></div>
          <div className="field"><label htmlFor="password">Password</label>
            <input id="password" type="password" className="input" value={form.password} onChange={set('password')} required minLength={6} autoComplete={isLogin ? 'current-password' : 'new-password'} />
            {!isLogin && <span className="hint">At least 6 characters.</span>}</div>
          {error && <div className="error">{error}</div>}
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 22 }} disabled={busy}>
            {busy ? 'Please wait…' : isLogin ? 'Log in' : 'Create account'}
          </button>
          <p className="muted" style={{ marginTop: 18, fontSize: 14, textAlign: 'center' }}>
            {isLogin ? <>New here? <Link to="/register" style={{ color: 'var(--brand)', fontWeight: 600 }}>Create an account</Link></> : <>Already have an account? <Link to="/login" style={{ color: 'var(--brand)', fontWeight: 600 }}>Log in</Link></>}
          </p>
        </form>
      </div>
    </>
  );
}
