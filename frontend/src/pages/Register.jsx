import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import './Login.css';

function Register() {
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (loading) {
      return;
    }

    const nextErrors = {};
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      nextErrors.name = 'Full name is required.';
    }

    if (!trimmedEmail) {
      nextErrors.email = 'Email is required.';
    } else if (!isValidEmail(trimmedEmail)) {
      nextErrors.email = 'Please enter a valid email address.';
    }

    if (!password) {
      nextErrors.password = 'Password is required.';
    } else if (password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Please confirm your password.';
    } else if (password !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    setErrors(nextErrors);
    setSuccess('');

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    try {
      setLoading(true);

      await api.post('/auth/register', {
        name: trimmedName,
        email: trimmedEmail,
        password,
      });

      setSuccess('Registration successful. Redirecting to login...');
      setTimeout(() => navigate('/login'), 1000);
    } catch (error) {
      if (!error.response) {
        setErrors({
          form: 'Unable to reach the server. Please check your connection and try again.',
        });
        return;
      }

      const backendMessage =
        error.response.data?.message || 'Registration failed. Please try again.';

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
          <h1 className="login-title">Create your account</h1>
          <p className="login-subtitle">
            Register to chat with your PDFs and keep your knowledge flowing.
          </p>
        </header>

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          {errors.form && (
            <p className="login-error login-form-error" role="alert">
              {errors.form}
            </p>
          )}

          {success && (
            <p
              className="login-form-error"
              role="status"
              style={{
                color: '#0f766e',
                background: 'rgba(15, 118, 110, 0.08)',
                borderColor: 'rgba(15, 118, 110, 0.2)',
              }}
            >
              {success}
            </p>
          )}

          <div className="login-field">
            <label htmlFor="register-name">Full name</label>
            <input
              id="register-name"
              type="text"
              name="name"
              autoComplete="name"
              placeholder="Your full name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={loading}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'register-name-error' : undefined}
            />
            {errors.name && (
              <p id="register-name-error" className="login-error">
                {errors.name}
              </p>
            )}
          </div>

          <div className="login-field">
            <label htmlFor="register-email">Email</label>
            <input
              id="register-email"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={loading}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'register-email-error' : undefined}
            />
            {errors.email && (
              <p id="register-email-error" className="login-error">
                {errors.email}
              </p>
            )}
          </div>

          <div className="login-field">
            <label htmlFor="register-password">Password</label>
            <div className="login-password-wrap">
              <input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={loading}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={
                  errors.password ? 'register-password-error' : undefined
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
              <p id="register-password-error" className="login-error">
                {errors.password}
              </p>
            )}
          </div>

          <div className="login-field">
            <label htmlFor="register-confirm-password">Confirm password</label>
            <div className="login-password-wrap">
              <input
                id="register-confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                name="confirmPassword"
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                disabled={loading}
                aria-invalid={Boolean(errors.confirmPassword)}
                aria-describedby={
                  errors.confirmPassword
                    ? 'register-confirm-password-error'
                    : undefined
                }
              />
              <button
                type="button"
                className="login-toggle"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                disabled={loading}
                aria-label={
                  showConfirmPassword ? 'Hide password' : 'Show password'
                }
              >
                {showConfirmPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {errors.confirmPassword && (
              <p id="register-confirm-password-error" className="login-error">
                {errors.confirmPassword}
              </p>
            )}
          </div>

          <button type="submit" className="login-submit" disabled={loading}>
            {loading ? 'Registering...' : 'Register'}
          </button>
        </form>

        <p className="login-footer">
          Already have an account?{' '}
          <Link to="/login" className="login-link">
            Login
          </Link>
        </p>
      </main>
    </div>
  );
}

export default Register;
