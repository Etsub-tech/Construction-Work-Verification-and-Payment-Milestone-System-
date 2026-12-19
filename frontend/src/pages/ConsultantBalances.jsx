import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { getBalances } from "../services/api";
import { PageHeader, StatusBadge, money } from "../components/Ui";

export default function ConsultantBalances() {
  const [b, setB] = useState(null);

  useEffect(() => { getBalances().then(setB); }, []);
  if (!b) return <p className="muted">Loading...</p>;

  return (
    <>
      <PageHeader eyebrow="READ-ONLY FINANCIAL PROGRESS" title="Project balances" />
      <div className="info-banner"><CheckCircle2 size={18} /> Consultants can view approved milestone values and client releases. Worker payment details are not shown.</div>

      <section className="card">
        <div className="card-head plain">
          <div><p className="eyebrow">{b.code}</p><h2>{b.name}</h2></div>
          <div className="split" style={{ border: 0, margin: 0, padding: 0, gap: 30 }}>
            <div><p className="tiny">Total approved</p><span className="amount">{money(b.totalApproved)} <small>ETB</small></span></div>
            <div><p className="tiny">Client released</p><span className="amount">{money(b.released)} <small>ETB</small></span></div>
          </div>
        </div>
        <table className="table">
          <thead><tr><th>MILESTONE</th><th>APPROVED VALUE</th><th>CLIENT RELEASED</th><th>STATUS</th></tr></thead>
          <tbody>
            {b.rows.map((r) => (
              <tr key={r.id}>
                <td>{r.milestone}</td>
                <td className="amount">{money(r.approved)} <small>ETB</small></td>
                <td className="amount">{money(r.released)} <small>ETB</small></td>
                <td><StatusBadge status={r.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
