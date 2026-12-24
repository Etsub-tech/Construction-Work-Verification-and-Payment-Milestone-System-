import { Routes, Route, Navigate } from "react-router-dom";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import ChangePassword from "./pages/ChangePassword";
import HeadAccounts from "./pages/HeadAccounts";
import HeadActivity from "./pages/HeadActivity";
import HeadDashboard from "./pages/HeadDashboard";
import SupervisorDashboard from "./pages/SupervisorDashboard";
import ConsultantQueue from "./pages/ConsultantQueue";
import ClientProgress from "./pages/ClientProgress";
import Attendance from "./pages/Attendance";
import PayWorkers from "./pages/PayWorkers";
import PaymentHistory from "./pages/PaymentHistory";
import SitePhotos from "./pages/SitePhotos";
import AttendanceHistory from "./pages/AttendanceHistory";
import ConsultantBalances from "./pages/ConsultantBalances";
import ReportsPage from "./pages/ReportsPage";
import ReleaseStatus from "./pages/ReleaseStatus";
import HeadProjects from "./pages/HeadProjects";
import HeadAssign from "./pages/HeadAssign";
import HeadMilestones from "./pages/HeadMilestones";
import HeadVerifications from "./pages/HeadVerifications";
import ClientPayments from "./pages/ClientPayments";
import ComingSoon from "./pages/ComingSoon";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" />} />
      <Route path="/login" element={<Login />} />
      <Route path="/change-password" element={<ChangePassword />} />

      <Route path="/head" element={<Layout role="head" />}>
        <Route path="releases" element={<ReleaseStatus />} />
        <Route index element={<HeadDashboard />} />
        <Route path="attendance" element={<AttendanceHistory />} />
        <Route path="photos" element={<SitePhotos />} />
        <Route path="projects" element={<HeadProjects />} />
        <Route path="assign" element={<HeadAssign />} />
        <Route path="milestones" element={<HeadMilestones />} />
        <Route path="verifications" element={<HeadVerifications />} />
        <Route path="accounts" element={<HeadAccounts />} />
        <Route path="releases" element={<ReleaseStatus />} />
        <Route path="activity" element={<HeadActivity />} />
        <Route path="*" element={<ComingSoon />} />
      </Route>

      <Route path="/supervisor" element={<Layout role="supervisor" />}>  
        <Route index element={<SupervisorDashboard />} />
        <Route path="attendance" element={<Attendance />} />
        <Route path="attendance-history" element={<AttendanceHistory />} />
        <Route path="pay" element={<PayWorkers />} />
        <Route path="history" element={<PaymentHistory />} />
        <Route path="photos" element={<SitePhotos canUpload />} />
        <Route path="releases" element={<ReleaseStatus />} />
        <Route path="*" element={<ComingSoon />} />
      </Route>

      <Route path="/consultant" element={<Layout role="consultant" />}>
        <Route index element={<ConsultantQueue />} />
        <Route path="photos" element={<SitePhotos />} />
        <Route path="balances" element={<ConsultantBalances />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="*" element={<ComingSoon />} />
      </Route>

      <Route path="/client" element={<Layout role="client" />}>
        <Route index element={<ClientProgress />} />
        <Route path="photos" element={<SitePhotos />} />
        <Route path="payments" element={<ClientPayments />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="*" element={<ComingSoon />} />
      </Route>
    </Routes>
  );
}
