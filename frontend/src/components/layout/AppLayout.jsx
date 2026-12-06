import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Navbar from './Navbar';
import { useAuth } from '../../context/AuthContext';

const PAGE_TITLES = {
  '/dashboard': 'Support Dashboard',
  '/tickets': 'Ticket Inbox',
  '/incidents': 'Major Incidents',
  '/knowledge-base': 'Knowledge Base',
  '/portal': 'Customer Support Portal',
};

const AppLayout = () => {
  const location = useLocation();
  const {
    user,
    accessToken,
    refreshToken,
    accessTokenExpiresAt,
    refreshTokenExpiresAt,
    remainingSeconds,
    refreshSession,
  } = useAuth();

  const title =
    PAGE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/tickets/')
      ? 'Ticket Detail'
      : 'Support Workspace');

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="app-main">
        <Navbar title={title} />
        <main className="page-content">
          {/* Pass live JWT access & refresh token context to every child page */}
          <Outlet
            context={{
              user,
              accessToken,
              refreshToken,
              accessTokenExpiresAt,
              refreshTokenExpiresAt,
              remainingSeconds,
              refreshSession,
            }}
          />
        </main>
      </div>
    </div>
  );
};

export default AppLayout;
