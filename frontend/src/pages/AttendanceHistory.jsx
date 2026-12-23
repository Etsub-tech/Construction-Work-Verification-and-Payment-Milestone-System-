import { useEffect, useState } from "react";
import { getAttendanceProjects, getAttendanceHistory, getDaysWorked } from "../services/api";
import { PageHeader } from "../components/Ui";

export default function AttendanceHistory() {
  const [projects, setProjects] = useState([]);
  const [f, setF] = useState({ projectId: "", workerId: "", from: "", to: "" });
  const [rows, setRows] = useState([]);
  const [totals, setTotals] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => { getAttendanceProjects().then(setProjects).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    let current = true;
    setError("");
    Promise.all([getAttendanceHistory(f), getDaysWorked(f)])
      .then(([r, t]) => { if (current) { setRows(r); setTotals(t); } })
      .catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [f]);

  const set = (key) => (e) => setF({ ...f, [key]: e.target.value });

  return (
    <>
      <PageHeader eyebrow="SITE ATTENDANCE" title="Attendance history" />
      <section className="card field">
        <div className="form-grid">
          <div><label>Project</label>
            <select value={f.projectId} onChange={set("projectId")}>
              <option value="">All my projects</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div><label>From</label><input type="date" value={f.from} onChange={set("from")} /></div>
          <div><label>To</label><input type="date" value={f.to} onChange={set("to")} /></div>
        </div>
      </section>
      {error && <p className="small" role="alert">{error}</p>}

      <section className="card">
        <h2>Days worked</h2>
        {f.workerId && <button className="btn btn-outline" onClick={() => setF({ ...f, workerId: "" })}>Show all workers</button>}
        {totals.map((t) => (
          <div className="row" key={t.workerId}>
            <button className="link-btn grow" onClick={() => setF({ ...f, workerId: t.workerId })}>{t.name}</button>
            <span className="small"><b>{t.daysWorked}</b> days · {t.late} late · {t.absent} absent</span>
          </div>
        ))}
      </section>

      <section className="card">
        <h2>Records</h2>
        {!rows.length && <p className="muted small">No records for these filters.</p>}
        {rows.map((r) => (
          <div className="row" key={r.id}>
            <div className="grow"><b className="small">{r.name}</b><p className="tiny">{r.project}</p></div>
            <span className="small">{r.date} · {r.status}</span>
          </div>
        ))}
      </section>
    </>
  );
}
