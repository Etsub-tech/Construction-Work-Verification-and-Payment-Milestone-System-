import { useEffect, useState } from "react";
import { getAssignment } from "../services/api";
import { PageHeader } from "../components/Ui";

export default function HeadAssign() {
  const [data, setData] = useState(null);
  const [assigned, setAssigned] = useState([]); // ids of assigned supervisors
  const [search, setSearch] = useState("");

  useEffect(() => { getAssignment().then((d) => { setData(d); setAssigned(d.assignedIds); }); }, []);
  if (!data) return <p className="muted">Loading...</p>;

  const matches = data.supervisors.filter((s) => (s.name + s.phone).toLowerCase().includes(search.toLowerCase()));
  const assignedList = data.supervisors.filter((s) => assigned.includes(s.id));
  const add = (id) => setAssigned([...assigned, id]);
  const remove = (id) => setAssigned(assigned.filter((a) => a !== id));

  return (
    <>
      <PageHeader eyebrow="PROJECT ADMINISTRATION" title="Assign supervisors" />
      <div className="grid-main">
        <section className="card field">
          <h2>Select project and supervisors</h2>
          <label className="label-gap">Project</label>
          <select>{data.projects.map((p) => <option key={p}>{p}</option>)}</select>
          <label className="label-gap">Search supervisors</label>
          <input placeholder="Search by name or phone" value={search} onChange={(e) => setSearch(e.target.value)} />

          <div className="list-box">
            {matches.map((s) => (
              <div className={`row pick-row ${assigned.includes(s.id) ? "picked" : ""}`} key={s.id}>
                <span className="avatar grey">{s.initials}</span>
                <div className="grow"><b>{s.name}</b><p className="tiny">{s.phone}</p></div>
                {assigned.includes(s.id)
                  ? <span className="link-btn blue">Assigned</span>
                  : <button className="link-btn blue" onClick={() => add(s.id)}>Add</button>}
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2>Assigned supervisors</h2>
          <p className="muted small">{assignedList.length} people on Bole Mixed-Use</p>
          {assignedList.map((s) => (
            <div className="row" key={s.id}>
              <span className="avatar grey">{s.initials}</span>
              <div className="grow"><b>{s.name}</b><p className="tiny">Supervisor · Active</p></div>
              <button className="btn btn-outline danger" onClick={() => remove(s.id)}>Remove</button>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
