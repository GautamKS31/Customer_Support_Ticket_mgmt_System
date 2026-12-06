const Loader = ({ label = 'Loading workspace...' }) => (
  <div className="loader-screen">
    <div className="spinner" />
    <p>{label}</p>
  </div>
);

export default Loader;
