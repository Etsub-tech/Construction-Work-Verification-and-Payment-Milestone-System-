import { NavLink, Outlet, Navigate } from "react-router-dom";
import { LayoutGrid, Building2, Users, CheckCircle2, FileText, CalendarDays, Wallet, Clock, Upload, LineChart, Bell, UserCog, ScrollText } from "lucide-react";
import { useAuth } from "../context/AuthContext";

// Sidebar links for each role
const menus = {
  head: [
    { to: "/head", label: "Overview", icon: LayoutGrid, end: true },
    { to: "/head/projects", label: "Projects", icon: Building2 },
    { to: "/head/assign", label: "Assign", icon: Users },
    { to: "/head/milestones", label: "Milestones", icon: CheckCircle2 },
    { to: "/head/verifications", label: "Verifications", icon: FileText, badge: 12 },
    { to: "/head/attendance", label: "Attendance", icon: CalendarDays },
    { to: "/head/photos", label: "Site photos", icon: Upload },
    { to: "/head/releases", label: "Client releases", icon: Wallet },
    { to: "/head/accounts", label: "Accounts", icon: UserCog },
    { to: "/head/activity", label: "Activity log", icon: ScrollText },
  ],
  supervisor: [
    { to: "/supervisor", label: "Overview", icon: LayoutGrid, end: true },
    { to: "/supervisor/attendance", label: "Attendance", icon: CalendarDays },
    { to: "/supervisor/attendance-history", label: "Attendance history", icon: ScrollText },
    { to: "/supervisor/pay", label: "Pay workers", icon: Wallet },
    { to: "/supervisor/history", label: "History", icon: Clock },
    { to: "/supervisor/photos", label: "Site photos", icon: Upload },
    { to: "/supervisor/releases", label: "Client releases", icon: LineChart },
  ],
  consultant: [
    { to: "/consultant", label: "Review queue", icon: CheckCircle2, end: true },
    { to: "/consultant/photos", label: "Site photos", icon: Upload },
    { to: "/consultant/balances", label: "Balances", icon: Wallet },
    { to: "/consultant/reports", label: "Reports", icon: FileText },
  ],
  client: [
    { to: "/client", label: "Progress", icon: LineChart, end: true },
    { to: "/client/photos", label: "Site photos", icon: Upload },
    { to: "/client/payments", label: "Payments", icon: Wallet },
    { to: "/client/reports", label: "Reports", icon: FileText },
  ],
};

const roleNames = { head: "Head engineer", supervisor: "Supervisor", consultant: "Consultant", client: "Client" };

// Wraps every logged-in page: sidebar + top bar + the page itself (<Outlet />)
export default function Layout({ role }) {
  const { user, logout } = useAuth();
  if (!user) return <Navigate to="/login" />;
  if (user.mustChangePassword) return <Navigate to="/change-password" />;
  if (user.role !== role) return <Navigate to={`/${user.role}`} />;

  const initials = user.name.split(" ").map((w) => w[0]).join("");

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand"><span className="logo">A</span><div><b>ABRO</b><small>CONSTRUCTION</small></div></div>
        <nav>
          {menus[role].map(({ to, label, icon: Icon, end, badge }) => (
            <NavLink key={to} to={to} end={end} className="nav-link" title={label}>
              <Icon size={20} /> <span className="nav-label">{label}</span>
              {badge && <span className="nav-badge">{badge}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-user">
          <span className="avatar light">{initials}</span>
          <div><b>{user.name}</b><small>{roleNames[role]}</small></div>
          <button className="link-btn amber" onClick={logout} title="Logout">Logout</button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <span className="role-pill">{roleNames[role]}</span>
          <span className="bell"><Bell size={20} /><i className="notify" /></span>
          <span className="avatar">{initials}</span>
          <b>{user.name}</b>
          <button className="link-btn red" onClick={logout}>Logout</button>
        </header>
        <main className="content"><Outlet /></main>
      </div>
    </div>
  );
}
