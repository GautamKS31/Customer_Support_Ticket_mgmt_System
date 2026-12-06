import { Link } from 'react-router-dom';

const NotFoundPage = () => (
  <div className="loader-screen">
    <h1 style={{ fontSize: '2.5rem', color: '#0f172a' }}>404</h1>
    <p>The page you are looking for does not exist.</p>
    <Link to="/login" className="btn-secondary">
      Go back home
    </Link>
  </div>
);

export default NotFoundPage;
