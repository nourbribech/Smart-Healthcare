import { Routes, Route, NavLink, Navigate } from 'react-router';
import { useSession } from './session.jsx';
import Login from './pages/Login.jsx';
import PatientAppointments from './pages/PatientAppointments.jsx';
import PatientProfile from './pages/PatientProfile.jsx';
import DoctorDashboard from './pages/DoctorDashboard.jsx';
import DoctorBriefs from './pages/DoctorBriefs.jsx';
import InsuranceCheck from './pages/InsuranceCheck.jsx';
import AdminIncidents from './pages/AdminIncidents.jsx';

// Which pages each role sees (mirrors the gateway's access rules)
const NAV = {
  patient: [
    { to: '/appointments', label: 'My appointments', element: <PatientAppointments /> },
    { to: '/profile',      label: 'My profile',      element: <PatientProfile /> },
  ],
  doctor: [
    { to: '/dashboard', label: 'Dashboard',        element: <DoctorDashboard /> },
    { to: '/briefs',    label: 'Emergency briefs', element: <DoctorBriefs /> },
    { to: '/insurance', label: 'Insurance check',  element: <InsuranceCheck /> },
  ],
  admin: [
    { to: '/incidents', label: 'Live incidents',  element: <AdminIncidents /> },
    { to: '/dashboard', label: 'Dashboard',       element: <DoctorDashboard /> },
    { to: '/insurance', label: 'Insurance check', element: <InsuranceCheck /> },
  ],
};

export default function App() {
  const { session, signOut } = useSession();

  if (!session) return <Login />;   // not logged in: the only page is the login page

  const pages = NAV[session.role];
  return (
    <>
      <header>
        <strong>Smart Healthcare</strong>
        <nav>
          {pages.map(p => <NavLink key={p.to} to={p.to}>{p.label}</NavLink>)}
        </nav>
        <span className="who">
          {session.username} · {session.role}{session.patientId ? ` (${session.patientId})` : ''}
          <button className="link" onClick={signOut}>Log out</button>
        </span>
      </header>
      <main>
        <Routes>
          {pages.map(p => <Route key={p.to} path={p.to} element={p.element} />)}
          {/* any other URL: go to this role's first page */}
          <Route path="*" element={<Navigate to={pages[0].to} replace />} />
        </Routes>
      </main>
    </>
  );
}