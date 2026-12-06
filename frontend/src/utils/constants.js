export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

export const TOKEN_STORAGE_KEY = 'support_desk_token';
export const REFRESH_TOKEN_STORAGE_KEY = 'support_desk_refresh_token';
export const TOKEN_EXPIRY_STORAGE_KEY = 'support_desk_token_exp';
export const REFRESH_EXPIRY_STORAGE_KEY = 'support_desk_refresh_exp';
export const USER_STORAGE_KEY = 'support_desk_user';

export const USER_ROLES = {
  CUSTOMER: 'customer',
  SUPPORT_AGENT: 'support_agent',
  MANAGER: 'manager',
};

export const ROLE_LABELS = {
  customer: 'Customer',
  support_agent: 'Support Agent',
  manager: 'Manager / Admin',
};

// Hardcoded reviewer demo credentials displayed on Login page for all 3 roles
export const DEMO_ADMIN_CREDENTIALS = {
  username: 'Admin@123',
  password: 'Admin@123',
};

export const DEMO_ROLE_CREDENTIALS = [
  {
    role: 'manager',
    label: 'Manager / Admin',
    username: 'Admin@123',
    password: 'Admin@123',
  },
  {
    role: 'support_agent',
    label: 'Support Agent',
    username: 'Agent@123',
    password: 'Agent@123',
  },
  {
    role: 'customer',
    label: 'Customer',
    username: 'Customer@123',
    password: 'Customer@123',
  },
];

// ITSM Numeric Priority Ranking: 1 -> Urgent, 2 -> High, 3 -> Medium, 4 -> Low
export const TICKET_PRIORITIES = [
  {
    level: 1,
    value: 'urgent',
    label: 'Urgent',
    shortLabel: '1 · Urgent',
    sla: '1h SLA',
    description: 'Critical blocker / locked out of account',
  },
  {
    level: 2,
    value: 'high',
    label: 'High',
    shortLabel: '2 · High',
    sla: '4h SLA',
    description: 'Major feature broken or repeated failure',
  },
  {
    level: 3,
    value: 'medium',
    label: 'Medium',
    shortLabel: '3 · Medium',
    sla: '24h SLA',
    description: 'Standard issue affecting normal work',
  },
  {
    level: 4,
    value: 'low',
    label: 'Low',
    shortLabel: '4 · Low',
    sla: '72h SLA',
    description: 'General question or minor request',
  },
];

export const PRIORITY_NUMBER_MAP = {
  urgent: 1,
  high: 2,
  medium: 3,
  low: 4,
};

export const TICKET_STATUS_LABELS = {
  open: 'Open',
  in_progress: 'In Progress',
  pending_approval: 'Pending Approval',
  waiting_customer: 'Waiting on You',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const TICKET_CATEGORIES = [
  'Login & Access',
  'Billing',
  'Bug / Crash',
  'Account Settings',
  'Feature Request',
  'Other',
];

export const TICKET_CHANNELS = [
  { value: 'web_portal', label: 'Web Portal' },
  { value: 'email', label: 'Email' },
];
