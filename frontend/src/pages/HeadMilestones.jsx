import { useEffect, useState } from "react";
import { Plus, FileText, X } from "lucide-react";
import { getMilestones } from "../services/api";
import { PageHeader, StatusBadge, money } from "../components/Ui";

const emptyForm = { title: "", description: "", deadline: "", amount: "" };

export default function HeadMilestones() {
  const [data, setData] = useState(null);
  const [milestones, setMilestones] = useState([]);
  const [form, setForm] = useState(emptyForm);

  useEffect(() => { getMilestones().then((d) => { setData(d); setMilestones(d.milestones); }); }, []);
  if (!data) return <p className="muted">Loading...</p>;

  const total = milestones.reduce((sum, m) => sum + m.amount, 0);
  const percent = Math.min(100, Math.round((total / data.contractValue) * 100));
  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  function handleAdd(e) {
    e.preventDefault();
    const date = form.deadline ? new Date(form.deadline).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "No deadline";
    setMilestones([...milestones, { id: Date.now(), title: form.title, date, amount: Number(form.amount), status: "In progress" }]);
    setForm(emptyForm);
  }

  return (
    <>
      <PageHeader eyebrow={data.project.toUpperCase()} title="Define milestones" />

      <section className="card summary-card">
        <div className="split-line"><span className="tiny">Milestone total</span><span className="amount big">{money(total)} <small>ETB</small></span></div>
        <div className="bar"><div style={{ width: `${percent}%` }} /></div>
        <div className="split-line"><span className="tiny">{percent}% allocated</span><span className="tiny">Contract value: ETB {money(data.contractValue)}</span></div>
      </section>

      <div className="grid-main wide-left">
        <form className="card field" onSubmit={handleAdd}>
          <h2>Add milestone</h2>
          <label className="label-gap">Milestone name</label>
          <input name="title" placeholder="e.g. Roof and waterproofing" value={form.title} onChange={update} required />
          <label className="label-gap">Description</label>
          <textarea name="description" placeholder="Describe the expected deliverable..." value={form.description} onChange={update} />
          <label className="label-gap">Deadline</label>
          <input type="date" name="deadline" value={form.deadline} onChange={update} required />
          <label className="label-gap">Agreed amount (ETB)</label>
          <input type="number" name="amount" placeholder="0.00" value={form.amount} onChange={update} required />
          <button className="btn btn-primary btn-full add-btn" type="submit"><Plus size={16} /> Add milestone</button>
        </form>

        <section className="card">
          <h2>Project milestones</h2>
          <p className="muted small">{milestones.length} milestones defined</p>
          {milestones.map((m) => (
            <div className="row" key={m.id}>
              <div className="grow"><b>{m.title}</b><p className="tiny">{m.date} · <b>{money(m.amount)}</b> ETB</p></div>
              <StatusBadge status={m.status} />
              <FileText size={16} className="icon-grey" />
              <button className="icon-btn" aria-label="Remove milestone" onClick={() => setMilestones(milestones.filter((x) => x.id !== m.id))}><X size={16} /></button>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
