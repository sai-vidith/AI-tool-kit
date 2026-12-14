import { STAGES } from '../api';

import { STAGE_ICONS, CheckIcon } from './Icons';

// Works out each agent's state from the workflow status the API returns.
export function stageStates(status) {
  const runs = status?.stageRuns || [];
  const completed = new Set([...(status?.completedStages || []), ...runs.filter(r => r.ok).map(r => r.stage)]);
  const wf = status?.workflowStatus || status?.status;
  return STAGES.map(s => {
    const mine = runs.filter(r => r.stage === s.key);
    const ok = mine.find(r => r.ok);
    let state = 'pending';
    if ((status?.skippedStages || []).includes(s.key) || status?.plan?.modules?.[s.module] === false) state = 'skipped';
    else if (completed.has(s.key) || wf === 'completed') state = 'done';
    else if (wf === 'failed' && status?.currentStage === s.key) state = 'failed';
    else if (status?.currentStage === s.key) state = 'running';
    return { ...s, state, attempts: mine.length, ms: ok?.ms, error: mine.filter(r => !r.ok).pop()?.error };
  });
}

const wfQueued = status => (status?.workflowStatus || status?.status) === 'queued';

function sourceBadge(stageKey, status) {
  if (stageKey === 'website-generation') {
    const src = status?.contentSource?.source;
    if (src === 'llm') return <span className="badge ok">AI-written</span>;
    if (src === 'fallback') return <span className="badge warn" title={status?.contentSource?.reason}>Template fallback</span>;
  }
  if (stageKey === 'marketing-optimization') {
    if (status?.marketingSource === 'llm') return <span className="badge ok">AI-written</span>;
    if (status?.marketingSource === 'fallback') return <span className="badge warn">Template fallback</span>;
  }
  return null;
}

export default function Pipeline({ status, compact = false }) {
  const stages = stageStates(status);
  return (
    <div className="pipeline">
      {stages.map(s => (
        <div key={s.key} className={`stage ${s.state}`}>
          <div className="icon">{(() => { const I = STAGE_ICONS[s.key]; return I ? <I /> : null; })()}</div>
          <div>
            <div className="name">{s.agent}</div>
            {!compact && <div className="sub">{s.desc}</div>}
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            {s.state === 'done' && sourceBadge(s.key, status)}
            {s.state === 'done' && <span className="badge ok"><CheckIcon /> {s.ms != null ? `${(s.ms / 1000).toFixed(1)}s` : 'Done'}</span>}
            {s.state === 'running' && <span className="badge run"><i className="spinner" /> Working{s.attempts > 1 ? ` · try ${s.attempts}` : ''}</span>}
            {s.state === 'failed' && <span className="badge bad" title={s.error}>Failed</span>}
            {s.state === 'pending' && <span className="badge">{wfQueued(status) ? 'Queued' : 'Waiting'}</span>}
            {s.state === 'skipped' && <span className="badge" title="Not needed for this kind of site">Not needed</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
