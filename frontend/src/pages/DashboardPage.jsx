import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Flame,
  Copy,
  Sparkles,
  BookOpen,
  ArrowRight,
  RefreshCw,
  ShieldAlert,
  BarChart3,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getDashboardStatsApi, runBulkAiTriageApi } from '../api/aiApi';
import { PriorityBadge, StatusBadge } from '../components/common/Badge';
import { ROLE_LABELS } from '../utils/constants';

const DashboardPage = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bulkTriaging, setBulkTriaging] = useState(false);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getDashboardStatsApi();
      setStats(res.data);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const handleBulkTriage = async () => {
    setBulkTriaging(true);
    try {
      const res = await runBulkAiTriageApi();
      showToast(res.message, 'success');
      fetchStats();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBulkTriaging(false);
    }
  };

  const kpis = stats?.kpis || {
    totalTickets: 0,
    openActive: 0,
    urgentOpen: 0,
    slaBreached: 0,
    slaAtRisk: 0,
    duplicatesDetected: 0,
    duplicatesMerged: 0,
    autoEscalatedCount: 0,
    aiTriagedCount: 0,
    pendingAiApprovals: 0,
    resolvedClosed: 0,
    knowledgeArticles: 0,
    duplicateRatePct: 0,
  };

  const urgentQueue = stats?.urgentQueue || [];
  const duplicateTickets = stats?.duplicateTickets || [];
  const categoryBreakdown = stats?.categoryBreakdown || [];

  return (
    <div>
      {/* Executive Header Banner */}
      <div className="welcome-banner">
        <div>
          <h1>
            Welcome, {user?.fullName || user?.username} (
            {ROLE_LABELS[user?.role] || user?.role})
          </h1>
          <p>
            
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-banner-ai"
            onClick={handleBulkTriage}
            disabled={bulkTriaging}
          >
            <Sparkles size={16} />
            {bulkTriaging ? 'Triaging Queue...' : 'AI Triage All Open Tickets'}
          </button>
          <button
            type="button"
            className="btn-banner-cta"
            onClick={() => navigate('/tickets')}
          >
            Open Ticket Queue
            <ArrowRight size={16} />
          </button>
        </div>
      </div>

      {/* Major Incident Spike Banner (if cross-customer outage detected or active) */}
      {(kpis.detectedIncidentClusters > 0 || kpis.activeIncidents > 0) && (
        <div className="incident-alert-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Flame size={18} color="#dc2626" />
            <span>
              <strong>Major Incident Alert:</strong>{' '}
              {kpis.detectedIncidentClusters > 0
                ? `${kpis.detectedIncidentClusters} cross-customer outage spike(s) detected`
                : ''}
              {kpis.detectedIncidentClusters > 0 && kpis.activeIncidents > 0
                ? ' & '
                : ''}
              {kpis.activeIncidents > 0
                ? `${kpis.activeIncidents} active master incident(s) in progress`
                : ''}
              . Link &amp; bulk-resolve affected customers in 1 click.
            </span>
          </div>
          <Link to="/incidents" className="btn-merge-duplicate">
            Open Major Incidents →
          </Link>
        </div>
      )}

      {/* Live Operations KPIs */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Total / Active Tickets</div>
          <div className="kpi-value">
            {kpis.totalTickets}{' '}
            <span style={{ fontSize: '0.95rem', color: '#64748b' }}>
              ({kpis.openActive} active)
            </span>
          </div>
          <div className="kpi-sub">{kpis.resolvedClosed} resolved or closed</div>
        </div>

        <div className="kpi-card kpi-card-urgent">
          <div className="kpi-label">Urgent (P1) &amp; SLA At-Risk</div>
          <div className="kpi-value">
            {kpis.urgentOpen}{' '}
            <span style={{ fontSize: '0.9rem', color: '#dc2626' }}>
              ({kpis.slaBreached + kpis.slaAtRisk} SLA alert)
            </span>
          </div>
          <div className="kpi-sub">
            {kpis.autoEscalatedCount} auto-escalated by SLA engine
          </div>
        </div>

        <div className="kpi-card" style={{ borderLeft: '4px solid #d97706' }}>
          <div className="kpi-label">Duplicates Caught (Jira Engine)</div>
          <div className="kpi-value">
            {kpis.duplicatesDetected}{' '}
            <span style={{ fontSize: '0.95rem', color: '#b45309' }}>
              ({kpis.duplicateRatePct}%)
            </span>
          </div>
          <div className="kpi-sub">{kpis.duplicatesMerged} merged &amp; closed</div>
        </div>

        <div className="kpi-card" style={{ borderLeft: '4px solid #4f46e5' }}>
          <div className="kpi-label">Pending AI Approvals</div>
          <div className="kpi-value">{kpis.pendingAiApprovals}</div>
          <div className="kpi-sub">
            {kpis.aiTriagedCount} triaged &bull; {kpis.knowledgeArticles} KB
            articles
          </div>
        </div>
      </div>

      {/* Two-Column Manager Radar */}
      <div className="dashboard-two-col">
        {/* Urgent & SLA Escalation Radar */}
        <div className="surface-card">
          <div className="card-head-row">
            <h3 className="detail-section-title" style={{ marginBottom: 0 }}>
              <ShieldAlert size={16} color="#dc2626" />
              Urgent &amp; SLA Escalation Radar
            </h3>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '5px 10px', fontSize: '0.78rem' }}
              onClick={fetchStats}
              disabled={loading}
            >
              <RefreshCw size={12} className={loading ? 'spin-icon' : ''} />
              Refresh
            </button>
          </div>

          {urgentQueue.length === 0 ? (
            <p style={{ color: '#64748b', fontSize: '0.88rem', marginTop: '12px' }}>
              No urgent or SLA-breached tickets right now. Great job!
            </p>
          ) : (
            <div className="radar-list">
              {urgentQueue.map((t) => (
                <Link
                  key={t._id}
                  to={`/tickets/${t._id}`}
                  className="radar-item"
                >
                  <div>
                    <div className="ticket-list-top" style={{ gap: '8px' }}>
                      <span className="ticket-num">{t.ticketNumber}</span>
                      <PriorityBadge
                        priority={t.priority}
                        priorityLevel={t.priorityLevel}
                      />
                      <StatusBadge status={t.status} />
                    </div>
                    <div className="radar-subject">{t.subject}</div>
                    <div className="radar-sub">
                      {t.customerName} &bull; {t.category}
                    </div>
                  </div>
                  <span
                    className={`sla-pill ${
                      t.slaStatus === 'breached'
                        ? 'sla-breached'
                        : t.slaStatus === 'at_risk'
                          ? 'sla-risk'
                          : 'sla-healthy'
                    }`}
                  >
                    <Flame size={11} />
                    {t.slaStatus === 'breached'
                      ? 'Breached'
                      : t.slaStatus === 'at_risk'
                        ? `${t.slaRemainingMinutes}m left`
                        : 'Priority 1'}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Duplicate Watchlist & Category Insights */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div className="surface-card">
            <div className="card-head-row">
              <h3 className="detail-section-title" style={{ marginBottom: 0 }}>
                <Copy size={16} color="#d97706" />
                Detected Duplicate Tickets
              </h3>
              <Link
                to="/tickets?view=duplicates"
                style={{
                  fontSize: '0.8rem',
                  color: '#4f46e5',
                  fontWeight: 600,
                }}
              >
                View all →
              </Link>
            </div>

            {duplicateTickets.length === 0 ? (
              <p
                style={{
                  color: '#64748b',
                  fontSize: '0.86rem',
                  marginTop: '12px',
                }}
              >
                No duplicate tickets flagged yet.
              </p>
            ) : (
              <div className="radar-list">
                {duplicateTickets.map((t) => (
                  <Link
                    key={t._id}
                    to={`/tickets/${t._id}`}
                    className="radar-item"
                  >
                    <div>
                      <span className="ticket-num">{t.ticketNumber}</span>{' '}
                      <strong style={{ fontSize: '0.86rem' }}>
                        {t.subject}
                      </strong>
                      <div className="radar-sub">
                        {t.resolution === 'duplicate'
                          ? `Merged into ${t.duplicateOf?.ticketNumber || 'Primary'}`
                          : `${t.duplicateScore}% match with ${
                              t.duplicateOf?.ticketNumber || 'earlier ticket'
                            }`}
                      </div>
                    </div>
                    <StatusBadge status={t.status} />
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="surface-card">
            <div className="card-head-row">
              <h3 className="detail-section-title" style={{ marginBottom: 0 }}>
                <BarChart3 size={16} color="#4f46e5" />
                Top Issue Categories
              </h3>
              <Link
                to="/knowledge-base"
                style={{
                  fontSize: '0.8rem',
                  color: '#4f46e5',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <BookOpen size={13} /> Manage KB
              </Link>
            </div>

            {categoryBreakdown.length === 0 ? (
              <p
                style={{
                  color: '#64748b',
                  fontSize: '0.86rem',
                  marginTop: '12px',
                }}
              >
                Category analytics appear once tickets are submitted.
              </p>
            ) : (
              <div className="category-bars">
                {categoryBreakdown.map((item) => {
                  const pct = kpis.totalTickets
                    ? Math.round((item.count / kpis.totalTickets) * 100)
                    : 0;
                  return (
                    <div key={item.category} className="cat-bar-row">
                      <div className="cat-bar-meta">
                        <span>{item.category}</span>
                        <strong>
                          {item.count} ({pct}%)
                        </strong>
                      </div>
                      <div className="cat-bar-track">
                        <div
                          className="cat-bar-fill"
                          style={{ width: `${Math.max(8, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
