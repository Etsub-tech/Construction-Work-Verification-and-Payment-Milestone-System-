import { StatusBadge } from "./Ui";

// One worker in a verification list (used on the head overview and verifications page)
export default function WorkerRow({ worker, onVerify }) {
  return (
    <div className="row">
      <span className="avatar grey">{worker.initials}</span>
      <div className="grow"><b>{worker.name}</b><p className="tiny">{worker.trade} · {worker.nationalId}</p></div>
      <StatusBadge status={worker.status} />
      {worker.status === "Pending" && (
        <>
          <button className="btn btn-outline" onClick={() => onVerify(worker.id, false)}>Reject</button>
          <button className="btn btn-primary" onClick={() => onVerify(worker.id, true)}>Verify</button>
        </>
      )}
    </div>
  );
}
