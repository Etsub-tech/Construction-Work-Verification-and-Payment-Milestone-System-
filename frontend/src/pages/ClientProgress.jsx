import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FileText, CheckCircle2, Clock } from "lucide-react";
import { getClientProject } from "../services/api";
import { PageHeader, StatusBadge, money } from "../components/Ui";

export default function ClientProgress() {
  const [p, setP] = useState(null);
  const navigate = useNavigate();

  useEffect(() => { getClientProject().then(setP); }, []);
  if (!p) return <p className="muted">Loading...</p>;

  // Circle ring drawn with a CSS conic-gradient
  const ring = { background: `conic-gradient(var(--amber) ${p.progress * 3.6}deg, rgba(255,255,255,.2) 0deg)` };

  return (
    <>
      <PageHeader eyebrow="YOUR PROJECT" title={p.name}
        action={<button className="btn btn-outline"><FileText size={18} /> View reports</button>} />

      <section className="hero">
        <div>
          <p>Overall construction progress</p>
          <p className="hero-number">{p.progress}%</p>
          <p className="small">On schedule · Updated {p.updated}</p>
        </div>
        <div className="ring" style={ring}><div><b>{p.progress}%</b><small>complete</small></div></div>
      </section>

      <div className="grid-main wide-left">
        <section className="card">
          <h2>Milestone timeline</h2>
          <p className="muted small">{p.completedMilestones} of {p.totalMilestones} milestones completed</p>
          {p.milestones.map((m) => (
            <div className="row timeline" key={m.id}>
              <span className={`stat-icon small-icon ${m.status === "In progress" ? "blue" : "green"}`}>
                {m.status === "In progress" ? <Clock size={18} /> : <CheckCircle2 size={18} />}
              </span>
              <div className="grow"><b>{m.title}</b><p className="tiny">{m.date}</p></div>
              <StatusBadge status={m.status} />
            </div>
          ))}
        </section>

        <section className="card">
          <h2>Contract balance</h2>
          <div className="money-row"><span className="muted small">Contract value</span><b>{money(p.contract.value)} <small>ETB</small></b></div>
          <div className="money-row"><span className="muted small">Released</span><b>{money(p.contract.released)} <small>ETB</small></b></div>
          <div className="money-row"><b className="small">Remaining</b><b>{money(p.contract.remaining)} <small>ETB</small></b></div>
          <button className="btn btn-primary btn-full" onClick={() => navigate("/client/payments")}>Release payment</button>
        </section>
      </div>
    </>
  );
}
