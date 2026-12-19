import { useEffect, useState } from "react";
import { Building2, Users, Clock, CalendarDays, Upload, ChevronRight, MoreHorizontal } from "lucide-react";
import { getSupervisorDashboard } from "../services/api";
import { useAuth } from "../context/AuthContext";
import ProjectCard from "../components/ProjectCard";
import { PageHeader, StatCard, StatusBadge, money } from "../components/Ui";

export default function SupervisorDashboard() {
  const { user } = useAuth();
  const [d, setD] = useState(null);

  useEffect(() => { getSupervisorDashboard().then(setD); }, []);
  if (!d) return <p className="muted">Loading...</p>;

  const p = d.project;
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).toUpperCase();

  return (
    <>
      <PageHeader eyebrow={today} title={`Good morning, ${user.name.split(" ")[0]}`}
        action={<button className="btn btn-primary"><CalendarDays size={18} /> Take attendance</button>} />

      <div className="grid-3">
        <StatCard icon={<Building2 />} color="blue" label="Active projects" value={d.activeProjects} note={`${d.milestonesThisWeek} milestones this week`} />
        <StatCard icon={<Users />} color="green" label="Workers on site" value={d.workersOnSite} note={`${d.presentToday} present today`} />
        <StatCard icon={<Clock />} color="amber" label="Pending actions" value={d.pendingActions} note="Needs your attention" />
      </div>

      <div className="grid-main">
        <div>
          <div className="card-head plain">
            <div><h2>My projects</h2><p className="muted small">Projects assigned to you</p></div>
            <button className="link-btn blue">View all <ChevronRight size={16} /></button>
          </div>

          <ProjectCard p={p} />

          <section className="card submit-card">
            <span className="stat-icon amber"><Upload /></span>
            <div className="grow"><b>Ready to submit a milestone?</b><p className="muted small">Add progress notes and site photos for consultant review.</p></div>
            <button className="btn btn-primary">Submit milestone</button>
          </section>
        </div>

        <div>
          <section className="card">
            <div className="card-head plain"><div><h2>Needs attention</h2><p className="muted small">Today</p></div><span className="count">{d.attention.length}</span></div>
            {d.attention.map((a) => (
              <div className="row" key={a.id}>
                <ChevronRight className="chev" size={16} />
                <div className="grow"><b className="small">{a.title}</b><p className="tiny">{a.detail}</p></div>
                <StatusBadge status={a.status} />
              </div>
            ))}
          </section>

          <section className="card">
            <h2>Payment balance</h2>
            <p className="muted small">{d.payment.project}</p>
            <div className="money-row"><span className="muted small">Approved</span><b>{money(d.payment.approved)} <small>ETB</small></b></div>
            <div className="money-row"><span className="muted small">Paid</span><b>{money(d.payment.paid)} <small>ETB</small></b></div>
            <div className="money-row"><b className="small">Outstanding</b><b>{money(d.payment.outstanding)} <small>ETB</small></b></div>
          </section>
        </div>
      </div>
    </>
  );
}
