import { useEffect, useState } from "react";
import { Plus, Users, Wallet, FileText, ChevronRight } from "lucide-react";
import { getHeadDashboard, verifyWorker } from "../services/api";
import { useNavigate } from "react-router-dom";
import { PageHeader, StatCard } from "../components/Ui";
import WorkerRow from "../components/WorkerRow";

export default function HeadDashboard() {
  const [data, setData] = useState(null);
  const navigate = useNavigate();

  useEffect(() => { getHeadDashboard().then(setData); }, []);
  if (!data) return <p className="muted">Loading...</p>;

  const { stats, workers, activity } = data;

  // Update one worker's status on screen after Verify / Reject
  async function handleVerify(id, approved) {
    const result = await verifyWorker(id, approved);
    setData({ ...data, workers: data.workers.map((w) => (w.id === id ? { ...w, status: result.status } : w)) });
  }

  return (
    <>
      <PageHeader eyebrow="OPERATIONS OVERVIEW" title="Head engineer dashboard"
        action={<button className="btn btn-primary" onClick={() => navigate("/head/projects", { state: { create: true } })}><Plus size={16} /> Create project</button>} />

      <div className="grid-3">
        <StatCard icon={<Users />} color="amber" label="Pending verifications" value={stats.pendingVerifications} note={`${stats.addedToday} added today`} />
        <StatCard icon={<Wallet />} color="green" label="Payment approvals" value={stats.paymentApprovals} note={`${stats.paymentTotal} total`} />
        <StatCard icon={<FileText />} color="blue" label="Milestones in review" value={stats.milestonesInReview} note={`Across ${stats.projectCount} projects`} />
      </div>

      <div className="grid-main">
        <section className="card">
          <div className="card-head">
            <div><h2>Worker verification queue</h2><p className="muted small">National ID and profile checks</p></div>
            <button className="link-btn blue" onClick={() => navigate("/head/verifications")}>Open queue <ChevronRight size={16} /></button>
          </div>
          {workers.map((w) => <WorkerRow key={w.id} worker={w} onVerify={handleVerify} />)}
        </section>

        <section className="card">
          <h2>Recent activity</h2>
          <p className="muted small">All projects</p>
          {activity.map((a) => (
            <div className="activity" key={a.id}>
              <i className="dot amber-dot" />
              <div><b>{a.title}</b><p className="tiny">{a.detail}</p><p className="tiny">{a.time}</p></div>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
