import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { getPayRequests, markPaid } from "../services/api";
import { PageHeader, StatusBadge, money } from "../components/Ui";

export default function PayWorkers() {
  const [requests, setRequests] = useState(null);

  useEffect(() => { getPayRequests().then(setRequests); }, []);
  if (!requests) return <p className="muted">Loading...</p>;

  async function handleMarkPaid(id) {
    const result = await markPaid(id);
    setRequests(requests.map((r) => (r.id === id ? { ...r, paid: true, paidInfo: result.paidInfo } : r)));
  }

  return (
    <>
      <PageHeader eyebrow="APPROVED PAYMENT REQUESTS" title="Pay workers" />
      <div className="info-banner"><Wallet size={18} /> Record payments made outside Abro. This system does not transfer or hold money.</div>

      <section className="card">
        {requests.map((r) => (
          <div className="row" key={r.id}>
            <span className="avatar grey">{r.initials}</span>
            <div className="grow"><b className="small">{r.name}</b><p className="tiny">{r.milestone} · {r.days} days worked</p></div>
            <span className="amount">{money(r.amount)} <small>ETB</small></span>
            <StatusBadge status={r.paid ? "Paid" : "Unpaid"} />
            {r.paid
              ? <span className="paid-note">{r.paidInfo}</span>
              : <button className="btn btn-primary" onClick={() => handleMarkPaid(r.id)}>Mark as paid</button>}
          </div>
        ))}
      </section>
    </>
  );
}
