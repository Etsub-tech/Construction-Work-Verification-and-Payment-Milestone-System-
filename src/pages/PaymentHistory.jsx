import { useEffect, useState } from "react";
import { getPaymentHistory } from "../services/api";
import { PageHeader, StatusBadge, money } from "../components/Ui";

export default function PaymentHistory() {
  const [rows, setRows] = useState(null);
  const [worker, setWorker] = useState("All workers");
  const [from, setFrom] = useState("2025-05-01");
  const [to, setTo] = useState("2025-05-22");

  useEffect(() => { getPaymentHistory().then(setRows); }, []);
  if (!rows) return <p className="muted">Loading...</p>;

  const names = [...new Set(rows.map((r) => r.worker))];
  const shown = rows.filter((r) => (worker === "All workers" || r.worker === worker) && r.date >= from && r.date <= to);
  const formatDate = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <>
      <PageHeader eyebrow="WORKFORCE RECORDS" title="Payment history" />

      <section className="card">
        <div className="form-grid three field">
          <div><label>Worker</label>
            <select value={worker} onChange={(e) => setWorker(e.target.value)}>
              <option>All workers</option>
              {names.map((n) => <option key={n}>{n}</option>)}
            </select>
          </div>
          <div><label>From date</label><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label>To date</label><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
      </section>

      <section className="card">
        <table className="table">
          <thead><tr><th>WORKER</th><th>MILESTONE</th><th>DATE</th><th>METHOD</th><th>AMOUNT</th><th>STATUS</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td>{r.worker}</td><td>{r.milestone}</td><td>{formatDate(r.date)}</td><td>{r.method}</td>
                <td className="amount">{money(r.amount)} <small>ETB</small></td>
                <td><StatusBadge status={r.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="muted small center">No payments found for these filters.</p>}
      </section>
    </>
  );
}
