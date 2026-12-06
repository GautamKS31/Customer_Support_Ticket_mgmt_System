import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Ticket,
  BookOpen,
  Headphones,
  LogOut,
  ShieldCheck,
  Flame,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ROLE_LABELS, USER_ROLES } from '../../utils/constants';

const Sidebar = () => {
  const { user, logout } = useAuth();

  const navItems = [
    {
      label: 'Dashboard',
      to: '/dashboard',
      icon: LayoutDashboard,
      roles: [USER_ROLES.MANAGER, USER_ROLES.SUPPORT_AGENT],
    },
    {
      label: 'Ticket Inbox',
      to: '/tickets',
      icon: Ticket,
      roles: [USER_ROLES.MANAGER, USER_ROLES.SUPPORT_AGENT],
    },
    {
      label: 'Major Incidents',
      to: '/incidents',
      icon: Flame,
      roles: [USER_ROLES.MANAGER, USER_ROLES.SUPPORT_AGENT],
    },
    {
      label: 'Knowledge Base',
      to: '/knowledge-base',
      icon: BookOpen,
      roles: [USER_ROLES.MANAGER, USER_ROLES.SUPPORT_AGENT, USER_ROLES.CUSTOMER],
    },
    {
      label: 'Customer Portal',
      to: '/portal',
      icon: Headphones,
      roles: [USER_ROLES.CUSTOMER],
    },
  ];

  const visibleItems = navItems.filter((item) =>
    item.roles.includes(user?.role)
  );

  const initials = (user?.fullName || user?.username || 'U')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <div className="sidebar-logo-badge">
          <ShieldCheck size={20} color="#ffffff" />
        </div>
        <span>SupportDesk AI</span>
      </div>

      <nav className="sidebar-nav">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `sidebar-link ${isActive ? 'active' : ''}`
              }
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-user">
          <div className="avatar-circle">{initials}</div>
          <div className="sidebar-user-meta">
            <div className="sidebar-user-name">
              {user?.fullName || user?.username}
            </div>
            <div className="sidebar-user-role">
              {ROLE_LABELS[user?.role] || user?.role}
            </div>
          </div>
        </div>

        <button
          type="button"
          className="sidebar-link"
          onClick={logout}
          style={{
            width: '100%',
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
          }}
        >
          <LogOut size={18} />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
