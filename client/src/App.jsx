import { HashRouter, Routes, Route, Navigate, Link, NavLink, useNavigate } from 'react-router-dom';
import { auth } from './api';
import Landing from './pages/Landing';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';
import NewSite from './pages/NewSite';
import SiteView from './pages/SiteView';
import Metrics from './pages/Metrics';
import { LogoMark } from './components/Icons';

export function Brand() {
  return (
    <Link to="/" className="brand">
      <LogoMark />
      <span>AI Business Toolkit</span>
    </Link>
  );
}

function AppNav() {
  const nav = useNavigate();
  const user = auth.user;
  return (
    <nav className="nav">
      <div className="container nav-inner">
        <Brand />
        <div className="nav-links">
          <NavLink to="/app" end>My websites</NavLink>
          <NavLink to="/app/new">New website</NavLink>
          <NavLink to="/app/metrics">Metrics</NavLink>
        </div>
        <div className="nav-actions">
          {user && <span className="dim" style={{ fontSize: 14 }}>{user.name}</span>}
          <button className="btn btn-ghost btn-sm" onClick={() => { auth.clear(); nav('/'); }}>Log out</button>
        </div>
      </div>
    </nav>
  );
}

function Private({ children }) {
  if (!auth.token) return <Navigate to="/login" replace />;
  return (<><AppNav /><main className="app-main"><div className="container">{children}</div></main></>);
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/app" element={<Private><Dashboard /></Private>} />
        <Route path="/app/new" element={<Private><NewSite /></Private>} />
        <Route path="/app/sites/:id" element={<Private><SiteView /></Private>} />
        <Route path="/app/metrics" element={<Private><Metrics /></Private>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
