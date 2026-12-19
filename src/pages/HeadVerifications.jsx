import { useEffect, useState } from "react";
import { getWorkers, verifyWorker } from "../services/api";
import { PageHeader } from "../components/Ui";
import WorkerRow from "../components/WorkerRow";

export default function HeadVerifications() {
  const [workers, setWorkers] = useState(null);

  useEffect(() => { getWorkers().then(setWorkers); }, []);
  if (!workers) return <p className="muted">Loading...</p>;

  async function handleVerify(id, approved) {
    const result = await verifyWorker(id, approved);
    setWorkers(workers.map((w) => (w.id === id ? { ...w, status: result.status } : w)));
  }

  return (
    <>
      <PageHeader eyebrow="IDENTITY CHECKS" title="Worker verification queue" />
      <section className="card">
        <h2>{workers.length} profiles awaiting review</h2>
        <p className="muted small">Verify national ID details before approval</p>
        {workers.map((w) => <WorkerRow key={w.id} worker={w} onVerify={handleVerify} />)}
      </section>
    </>
  );
}
