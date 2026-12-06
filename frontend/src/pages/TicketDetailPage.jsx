import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  Send,
  Lock,
  MessageSquare,
  Activity,
  History,
  UserCheck,
  Zap,
} from 'lucide-react';
import {
  addTicketMessageApi,
  dismissDuplicateApi,
  getTicketByIdApi,
  mergeDuplicateApi,
  splitTicketApi,
  updateTicketApi,
} from '../api/ticketApi';
import {
  approveAiDraftApi,
  rejectAiDraftApi,
  runAiTriageApi,
} from '../api/aiApi';
import { useToast } from '../context/ToastContext';
import {
  ChannelBadge,
  PriorityBadge,
  StatusBadge,
} from '../components/common/Badge';
import Loader from '../components/common/Loader';
import DuplicateAlertBanner from '../components/ai/DuplicateAlertBanner';
import AiDraftApprovalBox from '../components/ai/AiDraftApprovalBox';
import { formatDateTime, formatRelativeTime } from '../utils/formatters';
import { TICKET_PRIORITIES, TICKET_STATUS_LABELS } from '../utils/constants';

const TicketDetailPage = () => {
  const { id } = useParams();
  const { showToast } = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);

  const fetchDetail = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getTicketByIdApi(id);
      setData(res.data);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [id, showToast]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const handleUpdateField = async (patch) => {
    setBusyAction(true);
    try {
      await updateTicketApi(id, patch);
      showToast('Ticket updated', 'success');
      await fetchDetail();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRunAiTriage = async () => {
    setBusyAction(true);
    try {
      const res = await runAiTriageApi(id);
      showToast(res.message, 'success');
      await fetchDetail();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleApproveDraft = async (messageId, editedBody) => {
    setBusyAction(true);
    try {
      const res = await approveAiDraftApi(messageId, editedBody);
      showToast(res.message, 'success');
      await fetchDetail();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRejectDraft = async (messageId) => {
    setBusyAction(true);
    try {
      const res = await rejectAiDraftApi(messageId);
      showToast(res.message, 'info');
      await fetchDetail();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleMergeDuplicate = async () => {
    setBusyAction(true);
    try {
      const res = await mergeDuplicateApi(id, {
        targetTicketId: data?.ticket?.duplicateOf?._id,
      });
      showToast(res.message, 'success');
      await fetchDetail();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDismissDuplicate = async () => {
    setBusyAction(true);
    try {
      await dismissDuplicateApi(id);
      showToast('Duplicate flag dismissed', 'info');
      await fetchDetail();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSplitTicket = async () => {
    setBusyAction(true);
    try {
      const res = await splitTicketApi(id);
      showToast(res.message, 'success');
      await fetchDetail();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim()) return;

    setBusyAction(true);
    try {
      await addTicketMessageApi(id, {
        body: replyText.trim(),
        isInternalNote,
      });
      setReplyText('');
      showToast(
        isInternalNote ? 'Internal staff note added' : 'Reply sent to customer',
        'success'
      );
      await fetchDetail();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  if (loading && !data) {
    return <Loader label="Loading ticket workspace..." />;
  }

  if (!data?.ticket) {
    return (
      <div className="surface-card">
        <h3>Ticket not found</h3>
        <Link to="/tickets" className="btn-secondary" style={{ marginTop: '12px' }}>
          <ArrowLeft size={14} /> Back to Inbox
        </Link>
      </div>
    );
  }

  const {
    ticket,
    messages = [],
    activities = [],
    customerHistory = [],
    agentContext = null,
  } = data;
  const pendingDraft = messages.find(
    (m) => m.isAiDraft && m.approvalStatus === 'pending'
  );
  const visibleThread = messages.filter(
    (m) => !(m.isAiDraft && (m.approvalStatus === 'pending' || m.approvalStatus === 'rejected'))
  );

  return (
    <div>
      <div style={{ marginBottom: '16px' }}>
        <Link to="/tickets" className="btn-secondary">
          <ArrowLeft size={14} /> Back to Ticket Queue
        </Link>
      </div>

      <div className="ticket-detail-grid">
        {/* Left Main Workspace */}
        <div className="detail-main-col">
          {/* Header Card */}
          <div className="surface-card" style={{ marginBottom: '18px' }}>
            <div className="detail-header-top">
              <span className="ticket-num-lg">{ticket.ticketNumber}</span>
              <PriorityBadge
                priority={ticket.priority}
                priorityLevel={ticket.priorityLevel}
              />
              <StatusBadge status={ticket.status} />
              <ChannelBadge channel={ticket.channel} />
              {ticket.autoEscalated && (
                <span className="badge badge-priority-urgent">
                  <Zap size={11} /> Auto-Escalated
                </span>
              )}
            </div>

            <h2 style={{ fontSize: '1.3rem', marginBottom: '10px' }}>
              {ticket.subject}
            </h2>

            <div className="detail-meta-strip">
              <span>
                <strong>Customer:</strong> {ticket.customerName} (
                {ticket.customerEmail})
              </span>
              <span>
                <strong>Category:</strong> {ticket.category}
              </span>
              <span>
                <Clock
                  size={13}
                  style={{ verticalAlign: '-2px', marginRight: '4px' }}
                />
                <strong>SLA Due:</strong> {formatDateTime(ticket.slaDueAt)}
              </span>
            </div>

            {ticket.escalationReason && (
              <div className="escalation-note">{ticket.escalationReason}</div>
            )}

            {ticket.parentTicket && (
              <div className="parent-link-bar">
                Split sub-ticket of parent{' '}
                <Link
                  to={`/tickets/${ticket.parentTicket._id}`}
                  className="ticket-num"
                  style={{ textDecoration: 'underline' }}
                >
                  {ticket.parentTicket.ticketNumber}
                </Link>{' '}
                (&ldquo;{ticket.parentTicket.subject}&rdquo;)
              </div>
            )}
          </div>

          {/* Jira Stage 3 Duplicate Banner with Merge/Dismiss */}
          <DuplicateAlertBanner
            ticket={ticket}
            canManage
            merging={busyAction}
            onMerge={handleMergeDuplicate}
            onDismiss={handleDismissDuplicate}
          />

          {/* Agentic AI Support Assistant & Human-in-the-Loop Draft Approval */}
          <AiDraftApprovalBox
            ticket={ticket}
            agentContext={agentContext}
            pendingDraft={pendingDraft}
            busy={busyAction}
            onRunTriage={handleRunAiTriage}
            onApprove={handleApproveDraft}
            onReject={handleRejectDraft}
            onSplitTicket={handleSplitTicket}
          />

          {/* Conversation Thread & Reply Composer */}
          <div className="surface-card" style={{ marginBottom: '18px' }}>
            <h3 className="detail-section-title">
              <MessageSquare size={15} />
              Conversation Thread ({visibleThread.length})
            </h3>

            <div className="conversation-list">
              {visibleThread.map((msg) => {
                const isCustomer = msg.senderRole === 'customer';
                return (
                  <div
                    key={msg._id}
                    className={`message-bubble ${
                      msg.isInternalNote
                        ? 'message-internal'
                        : isCustomer
                          ? 'message-customer'
                          : 'message-staff'
                    }`}
                  >
                    <div className="message-meta">
                      <span className="message-sender">
                        {msg.senderName}
                        <span className="message-role-tag">
                          {msg.isInternalNote
                            ? 'Internal Note (Hidden from Customer)'
                            : isCustomer
                              ? 'Customer'
                              : 'Support Staff'}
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

            <form className="reply-form" onSubmit={handleSendReply}>
              <div className="reply-mode-toggle">
                <button
                  type="button"
                  className={`reply-mode-btn ${!isInternalNote ? 'active' : ''}`}
                  onClick={() => setIsInternalNote(false)}
                >
                  Public Customer Reply
                </button>
                <button
                  type="button"
                  className={`reply-mode-btn ${isInternalNote ? 'active-note' : ''}`}
                  onClick={() => setIsInternalNote(true)}
                >
                  <Lock size={12} /> Internal Staff Note
                </button>
              </div>
              <textarea
                rows={3}
                className="form-textarea"
                placeholder={
                  isInternalNote
                    ? 'Write a private note for your support team (customers cannot see this)...'
                    : 'Write a direct reply to the customer...'
                }
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
              />
              <div className="reply-form-footer">
                <span className="reply-hint">
                  {isInternalNote
                    ? 'Internal notes are visible only to Support Agents and Managers.'
                    : 'This reply will appear immediately in the Customer Support Portal.'}
                </span>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ width: 'auto', padding: '8px 16px' }}
                  disabled={busyAction || !replyText.trim()}
                >
                  <Send size={14} />
                  {isInternalNote ? 'Add Note' : 'Send Reply'}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right Sidebar: Controls, Customer History & Audit Timeline */}
        <div className="detail-side-col">
          {/* Staff Ticket Controls */}
          <div className="surface-card" style={{ marginBottom: '18px' }}>
            <h3>Ticket Controls</h3>

            <div className="form-group">
              <label className="form-label" htmlFor="ctl-status">
                Status
              </label>
              <select
                id="ctl-status"
                className="form-select"
                value={ticket.status}
                disabled={busyAction}
                onChange={(e) => handleUpdateField({ status: e.target.value })}
              >
                {Object.entries(TICKET_STATUS_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="ctl-priority">
                Priority (1 = Urgent → 4 = Low)
              </label>
              <select
                id="ctl-priority"
                className="form-select"
                value={ticket.priority}
                disabled={busyAction}
                onChange={(e) =>
                  handleUpdateField({ priority: e.target.value })
                }
              >
                {TICKET_PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.level} - {p.label} ({p.sla})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Assignee</label>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                  {ticket.assignedTo?.fullName || 'Unassigned'}
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busyAction}
                  onClick={() => handleUpdateField({ assignToSelf: true })}
                >
                  <UserCheck size={14} /> Assign to Me
                </button>
              </div>
            </div>
          </div>

          {/* Customer Ticket History */}
          <div className="surface-card" style={{ marginBottom: '18px' }}>
            <h3 className="detail-section-title">
              <History size={15} />
              Customer Ticket History ({customerHistory.length})
            </h3>
            {customerHistory.length === 0 ? (
              <p style={{ fontSize: '0.84rem', color: '#64748b' }}>
                No previous tickets from this customer.
              </p>
            ) : (
              <div className="history-mini-list">
                {customerHistory.map((h) => (
                  <Link
                    key={h._id}
                    to={`/tickets/${h._id}`}
                    className="history-mini-item"
                  >
                    <div className="ticket-list-top">
                      <span className="ticket-num">{h.ticketNumber}</span>
                      <span className="ticket-time">
                        {formatRelativeTime(h.createdAt)}
                      </span>
                    </div>
                    <div className="history-mini-subject">{h.subject}</div>
                    <div className="ticket-list-badges">
                      <PriorityBadge
                        priority={h.priority}
                        priorityLevel={h.priorityLevel}
                      />
                      <StatusBadge status={h.status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Audit Timeline */}
          <div className="surface-card">
            <h3 className="detail-section-title">
              <Activity size={15} />
              Audit Activity Log
            </h3>
            <ul className="activity-timeline">
              {activities.map((act) => (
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
      </div>
    </div>
  );
};

export default TicketDetailPage;
