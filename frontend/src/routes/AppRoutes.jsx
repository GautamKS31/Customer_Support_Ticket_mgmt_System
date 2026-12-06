import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout';
import ProtectedRoute from '../components/layout/ProtectedRoute';
import LoginPage from '../pages/LoginPage';
import DashboardPage from '../pages/DashboardPage';
import TicketsPage from '../pages/TicketsPage';
import TicketDetailPage from '../pages/TicketDetailPage';
import IncidentsPage from '../pages/IncidentsPage';
import KnowledgeBasePage from '../pages/KnowledgeBasePage';
import CustomerPortalPage from '../pages/CustomerPortalPage';
import NotFoundPage from '../pages/NotFoundPage';
import { USER_ROLES } from '../utils/constants';

const AppRoutes = () => (
  <Routes>
    <Route path="/login" element={<LoginPage />} />

    <Route
      element={
        <ProtectedRoute>
          <AppLayout />
        </ProtectedRoute>
      }
    >
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute
            allowedRoles={[USER_ROLES.MANAGER, USER_ROLES.SUPPORT_AGENT]}
          >
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/tickets"
        element={
          <ProtectedRoute
            allowedRoles={[USER_ROLES.MANAGER, USER_ROLES.SUPPORT_AGENT]}
          >
            <TicketsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/tickets/:id"
        element={
          <ProtectedRoute
            allowedRoles={[USER_ROLES.MANAGER, USER_ROLES.SUPPORT_AGENT]}
          >
            <TicketDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/incidents"
        element={
          <ProtectedRoute
            allowedRoles={[USER_ROLES.MANAGER, USER_ROLES.SUPPORT_AGENT]}
          >
            <IncidentsPage />
          </ProtectedRoute>
        }
      />
      <Route path="/knowledge-base" element={<KnowledgeBasePage />} />
      <Route
        path="/portal"
        element={
          <ProtectedRoute allowedRoles={[USER_ROLES.CUSTOMER]}>
            <CustomerPortalPage />
          </ProtectedRoute>
        }
      />
    </Route>

    <Route path="/" element={<Navigate to="/login" replace />} />
    <Route path="*" element={<NotFoundPage />} />
  </Routes>
);

export default AppRoutes;
