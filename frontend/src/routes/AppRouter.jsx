import { Route, Routes } from 'react-router';
import AppLayout from '../layouts/AppLayout.jsx';
import AuthLayout from '../layouts/AuthLayout.jsx';
import LoginPage from '../pages/Auth/LoginPage.jsx';
import RegisterPage from '../pages/Auth/RegisterPage.jsx';
import DashboardPage from '../pages/Dashboard/DashboardPage.jsx';
import LandingPage from '../pages/Landing/LandingPage.jsx';
import NotFoundPage from '../pages/NotFound/NotFoundPage.jsx';
import PlannedPage from '../pages/Planned/PlannedPage.jsx';
import SettingsPage from '../pages/Settings/SettingsPage.jsx';
import SystemStatusPage from '../pages/Settings/SystemStatusPage.jsx';
import { allNavItems } from './navigation.js';
import { GuestRoute, ProtectedRoute } from './ProtectedRoute.jsx';

const implemented = { '/dashboard': DashboardPage, '/settings': SettingsPage, '/system': SystemStatusPage };

export default function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />

      <Route element={<GuestRoute />}>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          {allNavItems.map((item) => {
            const Page = implemented[item.path];
            return <Route key={item.path} path={item.path} element={Page ? <Page /> : <PlannedPage item={item} />} />;
          })}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
