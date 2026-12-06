import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Navbar from './Navbar';

const PAGE_TITLES = {
  '/dashboard': 'Support Dashboard',
  '/tickets': 'Ticket Inbox',
  '/knowledge-base': 'Knowledge Base',
  '/portal': 'Customer Support Portal',
};

const AppLayout = () => {
  const location = useLocation();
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
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default AppLayout;
