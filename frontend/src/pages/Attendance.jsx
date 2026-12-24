import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { getAttendanceProjects, getAttendanceSheet, saveAttendance } from "../services/api";
import { PageHeader } from "../components/Ui";

const options = [["present", "Present"], ["late", "Late"], ["absent", "Absent"]];
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Addis_Ababa" }).format(new Date());

export default function Attendance() {
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState("");
  const [date, setDate] = useState(today());
  const [workers, setWorkers] = useState([]);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getAttendanceProjects().then((p) => { setProjects(p); if (p[0]) setProjectId(String(p[0].id)); })
      .catch((e) => setMessage(e.message));
  }, []);

  useEffect(() => {
    if (!projectId || !date) return;
    let current = true;
    setWorkers([]); setMessage(""); setReason("");
    getAttendanceSheet(projectId, date).then((d) => current && setWorkers(d.workers))
      .catch((e) => current && setMessage(e.message));
    return () => { current = false; };
  }, [projectId, date]);

  const setStatus = (id, status) => { setWorkers((list) => list.map((w) => (w.workerId === id ? { ...w, status } : w))); setMessage(""); };
  const allPresent = () => setWorkers((list) => list.map((w) => ({ ...w, status: w.status || "present" })));
  const count = (s) => workers.filter((w) => w.status === s).length;
  const past = date < today();

  async function handleSave() {
    const records = workers.filter((w) => w.status).map(({ workerId, status }) => ({ workerId, status }));
    setBusy(true);
    try {
      await saveAttendance({ projectId: Number(projectId), date, reason: reason.trim() || undefined, records });
      setMessage("Saved.");
    } catch (e) {
      setMessage(e.message); // the marks stay on screen, so Save can be pressed again
    } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader eyebrow="SITE ATTENDANCE" title="Daily attendance" />

      <section className="card field">
        <div className="form-grid">
          <div><label>Project</label>
            <select value={projectId} disabled={busy} onChange={(e) => setProjectId(e.target.value)}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div><label>Date</label><input type="date" value={date} max={today()} disabled={busy} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        {past && (<><label>Reason (needed to change a past day)</label>
          <input value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} /></>)}
      </section>

      <section className="card">
        <div className="chips">
          {options.map(([v, label]) => <span className="chip" key={v}><b>{count(v)}</b> {label}</span>)}
          <button className="btn btn-outline" onClick={allPresent}>Mark the rest present</button>
        </div>

        {!workers.length && <p className="muted small">No verified, assigned workers to show for this day.</p>}
        {workers.map((w) => (
          <div className="row" key={w.workerId}>
            <div className="grow"><b className="small">{w.name}</b><p className="tiny">{w.trade}</p></div>
            <div className="toggle">
              {options.map(([value, label]) => (
                <button key={value} className={w.status === value ? `on-${value}` : ""} onClick={() => setStatus(w.workerId, value)}>{label}</button>
              ))}
            </div>
          </div>
        ))}

        <div className="card-foot">
          <span className="tiny" role="status">{message}</span>
          <button className="btn btn-primary" onClick={handleSave} disabled={busy || !workers.some((w) => w.status)}>
            <CheckCircle2 size={16} /> {busy ? "Saving..." : "Save attendance"}
          </button>
        </div>
      </section>
    </>
  );
}
