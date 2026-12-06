import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../utils/constants';

const DashboardPage = () => {
  const { user, storageMode } = useAuth();

  return (
    <div>
      <div className="welcome-banner">
        <div>
          <h1>Welcome, {user?.fullName || user?.username}</h1>
          <p>
            Authentication is active. Your support workspace is ready for Step
            2: Ticket Management, History &amp; Knowledge Base.
          </p>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Open Tickets</div>
          <div className="kpi-value">0</div>
          <div className="kpi-sub">Coming in Step 2 (Tickets CRUD)</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Urgent Queue</div>
          <div className="kpi-value">0</div>
          <div className="kpi-sub">High-priority SLA monitor</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Duplicate Flags</div>
          <div className="kpi-value">0</div>
          <div className="kpi-sub">Linked via History &amp; AI Triage</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Pending AI Approvals</div>
          <div className="kpi-value">0</div>
          <div className="kpi-sub">Coming in Phase 2 (Agentic AI)</div>
        </div>
      </div>

      <div className="surface-card">
        <h3>Active Authenticated Session</h3>
        <div className="session-list">
          <div className="session-item">
            <div className="session-item-label">Full Name</div>
            <div className="session-item-val">{user?.fullName}</div>
          </div>
          <div className="session-item">
            <div className="session-item-label">Username</div>
            <div className="session-item-val">{user?.username}</div>
          </div>
          <div className="session-item">
            <div className="session-item-label">Email</div>
            <div className="session-item-val">{user?.email}</div>
          </div>
          <div className="session-item">
            <div className="session-item-label">Role</div>
            <div className="session-item-val">
              {ROLE_LABELS[user?.role] || user?.role}
            </div>
          </div>
          <div className="session-item">
            <div className="session-item-label">Auth Storage</div>
            <div className="session-item-val">
              {storageMode || 'JWT Verified'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
