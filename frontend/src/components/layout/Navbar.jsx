import { LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ROLE_LABELS } from '../../utils/constants';

const formatCountdown = (seconds) => {
  if (seconds === null || seconds === undefined) return 'Active';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
};

const Navbar = ({ title = 'Support Workspace' }) => {
  const {
    user,
    remainingSeconds,
    refreshingToken,
    refreshSession,
    logout,
  } = useAuth();
  const { showToast } = useToast();

  const handleManualRefresh = async () => {
    const res = await refreshSession();
    if (res) {
      showToast('JWT access & refresh tokens rotated successfully!', 'success');
    } else {
      showToast('Could not refresh session. Please sign in again.', 'error');
    }
  };

  return (
    <header className="topbar">
      <div className="topbar-title">{title}</div>
      <div className="topbar-actions">
        <div
          className="jwt-session-pill"
          title="Short-lived JWT Access Token countdown (auto-refreshes before expiry)"
        >
          <ShieldCheck size={13} color="#059669" />
          <span>JWT: {formatCountdown(remainingSeconds)}</span>
          <button
            type="button"
            className="jwt-refresh-btn"
            onClick={handleManualRefresh}
            disabled={refreshingToken}
            title="Rotate JWT Access & Refresh Tokens now"
            aria-label="Refresh JWT token"
          >
            <RefreshCw
              size={12}
              className={refreshingToken ? 'spin-icon' : ''}
            />
          </button>
        </div>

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
