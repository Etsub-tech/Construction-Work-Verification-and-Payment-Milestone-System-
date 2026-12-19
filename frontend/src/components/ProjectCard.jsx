import { MoreHorizontal } from "lucide-react";
import { StatusBadge } from "./Ui";

// Project card used on the supervisor overview and the head engineer projects page
export default function ProjectCard({ p }) {
  return (
    <section className="card project-card">
      <div className="project-photo"><StatusBadge status={p.status} /></div>
      <div className="project-info">
        <div className="card-head plain">
          <div><p className="tiny">{p.code}</p><h2>{p.name}</h2><p className="muted small">{p.location}</p></div>
          <MoreHorizontal size={18} />
        </div>
        <div className="progress-label"><span className="muted small">Overall progress</span><b>{p.progress}%</b></div>
        <div className="bar"><div style={{ width: `${p.progress}%` }} /></div>
        <div className="split">
          <div><p className="tiny">NEXT MILESTONE</p><b>{p.nextMilestone}</b></div>
          <div><p className="tiny">DUE DATE</p><b>{p.dueDate}</b></div>
        </div>
      </div>
    </section>
  );
}
