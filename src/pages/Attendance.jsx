import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, CheckCircle2 } from "lucide-react";
import { getAttendance, saveAttendance } from "../services/api";
import { PageHeader } from "../components/Ui";

const options = [["present", "Present"], ["late", "Late"], ["absent", "Absent"]];

export default function Attendance() {
  const [data, setData] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [date, setDate] = useState(new Date(2025, 4, 22));
  const [saved, setSaved] = useState(false);

  useEffect(() => { getAttendance().then((d) => { setData(d); setWorkers(d.workers); }); }, []);
  if (!data) return <p className="muted">Loading...</p>;

  const changeDay = (n) => { const d = new Date(date); d.setDate(d.getDate() + n); setDate(d); };
  const setStatus = (id, status) => { setWorkers(workers.map((w) => (w.id === id ? { ...w, status } : w))); setSaved(false); };
  const count = (s) => data.otherCounts[s] + workers.filter((w) => w.status === s).length;

  async function handleSave() {
    await saveAttendance(date.toISOString().slice(0, 10), workers);
    setSaved(true);
  }

  return (
    <>
      <PageHeader eyebrow="BOLE MIXED-USE COMPLEX" title="Daily attendance" />

      <section className="card date-bar">
        <button onClick={() => changeDay(-1)} aria-label="Previous day"><ChevronLeft size={16} /></button>
        <div>
          <b>{date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</b>
          <p className="tiny">Today · {data.assigned} assigned workers</p>
        </div>
        <button onClick={() => changeDay(1)} aria-label="Next day"><ChevronRight size={16} /></button>
      </section>

      <section className="card">
        <div className="chips">
          <span className="chip"><b>{count("present")}</b> Present</span>
          <span className="chip"><b>{count("late")}</b> Late</span>
          <span className="chip"><b>{count("absent")}</b> Absent</span>
        </div>

        {workers.map((w) => (
          <div className="row" key={w.id}>
            <span className="avatar grey">{w.initials}</span>
            <div className="grow"><b className="small">{w.name}</b><p className="tiny">{w.trade}</p></div>
            <div className="toggle">
              {options.map(([value, label]) => (
                <button key={value} className={w.status === value ? `on-${value}` : ""} onClick={() => setStatus(w.id, value)}>{label}</button>
              ))}
            </div>
          </div>
        ))}

        <div className="card-foot">
          <span className="tiny">{saved ? "Saved just now" : `Last saved ${data.lastSaved}`}</span>
          <button className="btn btn-primary" onClick={handleSave}><CheckCircle2 size={16} /> Save attendance</button>
        </div>
      </section>
    </>
  );
}
