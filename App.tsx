import { useState } from 'react';

type VideoResult = {
  metrics: Record<string, number>;
  metadata: Record<string, any>;
  frames: Array<Record<string, number>>;
  artifacts: { contactSheet: string };
};

const API = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

export default function App() {
  const [reference, setReference] = useState<File | null>(null);
  const [candidate, setCandidate] = useState<File | null>(null);
  const [sampleCount, setSampleCount] = useState(8);
  const [result, setResult] = useState<VideoResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function compare() {
    if (!reference || !candidate) {
      setError('Select both videos before starting the comparison.');
      return;
    }
    setBusy(true); setError(''); setResult(null);
    const form = new FormData();
    form.append('reference', reference);
    form.append('candidate', candidate);
    try {
      const response = await fetch(`${API}/videos/compare?sampleCount=${sampleCount}`, {
        method: 'POST', body: form,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || data.message || 'Comparison failed');
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setBusy(false);
    }
  }

  return <main className="page">
    <header className="header">
      <div className="logo">VC</div>
      <div className="brand"><b>VideoCompare</b><small>Video analysis workspace</small></div>
      <span className="local"><i/> LOCAL ENGINE</span>
    </header>

    <section className="hero">
      <span className="eyebrow">VIDEO VISUAL REGRESSION</span>
      <h1>Compare every frame<br/><em>that matters.</em></h1>
      <p>Compare two videos using uniform frame sampling, visual similarity metrics and a generated contact sheet.</p>
    </section>

    <section className="card">
      <div className="card-title"><div><span className="step">01 / INPUT</span><h2>Choose your videos</h2></div><span className="limit">100 MB max per file</span></div>
      <div className="inputs">
        <VideoPicker title="Reference video" subtitle="Original / baseline" file={reference} setFile={setReference}/>
        <div className="vs">VS</div>
        <VideoPicker title="Candidate video" subtitle="New / modified version" file={candidate} setFile={setCandidate}/>
      </div>
      <div className="controls">
        <label>Sample frames
          <select value={sampleCount} onChange={e => setSampleCount(Number(e.target.value))}>
            {[4,6,8,10,12,16,20,24,30].map(n => <option key={n} value={n}>{n} frames</option>)}
          </select>
        </label>
        <button onClick={compare} disabled={busy || !reference || !candidate}>{busy ? 'Analyzing…' : 'Compare videos'} <span>↗</span></button>
      </div>
      {error && <div className="error">{error}</div>}
    </section>

    {result && <section className="card results">
      <div className="card-title"><div><span className="step">02 / RESULTS</span><h2>Comparison report</h2></div><span className="done">COMPLETE</span></div>
      <div className="metrics">
        {Object.entries(result.metrics).map(([key, value]) => <div className="metric" key={key}><small>{label(key)}</small><b>{typeof value === 'number' ? value.toFixed(key.toLowerCase().includes('ssim') ? 4 : 2) : value}</b></div>)}
      </div>
      <div className="contact">
        <div className="subhead"><h3>Sampled frame contact sheet</h3><span>Reference on left · Candidate on right</span></div>
        <img src={result.artifacts.contactSheet} alt="Video sampled frame comparison contact sheet"/>
      </div>
      <div className="table-wrap"><h3>Frame-level metrics</h3><table><thead><tr><th>Sample</th><th>SSIM</th><th>PSNR</th><th>MAE</th><th>RMSE</th></tr></thead><tbody>
        {result.frames.map(row => <tr key={row.sample}><td>{row.sample}</td><td>{row.ssim.toFixed(4)}</td><td>{row.psnr.toFixed(2)}</td><td>{row.mae.toFixed(2)}</td><td>{row.rmse.toFixed(2)}</td></tr>)}
      </tbody></table></div>
      <details><summary>Video metadata</summary><pre>{JSON.stringify(result.metadata, null, 2)}</pre></details>
    </section>}

    <footer><span>VIDEOCompare · LOCAL MVP</span><span>Uniform frame sampling · SSIM · PSNR · MAE · RMSE</span></footer>
  </main>;
}

function VideoPicker(props: {title: string;subtitle: string;file: File|null;setFile: (file: File|null)=>void}) {
  return <label className="picker">
    <div className="picker-head"><b>{props.title}</b><small>{props.subtitle}</small></div>
    <div className="drop">
      <div className="video-icon">▶</div>
      <b>{props.file?.name || 'Choose a video file'}</b>
      <small>{props.file ? `${(props.file.size / 1024 / 1024).toFixed(2)} MB` : 'MP4 recommended · Browse device'}</small>
      <input type="file" accept="video/*" onChange={e => props.setFile(e.target.files?.[0] ?? null)}/>
    </div>
  </label>;
}

function label(value: string) {
  return value.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
}
