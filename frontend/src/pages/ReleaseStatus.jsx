import { useEffect, useState } from "react";
import { getMilestoneReleases } from "../services/api";
import { PageHeader, StatusBadge, money } from "../components/Ui";

const releaseLabel = { not_released: "Not released", partly_released: "Partly released", fully_released: "Fully released" };

// Head engineer and supervisor see whether the client has released the money for each milestone (CPR-04)
export default function ReleaseStatus() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");

  useEffect(() => { getMilestoneReleases().then(setRows).catch((e) => setError(e.message)); }, []);
  if (error) return <p className="error">{error}</p>;
  if (!rows) return <p className="muted">Loading...</p>;

  const shown = filter ? rows.filter((r) => r.releaseStatus === filter) : rows;
  const showAmounts = rows.length > 0 && rows[0].agreedAmount !== undefined;   // only the head gets amounts

  return (
    <>
      <PageHeader eyebrow="CLIENT PAYMENTS" title="Client payment releases" />
      <section className="card">
        <div className="card-head">
          <div><h2>Milestones</h2><p className="muted small">Whether the client has released the payment for each milestone.</p></div>
          <select className="filter-input" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Release status">
            <option value="">All statuses</option>
            {Object.entries(releaseLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>PROJECT</th><th>MILESTONE</th><th>REVIEW</th>{showAmounts && <><th className="right">AGREED</th><th className="right">RELEASED</th></>}<th>RELEASE STATUS</th></tr></thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={showAmounts ? 6 : 4} className="muted center">No milestones to show.</td></tr>}
              {shown.map((r) => (
                <tr key={r.milestoneId}>
                  <td className="muted">{r.projectName}</td>
                  <td><b>{r.name}</b></td>
                  <td className="muted">{r.milestoneStatus.replace(/_/g, " ")}</td>
                  {showAmounts && <><td className="right">{money(r.agreedAmount)}</td><td className="right">{money(r.releasedAmount)}</td></>}
                  <td><StatusBadge status={releaseLabel[r.releaseStatus]} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}