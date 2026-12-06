import { AlertTriangle, GitMerge, XCircle, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';

const DuplicateAlertBanner = ({
  ticket,
  canManage = false,
  merging = false,
  onMerge,
  onDismiss,
}) => {
  if (!ticket?.isPossibleDuplicate) return null;

  const isAlreadyMerged = ticket.resolution === 'duplicate';

  return (
    <div className="duplicate-alert">
      <AlertTriangle size={18} className="duplicate-alert-icon" />
      <div style={{ flex: 1 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <strong>
            {isAlreadyMerged
              ? 'Merged & Closed as Duplicate (Jira Link)'
              : `Possible Duplicate Ticket Detected${
                  ticket.duplicateScore ? ` (${ticket.duplicateScore}% Match)` : ''
                }`}
          </strong>
          {ticket.duplicateOf && (
            <Link
              to={`/tickets/${ticket.duplicateOf._id}`}
              className="duplicate-link-btn"
              style={{ marginTop: 0, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <ExternalLink size={12} />
              Open Primary: {ticket.duplicateOf.ticketNumber}
            </Link>
          )}
        </div>

        <p>{ticket.duplicateReason}</p>

        {canManage && !isAlreadyMerged && ticket.duplicateOf && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
            <button
              type="button"
              className="btn-merge-duplicate"
              onClick={onMerge}
              disabled={merging}
            >
              <GitMerge size={14} />
              {merging
                ? 'Merging...'
                : `Merge & Close into ${ticket.duplicateOf.ticketNumber}`}
            </button>
            <button
              type="button"
              className="duplicate-link-btn"
              style={{ marginTop: 0, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              onClick={onDismiss}
              disabled={merging}
            >
              <XCircle size={13} />
              Not a Duplicate
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default DuplicateAlertBanner;
