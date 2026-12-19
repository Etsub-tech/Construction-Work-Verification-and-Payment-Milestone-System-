import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Plus } from "lucide-react";
import { getProjects, getProjectOptions, createProject } from "../services/api";
import { PageHeader } from "../components/Ui";
import ProjectCard from "../components/ProjectCard";

const emptyForm = { name: "", location: "", startDate: "", endDate: "", contractValue: "", client: "", consultant: "" };

export default function HeadProjects() {
  const location = useLocation();
  const [projects, setProjects] = useState(null);
  const [options, setOptions] = useState({ clients: [], consultants: [] });
  const [showForm, setShowForm] = useState(Boolean(location.state?.create)); // opened from the overview button
  const [form, setForm] = useState(emptyForm);

  useEffect(() => { getProjects().then(setProjects); getProjectOptions().then(setOptions); }, []);
  if (!projects) return <p className="muted">Loading...</p>;

  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    const created = await createProject({
      ...form,
      endDate: form.endDate ? new Date(form.endDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Not set",
    });
    setProjects([created, ...projects]);
    setForm(emptyForm);
    setShowForm(false);
  }

  return (
    <>
      <PageHeader eyebrow="PROJECT ADMINISTRATION" title="Projects"
        action={<button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={16} /> Create project</button>} />

      {showForm && (
        <form className="card field" onSubmit={handleSubmit}>
          <h2>Create a new project</h2>
          <p className="muted small form-sub">Set the contract details and delivery period.</p>
          <div className="form-grid">
            <div><label>Project name</label><input name="name" placeholder="e.g. Kazanchis Office Tower" value={form.name} onChange={update} required /></div>
            <div><label>Location</label><input name="location" placeholder="Sub-city, city" value={form.location} onChange={update} required /></div>
            <div><label>Start date</label><input type="date" name="startDate" value={form.startDate} onChange={update} required /></div>
            <div><label>End date</label><input type="date" name="endDate" value={form.endDate} onChange={update} required /></div>
            <div><label>Contract value (ETB)</label><input type="number" name="contractValue" placeholder="0.00" value={form.contractValue} onChange={update} required /></div>
            <div><label>Client</label>
              <select name="client" value={form.client} onChange={update} required>
                <option value="">Select client</option>{options.clients.map((c) => <option key={c}>{c}</option>)}
              </select></div>
            <div><label>Consultant</label>
              <select name="consultant" value={form.consultant} onChange={update} required>
                <option value="">Select consultant</option>{options.consultants.map((c) => <option key={c}>{c}</option>)}
              </select></div>
          </div>
          <div className="card-actions">
            <button type="button" className="btn btn-outline" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Create project</button>
          </div>
        </form>
      )}

      <div className="project-list">{projects.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
    </>
  );
}
