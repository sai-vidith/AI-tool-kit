import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '../App';
import { WebsiteIcon, ImageIcon, MarketingIcon, AnalyticsIcon } from '../components/Icons';
import { auth } from '../api';
import { EVAL } from '../evalResults';
import Pipeline from '../components/Pipeline';

const PROMPT = 'Sweet Crumbs is a home bakery in Hyderabad. Custom birthday cakes, cupcakes and cookie boxes, delivered same day. Families and office teams.';

// Hero visual: plays /demo.mp4 if it exists, otherwise an animated mock of the pipeline.
function HeroMock() {
  const [typed, setTyped] = useState(0);
  const [stage, setStage] = useState(-1);
  useEffect(() => {
    let i = 0, s = -1, t;
    const tick = () => {
      if (i < PROMPT.length) { i += 2; setTyped(i); t = setTimeout(tick, 28); return; }
      if (s < 4) { s += 1; setStage(s); t = setTimeout(tick, 1100); return; }
      t = setTimeout(() => { i = 0; s = -1; setTyped(0); setStage(-1); tick(); }, 3500);
    };
    tick();
    return () => clearTimeout(t);
  }, []);
  const keys = ['website-generation', 'image-generation', 'marketing-optimization', 'analytics-setup'];
  const status = {
    workflowStatus: stage >= 4 ? 'completed' : 'running',
    currentStage: stage >= 0 && stage < 4 ? keys[stage] : null,
    completedStages: keys.slice(0, Math.max(0, stage)),
    stageRuns: keys.slice(0, Math.max(0, stage)).map((k, i) => ({ stage: k, ok: true, ms: [2100, 90, 1800, 70][i] })),
    contentSource: stage >= 1 ? { source: 'llm' } : null,
    marketingSource: stage >= 3 ? 'llm' : null
  };
  return (
    <div className="mock">
      <div className="mock-panel">
        <div className="h-sm">Describe your business</div>
        <p className="mock-input" style={{ marginTop: 10 }}><b>{PROMPT.slice(0, typed)}</b>{typed < PROMPT.length && <span className="caret" />}</p>
        <Pipeline status={stage < 0 ? {} : status} compact />
      </div>
      <div className="mock-panel" style={{ display: 'grid', alignContent: 'start', gap: 12 }}>
        <div className="spread"><div className="h-sm">Live preview</div>{stage >= 4 && <span className="badge ok">Published · shareable link</span>}</div>
        <div className="mock-site" style={{ opacity: stage >= 1 ? 1 : .25, transition: 'opacity .6s' }}>
          <div className="ms-hero">
            <h4>Fresh-baked joy, delivered across Hyderabad</h4>
            <p>Custom cakes, cupcakes and cookie boxes, same-day delivery</p>
          </div>
          <div className="ms-grid"><div /><div /><div /></div>
        </div>
        <div className="chips" style={{ opacity: stage >= 3 ? 1 : .2, transition: 'opacity .6s' }}>
          <span className="chip">Instagram</span><span className="chip">WhatsApp Business</span><span className="chip">Google Business Profile</span>
        </div>
        <div style={{ opacity: stage >= 4 ? 1 : .2, transition: 'opacity .6s' }}>
          <div className="spread" style={{ fontSize: 13 }}><span className="muted">Site audit</span><b>84 / 100</b></div>
          <div className="meter" style={{ marginTop: 6 }}><i style={{ width: '84%' }} /></div>
        </div>
      </div>
    </div>
  );
}

function HeroVisual() {
  const [hasVideo, setHasVideo] = useState(null);
  useEffect(() => {
    fetch('/demo.mp4', { method: 'HEAD' }).then(r => setHasVideo(r.ok && (r.headers.get('content-type') || '').includes('video'))).catch(() => setHasVideo(false));
  }, []);
  if (hasVideo && import.meta.env.VITE_SHOW_DEMO_VIDEO === '1') return <video src="/demo.mp4" autoPlay muted loop playsInline poster="/demo-poster.jpg" />;
  return <HeroMock />;
}

// In-page links: plain #anchors would be read as routes by the hash router.
function ScrollLink({ to, className, children }) {
  return <a href={`#${to}`} className={className} onClick={e => { e.preventDefault(); document.getElementById(to)?.scrollIntoView({ behavior: 'smooth' }); }}>{children}</a>;
}

const AGENTS = [
  [WebsiteIcon, 'Website agent', 'Writes the headline, about section, services and SEO tags for your business, then builds a fast, responsive site.'],
  [ImageIcon, 'Image agent', 'Uses your own photos first. If you have none, it finds matching stock photos or generates images.'],
  [MarketingIcon, 'Marketing agent', 'Who to target, which 3 channels to use, five post ideas, local keywords and a 5-day plan to start.'],
  [AnalyticsIcon, 'Analytics agent', 'Audits SEO, accessibility and best practices, and tracks visits once the site is live.']
];

