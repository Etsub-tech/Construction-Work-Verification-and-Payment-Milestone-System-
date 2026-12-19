// Small pieces used on many pages

export function StatusBadge({ status }) {
  const type = status.toLowerCase().replace(" ", "-"); // "In progress" -> "in-progress"
  return <span className={`badge badge-${type}`}><i className="dot" />{status}</span>;
}

export function StatCard({ icon, color, label, value, note }) {
  return (
    <div className="card stat-card">
      <div className={`stat-icon ${color}`}>{icon}</div>
      <div>
        <p className="muted">{label}</p>
        <p><span className="stat-value">{value}</span> <span className="tiny">{note}</span></p>
      </div>
    </div>
  );
}

export function PageHeader({ eyebrow, title, action }) {
  return (
    <div className="page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
      </div>
      {action}
    </div>
  );
}

export const money = (n) => n.toLocaleString("en-US");
