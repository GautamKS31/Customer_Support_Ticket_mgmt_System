import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Sparkles,
  CheckCircle2,
  KeyRound,
  LogIn,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DEMO_ROLE_CREDENTIALS, USER_ROLES } from '../utils/constants';

const LoginPage = () => {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Login form state
  const [loginForm, setLoginForm] = useState({
    identifier: '',
    password: '',
  });

  // Register form state
  const [registerForm, setRegisterForm] = useState({
    fullName: '',
    username: '',
    email: '',
    role: USER_ROLES.CUSTOMER,
    password: '',
    confirmPassword: '',
  });

  const { login, register, isAuthenticated, user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(user.role === USER_ROLES.CUSTOMER ? '/portal' : '/dashboard', {
        replace: true,
      });
    }
  }, [isAuthenticated, user, navigate]);

  const handleFillDemoCredentials = (demo) => {
    setError('');
    setLoginForm({
      identifier: demo.username,
      password: demo.password,
    });
    showToast(`${demo.label} credentials filled in!`, 'info');
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!loginForm.identifier.trim() || !loginForm.password) {
      setError('Please enter your username/email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await login({
        identifier: loginForm.identifier.trim(),
        password: loginForm.password,
      });
      showToast(`Welcome back, ${data.user.fullName}!`, 'success');
      navigate(
        data.user.role === USER_ROLES.CUSTOMER ? '/portal' : '/dashboard',
        { replace: true }
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (
      !registerForm.fullName.trim() ||
      !registerForm.username.trim() ||
      !registerForm.email.trim() ||
      !registerForm.password
    ) {
      setError('Please fill in all required fields.');
      return;
    }

    if (registerForm.password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (registerForm.password !== registerForm.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await register({
        fullName: registerForm.fullName.trim(),
        username: registerForm.username.trim(),
        email: registerForm.email.trim(),
        role: registerForm.role,
        password: registerForm.password,
      });
      showToast('Account created successfully!', 'success');
      navigate(
        data.user.role === USER_ROLES.CUSTOMER ? '/portal' : '/dashboard',
        { replace: true }
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setShowPassword(false);
  };

  return (
    <div className="auth-page">
      {/* Left Hero Panel */}
      <section className="auth-hero">
        <div className="auth-brand">
          <div className="auth-brand-icon">
            <ShieldCheck size={22} />
          </div>
          <span>SupportDesk AI</span>
        </div>

        <div className="auth-hero-body">
          <div className="auth-hero-pill">
            <Sparkles size={14} />
            <span>MERN Stack + Agentic AI Support Workspace</span>
          </div>

          <h1>Resolve support tickets faster without missing urgent issues.</h1>
          <p>
            A unified customer support workspace that tracks ticket history,
            detects duplicate issues, references help articles, and routes AI
            reply drafts to support staff for approval.
          </p>

          <ul className="auth-feature-list">
            <li>
              <span className="auth-feature-dot">
                <CheckCircle2 size={14} />
              </span>
              <span>
                <strong>Role-Based Workspace:</strong> Dedicated access for
                Customers, Support Agents, and Support Managers.
              </span>
            </li>
            <li>
              <span className="auth-feature-dot">
                <CheckCircle2 size={14} />
              </span>
              <span>
                <strong>Duplicate &amp; Priority Triage:</strong> Spot repeated
                issues (like recurring login failures) instantly.
              </span>
            </li>
            <li>
              <span className="auth-feature-dot">
                <CheckCircle2 size={14} />
              </span>
              <span>
                <strong>Human-in-the-Loop AI:</strong> Review, edit, and approve
                AI-drafted responses before sending to customers.
              </span>
            </li>
          </ul>
        </div>

        <div className="auth-hero-footer">
          
        </div>
      </section>

      {/* Right Auth Form Panel */}
      <section className="auth-form-panel">
        <div className="auth-card">
          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => switchMode('register')}
            >
              Register
            </button>
          </div>

          {mode === 'login' ? (
            <>
              <div className="auth-header">
                <h2>Welcome back</h2>
                <p>Sign in with your username or email to access the workspace.</p>
              </div>

              {/* Hardcoded Default Reviewer Credentials Box (All 3 Roles) */}
              <div className="demo-creds-box">
                <div className="demo-creds-top">
                  <span className="demo-creds-title">
                    <KeyRound size={14} />
                    Review Team Demo Credentials
                  </span>
                </div>
                <div className="demo-roles-list">
                  {DEMO_ROLE_CREDENTIALS.map((demo) => (
                    <div key={demo.role} className="demo-role-row">
                      <div className="demo-role-info">
                        <strong>{demo.label}</strong>
                        <span>
                          <code>{demo.username}</code> /{' '}
                          <code>{demo.password}</code>
                        </span>
                      </div>
                      <button
                        type="button"
                        className="demo-fill-btn"
                        onClick={() => handleFillDemoCredentials(demo)}
                      >
                        Auto-Fill
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {error && <div className="form-error">{error}</div>}

              <form onSubmit={handleLoginSubmit}>
                <div className="form-group">
                  <label className="form-label" htmlFor="login-identifier">
                    Username or Email
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon">
                      <User size={16} />
                    </span>
                    <input
                      id="login-identifier"
                      type="text"
                      className="form-input"
                      placeholder="Admin@123 or you@company.com"
                      value={loginForm.identifier}
                      onChange={(e) =>
                        setLoginForm((prev) => ({
                          ...prev,
                          identifier: e.target.value,
                        }))
                      }
                      autoComplete="username"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="login-password">
                    Password
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon">
                      <Lock size={16} />
                    </span>
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      className="form-input"
                      placeholder="Enter your password"
                      value={loginForm.password}
                      onChange={(e) =>
                        setLoginForm((prev) => ({
                          ...prev,
                          password: e.target.value,
                        }))
                      }
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn-primary"
                  disabled={submitting}
                >
                  <LogIn size={17} />
                  {submitting ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="auth-header">
                <h2>Create an account</h2>
                <p>Register as a customer, support agent, or support manager.</p>
              </div>

              {error && <div className="form-error">{error}</div>}

              <form onSubmit={handleRegisterSubmit}>
                <div className="form-group">
                  <label className="form-label" htmlFor="reg-fullname">
                    Full Name
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon">
                      <User size={16} />
                    </span>
                    <input
                      id="reg-fullname"
                      type="text"
                      className="form-input"
                      placeholder="Priya Sharma"
                      value={registerForm.fullName}
                      onChange={(e) =>
                        setRegisterForm((prev) => ({
                          ...prev,
                          fullName: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label" htmlFor="reg-username">
                      Username
                    </label>
                    <div className="input-wrapper">
                      <span className="input-icon">
                        <User size={16} />
                      </span>
                      <input
                        id="reg-username"
                        type="text"
                        className="form-input"
                        placeholder="priya_support"
                        value={registerForm.username}
                        onChange={(e) =>
                          setRegisterForm((prev) => ({
                            ...prev,
                            username: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="reg-role">
                      Role
                    </label>
                    <select
                      id="reg-role"
                      className="form-select"
                      value={registerForm.role}
                      onChange={(e) =>
                        setRegisterForm((prev) => ({
                          ...prev,
                          role: e.target.value,
                        }))
                      }
                    >
                      <option value={USER_ROLES.CUSTOMER}>Customer</option>
                      <option value={USER_ROLES.SUPPORT_AGENT}>
                        Support Agent
                      </option>
                      <option value={USER_ROLES.MANAGER}>
                        Manager / Admin
                      </option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="reg-email">
                    Email Address
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon">
                      <Mail size={16} />
                    </span>
                    <input
                      id="reg-email"
                      type="email"
                      className="form-input"
                      placeholder="priya@company.com"
                      value={registerForm.email}
                      onChange={(e) =>
                        setRegisterForm((prev) => ({
                          ...prev,
                          email: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label" htmlFor="reg-password">
                      Password
                    </label>
                    <div className="input-wrapper">
                      <span className="input-icon">
                        <Lock size={16} />
                      </span>
                      <input
                        id="reg-password"
                        type={showPassword ? 'text' : 'password'}
                        className="form-input"
                        placeholder="Min 6 chars"
                        value={registerForm.password}
                        onChange={(e) =>
                          setRegisterForm((prev) => ({
                            ...prev,
                            password: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="reg-confirm">
                      Confirm Password
                    </label>
                    <div className="input-wrapper">
                      <span className="input-icon">
                        <Lock size={16} />
                      </span>
                      <input
                        id="reg-confirm"
                        type={showPassword ? 'text' : 'password'}
                        className="form-input"
                        placeholder="Repeat password"
                        value={registerForm.confirmPassword}
                        onChange={(e) =>
                          setRegisterForm((prev) => ({
                            ...prev,
                            confirmPassword: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn-primary"
                  disabled={submitting}
                >
                  <UserPlus size={17} />
                  {submitting ? 'Creating account...' : 'Create Account'}
                </button>
              </form>
            </>
          )}
        </div>
      </section>
    </div>
  );
};

export default LoginPage;
