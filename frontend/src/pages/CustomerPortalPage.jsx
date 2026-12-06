import { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Search,
  RefreshCw,
  AlertTriangle,
  Clock,
  MessageSquare,
  Send,
  Activity,
  Ticket as TicketIcon,
  Copy,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  addTicketMessageApi,
  getTicketByIdApi,
  getTicketsApi,
} from '../api/ticketApi';
import {
  ChannelBadge,
  PriorityBadge,
  StatusBadge,
} from '../components/common/Badge';
import EmptyState from '../components/common/EmptyState';
import CreateTicketModal from '../components/tickets/CreateTicketModal';
import { formatDateTime, formatRelativeTime } from '../utils/formatters';
import { TICKET_PRIORITIES, TICKET_STATUS_LABELS } from '../utils/constants';

const CustomerPortalPage = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tickets, setTickets] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    open: 0,
    inProgress: 0,
    urgent: 0,
    resolved: 0,
    duplicates: 0,
  });
  const [loadingList, setLoadingList] = useState(true);

  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('priority');

  const [selectedTicketId, setSelectedTicketId] = useState(null);
  const [ticketDetail, setTicketDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const fetchTickets = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await getTicketsApi({
        search: search.trim() || undefined,
        priority: priorityFilter !== 'all' ? priorityFilter : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        sort: sortBy,
      });
      const fetchedTickets = res.data?.tickets || [];
      setTickets(fetchedTickets);
      if (res.data?.summary) {
        setSummary(res.data.summary);
      }
      setSelectedTicketId((prev) => {
        if (prev && fetchedTickets.some((t) => t._id === prev)) return prev;
        return fetchedTickets[0]?._id || null;
      });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingList(false);
    }
  }, [search, priorityFilter, statusFilter, sortBy, showToast]);

  const fetchTicketDetail = useCallback(
    async (ticketId) => {
      if (!ticketId) {
        setTicketDetail(null);
        return;
      }
      setLoadingDetail(true);
      try {
        const res = await getTicketByIdApi(ticketId);
        setTicketDetail(res.data);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        setLoadingDetail(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchTickets();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchTickets]);

  useEffect(() => {
    fetchTicketDetail(selectedTicketId);
  }, [selectedTicketId, fetchTicketDetail]);

  const handleTicketCreated = (newTicket) => {
    fetchTickets();
    if (newTicket?._id) {
      setSelectedTicketId(newTicket._id);
    }
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || !selectedTicketId) return;

    setSendingReply(true);
    try {
      await addTicketMessageApi(selectedTicketId, { body: replyText.trim() });
      setReplyText('');
      showToast('Follow-up update sent!', 'success');
      await fetchTicketDetail(selectedTicketId);
      fetchTickets();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSendingReply(false);
    }
  };

  const activeTicket = ticketDetail?.ticket;
  const activeMessages = ticketDetail?.messages || [];
  const activeActivities = ticketDetail?.activities || [];

  const getCustomerProgressStep = (ticket, messages) => {
    if (!ticket) return 1;
    if (ticket.status === 'resolved' || ticket.status === 'closed') return 5;
    const hasStaffReply = messages.some((m) => m.senderRole !== 'customer');
    if (ticket.status === 'waiting_customer' || hasStaffReply) return 4;
    if (ticket.status === 'pending_approval' || ticket.status === 'in_progress') return 3;
    if (ticket.aiTriage?.ranAt) return 2;
    return 1;
  };

  const progressSteps = [
    { step: 1, label: 'Received' },
    { step: 2, label: 'AI Triaged' },
    { step: 3, label: 'Agent Reviewing' },
    { step: 4, label: 'Reply Sent' },
    { step: 5, label: 'Resolved' },
  ];

  const currentProgressStep = getCustomerProgressStep(
    activeTicket,
    activeMessages
  );

  return (
    <div className="portal-page">
      {/* Header Banner */}
      <div className="welcome-banner">
        <div>
          <h1>Customer Support Portal</h1>
          <p>
            Signed in as <strong>{user?.fullName || user?.username}</strong>.
            Raise a ticket using Priority <strong>1 (Urgent)</strong> to{' '}
            <strong>4 (Low)</strong> and track live updates.
          </p>
        </div>
        <button
          type="button"
          className="btn-banner-cta"
          onClick={() => setIsCreateModalOpen(true)}
        >
          <Plus size={18} />
          Raise New Ticket
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">My Total Tickets</div>
          <div className="kpi-value">{summary.total}</div>
          <div className="kpi-sub">All portal &amp; email requests</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Open / Active</div>
          <div className="kpi-value">{summary.open + summary.inProgress}</div>
          <div className="kpi-sub">Currently being tracked</div>
        </div>
        <div className="kpi-card kpi-card-urgent">
          <div className="kpi-label">Priority 1 · Urgent</div>
          <div className="kpi-value">{summary.urgent}</div>
          <div className="kpi-sub">1-hour SLA priority queue</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Resolved</div>
          <div className="kpi-value">{summary.resolved}</div>
          <div className="kpi-sub">Completed support tickets</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="filter-bar">
        <div className="filter-search">
          <Search size={16} className="filter-search-icon" />
          <input
            type="text"
            placeholder="Search by ticket ID (TKT-1001), priority (1-4 / P1-P4), category, or keyword..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="filter-select"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          aria-label="Filter by priority"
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
          aria-label="Filter by status"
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
          aria-label="Sort tickets"
        >
          <option value="priority">Sort: Priority Queue (1 → 4)</option>
          <option value="newest">Sort: Newest First</option>
        </select>

        <button
          type="button"
          className="btn-secondary"
          onClick={fetchTickets}
          disabled={loadingList}
        >
          <RefreshCw size={14} className={loadingList ? 'spin-icon' : ''} />
          Refresh
        </button>
      </div>

      {/* Master-Detail Ticket Workspace */}
      <div className="portal-split">
        {/* Left: Ticket List */}
        <div className="ticket-list-panel">
          <div className="panel-header-row">
            <span>My Tickets ({tickets.length})</span>
          </div>

          {loadingList ? (
            <div className="panel-loading">Loading your tickets...</div>
          ) : tickets.length === 0 ? (
            <EmptyState
              icon={TicketIcon}
              title="No matching support tickets"
              description="Try clearing your search/filters or raise a new support ticket."
              action={
                <button
                  type="button"
                  className="btn-primary"
                  style={{ width: 'auto', padding: '9px 16px' }}
                  onClick={() => setIsCreateModalOpen(true)}
                >
                  <Plus size={16} />
                  Raise New Ticket
                </button>
              }
            />
          ) : (
            <div className="ticket-list">
              {tickets.map((ticket) => {
                const isSelected = ticket._id === selectedTicketId;
                return (
                  <button
                    key={ticket._id}
                    type="button"
                    className={`ticket-list-item ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedTicketId(ticket._id)}
                  >
                    <div className="ticket-list-top">
                      <span className="ticket-num">{ticket.ticketNumber}</span>
                      <span className="ticket-time">
                        {formatRelativeTime(ticket.createdAt)}
                      </span>
                    </div>
                    <div className="ticket-list-subject">{ticket.subject}</div>
                    <div className="ticket-list-badges">
                      <PriorityBadge
                        priority={ticket.priority}
                        priorityLevel={ticket.priorityLevel}
                      />
                      <StatusBadge status={ticket.status} />
                      <ChannelBadge channel={ticket.channel} />
                      {ticket.isPossibleDuplicate && (
                        <span className="badge badge-duplicate">
                          <Copy size={11} />
                          Possible Duplicate
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Ticket Detail & Conversation */}
        <div className="ticket-detail-panel">
          {!selectedTicketId ? (
            <EmptyState
              icon={MessageSquare}
              title="Select a ticket to inspect"
              description="Click any ticket on the left to view live status, conversation updates, and activity history."
            />
          ) : loadingDetail || !activeTicket ? (
            <div className="panel-loading">Loading ticket details...</div>
          ) : (
            <div className="detail-content">
              {/* Ticket Header */}
              <div className="detail-header">
                <div className="detail-header-top">
                  <span className="ticket-num-lg">
                    {activeTicket.ticketNumber}
                  </span>
                  <PriorityBadge
                    priority={activeTicket.priority}
                    priorityLevel={activeTicket.priorityLevel}
                  />
                  <StatusBadge status={activeTicket.status} />
                  <ChannelBadge channel={activeTicket.channel} />
                </div>
                <h2>{activeTicket.subject}</h2>
                <div className="detail-meta-strip">
                  <span>
                    <strong>Category:</strong> {activeTicket.category}
                  </span>
                  <span>
                    <Clock
                      size={13}
                      style={{ verticalAlign: '-2px', marginRight: '4px' }}
                    />
                    <strong>Created:</strong>{' '}
                    {formatDateTime(activeTicket.createdAt)}
                  </span>
                  <span>
                    <strong>SLA Target:</strong>{' '}
                    {formatDateTime(activeTicket.slaDueAt)}
                  </span>
                </div>

                {/* Live Visual Status Progress Tracker */}
                <div className="customer-tracker" aria-label="Ticket status progress">
                  {progressSteps.map((s) => {
                    const done = s.step <= currentProgressStep;
                    const active = s.step === currentProgressStep;
                    return (
                      <div
                        key={s.step}
                        className={`tracker-step ${done ? 'done' : ''} ${
                          active ? 'current' : ''
                        }`}
                      >
                        <div className="tracker-circle">
                          {done ? <CheckCircle2 size={13} /> : s.step}
                        </div>
                        <span className="tracker-label">{s.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Duplicate Warning Banner */}
              {activeTicket.isPossibleDuplicate && (
                <div className="duplicate-alert">
                  <AlertTriangle size={18} className="duplicate-alert-icon" />
                  <div>
                    <strong>
                      Possible Duplicate Ticket Detected
                      {activeTicket.duplicateScore
                        ? ` (${activeTicket.duplicateScore}% Match)`
                        : ''}
                    </strong>
                    <p>{activeTicket.duplicateReason}</p>
                    {activeTicket.duplicateOf && (
                      <button
                        type="button"
                        className="duplicate-link-btn"
                        onClick={() =>
                          setSelectedTicketId(activeTicket.duplicateOf._id)
                        }
                      >
                        View previous ticket{' '}
                        {activeTicket.duplicateOf.ticketNumber}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Conversation Thread */}
              <div className="detail-section">
                <h3 className="detail-section-title">
                  <MessageSquare size={15} />
                  Conversation &amp; Updates ({activeMessages.length})
                </h3>
                <div className="conversation-list">
                  {activeMessages.map((msg) => {
                    const isCustomerMsg = msg.senderRole === 'customer';
                    return (
                      <div
                        key={msg._id}
                        className={`message-bubble ${
                          isCustomerMsg ? 'message-customer' : 'message-staff'
                        }`}
                      >
                        <div className="message-meta">
                          <span className="message-sender">
                            {msg.senderName}{' '}
                            <span className="message-role-tag">
                              {isCustomerMsg ? 'Customer' : 'Support Team'}
                            </span>
                          </span>
                          <span className="message-time">
                            {formatDateTime(msg.createdAt)}
                          </span>
                        </div>
                        <p className="message-body">{msg.body}</p>
                      </div>
                    );
                  })}
                </div>

                {/* Follow-up Reply Form */}
                <form className="reply-form" onSubmit={handleSendReply}>
                  <textarea
                    rows={3}
                    className="form-textarea"
                    placeholder="Add a follow-up update, error screenshot details, or ask for status..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                  />
                  <div className="reply-form-footer">
                    <span className="reply-hint">
                      Updates are logged directly on {activeTicket.ticketNumber}{' '}
                      so you don&apos;t need to open a duplicate ticket.
                    </span>
                    <button
                      type="submit"
                      className="btn-primary"
                      style={{ width: 'auto', padding: '8px 16px' }}
                      disabled={sendingReply || !replyText.trim()}
                    >
                      <Send size={14} />
                      {sendingReply ? 'Sending...' : 'Send Update'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Activity Timeline */}
              <div className="detail-section">
                <h3 className="detail-section-title">
                  <Activity size={15} />
                  Activity Timeline
                </h3>
                <ul className="activity-timeline">
                  {activeActivities.map((act) => (
                    <li key={act._id} className="activity-item">
                      <span className="activity-dot" />
                      <div className="activity-body">
                        <div className="activity-top">
                          <strong>{act.action.replace(/_/g, ' ')}</strong>
                          <span>{formatRelativeTime(act.createdAt)}</span>
                        </div>
                        <p>
                          {act.actorName}: {act.details}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Create Ticket Modal */}
      <CreateTicketModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onTicketCreated={handleTicketCreated}
        onSelectExistingTicket={(existingId) => {
          setSelectedTicketId(existingId);
          showToast(
            'Switched to your existing ticket — add your follow-up update below!',
            'info'
          );
        }}
      />
    </div>
  );
};

export default CustomerPortalPage;
