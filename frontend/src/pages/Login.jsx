import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import './Login.css';

function Login() {
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  // Simple email check: text@text.text
  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const nextErrors = {};

    if (!email.trim()) {
      nextErrors.email = 'Email is required.';
    } else if (!isValidEmail(email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }

    if (!password) {
      nextErrors.password = 'Password is required.';
    }

    setErrors(nextErrors);

    // Stop here if anything is invalid
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    try {
      setLoading(true);

      // api baseURL already includes /api/v1
      const response = await api.post('/auth/login', {
        email: email.trim(),
        password,
      });

      // Backend ApiResponse shape: { statusCode, success, message, data }
      // Login data shape: { user, token }
      const token = response.data?.data?.token;

      if (!token) {
        setErrors({
          form: 'Login succeeded but no token was returned. Please try again.',
        });
        return;
      }

      localStorage.setItem('token', token);
      navigate('/dashboard');
    } catch (error) {
      // Backend is unreachable (server down, CORS, etc.)
      if (!error.response) {
        setErrors({
          form: 'Unable to reach the server. Please check your connection and try again.',
        });
        return;
      }

      // Backend ApiError shape: { success: false, message }
      const backendMessage =
        error.response.data?.message || 'Login failed. Please try again.';

      setErrors({ form: backendMessage });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-glow" aria-hidden="true" />

      <main className="login-shell">
        <header className="login-brand">
          <p className="login-brand-mark">KnowFlow AI</p>
          <h1 className="login-title">Welcome back</h1>
          <p className="login-subtitle">
            Sign in to chat with your PDFs and keep your knowledge flowing.
          </p>
        </header>

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          {errors.form && (
            <p className="login-error login-form-error" role="alert">
              {errors.form}
            </p>
          )}

          <div className="login-field">
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={loading}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
            />
            {errors.email && (
              <p id="login-email-error" className="login-error">
                {errors.email}
              </p>
            )}
          </div>

          <div className="login-field">
            <label htmlFor="login-password">Password</label>
            <div className="login-password-wrap">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={loading}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={
                  errors.password ? 'login-password-error' : undefined
                }
              />
              <button
                type="button"
                className="login-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={loading}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {errors.password && (
              <p id="login-password-error" className="login-error">
                {errors.password}
              </p>
            )}
          </div>

          <button type="submit" className="login-submit" disabled={loading}>
            {loading ? 'Logging in...' : 'Login'}
          </button>
        </form>

        <p className="login-footer">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="login-link">
            Register
          </Link>
        </p>
      </main>
    </div>
  );
}

export default Login;
