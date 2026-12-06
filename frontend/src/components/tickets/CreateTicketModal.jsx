import { useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import Modal from '../common/Modal';
import { createTicketApi } from '../../api/ticketApi';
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

const CreateTicketModal = ({ isOpen, onClose, onTicketCreated }) => {
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  const handleClose = () => {
    setError('');
    setForm(INITIAL_FORM);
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

    const finalCategory =
      form.category === 'Other'
        ? form.customCategory.trim()
        : form.category;

    if (form.category === 'Other' && finalCategory.length < 2) {
      setError('Please specify your custom issue category (e.g., Submission Error).');
      return;
    }

    if (form.description.trim().length < 10) {
      setError('Please describe the issue in at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createTicketApi({
        subject: form.subject.trim(),
        category: finalCategory,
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
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Raise a Support Ticket"
      subtitle="Select priority (1 = Urgent to 4 = Low) and choose a category or enter your own."
      maxWidth={640}
    >
      <div className="quick-demo-bar">
        <span>Testing the duplicate login scenario?</span>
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

      {error && <div className="form-error">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label className="form-label" htmlFor="ticket-subject">
            Subject *
          </label>
          <input
            id="ticket-subject"
            type="text"
            className="form-input form-input-plain"
            placeholder="e.g., Unable to sign in to dashboard after password reset"
            value={form.subject}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, subject: e.target.value }))
            }
          />
        </div>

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
