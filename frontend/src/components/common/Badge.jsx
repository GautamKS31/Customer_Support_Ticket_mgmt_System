import {
  PRIORITY_NUMBER_MAP,
  TICKET_STATUS_LABELS,
} from '../../utils/constants';

export const PriorityBadge = ({ priority = 'medium', priorityLevel }) => {
  const labels = {
    urgent: 'Urgent',
    high: 'High',
    medium: 'Medium',
    low: 'Low',
  };

  const num = priorityLevel || PRIORITY_NUMBER_MAP[priority] || 3;

  return (
    <span className={`badge badge-priority-${priority}`}>
      <span className="badge-dot" />
      {num} · {labels[priority] || priority}
    </span>
  );
};

export const StatusBadge = ({ status = 'open' }) => (
  <span className={`badge badge-status-${status}`}>
    {TICKET_STATUS_LABELS[status] || status}
  </span>
);

export const ChannelBadge = ({ channel = 'web_portal' }) => (
  <span className="badge badge-channel">
    {channel === 'email' ? 'Email' : 'Web Portal'}
  </span>
);

const Badge = ({ children, variant = 'neutral' }) => (
  <span className={`badge badge-${variant}`}>{children}</span>
);

export default Badge;
