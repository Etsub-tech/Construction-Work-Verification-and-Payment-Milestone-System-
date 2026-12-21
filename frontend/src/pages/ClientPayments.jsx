import { useEffect, useState } from "react";
import { getClientMilestones, recordPayment } from "../services/api";
import { PageHeader, StatusBadge, money } from "../components/Ui";

const releaseLabel = { not_released: "Not released", partly_released: "Partly released", fully_released: "Fully released" };
const today = () => new Date().toISOString().slice(0, 10);

// Client records a payment release for an approved milestone of their own project (CPR-01..05)
export default function ClientPayments() {
  const [milestones, setMilestones] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState({ milestoneId: "", amount: "", date: today(), reference: "" });
  const [message, setMessage] = useState(null);   // { type: "success" | "error", text }
  const [busy, setBusy] = useState(false);

  const load = () => getClientMilestones().then(setMilestones).catch((e) => setLoadError(e.message));
  useEffect(() => { load(); }, []);

  if (loadError) return <p className="error">{loadError}</p>;
  if (!milestones) return <p className="muted">Loading...</p>;

  const open = milestones.filter((m) => m.milestoneStatus === "approved" && m.releaseStatus !== "fully_released");
  const selected = milestones.find((m) => String(m.milestoneId) === String(form.milestoneId));

  function pick(e) {
    const m = milestones.find((x) => String(x.milestoneId) === e.target.value);
    setForm({ ...form, milestoneId: e.target.value, amount: m ? String(m.remainingAmount) : "" });
    setMessage(null);
  }
  const update = (e) => { setForm({ ...form, [e.target.name]: e.target.value }); setMessage(null); };

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true); setMessage(null);
    try {
      await recordPayment({ ...form, milestoneId: Number(form.milestoneId) });
      setMessage({ type: "success", text: "Payment release recorded." });
      setForm({ milestoneId: "", amount: "", date: today(), reference: "" });
      await load();
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader eyebrow="CLIENT PAYMENTS" title="Release payment" />
      <div className="grid-main wide-left">
        <section className="card">
          <h2>Milestones</h2>
          <p className="muted small">Payments can only be recorded for approved milestones.</p>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>MILESTONE</th><th>REVIEW</th><th className="right">AGREED</th><th className="right">RELEASED</th><th>STATUS</th></tr></thead>
              <tbody>
                {milestones.length === 0 && <tr><td colSpan="5" className="muted center">No milestones in your project yet.</td></tr>}
                {milestones.map((m) => (
                  <tr key={m.milestoneId}>
                    <td><b>{m.name}</b></td>
                    <td className="muted">{m.milestoneStatus.replace(/_/g, " ")}</td>
                    <td className="right">{money(m.agreedAmount)}</td>
                    <td className="right">{money(m.releasedAmount)}</td>
                    <td><StatusBadge status={releaseLabel[m.releaseStatus]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <form className="card field pay-card" onSubmit={handleSubmit}>
          <h2>Record a release</h2>
          <label className="label-gap">Approved milestone</label>
          <select name="milestoneId" value={form.milestoneId} onChange={pick} required>
            <option value="">{open.length ? "Choose a milestone" : "No approved milestone to pay"}</option>
            {open.map((m) => <option key={m.milestoneId} value={m.milestoneId}>{m.name}</option>)}
          </select>
          {selected && (
            <div className="amount-box label-gap">
              <span className="muted small">Remaining to release</span>
              <span className="amount big">{money(selected.remainingAmount)} <small>ETB</small></span>
            </div>
          )}
          <label className="label-gap">Amount (ETB)</label>
          <input type="number" name="amount" min="0.01" step="0.01" value={form.amount} onChange={update} required />
          <label className="label-gap">Payment date</label>
          <input type="date" name="date" max={today()} value={form.date} onChange={update} required />
          <label className="label-gap">Reference</label>
          <input name="reference" maxLength={120} placeholder="Bank transfer reference" value={form.reference} onChange={update} required />
          <p className="tiny note">This system records your payment confirmation only. It does not move or hold money. A recorded release cannot be changed or deleted.</p>
          {message && <p className={message.type === "success" ? "success" : "error"} role="status">{message.text}</p>}
          <button className="btn btn-primary btn-full" type="submit" disabled={busy || !form.milestoneId}>{busy ? "Recording..." : "Record released payment"}</button>
        </form>
      </div>
    </>
  );
}
