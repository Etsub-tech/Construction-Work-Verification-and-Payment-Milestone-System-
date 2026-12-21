import { useEffect, useState } from "react";
import { getActivity, getActivityActions, getAccounts } from "../services/api";
import { PageHeader } from "../components/Ui";

const pretty = (a) => a.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const when = (iso) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const describe = (d) => (d ? Object.entries(d).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}: ${v}`).join(" · ") : "");

// Activity log: Head Engineer filters by user, action and date (RPT-05)
export default function HeadActivity() {
  const [filters, setFilters] = useState({ userId: "", action: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [users, setUsers] = useState([]);
  const [actions, setActions] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    getAccounts({}).then(setUsers).catch(() => {});
    getActivityActions().then(setActions).catch(() => {});
  }, []);
  useEffect(() => {
    setError("");
    getActivity({ ...filters, page, limit: 25 }).then(setData).catch((e) => setError(e.message));
  }, [filters, page]);

  const set = (e) => { setFilters({ ...filters, [e.target.name]: e.target.value }); setPage(1); };

  return (
    <>
      <PageHeader eyebrow="AUDIT TRAIL" title="Activity log" />
      <section className="card">
        <div className="filters filters-row">
          <select className="filter-input" name="userId" value={filters.userId} onChange={set} aria-label="User">
            <option value="">All users</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select className="filter-input" name="action" value={filters.action} onChange={set} aria-label="Action">
            <option value="">All actions</option>
            {actions.map((a) => <option key={a} value={a}>{pretty(a)}</option>)}
          </select>
          <label className="filter-date">From <input className="filter-input" type="date" name="from" value={filters.from} onChange={set} /></label>
          <label className="filter-date">To <input className="filter-input" type="date" name="to" value={filters.to} onChange={set} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        {!data && !error && <p className="muted">Loading...</p>}
        {data && (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>WHEN</th><th>USER</th><th>ACTION</th><th>RECORD</th><th>DETAILS</th></tr></thead>
                <tbody>
                  {data.items.length === 0 && <tr><td colSpan="5" className="muted center">No activity matches these filters.</td></tr>}
                  {data.items.map((l) => (
                    <tr key={l.id}>
                      <td className="nowrap">{when(l.at)}</td>
                      <td><b>{l.userName || "System"}</b><div className="tiny">{l.userRole}</div></td>
                      <td>{pretty(l.action)}</td>
                      <td className="muted">{l.entityType ? `${l.entityType.replace(/_/g, " ")} #${l.entityId}` : "—"}</td>
                      <td className="muted small">{describe(l.details)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card-foot">
              <span className="muted small">{data.total} entries · page {data.page} of {data.pages}</span>
              <span className="actions">
                <button className="btn btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                <button className="btn btn-outline" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
              </span>
            </div>
          </>
        )}
      </section>
    </>
  );
}
