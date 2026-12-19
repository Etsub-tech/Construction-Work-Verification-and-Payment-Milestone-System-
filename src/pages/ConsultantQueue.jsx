import { useEffect, useState } from "react";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { getConsultantQueue } from "../services/api";
import { PageHeader, StatusBadge } from "../components/Ui";

export default function ConsultantQueue() {
  const [q, setQ] = useState(null);

  useEffect(() => { getConsultantQueue().then(setQ); }, []);
  if (!q) return <p className="muted">Loading...</p>;

  const m = q.featured;

  return (
    <>
      <PageHeader eyebrow="CONSULTANT WORKSPACE" title="Milestone review queue" />

      <div className="info-banner"><CheckCircle2 size={20} /> You can review project progress and shared reports. Worker and payment data is not available in this workspace.</div>

      <div className="grid-main">
        <section className="card review-card">
          <div className="review-photo" />
          <div className="review-body">
            <div className="card-head plain">
              <div><p className="eyebrow">{m.code} · MILESTONE {m.number}</p><h2>{m.title}</h2></div>
              <StatusBadge status={m.status} />
            </div>
            <p className="muted">{m.description}</p>
            <div className="split three">
              <div><p className="tiny">SUBMITTED BY</p><b className="small">{m.submittedBy}</b></div>
              <div><p className="tiny">DEADLINE</p><b className="small">{m.deadline}</b></div>
              <div><p className="tiny">EVIDENCE</p><b className="small">{m.evidence}</b></div>
            </div>
            <button className="btn btn-primary btn-full">Review submission <ChevronRight size={18} /></button>
          </div>
        </section>

        <section className="card">
          <h2>Queue summary</h2>
          <p className="muted small">{q.others.length + 1} submissions pending</p>
          {q.others.map((o) => (
            <div className="row" key={o.id}>
              <ChevronRight className="chev" size={16} />
              <div className="grow"><b className="small">{o.title}</b><p className="tiny">{o.detail}</p></div>
              <StatusBadge status={o.status} />
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
