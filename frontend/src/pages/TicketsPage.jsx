import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  RefreshCw,
  AlertTriangle,
  Copy,
  Sparkles,
  Clock,
  Flame,
  CheckCircle2,
  ArrowRight,
  GitMerge,
} from 'lucide-react';
import { getTicketsApi, mergeSpamDuplicatesApi } from '../api/ticketApi';
import { runBulkAiTriageApi } from '../api/aiApi';
import { useToast } from '../context/ToastContext';
import {
  ChannelBadge,
  PriorityBadge,
  StatusBadge,
} from '../components/common/Badge';
import EmptyState from '../components/common/EmptyState';
import { formatRelativeTime } from '../utils/formatters';
import { TICKET_PRIORITIES, TICKET_STATUS_LABELS } from '../utils/constants';

const TicketsPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();

  const [tickets, setTickets] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    open: 0,
    inProgress: 0,
    pendingApproval: 0,
    urgent: 0,
    slaAtRisk: 0,
    resolved: 0,
    duplicates: 0,
  });
  const [loading, setLoading] = useState(true);
  const [bulkTriaging, setBulkTriaging] = useState(false);
  const [mergingSpam, setMergingSpam] = useState(false);

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [priorityFilter, setPriorityFilter] = useState(
    searchParams.get('priority') || 'all'
  );
  const [statusFilter, setStatusFilter] = useState(
    searchParams.get('status') || 'all'
  );
  const [quickView, setQuickView] = useState(
    searchParams.get('view') || 'all'
  ); // all | sla_risk | duplicates | pending_approval
  const [sortBy, setSortBy] = useState('priority');

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        search: search.trim() || undefined,
        priority: priorityFilter !== 'all' ? priorityFilter : undefined,
        status:
          quickView === 'pending_approval'
            ? 'pending_approval'
            : statusFilter !== 'all'
              ? statusFilter
              : undefined,
        duplicates: quickView === 'duplicates' ? 'true' : undefined,
        sla: quickView === 'sla_risk' ? 'at_risk' : undefined,
        sort: sortBy,
      };
      const res = await getTicketsApi(params);
      setTickets(res.data?.tickets || []);
      if (res.data?.summary) {
        setSummary(res.data.summary);
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [search, priorityFilter, statusFilter, quickView, sortBy, showToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchTickets();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchTickets]);

  const handleBulkAiTriage = async () => {
    setBulkTriaging(true);
    try {
      const res = await runBulkAiTriageApi();
      showToast(res.message, 'success');
      fetchTickets();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBulkTriaging(false);
    }
  };

  const handleMergeSpamDuplicates = async () => {
    setMergingSpam(true);
    try {
      const res = await mergeSpamDuplicatesApi();
      showToast(res.message, res.data?.totalMerged > 0 ? 'success' : 'info');
      fetchTickets();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setMergingSpam(false);
    }
  };

  const applyQuickView = (view) => {
    setQuickView(view);
    if (view === 'all') {
      setSearchParams({});
    } else {
      setSearchParams({ view });
    }
  };

  const formatSlaPill = (ticket) => {
    if (ticket.slaStatus === 'resolved') {
      return <span className="sla-pill sla-resolved">Completed</span>;
    }
    if (ticket.slaStatus === 'breached') {
      return (
        <span className="sla-pill sla-breached">
          Breached ({Math.abs(ticket.slaRemainingMinutes)}m ago)
        </span>
      );
    }
    if (ticket.slaStatus === 'at_risk') {
      return (
        <span className="sla-pill sla-risk">
          At Risk ({ticket.slaRemainingMinutes}m left)
        </span>
      );
    }
    const hrs = Math.max(1, Math.round((ticket.slaRemainingMinutes || 60) / 60));
    return <span className="sla-pill sla-healthy">{hrs}h SLA left</span>;
  };

  return (
    <div>
      {/* Top Action Header */}
      <div className="welcome-banner">
        <div>
          <h1>Support Agent Ticket Queue</h1>
          <p>
            
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-banner-cta"
            onClick={handleMergeSpamDuplicates}
            disabled={mergingSpam}
            title="Merge duplicate tickets that share the exact same customer name, email, and message into one ticket"
          >
            <GitMerge size={16} />
            {mergingSpam ? 'Merging Duplicates...' : 'Merge Spam Duplicates'}
          </button>
          <button
            type="button"
            className="btn-banner-ai"
            onClick={handleBulkAiTriage}
            disabled={bulkTriaging}
          >
            <Sparkles size={16} />
            {bulkTriaging ? 'Running AI Triage...' : 'AI Triage Open Queue'}
          </button>
        </div>
      </div>

      {/* Quick Queue Tabs */}
      <div className="queue-tabs">
        <button
          type="button"
          className={`queue-tab ${quickView === 'all' ? 'active' : ''}`}
          onClick={() => applyQuickView('all')}
        >
          All Tickets <span>{summary.total}</span>
        </button>
        <button
          type="button"
          className={`queue-tab queue-tab-danger ${
            quickView === 'sla_risk' ? 'active' : ''
          }`}
          onClick={() => applyQuickView('sla_risk')}
        >
          <Flame size={14} />
          SLA Breached / At-Risk <span>{summary.slaAtRisk}</span>
        </button>
        <button
          type="button"
          className={`queue-tab queue-tab-warn ${
            quickView === 'duplicates' ? 'active' : ''
          }`}
          onClick={() => applyQuickView('duplicates')}
        >
          <Copy size={14} />
          Duplicate Flags <span>{summary.duplicates}</span>
        </button>
        <button
          type="button"
          className={`queue-tab queue-tab-ai ${
            quickView === 'pending_approval' ? 'active' : ''
          }`}
          onClick={() => applyQuickView('pending_approval')}
        >
          <Sparkles size={14} />
          Pending AI Approvals <span>{summary.pendingApproval}</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="filter-bar">
        <div className="filter-search">
          <Search size={16} className="filter-search-icon" />
          <input
            type="text"
            placeholder="Search by ID, priority (1-4 / P1-P4), customer, category, or keyword..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="filter-select"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
        >
          <option value="all">All Priorities (1–4)</option>
          {TICKET_PRIORITIES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.level} - {p.label}
            </option>
          ))}
        </select>

        <select
          className="filter-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          disabled={quickView === 'pending_approval'}
        >
          <option value="all">All Statuses</option>
          {Object.entries(TICKET_STATUS_LABELS).map(([val, label]) => (
            <option key={val} value={val}>
              {label}
            </option>
          ))}
        </select>

        <select
          className="filter-select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
        >
          <option value="priority">Sort: Priority &amp; SLA Queue (1 → 4)</option>
          <option value="newest">Sort: Newest First</option>
        </select>

        <button
          type="button"
          className="btn-secondary"
          onClick={fetchTickets}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'spin-icon' : ''} />
          Refresh
        </button>
      </div>

      {/* Ticket Inbox Table */}
      <div className="surface-card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div className="panel-loading">Loading support queue...</div>
        ) : tickets.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No tickets in this queue"
            description="Try switching queue tabs or clearing your search filters."
          />
        ) : (
          <div className="table-scroll">
            <table className="ticket-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Customer</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>SLA Monitor</th>
                  <th>AI / Duplicate Signals</th>
                  <th>Updated</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => (
                  <tr
                    key={t._id}
                    className={
                      t.slaStatus === 'breached'
                        ? 'row-sla-breached'
                        : t.priorityLevel === 1 && t.status !== 'closed'
                          ? 'row-urgent'
                          : ''
                    }
                    onClick={() => navigate(`/tickets/${t._id}`)}
                  >
                    <td>
                      <div className="table-ticket-id">{t.ticketNumber}</div>
                      <div className="table-ticket-subject">{t.subject}</div>
                      <div className="table-ticket-sub">
                        {t.category} &bull;{' '}
                        <ChannelBadge channel={t.channel} />
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                        {t.customerName}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                        {t.customerEmail}
                      </div>
                    </td>
                    <td>
                      <PriorityBadge
                        priority={t.priority}
                        priorityLevel={t.priorityLevel}
                      />
                      {t.autoEscalated && (
                        <div className="micro-tag micro-tag-escalated">
                          Auto-Escalated
                        </div>
                      )}
                    </td>
                    <td>
                      <StatusBadge status={t.status} />
                    </td>
                    <td>{formatSlaPill(t)}</td>
                    <td>
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '4px',
                        }}
                      >
                        {t.isPossibleDuplicate && (
                          <span className="badge badge-duplicate">
                            <AlertTriangle size={11} />
                            {t.resolution === 'duplicate'
                              ? `Merged → ${t.duplicateOf?.ticketNumber || 'Primary'}`
                              : `${t.duplicateScore || ''}% Dup of ${
                                  t.duplicateOf?.ticketNumber || 'Prior'
                                }`}
                          </span>
                        )}
                        {t.aiTriage?.ranAt ? (
                          <span className="badge badge-ai-done">
                            <Sparkles size={11} />
                            AI Triaged
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                            Not yet triaged
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span
                        style={{
                          fontSize: '0.8rem',
                          color: '#64748b',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Clock size={12} />
                        {formatRelativeTime(t.createdAt)}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/tickets/${t._id}`);
                        }}
                      >
                        Open <ArrowRight size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default TicketsPage;
