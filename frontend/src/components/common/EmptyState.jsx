import { Inbox } from 'lucide-react';

const EmptyState = ({
  icon: Icon = Inbox,
  title = 'Nothing here yet',
  description = '',
  action = null,
}) => (
  <div className="empty-state">
    <div className="empty-state-icon">
      <Icon size={26} />
    </div>
    <h4>{title}</h4>
    {description && <p>{description}</p>}
    {action && <div style={{ marginTop: '14px' }}>{action}</div>}
  </div>
);

export default EmptyState;
