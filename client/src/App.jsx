import { HashRouter, Routes, Route, Navigate, Link, NavLink, useNavigate } from 'react-router-dom';
import { auth, lang } from './api';
import Landing from './pages/Landing';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';
import NewSite from './pages/NewSite';
import SiteView from './pages/SiteView';
import Metrics from './pages/Metrics';
import Ideas from './pages/Ideas';
import Workspace from './pages/Workspace';
import ChatSettings from './pages/ChatSettings';
import Account from './pages/Account';
import { LogoMark, IdeaIcon, WebsiteIcon, MetricsIcon, LogoutIcon, ChatIcon, UserIcon } from './components/Icons';

export function Brand() {
  return (
    <Link to="/" className="brand">
      <LogoMark />
      <span>AI Business Toolkit</span>
    </Link>
  );
}

function Sidebar() {
  const nav = useNavigate();
  const user = auth.user;
  return (
    <aside className="sidebar">
      <Brand />
      <nav className="side-links" aria-label="Main">
        <NavLink to="/app" end className={({ isActive }) => (isActive || /^#\/app\/ideas/.test(window.location.hash) ? 'active' : '')}><IdeaIcon /> Ideas</NavLink>
        <NavLink to="/app/sites" className={({ isActive }) => (isActive || /^#\/app\/(sites\/|new)/.test(window.location.hash) ? 'active' : '')}><WebsiteIcon /> Websites</NavLink>
        <NavLink to="/app/chat"><ChatIcon /> Chat</NavLink>
        <NavLink to="/app/metrics"><MetricsIcon /> Metrics</NavLink>
        <NavLink to="/app/account"><UserIcon /> Account</NavLink>
      </nav>
      <div className="side-foot">
        {user && <div className="side-user"><span className="avatar">{(user.name || '?').slice(0, 1).toUpperCase()}</span><span>{user.name}</span></div>}
        <select className="select" style={{ marginBottom: 8 }} aria-label="Language" value={lang.get()} onChange={e => { lang.set(e.target.value); window.location.reload(); }}>
          <option value="en">English</option><option value="te">తెలుగు (Telugu)</option><option value="hi">हिन्दी (Hindi)</option>
        </select>
        <button className="btn btn-ghost btn-sm" onClick={() => { auth.clear(); nav('/'); }}><LogoutIcon /> Log out</button>
      </div>
    </aside>
  );
}

function Private({ children }) {
  if (!auth.token) return <Navigate to="/login" replace />;
  return (<div className="shell"><Sidebar /><main className="app-main"><div className="container">{children}</div></main></div>);
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/app" element={<Private><Ideas /></Private>} />
        <Route path="/app/ideas/:id" element={<Private><Workspace /></Private>} />
        <Route path="/app/sites" element={<Private><Dashboard /></Private>} />
        <Route path="/app/new" element={<Private><NewSite /></Private>} />
        <Route path="/app/sites/:id" element={<Private><SiteView /></Private>} />
        <Route path="/app/chat" element={<Private><ChatSettings /></Private>} />
        <Route path="/app/account" element={<Private><Account /></Private>} />
        <Route path="/app/metrics" element={<Private><Metrics /></Private>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
