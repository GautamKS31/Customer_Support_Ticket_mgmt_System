import { useEffect, useState } from 'react';
import {
  Send,
  Sparkles,
  AlertTriangle,
  BookOpen,
  ArrowRight,
  Zap,
} from 'lucide-react';
import Modal from '../common/Modal';
import { createTicketApi, findSimilarTicketsApi } from '../../api/ticketApi';
import { useToast } from '../../context/ToastContext';
import {
  TICKET_CATEGORIES,
  TICKET_CHANNELS,
  TICKET_PRIORITIES,
} from '../../utils/constants';

const INITIAL_FORM = {
  subject: '',
  category: 'Login & Access',
  customCategory: '',
  channel: 'web_portal',
  priority: 'medium',
  description: '',
};

const CreateTicketModal = ({
  isOpen,
  onClose,
  onTicketCreated,
  onSelectExistingTicket,
}) => {
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [blockedExistingTicket, setBlockedExistingTicket] = useState(null);

  // Jira Stage 1 Live Deflection State
  const [checkingSimilar, setCheckingSimilar] = useState(false);
  const [deflection, setDeflection] = useState({
    similarTickets: [],
    suggestedArticles: [],
    urgencyAdvice: null,
    activeIncident: null,
  });

  const { showToast } = useToast();

  const resolvedCategory =
    form.category === 'Other' ? form.customCategory.trim() : form.category;

  // Debounced live pre-submission check as user types Subject / Description
  useEffect(() => {
    if (!isOpen) return undefined;

    const subject = form.subject.trim();
    const description = form.description.trim();

    if (subject.length < 3 && description.length < 6) {
      setDeflection({
        similarTickets: [],
        suggestedArticles: [],
        urgencyAdvice: null,
      });
      return undefined;
    }

    const timer = setTimeout(async () => {
      setCheckingSimilar(true);
      try {
        const res = await findSimilarTicketsApi({
          subject,
          description,
          category: resolvedCategory,
        });
        setDeflection({
          similarTickets: res.data?.similarTickets || [],
          suggestedArticles: res.data?.suggestedArticles || [],
          urgencyAdvice: res.data?.urgencyAdvice || null,
          activeIncident: res.data?.activeIncident || null,
        });
      } catch {
        // Silent fail so typing experience is never disrupted
      } finally {
        setCheckingSimilar(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [isOpen, form.subject, form.description, resolvedCategory]);

  const handleClose = () => {
    setError('');
    setBlockedExistingTicket(null);
    setForm(INITIAL_FORM);
    setDeflection({
      similarTickets: [],
      suggestedArticles: [],
      urgencyAdvice: null,
    });
    onClose();
  };

  const handleFillSampleLoginIssue = () => {
    setError('');
    setForm({
      subject: 'Login problem happened again — stuck on 401 authentication error',
      category: 'Login & Access',
      customCategory: '',
      channel: 'web_portal',
      priority: 'urgent',
      description:
        'Hi team, this is the second time I am unable to log in to my account today. After entering my password and OTP, the login page shows an invalid session 401 error and redirects me back to sign in. Please help urgently.',
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (form.subject.trim().length < 3) {
      setError('Please enter a ticket subject (at least 3 characters).');
      return;
    }

    if (form.category === 'Other' && resolvedCategory.length < 2) {
      setError(
        'Please specify your custom issue category (e.g., Submission Error).'
      );
      return;
    }

    if (form.description.trim().length < 10) {
      setError('Please describe the issue in at least 10 characters.');
      return;
    }

    setSubmitting(true);
    setBlockedExistingTicket(null);
    try {
      const res = await createTicketApi({
        subject: form.subject.trim(),
        category: resolvedCategory,
        channel: form.channel,
        priority: form.priority,
        description: form.description.trim(),
      });

      const createdTicket = res.data?.ticket;
      showToast(
        res.message || `Ticket ${createdTicket?.ticketNumber} raised!`,
        createdTicket?.isPossibleDuplicate ? 'info' : 'success'
      );

      setForm(INITIAL_FORM);
      onTicketCreated?.(createdTicket);
      onClose();
    } catch (err) {
      setError(err.message);
      if (err.code === 'DUPLICATE_TICKET_BLOCKED' && err.data?.existingTicket) {
        setBlockedExistingTicket(err.data.existingTicket);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const showUrgencySuggestion =
    deflection.urgencyAdvice &&
    deflection.urgencyAdvice.recommendedPriority !== form.priority &&
    (form.priority === 'low' || form.priority === 'medium');

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Raise a Support Ticket"
      subtitle="Live Jira-style duplicate check & AI help-article assistant runs automatically as you type."
      maxWidth={680}
    >
      <div className="quick-demo-bar">
        <span>Quick demo shortcut (static sample text):</span>
        <button
          type="button"
          className="demo-fill-btn"
          onClick={handleFillSampleLoginIssue}
        >
          <Sparkles
            size={13}
            style={{ marginRight: '4px', verticalAlign: '-2px' }}
          />
          Fill Sample Login Issue
        </button>
      </div>

      {error && (
        <div className="form-error">
          <div>{error}</div>
          {blockedExistingTicket && onSelectExistingTicket && (
            <button
              type="button"
              className="btn-merge-duplicate"
              style={{ marginTop: '10px' }}
              onClick={() => {
                onSelectExistingTicket(blockedExistingTicket._id);
                handleClose();
              }}
            >
              Open Already Raised {blockedExistingTicket.ticketNumber} &amp; Add
              Update
              <ArrowRight size={13} />
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label className="form-label" htmlFor="ticket-subject">
            Subject *
          </label>
          <input
            id="ticket-subject"
            type="text"
            className="form-input form-input-plain"
            placeholder="e.g., Unable to sign in — 401 session error"
            value={form.subject}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, subject: e.target.value }))
            }
          />
        </div>

        {/* Jira Stage 1 Live Duplicate & Known Outage Deflection Panel */}
        {(checkingSimilar ||
          deflection.activeIncident ||
          deflection.similarTickets.length > 0 ||
          deflection.suggestedArticles.length > 0) && (
          <div className="deflection-box">
            {checkingSimilar && (
              <div className="deflection-checking">
                Checking your ticket history, active outages &amp; help articles...
              </div>
            )}

            {deflection.activeIncident && (
              <div className="incident-customer-notice">
                <AlertTriangle size={15} color="#dc2626" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>
                    Known Active Incident ({deflection.activeIncident.incidentNumber}):{' '}
                    {deflection.activeIncident.title}
                  </strong>
                  <p>
                    Our engineering team is already actively fixing this issue
                    affecting {deflection.activeIncident.affectedCustomersCount}{' '}
                    customers (status: {deflection.activeIncident.status}). You
                    can still submit to receive an automatic notification when
                    fixed.
                  </p>
                </div>
              </div>
            )}

            {deflection.similarTickets.length > 0 && (
              <div className="deflection-section">
                <div className="deflection-title deflection-warn">
                  <AlertTriangle size={14} />
                  Wait — Is this related to an existing open ticket? (Avoid
                  Duplicates)
                </div>
                <div className="deflection-list">
                  {deflection.similarTickets.map((item) => (
                    <div key={item._id} className="deflection-item">
                      <div>
                        <span className="ticket-num">{item.ticketNumber}</span>{' '}
                        <strong>{item.subject}</strong>
                        <span className="deflection-score">
                          {item.score}% match
                        </span>
                      </div>
                      {onSelectExistingTicket && (
                        <button
                          type="button"
                          className="deflection-cta"
                          onClick={() => {
                            onSelectExistingTicket(item._id);
                            handleClose();
                          }}
                        >
                          Add Follow-Up Instead
                          <ArrowRight size={12} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {deflection.suggestedArticles.length > 0 && (
              <div className="deflection-section">
                <div className="deflection-title deflection-kb">
                  <BookOpen size={14} />
                  AI Suggested Help Articles (Instant Self-Service)
                </div>
                <div className="deflection-list">
                  {deflection.suggestedArticles.slice(0, 2).map((art) => (
                    <div key={art._id} className="deflection-kb-item">
                      <strong>
                        {art.articleCode}: {art.title}
                      </strong>
                      <p>{art.summary}</p>
                      {art.resolutionSteps?.[0] && (
                        <span className="deflection-step-hint">
                          Quick Fix: {art.resolutionSteps[0]}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="form-row">
          <div className="form-group">
            <label className="form-label" htmlFor="ticket-category">
              Category *
            </label>
            <select
              id="ticket-category"
              className="form-select"
              value={form.category}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  category: e.target.value,
                  customCategory:
                    e.target.value === 'Other' ? prev.customCategory : '',
                }))
              }
            >
              {TICKET_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'Other' ? 'Other (Specify custom issue...)' : cat}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="ticket-channel">
              Submission Channel
            </label>
            <select
              id="ticket-channel"
              className="form-select"
              value={form.channel}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, channel: e.target.value }))
              }
            >
              {TICKET_CHANNELS.map((ch) => (
                <option key={ch.value} value={ch.value}>
                  {ch.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {form.category === 'Other' && (
          <div className="form-group">
            <label className="form-label" htmlFor="ticket-custom-category">
              Specify Issue Category *
            </label>
            <input
              id="ticket-custom-category"
              type="text"
              className="form-input form-input-plain"
              placeholder="e.g., Submission Error, File Upload Failure, API Timeout"
              value={form.customCategory}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, customCategory: e.target.value }))
              }
            />
          </div>
        )}

        {/* AI Urgency Advisor Banner */}
        {showUrgencySuggestion && (
          <div className="urgency-advice-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Zap size={15} color="#dc2626" />
              <span>
                <strong>AI Priority Advisor:</strong>{' '}
                {deflection.urgencyAdvice.reason}. Recommended:{' '}
                <strong>
                  {deflection.urgencyAdvice.recommendedLevel} ·{' '}
                  {deflection.urgencyAdvice.recommendedPriority.toUpperCase()}
                </strong>
              </span>
            </div>
            <button
              type="button"
              className="demo-fill-btn"
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  priority: deflection.urgencyAdvice.recommendedPriority,
                }))
              }
            >
              Apply
            </button>
          </div>
        )}

        <div className="form-group">
          <label className="form-label">
            Priority Level (1 = Urgent → 4 = Low) *
          </label>
          <div className="priority-grid">
            {TICKET_PRIORITIES.map((item) => {
              const selected = form.priority === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  className={`priority-card priority-card-${item.value} ${
                    selected ? 'selected' : ''
                  }`}
                  onClick={() =>
                    setForm((prev) => ({ ...prev, priority: item.value }))
                  }
                >
                  <div className="priority-card-top">
                    <span className="priority-card-title">
                      {item.level} · {item.label}
                    </span>
                    <span className="priority-card-sla">{item.sla}</span>
                  </div>
                  <span className="priority-card-desc">{item.description}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="ticket-description">
            Detailed Description *
          </label>
          <textarea
            id="ticket-description"
            rows={4}
            className="form-textarea"
            placeholder="Share steps to reproduce, error messages, or if this happened before..."
            value={form.description}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, description: e.target.value }))
            }
          />
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={handleClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn-primary"
            style={{ width: 'auto', padding: '10px 20px' }}
            disabled={submitting}
          >
            <Send size={15} />
            {submitting ? 'Submitting Ticket...' : 'Submit Ticket'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default CreateTicketModal;
