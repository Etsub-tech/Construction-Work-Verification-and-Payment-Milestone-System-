import { useEffect, useState } from "react";
import { getPendingRelease, recordPayment } from "../services/api";
import { PageHeader, money } from "../components/Ui";

export default function ClientPayments() {
  const [release, setRelease] = useState(null);
  const [form, setForm] = useState({ amount: "", date: "2025-05-22", reference: "" });
  const [done, setDone] = useState(false);

  useEffect(() => { getPendingRelease().then((r) => { setRelease(r); setForm((f) => ({ ...f, amount: r.approved })); }); }, []);
  if (!release) return <p className="muted">Loading...</p>;

  const update = (e) => { setForm({ ...form, [e.target.name]: e.target.value }); setDone(false); };

  async function handleSubmit(e) {
    e.preventDefault();
    await recordPayment(form);
    setDone(true);
  }

  return (
    <>
      <PageHeader eyebrow={`APPROVED MILESTONE · ${release.milestone.toUpperCase()}`} title="Release payment" />
      <form className="card field pay-card" onSubmit={handleSubmit}>
        <div className="amount-box"><span className="muted small">Approved amount</span><span className="amount big">{money(release.approved)} <small>ETB</small></span></div>
        <label className="label-gap">Amount (ETB)</label>
        <input type="number" name="amount" value={form.amount} onChange={update} required />
        <label className="label-gap">Payment date</label>
        <input type="date" name="date" value={form.date} onChange={update} required />
        <label className="label-gap">Reference</label>
        <input name="reference" placeholder="Bank transfer reference" value={form.reference} onChange={update} required />
        <p className="tiny note">This system records your payment confirmation only. It does not move or hold money.</p>
        {done && <p className="success">Payment recorded.</p>}
        <button className="btn btn-primary btn-full" type="submit">Record released payment</button>
      </form>
    </>
  );
}