export default function Landing() {
  const loggedIn = !!auth.token;
  return (
    <>
      <nav className="nav">
        <div className="container nav-inner">
          <Brand />
          <div className="nav-links">
            <ScrollLink to="agents">Agents</ScrollLink>
            <ScrollLink to="how">How it works</ScrollLink>
            <ScrollLink to="results">Results</ScrollLink>
          </div>
          <div className="nav-actions">
            {loggedIn
              ? <Link className="btn btn-primary btn-sm" to="/app">Open dashboard</Link>
              : <><Link className="btn btn-ghost btn-sm" to="/login">Log in</Link><Link className="btn btn-primary btn-sm" to="/register">Start free</Link></>}
          </div>
        </div>
      </nav>

      <header className="hero">
        <div className="container">
          <span className="eyebrow"><span className="dot" /> Four AI agents, one workflow</span>
          <h1>Your business online, built by AI agents. <span className="soft">From one description to a live website.</span></h1>
          <p className="lead">Describe your business in a few lines. Our agents write the website, pick the images, plan your marketing and audit the result. You get a shareable link, no designer or developer needed.</p>
          <div className="hero-ctas">
            <Link className="btn btn-primary" to={loggedIn ? '/app/new' : '/register'}>Build my website</Link>
            <ScrollLink className="btn btn-ghost" to="how">See how it works</ScrollLink>
          </div>
          <div className="showcase"><HeroVisual /></div>
        </div>
      </header>

      <section className="block" id="agents">
        <div className="container">
          <div className="section-head">
            <div className="kicker">The agents</div>
            <h2>Not a template. A team that works on your business.</h2>
            <p>Each agent does one job and hands its work to the next through a shared context. If a step fails, the orchestrator retries it, and if the AI is unavailable the agent says so instead of hiding it.</p>
          </div>
          <div className="grid-4">
            {AGENTS.map(([Ic, t, d]) => (
              <div className="card" key={t}><div className="ic"><Ic /></div><h3>{t}</h3><p>{d}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section className="block" id="how">
        <div className="container">
          <div className="section-head">
            <div className="kicker">How it works</div>
            <h2>Three steps. About a minute.</h2>
          </div>
          <div className="grid-3">
            <div className="card"><div className="step-n">01</div><h3 style={{ marginTop: 10 }}>Describe your business</h3><p>Name, what you sell, who your customers are. Add your own photos if you have them.</p></div>
            <div className="card"><div className="step-n">02</div><h3 style={{ marginTop: 10 }}>Watch the agents work</h3><p>See each agent run live: website, images, marketing, analytics, with retries and timings shown.</p></div>
            <div className="card"><div className="step-n">03</div><h3 style={{ marginTop: 10 }}>Publish and share</h3><p>One click gives your site a public link you can send on WhatsApp or put on Google Maps.</p></div>
          </div>
        </div>
      </section>

      <section className="block" id="results">
        <div className="container">
          <div className="section-head">
            <div className="kicker">Measured, not claimed</div>
            <h2>We tested it on {EVAL.businesses} small-business profiles.</h2>
            <p>Bakeries, tailors, clinics, gyms, farm suppliers and more, each run end to end through the live system on {EVAL.runAt}.</p>
          </div>
          <div className="stats">
            <div className="stat"><div className="v grad-text">{EVAL.workflowsCompleted}%</div><div className="l">workflows completed, all 4 agents</div></div>
            <div className="stat"><div className="v">{EVAL.aiCopy}%</div><div className="l">websites with AI-written copy</div></div>
            <div className="stat"><div className="v">{EVAL.allChecksPassed}%</div><div className="l">passed every quality check</div></div>
            <div className="stat"><div className="v">{(EVAL.llmP50ms / 1000).toFixed(1)}s</div><div className="l">median AI response time</div></div>
          </div>
          <table className="compare">
            <thead><tr><th></th><th>Typical page builder</th><th>AI Business Toolkit</th></tr></thead>
            <tbody>
              <tr><td>You need</td><td>Hosting, a builder plugin, design skills</td><td>A few lines about your business</td></tr>
              <tr><td>Content</td><td>You write it, or edit a template</td><td>Written for your business by the website agent</td></tr>
              <tr><td>Marketing</td><td>Not included</td><td>Channels, post ideas, keywords, weekly plan</td></tr>
              <tr><td>Quality</td><td>Up to you</td><td>Automatic SEO, accessibility and best-practice audit</td></tr>
              <tr><td>Sharing</td><td>Set up a domain first</td><td>Public link on publish</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <div className="container">
        <div className="band">
          <h2>Get your business online today.</h2>
          <p>Free to try. Your first website is about a minute away.</p>
          <div className="hero-ctas"><Link className="btn btn-primary" to={loggedIn ? '/app/new' : '/register'}>Build my website</Link></div>
        </div>
      </div>

      <footer className="foot">
        <div className="container">
          <span>AI Business Toolkit</span>
          <span>Node · Express · MongoDB · React · Groq LLM</span>
        </div>
      </footer>
    </>
  );
}
