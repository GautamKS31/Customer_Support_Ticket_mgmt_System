import { LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ROLE_LABELS } from '../../utils/constants';

const Navbar = ({ title = 'Support Workspace' }) => {
  const { user, logout } = useAuth();

  return (
    <header className="topbar">
      <div className="topbar-title">{title}</div>
      <div className="topbar-actions">
        <span className="role-pill">
          {ROLE_LABELS[user?.role] || user?.role}
        </span>
        <span style={{ fontSize: '0.88rem', color: '#475569', fontWeight: 500 }}>
          @{user?.username}
        </span>
        <button type="button" className="btn-secondary" onClick={logout}>
          <LogOut size={15} />
          Sign Out
        </button>
      </div>
    </header>
  );
};

export default Navbar;
