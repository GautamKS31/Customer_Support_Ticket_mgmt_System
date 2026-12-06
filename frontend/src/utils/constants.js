export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

export const TOKEN_STORAGE_KEY = 'support_desk_token';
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

// Hardcoded reviewer demo credentials displayed on Login page
export const DEMO_ADMIN_CREDENTIALS = {
  username: 'Admin@123',
  password: 'Admin@123',
};
