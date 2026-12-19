import { FileText } from "lucide-react";
import { PageHeader } from "../components/Ui";

// No reports yet, so this page shows the empty state from the design
export default function ReportsPage() {
  return (
    <>
      <PageHeader eyebrow="ABRO CONSTRUCTION" title="Reports" />
      <section className="card empty-card">
        <div className="empty-icon"><FileText size={22} /></div>
        <h2>Your reports will appear here</h2>
        <p className="muted">There are no new items right now. New records will sync automatically when you’re online.</p>
        <button className="btn btn-outline" onClick={() => window.location.reload()}>Refresh</button>
      </section>
    </>
  );
}
