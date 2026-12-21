import { useEffect, useState } from "react";
import { Copy, KeyRound, X } from "lucide-react";
import { getAccounts, getAccountProjects, createAccount, updateAccount, setAccountActive, resetAccountPassword } from "../services/api";
import { PageHeader } from "../components/Ui";

const roleNames = { supervisor: "Supervisor", consultant: "Consultant", client: "Client", head: "Head engineer" };
const emptyForm = { name: "", email: "", role: "supervisor", projectId: "" };

// Account management, Head Engineer only (ACC-02, ACC-03, ACC-05)
export default function HeadAccounts() {
  const [accounts, setAccounts] = useState(null);
  const [projects, setProjects] = useState([]);
  const [filters, setFilters] = useState({ q: "", role: "" });
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);       // account being edited
  const [secret, setSecret] = useState(null);         // { name, password } shown once
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => getAccounts(filters).then(setAccounts).catch((e) => setMessage({ type: "error", text: e.message }));
  useEffect(() => { load(); }, [filters.role]);                       // eslint-disable-line
  useEffect(() => { getAccountProjects().then(setProjects).catch(() => {}); }, []);

  const fail = (e) => setMessage({ type: "error", text: e.message });
  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function handleCreate(e) {
    e.preventDefault();
    setBusy(true); setMessage(null);
    try {
      const body = { name: form.name, email: form.email, role: form.role };
      if (form.role === "client") body.projectId = Number(form.projectId);
      const res = await createAccount(body);
      setSecret({ name: res.account.name, password: res.temporaryPassword });
      setForm(emptyForm);
      await load();
    } catch (err) { fail(err); } finally { setBusy(false); }
  }

  async function toggle(a) {
    setMessage(null);
    try { await setAccountActive(a.id, !a.active); await load(); } catch (err) { fail(err); }
  }

  async function reset(a) {
    if (!window.confirm(`Reset the password of ${a.name}? They will have to choose a new one at next login.`)) return;
    setMessage(null);
    try { const r = await resetAccountPassword(a.id); setSecret({ name: a.name, password: r.temporaryPassword }); } catch (err) { fail(err); }
  }

  async function saveEdit(e) {
    e.preventDefault();
    setMessage(null);
    try {
      const body = { name: editing.name, email: editing.email };
      if (editing.role === "client") body.projectId = Number(editing.projectId);
      await updateAccount(editing.id, body);
      setEditing(null);
      await load();
      setMessage({ type: "success", text: "Account updated." });
    } catch (err) { setMessage({ type: "error", text: err.message }); }
  }

  return (
    <>
      <PageHeader eyebrow="ACCESS CONTROL" title="Accounts" />
      {message && <p className={message.type === "success" ? "success" : "error"} role="status">{message.text}</p>}

      {secret && (
        <div className="info-banner secret-banner">
          <KeyRound size={18} />
          <div className="grow">
            Temporary password for <b>{secret.name}</b>: <code className="secret">{secret.password}</code>
            <div className="tiny">Shown only once. Give it to the user; they must choose their own password at first login.</div>
          </div>
          <button className="btn btn-outline" onClick={() => navigator.clipboard?.writeText(secret.password)}><Copy size={14} /> Copy</button>
          <button className="icon-btn icon-grey" aria-label="Close" onClick={() => setSecret(null)}><X size={16} /></button>
        </div>
      )}

      <div className="grid-main wide-left">
        <section className="card">
          <div className="card-head">
            <h2>All accounts</h2>
            <div className="filters">
              <input className="filter-input" placeholder="Search name or email" value={filters.q}
                onChange={(e) => setFilters({ ...filters, q: e.target.value })} onKeyDown={(e) => e.key === "Enter" && load()} />
              <select className="filter-input" value={filters.role} onChange={(e) => setFilters({ ...filters, role: e.target.value })}>
                <option value="">All roles</option>
                {["supervisor", "consultant", "client", "head"].map((r) => <option key={r} value={r}>{roleNames[r]}</option>)}
              </select>
            </div>
          </div>
          {!accounts ? <p className="muted">Loading...</p> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>NAME</th><th>ROLE</th><th>PROJECT</th><th>STATUS</th><th className="right">ACTIONS</th></tr></thead>
                <tbody>
                  {accounts.length === 0 && <tr><td colSpan="5" className="muted center">No accounts found.</td></tr>}
                  {accounts.map((a) => (
                    <tr key={a.id}>
                      <td><b>{a.name}</b><div className="tiny">{a.email}</div></td>
                      <td>{roleNames[a.role]}</td>
                      <td className="muted">{a.projectName || "—"}</td>
                      <td>
                        <span className={`badge ${a.active ? "badge-verified" : "badge-rejected"}`}><i className="dot" />{a.active ? "Active" : "Disabled"}</span>
                        {a.mustChangePassword && <div className="tiny">Temporary password</div>}
                      </td>
                      <td className="right actions">
                        {a.role !== "head" && <>
                          <button className="btn btn-outline small-btn" onClick={() => setEditing({ ...a, projectId: a.projectId || "" })}>Edit</button>
                          <button className="btn btn-outline small-btn" onClick={() => reset(a)}>Reset password</button>
                          <button className={`btn small-btn ${a.active ? "danger" : "btn-outline"}`} onClick={() => toggle(a)}>{a.active ? "Disable" : "Enable"}</button>
                        </>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <form className="card field" onSubmit={handleCreate}>
          <h2>Create account</h2>
          <p className="muted small form-sub">No public sign-up. Accounts are created here only.</p>
          <label>Full name</label>
          <input name="name" value={form.name} onChange={update} maxLength={120} required />
          <label className="label-gap">Email</label>
          <input type="email" name="email" value={form.email} onChange={update} required />
          <label className="label-gap">Role</label>
          <select name="role" value={form.role} onChange={update}>
            <option value="supervisor">Supervisor</option>
            <option value="consultant">Consultant</option>
            <option value="client">Client</option>
          </select>
          {form.role === "client" && <>
            <label className="label-gap">Project (the client sees only this one)</label>
            <select name="projectId" value={form.projectId} onChange={update} required>
              <option value="">Choose a project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </>}
          <button className="btn btn-primary btn-full add-btn" type="submit" disabled={busy}>{busy ? "Creating..." : "Create account"}</button>
        </form>
      </div>

      {editing && (
        <div className="modal-back" onClick={() => setEditing(null)}>
          <form className="card field modal" onClick={(e) => e.stopPropagation()} onSubmit={saveEdit}>
            <h2>Edit {roleNames[editing.role].toLowerCase()} account</h2>
            <label className="label-gap">Full name</label>
            <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required />
            <label className="label-gap">Email</label>
            <input type="email" value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} required />
            {editing.role === "client" && <>
              <label className="label-gap">Project</label>
              <select value={editing.projectId} onChange={(e) => setEditing({ ...editing, projectId: e.target.value })} required>
                <option value="">Choose a project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </>}
            <div className="card-actions">
              <button type="button" className="btn btn-outline" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
