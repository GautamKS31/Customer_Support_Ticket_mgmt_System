import { useAuth } from '../context/AuthContext';

const CustomerPortalPage = () => {
  const { user } = useAuth();

  return (
    <div className="surface-card">
      <h3>Customer Support Portal</h3>
      <p style={{ color: '#64748b', marginTop: '6px' }}>
        Signed in as <strong>{user?.fullName}</strong> (@{user?.username}). Ready
        for Step 2: Submit new support tickets and track live status updates.
      </p>
    </div>
  );
};

export default CustomerPortalPage;
