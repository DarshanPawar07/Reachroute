import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './api.js';
import { AuthProvider, useAuth } from './auth.jsx';
import ConfirmHost from './components/ConfirmDialog.jsx';
import Layout from './components/Layout.jsx';
import { reportPublicPage } from './site/telemetry.js';
import { applyHead } from './site/headClient.js';
import { NotFound, PUBLIC_ROUTES, PublicLayout } from './site/routes.jsx';


const AuthCallback = lazy(() => import('./pages/AuthCallback.jsx'));
const Login = lazy(() => import('./pages/Login.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const WhatsAppHome = lazy(() => import('./pages/WhatsAppHome.jsx'));
const EmailHome = lazy(() => import('./pages/EmailHome.jsx'));
const SavedConnections = lazy(() => import('./pages/SavedConnections.jsx'));
const ComingSoon = lazy(() => import('./pages/ComingSoon.jsx'));
const Replies = lazy(() => import('./pages/Replies.jsx'));
const NewCampaign = lazy(() => import('./pages/NewCampaign.jsx'));
const CampaignDetail = lazy(() => import('./pages/CampaignDetail.jsx'));
const Lists = lazy(() => import('./pages/Lists.jsx'));
const ListDetail = lazy(() => import('./pages/ListDetail.jsx'));
const Usage = lazy(() => import('./pages/Usage.jsx'));
const Notifications = lazy(() => import('./pages/Notifications.jsx'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword.jsx'));
const ResetPassword = lazy(() => import('./pages/ResetPassword.jsx'));
const VerifyEmail = lazy(() => import('./pages/VerifyEmail.jsx'));
const Account = lazy(() => import('./pages/Account.jsx'));
const Billing = lazy(() => import('./pages/Billing.jsx'));
const Invoice = lazy(() => import('./pages/Invoice.jsx'));
const AdminBilling = lazy(() => import('./pages/admin/AdminBilling.jsx'));
const AdminAudit = lazy(() => import('./pages/admin/AdminAudit.jsx'));
const AdminOverview = lazy(() => import('./pages/admin/AdminOverview.jsx'));
const AdminPlans = lazy(() => import('./pages/admin/AdminPlans.jsx'));
const AdminUserDetail = lazy(() => import('./pages/admin/AdminUserDetail.jsx'));
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers.jsx'));
const AdminMessages = lazy(() => import('./pages/admin/AdminMessages.jsx'));

function RequireAuth({ children }) {
  const { session } = useAuth();
  const loc = useLocation();
  return session ? children : <Navigate to="/login" replace state={{ from: `${loc.pathname}${loc.search}` }} />;
}

/** Only administrators see the admin pages; everyone else goes back to the dashboard. */
function RequireAdmin({ children }) {
  const [role, setRole] = useState(null);
  useEffect(() => {
    api('/api/auth/me')
      .then((r) => setRole(r.user.role))
      .catch(() => setRole('user'));
  }, []);
  if (role === null) return <p className="text-sm text-stone-500">Loading...</p>;
  return role === 'admin' ? children : <Navigate to="/dashboard" replace />;
}

/** Keeps the tab title and search tags right as people move between pages. */
function RouteHead() {
  const { pathname, key } = useLocation();
  useEffect(reportPublicPage, [key]);
  useEffect(() => applyHead(pathname), [pathname]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <RouteHead />
      <ConfirmHost />
      <AuthProvider>
        <Suspense fallback={<p role="status" className="p-6">Loading…</p>}>
        <Routes>
          <Route element={<PublicLayout />}>
            {PUBLIC_ROUTES.map((r) => (
              <Route key={r.path} path={r.path} element={r.element} />
            ))}
          </Route>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Login initialMode="register" />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/invoice/:id" element={<RequireAuth><Invoice /></RequireAuth>} />
          <Route
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route path="dashboard" element={<Dashboard />} />

            <Route path="whatsapp" element={<WhatsAppHome />} />
            <Route path="whatsapp/replies" element={<Replies kind="whatsapp" />} />
            <Route path="whatsapp/new" element={<NewCampaign kind="whatsapp" />} />
            <Route path="whatsapp/campaigns/:id" element={<CampaignDetail kind="whatsapp" />} />

            <Route path="email" element={<EmailHome />} />
            <Route path="email/settings" element={<SavedConnections />} />
            <Route path="email/replies" element={<Replies kind="email" />} />
            <Route path="email/new" element={<Navigate to="/email" replace />} />
            <Route path="email/campaigns/:id" element={<CampaignDetail kind="email" />} />

            <Route path="instagram" element={<ComingSoon channel="instagram" />} />
            <Route path="facebook" element={<ComingSoon channel="facebook" />} />

            <Route path="lists" element={<Lists />} />
            <Route path="lists/:id" element={<ListDetail />} />
            <Route path="usage" element={<Usage />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="account" element={<Account />} />
            <Route path="billing" element={<Billing />} />

            <Route path="admin" element={<RequireAdmin><AdminOverview /></RequireAdmin>} />
            <Route path="admin/users" element={<RequireAdmin><AdminUsers /></RequireAdmin>} />
            <Route path="admin/users/:id" element={<RequireAdmin><AdminUserDetail /></RequireAdmin>} />
            <Route path="admin/plans" element={<RequireAdmin><AdminPlans /></RequireAdmin>} />
            <Route path="admin/billing" element={<RequireAdmin><AdminBilling /></RequireAdmin>} />
            <Route path="admin/messages" element={<RequireAdmin><AdminMessages /></RequireAdmin>} />
            <Route path="admin/audit" element={<RequireAdmin><AdminAudit /></RequireAdmin>} />
          </Route>
          <Route element={<PublicLayout />}>
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
