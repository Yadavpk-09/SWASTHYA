// client/src/pages/AuthPage.jsx
import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  HeartPulse,
  Mail,
  Lock,
  User,
  ShieldCheck,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ArrowLeft,
  Phone,
  MapPin,
  X,
  Plus,
  ExternalLink,
  RefreshCw
} from 'lucide-react';
import { api } from '../services/api.js';
import {
  validateName,
  validateEmailFormat,
  validatePhoneNumber,
  validateAddress
} from '../utils/authValidators.js';

export const AuthPage = ({ initialRole = 'user', onRoleChange }) => {
  const [role, setRole] = useState(initialRole); // 'user' | 'admin'
  const [mode, setMode] = useState('login'); // 'login' | 'signup' | 'forgot_password'
  const [step, setStep] = useState('request'); // 'request' | 'reset' for forgot password

  // Form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adminKey, setAdminKey] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Forgot password state
  const [resetCodeInput, setResetCodeInput] = useState('');
  const [resetDeliveryInfo, setResetDeliveryInfo] = useState(null);
  const [resetCooldown, setResetCooldown] = useState(0);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Sign Up OTP Verification State
  const [signupStep, setSignupStep] = useState('form'); // 'form' | 'otp'
  const [signupOtp, setSignupOtp] = useState('');
  const [signupDeliveryInfo, setSignupDeliveryInfo] = useState(null);
  const [otpCooldown, setOtpCooldown] = useState(0);

  // Google Identity Services (real browser Google account fetching) state
  const envGoogleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const [googleClientId, setGoogleClientId] = useState(envGoogleClientId);
  const [gisReady, setGisReady] = useState(false);
  const tokenClientRef = useRef(null);
  const roleRef = useRef(role);
  const oneTapShownRef = useRef(false);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setInterval(() => {
      setOtpCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldown]);

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const timer = setInterval(() => {
      setResetCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resetCooldown]);

  // Domain Verification State & Live Validations
  const [domainStatus, setDomainStatus] = useState(null); // { loading, valid, verified, message }
  const nameValidation = validateName(name);
  const emailValidation = validateEmailFormat(email);
  const phoneValidation = validatePhoneNumber(phone);
  const addressValidation = validateAddress(address);
  const phoneDigitsCount = phone.replace(/\D/g, '').length;

  const handleEmailBlur = async () => {
    if (!email.trim()) return;
    const emailRes = validateEmailFormat(email);
    if (!emailRes.valid) {
      setDomainStatus({
        loading: false,
        valid: false,
        message: emailRes.error
      });
      return;
    }

    setDomainStatus({ loading: true, valid: true, message: 'Verifying domain on internet...' });
    try {
      const res = await api.auth.verifyEmailDomain(email.trim());
      if (res.valid) {
        setDomainStatus({
          loading: false,
          valid: true,
          verified: res.verified,
          message: res.warning || (res.internal ? 'Internal Campus Domain' : 'Domain Active & MX Verified')
        });
      } else {
        setDomainStatus({
          loading: false,
          valid: false,
          verified: false,
          message: res.error || 'Domain does not exist on internet'
        });
      }
    } catch (err) {
      setDomainStatus(null);
    }
  };

  // Google Account Chooser Modal state
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [isEnteringCustomGoogle, setIsEnteringCustomGoogle] = useState(false);
  const [customGoogleEmail, setCustomGoogleEmail] = useState('');
  const [customGoogleName, setCustomGoogleName] = useState('');

  const {
    login,
    register,
    sendRegistrationOtp,
    googleLogin,
    adminLogin,
    adminRegister,
    adminGoogleLogin,
    forgotPassword,
    resetPassword
  } = useAuth();

  const { showToast } = useToast();

  // Fetch public auth configuration (Google OAuth Client ID & email mode)
  useEffect(() => {
    let active = true;
    api.auth.getConfig()
      .then((cfg) => {
        if (!active) return;
        const resolvedClientId = (envGoogleClientId || cfg?.googleClientId || '').trim();
        if (resolvedClientId) {
          setGoogleClientId(resolvedClientId);
        }
      })
      .catch(() => {
        // Non-fatal: keep env value if present
      });
    return () => {
      active = false;
    };
  }, [envGoogleClientId]);

  // Initialize Google Identity Services to fetch signed-in Google account(s) from the browser
  useEffect(() => {
    if (!googleClientId) {
      setGisReady(false);
      return;
    }

    let cancelled = false;
    let pollTimer = null;
    let attempts = 0;

    const initGis = () => {
      if (cancelled) return;
      if (!window.google?.accounts?.id) {
        attempts += 1;
        if (attempts < 40) {
          pollTimer = setTimeout(initGis, 250);
        }
        return;
      }

      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          if (!response?.credential) return;
          setLoading(true);
          try {
            if (roleRef.current === 'admin') {
              await adminGoogleLogin({ credential: response.credential });
            } else {
              await googleLogin({ credential: response.credential });
            }
          } catch (err) {
            console.error(err);
          } finally {
            setLoading(false);
          }
        },
        auto_select: false,
        cancel_on_tap_outside: true,
        use_fedcm_for_prompt: true
      });

      if (window.google.accounts.oauth2) {
        tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
          client_id: googleClientId,
          scope: 'openid email profile',
          callback: async (tokenResponse) => {
            if (tokenResponse?.error) {
              if (tokenResponse.error !== 'popup_closed_by_user' && tokenResponse.error !== 'access_denied') {
                showToast({
                  type: 'error',
                  title: 'Google Sign-In Error',
                  message: tokenResponse.error_description || tokenResponse.error
                });
              }
              return;
            }
            if (!tokenResponse?.access_token) return;
            setLoading(true);
            try {
              if (roleRef.current === 'admin') {
                await adminGoogleLogin({ accessToken: tokenResponse.access_token });
              } else {
                await googleLogin({ accessToken: tokenResponse.access_token });
              }
            } catch (err) {
              console.error(err);
            } finally {
              setLoading(false);
            }
          }
        });
      }

      setGisReady(true);

      // Automatically surface browser's existing Google account via One Tap / FedCM
      if (!oneTapShownRef.current && mode !== 'forgot_password') {
        oneTapShownRef.current = true;
        try {
          window.google.accounts.id.prompt();
        } catch (e) {
          // Ignore One Tap suppression errors
        }
      }
    };

    initGis();

    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [googleClientId]);

  const handleGoogleButtonClick = () => {
    if (googleClientId && gisReady && tokenClientRef.current) {
      // Opens Google's real accounts.google.com/v3/signin/accountchooser popup listing all signed-in browser accounts
      tokenClientRef.current.requestAccessToken({ prompt: 'select_account' });
      return;
    }
    if (googleClientId && gisReady && window.google?.accounts?.id) {
      window.google.accounts.id.prompt();
      return;
    }
    setShowGoogleModal(true);
    setIsEnteringCustomGoogle(false);
  };

  const handleRoleSwitch = (newRole) => {
    setRole(newRole);
    setMode('login');
    setStep('request');
    setSignupStep('form');
    setResetDeliveryInfo(null);
    setResetCodeInput('');
    if (onRoleChange) onRoleChange(newRole);
  };

  const handleResendSignupOtp = async () => {
    if (otpCooldown > 0) return;
    setLoading(true);
    try {
      const phoneRes = validatePhoneNumber(phone);
      const addressRes = validateAddress(address);
      const res = await sendRegistrationOtp({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phoneRes.valid ? phoneRes.formatted : phone.trim(),
        address: addressRes.valid ? addressRes.formatted : address.trim(),
        role
      });
      setSignupDeliveryInfo({
        deliveryMode: res.deliveryMode,
        previewUrl: res.previewUrl || null,
        email: res.email
      });
      setOtpCooldown(30);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (mode === 'signup') {
        if (signupStep === 'form') {
          // 1. Verify Full Name
          const nameRes = validateName(name);
          if (!nameRes.valid) {
            showToast({
              type: 'error',
              title: 'Invalid Name',
              message: nameRes.error
            });
            setLoading(false);
            return;
          }

          // 2. Verify Email Format & Structure
          const emailRes = validateEmailFormat(email);
          if (!emailRes.valid) {
            showToast({
              type: 'error',
              title: 'Invalid Email Format',
              message: emailRes.error
            });
            setLoading(false);
            return;
          }

          // 3. Verify Phone Number (Must be exactly 10 digits)
          const phoneRes = validatePhoneNumber(phone);
          if (!phoneRes.valid) {
            showToast({
              type: 'error',
              title: 'Invalid Phone Number',
              message: phoneRes.error
            });
            setLoading(false);
            return;
          }

          // 4. Verify Residential Address Format
          const addressRes = validateAddress(address);
          if (!addressRes.valid) {
            showToast({
              type: 'error',
              title: 'Invalid Address Format',
              message: addressRes.error
            });
            setLoading(false);
            return;
          }

          if (password !== confirmPassword) {
            showToast({
              type: 'error',
              title: 'Password Mismatch',
              message: 'Passwords do not match. Please re-enter.'
            });
            setLoading(false);
            return;
          }

          if (password.length < 6) {
            showToast({
              type: 'error',
              title: 'Password Too Short',
              message: 'Password must be at least 6 characters.'
            });
            setLoading(false);
            return;
          }

          // Send verification OTP to verify email existence
          const res = await sendRegistrationOtp({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            phone: phoneRes.formatted,
            address: addressRes.formatted,
            role
          });

          setSignupDeliveryInfo({
            deliveryMode: res.deliveryMode,
            previewUrl: res.previewUrl || null,
            email: res.email
          });
          setSignupOtp('');
          setSignupStep('otp');
          setOtpCooldown(30);
          setLoading(false);
          return;
        }

        // signupStep === 'otp'
        if (!signupOtp || signupOtp.trim().length !== 6) {
          showToast({
            type: 'error',
            title: 'OTP Required',
            message: 'Please enter the complete 6-digit verification OTP.'
          });
          setLoading(false);
          return;
        }

        const phoneRes = validatePhoneNumber(phone);
        const addressRes = validateAddress(address);

        if (role === 'admin') {
          await adminRegister(name.trim(), email.trim().toLowerCase(), password, phoneRes.formatted, addressRes.formatted, signupOtp.trim());
        } else {
          await register(name.trim(), email.trim().toLowerCase(), password, phoneRes.formatted, addressRes.formatted, role, signupOtp.trim());
        }
      } else {
        // Sign In - Check Email Format
        const emailRes = validateEmailFormat(email);
        if (!emailRes.valid) {
          showToast({
            type: 'error',
            title: 'Invalid Email Format',
            message: emailRes.error
          });
          setLoading(false);
          return;
        }

        if (role === 'admin') {
          await adminLogin(email.trim().toLowerCase(), password);
        } else {
          await login(email.trim().toLowerCase(), password);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Real Google Accounts remembered on this browser/device (No fake samples)
  const [browserGoogleAccounts, setBrowserGoogleAccounts] = useState(() => {
    try {
      const stored = localStorage.getItem('swasthya_browser_google_accounts');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return [];
  });

  const saveAccountToBrowser = (acc) => {
    try {
      const filtered = browserGoogleAccounts.filter(
        (a) => a.email.toLowerCase() !== acc.email.toLowerCase()
      );
      const updated = [acc, ...filtered];
      setBrowserGoogleAccounts(updated);
      localStorage.setItem('swasthya_browser_google_accounts', JSON.stringify(updated));
      localStorage.setItem('swasthya_last_google_email', acc.email);
    } catch (e) {}
  };

  const removeAccountFromBrowser = (emailToRemove, e) => {
    if (e) e.stopPropagation();
    try {
      const updated = browserGoogleAccounts.filter(
        (a) => a.email.toLowerCase() !== emailToRemove.toLowerCase()
      );
      setBrowserGoogleAccounts(updated);
      localStorage.setItem('swasthya_browser_google_accounts', JSON.stringify(updated));
    } catch (e) {}
  };

  const handleSelectGoogleAccount = async (acc) => {
    setLoading(true);
    setShowGoogleModal(false);
    saveAccountToBrowser(acc);
    try {
      if (role === 'admin') {
        await adminGoogleLogin(acc.email, acc.name, acc.avatarUrl);
      } else {
        await googleLogin(acc.email, acc.name, acc.avatarUrl);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleCustomGoogleSubmit = async (e) => {
    e.preventDefault();
    if (!customGoogleEmail) return;

    const emailRes = validateEmailFormat(customGoogleEmail);
    if (!emailRes.valid) {
      showToast({
        type: 'error',
        title: 'Invalid Google Email',
        message: emailRes.error
      });
      return;
    }

    if (customGoogleName.trim()) {
      const nameRes = validateName(customGoogleName);
      if (!nameRes.valid) {
        showToast({
          type: 'error',
          title: 'Invalid Name',
          message: nameRes.error
        });
        return;
      }
    }

    setLoading(true);
    setShowGoogleModal(false);
    const chosenEmail = customGoogleEmail.trim().toLowerCase();
    const chosenName = customGoogleName.trim() || chosenEmail.split('@')[0];
    const avatarUrl = `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(chosenEmail)}`;

    const newAcc = {
      name: chosenName,
      email: chosenEmail,
      avatarUrl,
      badge: 'Signed in on this browser'
    };
    saveAccountToBrowser(newAcc);

    try {
      if (role === 'admin') {
        await adminGoogleLogin(chosenEmail, chosenName, avatarUrl);
      } else {
        await googleLogin(chosenEmail, chosenName, avatarUrl);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Forgot Password - Step 1: Request Code
  const handleRequestCode = async (e) => {
    e.preventDefault();
    if (!email) {
      showToast({
        type: 'error',
        title: 'Email Required',
        message: 'Please enter your registered email address.'
      });
      return;
    }

    const emailRes = validateEmailFormat(email);
    if (!emailRes.valid) {
      showToast({
        type: 'error',
        title: 'Invalid Email Format',
        message: emailRes.error
      });
      return;
    }

    setLoading(true);
    try {
      const res = await forgotPassword(email.trim().toLowerCase(), role);
      setResetDeliveryInfo({
        deliveryMode: res.deliveryMode,
        previewUrl: res.previewUrl || null,
        email: res.email,
        expiresInMinutes: res.expiresInMinutes || 15
      });
      setResetCodeInput('');
      setResetCooldown(30);
      setStep('reset');
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleResendResetCode = async () => {
    if (resetCooldown > 0 || !email.trim()) return;
    setLoading(true);
    try {
      const res = await forgotPassword(email.trim().toLowerCase(), role);
      setResetDeliveryInfo({
        deliveryMode: res.deliveryMode,
        previewUrl: res.previewUrl || null,
        email: res.email,
        expiresInMinutes: res.expiresInMinutes || 15
      });
      setResetCodeInput('');
      setResetCooldown(30);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Forgot Password - Step 2: Confirm Reset
  const handleResetSubmit = async (e) => {
    e.preventDefault();
    if (resetCodeInput.trim().length !== 6) {
      showToast({
        type: 'error',
        title: 'Verification Code Required',
        message: 'Please enter the 6-digit verification code sent to your email.'
      });
      return;
    }

    if (newPassword !== confirmNewPassword) {
      showToast({
        type: 'error',
        title: 'Password Mismatch',
        message: 'New passwords do not match. Please verify.'
      });
      return;
    }

    if (newPassword.length < 6) {
      showToast({
        type: 'error',
        title: 'Password Too Short',
        message: 'Password must be at least 6 characters.'
      });
      return;
    }

    setLoading(true);
    try {
      await resetPassword({
        email: email.trim().toLowerCase(),
        resetCode: resetCodeInput.trim(),
        newPassword
      });
      setPassword(newPassword);
      setMode('login');
      setStep('request');
      setResetDeliveryInfo(null);
      setResetCodeInput('');
      setResetCooldown(0);
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const isThemeAdmin = role === 'admin';

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 'clamp(12px, 3vw, 24px)',
      position: 'relative',
      background: isThemeAdmin
        ? 'radial-gradient(circle at 50% 20%, #0f172a 0%, #020617 100%)'
        : 'radial-gradient(circle at 50% 20%, #0b1528 0%, #020617 100%)'
    }}>
      {/* Dynamic Glowing Auras */}
      <div style={{
        position: 'absolute',
        top: '15%',
        left: isThemeAdmin ? '60%' : '20%',
        width: '450px',
        height: '450px',
        background: isThemeAdmin
          ? 'radial-gradient(circle, rgba(245, 158, 11, 0.14) 0%, transparent 70%)'
          : 'radial-gradient(circle, rgba(16, 185, 129, 0.16) 0%, transparent 70%)',
        pointerEvents: 'none',
        transition: 'all 0.5s ease'
      }} />

      <div style={{
        position: 'absolute',
        bottom: '15%',
        right: isThemeAdmin ? '60%' : '20%',
        width: '450px',
        height: '450px',
        background: isThemeAdmin
          ? 'radial-gradient(circle, rgba(217, 119, 6, 0.12) 0%, transparent 70%)'
          : 'radial-gradient(circle, rgba(6, 182, 212, 0.14) 0%, transparent 70%)',
        pointerEvents: 'none',
        transition: 'all 0.5s ease'
      }} />

      <div className="glass-panel" style={{
        width: '100%',
        maxWidth: '520px',
        padding: 'clamp(22px, 5vw, 36px) clamp(16px, 4vw, 32px)',
        position: 'relative',
        zIndex: 10,
        borderColor: isThemeAdmin ? 'rgba(245, 158, 11, 0.3)' : 'rgba(16, 185, 129, 0.3)',
        boxShadow: isThemeAdmin
          ? '0 24px 60px rgba(0, 0, 0, 0.8), 0 0 35px rgba(245, 158, 11, 0.15)'
          : '0 24px 60px rgba(0, 0, 0, 0.8), 0 0 35px rgba(16, 185, 129, 0.15)',
        transition: 'all 0.3s ease'
      }}>
        {/* Brand Header */}
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <div style={{
            width: '54px',
            height: '54px',
            borderRadius: '16px',
            background: isThemeAdmin
              ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'
              : 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: isThemeAdmin
              ? '0 8px 24px rgba(245, 158, 11, 0.4)'
              : '0 8px 24px rgba(16, 185, 129, 0.4)',
            marginBottom: '12px'
          }}>
            {isThemeAdmin ? (
              <ShieldCheck size={30} color="#ffffff" />
            ) : (
              <HeartPulse size={30} color="#ffffff" />
            )}
          </div>
          <h1 style={{
            fontSize: '1.9rem',
            color: '#f8fafc',
            marginBottom: '4px',
            fontFamily: 'var(--font-heading)',
            letterSpacing: '-0.02em'
          }}>
            SWASTHYA
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
            {isThemeAdmin
              ? 'Administrative & Platform Oversight Portal'
              : 'Personalized Fitness, Yoga & Wellness Platform'}
          </p>
        </div>

        {/* 1. TOP OPTIONS: LOG IN AS USER OR ADMIN */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '8px',
          background: 'rgba(15, 23, 42, 0.85)',
          border: '1px solid var(--border-glass-bright)',
          borderRadius: '14px',
          padding: '6px',
          marginBottom: '22px'
        }}>
          <button
            type="button"
            onClick={() => handleRoleSwitch('user')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '11px 12px',
              borderRadius: '10px',
              border: role === 'user' ? '1px solid rgba(16, 185, 129, 0.6)' : '1px solid transparent',
              background: role === 'user'
                ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.25) 0%, rgba(6, 182, 212, 0.2) 100%)'
                : 'transparent',
              color: role === 'user' ? '#ffffff' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.88rem',
              cursor: 'pointer',
              boxShadow: role === 'user' ? '0 4px 14px rgba(16, 185, 129, 0.25)' : 'none',
              transition: 'all 0.2s ease'
            }}
          >
            <User size={17} color={role === 'user' ? 'var(--emerald-primary)' : 'currentColor'} />
            <span>Log in as User</span>
          </button>

          <button
            type="button"
            onClick={() => handleRoleSwitch('admin')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '11px 12px',
              borderRadius: '10px',
              border: role === 'admin' ? '1px solid rgba(245, 158, 11, 0.6)' : '1px solid transparent',
              background: role === 'admin'
                ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.25) 0%, rgba(217, 119, 6, 0.2) 100%)'
                : 'transparent',
              color: role === 'admin' ? '#ffffff' : 'var(--text-secondary)',
              fontWeight: 700,
              fontSize: '0.88rem',
              cursor: 'pointer',
              boxShadow: role === 'admin' ? '0 4px 14px rgba(245, 158, 11, 0.25)' : 'none',
              transition: 'all 0.2s ease'
            }}
          >
            <ShieldCheck size={17} color={role === 'admin' ? 'var(--amber-primary)' : 'currentColor'} />
            <span>Log in as Admin</span>
          </button>
        </div>

        {/* FORGOT PASSWORD VIEW */}
        {mode === 'forgot_password' ? (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '18px' }}>
              <button
                type="button"
                onClick={() => { setMode('login'); setStep('request'); }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.85rem'
                }}
              >
                <ArrowLeft size={16} /> Back to Sign In
              </button>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '3px 10px',
                borderRadius: '20px',
                background: isThemeAdmin ? 'rgba(245, 158, 11, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                color: isThemeAdmin ? '#fbbf24' : 'var(--emerald-primary)',
                fontSize: '0.75rem',
                fontWeight: 700,
                marginBottom: '8px'
              }}>
                <KeyRound size={13} />
                <span>Account Recovery</span>
              </div>
              <h2 style={{ fontSize: '1.4rem', color: '#f8fafc', marginBottom: '6px' }}>
                Reset Your Password
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: 1.45 }}>
                {step === 'request'
                  ? `Enter your registered ${isThemeAdmin ? 'administrator' : 'user'} email to receive a password reset verification code.`
                  : 'Enter the 6-digit verification code below along with your new password.'}
              </p>
            </div>

            {step === 'request' ? (
              <form onSubmit={handleRequestCode} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                    Registered Email Address
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Mail size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                    <input
                      type="email"
                      required
                      placeholder={isThemeAdmin ? 'admin@swasthya.edu' : 'athlete@swasthya.edu'}
                      className="input-field"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      style={{ paddingLeft: '38px' }}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary"
                  style={{
                    width: '100%',
                    padding: '12px',
                    background: isThemeAdmin ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' : undefined
                  }}
                >
                  <span>{loading ? 'Sending Verification Email...' : 'Send Verification Code'}</span>
                  <ArrowRight size={16} />
                </button>
              </form>
            ) : (
              <form onSubmit={handleResetSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {/* Email Delivery Status Banner */}
                {resetDeliveryInfo && (
                  <div style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: resetDeliveryInfo.deliveryMode === 'smtp'
                      ? 'rgba(16, 185, 129, 0.12)'
                      : 'rgba(56, 189, 248, 0.12)',
                    border: resetDeliveryInfo.deliveryMode === 'smtp'
                      ? '1px solid rgba(16, 185, 129, 0.35)'
                      : '1px solid rgba(56, 189, 248, 0.35)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                      <CheckCircle2
                        size={18}
                        color={resetDeliveryInfo.deliveryMode === 'smtp' ? 'var(--emerald-primary)' : '#38bdf8'}
                        style={{ flexShrink: 0, marginTop: '2px' }}
                      />
                      <div style={{ fontSize: '0.82rem', color: '#e2e8f0', lineHeight: 1.5 }}>
                        {resetDeliveryInfo.deliveryMode === 'smtp' ? (
                          <>
                            We sent a 6-digit verification code to <strong style={{ color: '#ffffff' }}>{resetDeliveryInfo.email}</strong>. Please check your inbox (and spam folder).
                          </>
                        ) : (
                          <>
                            Test mode (no SMTP configured in <code>server/.env</code>): verification email dispatched for <strong style={{ color: '#ffffff' }}>{resetDeliveryInfo.email}</strong>. Open the inbox preview below to read your 6-digit code.
                          </>
                        )}
                      </div>
                    </div>
                    {resetDeliveryInfo.previewUrl && (
                      <a
                        href={resetDeliveryInfo.previewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          padding: '8px 12px',
                          borderRadius: '8px',
                          background: 'rgba(56, 189, 248, 0.2)',
                          border: '1px solid rgba(56, 189, 248, 0.4)',
                          color: '#bae6fd',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          textDecoration: 'none'
                        }}
                      >
                        <ExternalLink size={14} />
                        <span>Open Sent Email Inbox</span>
                      </a>
                    )}
                  </div>
                )}

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                    6-Digit Verification Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    placeholder="Enter 6-digit code"
                    className="input-field"
                    value={resetCodeInput}
                    onChange={(e) => setResetCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    style={{ textAlign: 'center', letterSpacing: '0.2em', fontSize: '1.1rem', fontWeight: 700 }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                    New Password
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Lock size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="Minimum 6 characters"
                      className="input-field"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      style={{ paddingLeft: '38px', paddingRight: '38px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      style={{
                        position: 'absolute',
                        right: '12px',
                        top: '12px',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer'
                      }}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                    Confirm New Password
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Lock size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="Re-type new password"
                      className="input-field"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      style={{ paddingLeft: '38px' }}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary"
                  style={{
                    width: '100%',
                    padding: '12px',
                    background: isThemeAdmin ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' : undefined
                  }}
                >
                  <span>{loading ? 'Updating Password...' : 'Verify Code & Reset Password'}</span>
                  <CheckCircle2 size={16} />
                </button>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                  <button
                    type="button"
                    onClick={() => { setStep('request'); setResetCodeInput(''); setResetDeliveryInfo(null); }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      padding: 0
                    }}
                  >
                    Change Email
                  </button>
                  <button
                    type="button"
                    disabled={loading || resetCooldown > 0}
                    onClick={handleResendResetCode}
                    style={{
                      background: 'none',
                      border: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      color: resetCooldown > 0 ? 'var(--text-muted)' : (isThemeAdmin ? '#fbbf24' : 'var(--emerald-primary)'),
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: resetCooldown > 0 ? 'default' : 'pointer',
                      padding: 0
                    }}
                  >
                    <RefreshCw size={13} />
                    <span>{resetCooldown > 0 ? `Resend in ${resetCooldown}s` : 'Resend Code'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          /* REGULAR LOGIN & SIGN UP VIEW */
          <div>
            {/* 2. SUB OPTIONS: SIGN IN VS SIGN UP (CREATE ACCOUNT) */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              background: 'rgba(255, 255, 255, 0.05)',
              borderRadius: '10px',
              padding: '4px',
              marginBottom: '20px'
            }}>
              <button
                type="button"
                onClick={() => { setMode('login'); setSignupStep('form'); }}
                style={{
                  padding: '9px',
                  border: 'none',
                  borderRadius: '8px',
                  background: mode === 'login'
                    ? (isThemeAdmin ? 'var(--amber-primary)' : 'var(--emerald-primary)')
                    : 'transparent',
                  color: mode === 'login' ? '#ffffff' : 'var(--text-secondary)',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode('signup')}
                style={{
                  padding: '9px',
                  border: 'none',
                  borderRadius: '8px',
                  background: mode === 'signup'
                    ? (isThemeAdmin ? 'var(--amber-primary)' : 'var(--emerald-primary)')
                    : 'transparent',
                  color: mode === 'signup' ? '#ffffff' : 'var(--text-secondary)',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                Sign Up (Create Account)
              </button>
            </div>

            {mode === 'signup' && signupStep === 'otp' ? (
              /* OTP VERIFICATION VIEW TO VERIFY EMAIL EXISTENCE */
              <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2px' }}>
                  <button
                    type="button"
                    onClick={() => setSignupStep('form')}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '0.82rem',
                      padding: 0
                    }}
                  >
                    <ArrowLeft size={15} /> Edit Details / Change Email
                  </button>
                  <span style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '12px',
                    background: isThemeAdmin ? 'rgba(245, 158, 11, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                    color: isThemeAdmin ? '#fbbf24' : 'var(--emerald-primary)'
                  }}>
                    Email Verification Step
                  </span>
                </div>

                <div style={{
                  padding: '14px 16px',
                  borderRadius: '12px',
                  background: isThemeAdmin ? 'rgba(245, 158, 11, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                  border: isThemeAdmin ? '1px solid rgba(245, 158, 11, 0.35)' : '1px solid rgba(16, 185, 129, 0.35)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Mail size={18} color={isThemeAdmin ? '#fbbf24' : 'var(--emerald-primary)'} />
                    <span style={{ fontWeight: 700, fontSize: '0.92rem', color: '#ffffff' }}>
                      Verify Email Address Exists
                    </span>
                  </div>
                  <p style={{ fontSize: '0.82rem', color: '#cbd5e1', margin: 0, lineHeight: 1.5 }}>
                    To confirm this email address really exists and belongs to you, enter the 6-digit verification OTP sent to <strong style={{ color: '#ffffff' }}>{email}</strong>.
                  </p>

                  {/* Email Delivery Status Banner */}
                  {signupDeliveryInfo && signupDeliveryInfo.deliveryMode === 'smtp' && (
                    <div style={{
                      marginTop: '4px',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      background: 'rgba(16, 185, 129, 0.14)',
                      border: '1px solid rgba(16, 185, 129, 0.35)',
                      fontSize: '0.78rem',
                      color: '#a7f3d0'
                    }}>
                      OTP sent to your inbox. Check Spam/Junk if it does not arrive within a minute.
                    </div>
                  )}
                  {signupDeliveryInfo && signupDeliveryInfo.previewUrl && (
                    <a
                      href={signupDeliveryInfo.previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        marginTop: '4px',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        background: 'rgba(56, 189, 248, 0.18)',
                        border: '1px solid rgba(56, 189, 248, 0.4)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        color: '#bae6fd',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        textDecoration: 'none'
                      }}
                    >
                      <ExternalLink size={14} />
                      <span>Open Sent Email Inbox (Test Mode)</span>
                    </a>
                  )}
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                    Enter 6-Digit Email OTP
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    placeholder="e.g. 123456"
                    className="input-field"
                    value={signupOtp}
                    onChange={(e) => setSignupOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    style={{ textAlign: 'center', letterSpacing: '0.25em', fontSize: '1.25rem', fontWeight: 700 }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary"
                  style={{
                    width: '100%',
                    padding: '13px',
                    fontSize: '0.95rem',
                    background: isThemeAdmin ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' : undefined,
                    boxShadow: isThemeAdmin ? '0 4px 18px rgba(245, 158, 11, 0.35)' : undefined
                  }}
                >
                  <span>{loading ? 'Verifying OTP & Creating Account...' : 'Confirm OTP & Complete Registration'}</span>
                  <CheckCircle2 size={16} />
                </button>

                <div style={{ textAlign: 'center', marginTop: '4px' }}>
                  <button
                    type="button"
                    disabled={loading || otpCooldown > 0}
                    onClick={handleResendSignupOtp}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: otpCooldown > 0 ? 'var(--text-muted)' : (isThemeAdmin ? '#fbbf24' : 'var(--emerald-primary)'),
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      cursor: otpCooldown > 0 ? 'default' : 'pointer'
                    }}
                  >
                    {otpCooldown > 0 ? `Resend OTP in ${otpCooldown}s` : 'Resend Verification OTP'}
                  </button>
                </div>
              </form>
            ) : (
              /* Email + Password Form */
              <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {mode === 'signup' && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                        {isThemeAdmin ? 'Administrator Full Name' : 'Full Name'}
                      </label>
                      {name.trim() && (
                        <span style={{
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          color: nameValidation.valid ? 'var(--emerald-primary)' : '#f87171'
                        }}>
                          {nameValidation.valid ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                          <span>{nameValidation.valid ? 'Valid Name' : nameValidation.error}</span>
                        </span>
                      )}
                    </div>
                    <div style={{ position: 'relative' }}>
                      <User size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                      <input
                        type="text"
                        required
                        placeholder={isThemeAdmin ? 'e.g. Dr. Rajesh Sharma' : 'e.g. Riya Sharma'}
                        className="input-field"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        style={{
                          paddingLeft: '38px',
                          borderColor: name.trim() ? (nameValidation.valid ? 'rgba(16, 185, 129, 0.45)' : 'rgba(239, 68, 68, 0.55)') : undefined
                        }}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                      {isThemeAdmin ? 'Administrator Official Email' : 'Email Address'}
                    </label>
                    {email.trim() && (
                      <span style={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        color: !emailValidation.valid
                          ? '#f87171'
                          : domainStatus?.loading
                          ? '#94a3b8'
                          : domainStatus && !domainStatus.valid
                          ? '#f87171'
                          : 'var(--emerald-primary)'
                      }}>
                        {domainStatus?.loading ? (
                          <span>Checking domain...</span>
                        ) : domainStatus && !domainStatus.valid ? (
                          <><AlertCircle size={12} /> {domainStatus.message}</>
                        ) : emailValidation.valid ? (
                          <><CheckCircle2 size={12} /> {domainStatus?.verified ? 'Active Domain (MX)' : 'Valid Format'}</>
                        ) : (
                          <><AlertCircle size={12} /> {emailValidation.error}</>
                        )}
                      </span>
                    )}
                  </div>
                  <div style={{ position: 'relative' }}>
                    <Mail size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                    <input
                      type="email"
                      required
                      placeholder={isThemeAdmin ? 'admin@swasthya.edu' : 'athlete@campus.edu'}
                      className="input-field"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setDomainStatus(null);
                      }}
                      onBlur={handleEmailBlur}
                      style={{
                        paddingLeft: '38px',
                        borderColor: email.trim()
                          ? (emailValidation.valid && (!domainStatus || domainStatus.valid)
                              ? 'rgba(16, 185, 129, 0.45)'
                              : 'rgba(239, 68, 68, 0.55)')
                          : undefined
                      }}
                    />
                  </div>
                </div>

                {/* Personal Details at registration: Phone & Address */}
                {mode === 'signup' && (
                  <>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                          Phone Number (10 Digits Only)
                        </label>
                        <span style={{
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          color: phoneValidation.valid
                            ? 'var(--emerald-primary)'
                            : (phoneDigitsCount > 0 ? '#f59e0b' : 'var(--text-muted)')
                        }}>
                          {phoneValidation.valid ? <CheckCircle2 size={12} /> : (phoneDigitsCount > 0 ? <AlertCircle size={12} /> : null)}
                          <span>
                            Digits: {phoneDigitsCount} / 10 {phoneValidation.valid ? '✓ (Valid 10 Digits)' : '(Must be exactly 10 digits)'}
                          </span>
                        </span>
                      </div>
                      <div style={{ position: 'relative' }}>
                        <Phone size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                        <input
                          type="tel"
                          required
                          maxLength={15}
                          placeholder="e.g. 9876543210 or +91 98765 43210"
                          className="input-field"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          style={{
                            paddingLeft: '38px',
                            borderColor: phone.trim()
                              ? (phoneValidation.valid
                                  ? 'rgba(16, 185, 129, 0.45)'
                                  : 'rgba(245, 158, 11, 0.55)')
                              : undefined
                          }}
                        />
                      </div>
                      {phone.trim() && !phoneValidation.valid && (
                        <div style={{ fontSize: '0.73rem', color: '#f87171', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <AlertCircle size={12} />
                          <span>{phoneValidation.error}</span>
                        </div>
                      )}
                    </div>

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                          Residential Address / Campus Hostel Location
                        </label>
                        <span style={{
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          color: addressValidation.valid ? 'var(--emerald-primary)' : (address.trim().length > 0 ? '#f59e0b' : 'var(--text-muted)')
                        }}>
                          {addressValidation.valid ? <CheckCircle2 size={12} /> : (address.trim().length > 0 ? <AlertCircle size={12} /> : null)}
                          <span>{address.trim().length} chars (Min 10)</span>
                        </span>
                      </div>
                      <div style={{ position: 'relative' }}>
                        <MapPin size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                        <input
                          type="text"
                          required
                          placeholder="e.g. Hostel 4, Room 204, North Campus, New Delhi"
                          className="input-field"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          style={{
                            paddingLeft: '38px',
                            borderColor: address.trim()
                              ? (addressValidation.valid
                                  ? 'rgba(16, 185, 129, 0.45)'
                                  : 'rgba(245, 158, 11, 0.55)')
                              : undefined
                          }}
                        />
                      </div>
                      {address.trim() && !addressValidation.valid && (
                        <div style={{ fontSize: '0.73rem', color: '#f87171', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <AlertCircle size={12} />
                          <span>{addressValidation.error}</span>
                        </div>
                      )}
                    </div>
                  </>
                )}

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                      {isThemeAdmin ? 'Master Password' : 'Password'}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => { setMode('forgot_password'); setStep('request'); }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: isThemeAdmin ? '#fbbf24' : 'var(--emerald-primary)',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          padding: 0
                        }}
                      >
                        Forgot Password?
                      </button>
                    )}
                  </div>

                  <div style={{ position: 'relative' }}>
                    <Lock size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="••••••••••••"
                      className="input-field"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      style={{ paddingLeft: '38px', paddingRight: '38px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      style={{
                        position: 'absolute',
                        right: '12px',
                        top: '12px',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer'
                      }}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                {mode === 'signup' && (
                  <div>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                      Confirm Password
                    </label>
                    <div style={{ position: 'relative' }}>
                      <Lock size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        placeholder="Re-enter your password"
                        className="input-field"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        style={{ paddingLeft: '38px' }}
                      />
                    </div>
                  </div>
                )}

                {mode === 'signup' && isThemeAdmin && (
                  <div>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#fbbf24', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '6px' }}>
                      <KeyRound size={14} /> Master Clearance Key (Optional Verification)
                    </label>
                    <input
                      type="password"
                      placeholder="SWASTHYA-SECURE-2026"
                      className="input-field"
                      value={adminKey}
                      onChange={(e) => setAdminKey(e.target.value)}
                      style={{ borderColor: 'rgba(245, 158, 11, 0.4)' }}
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary"
                  style={{
                    width: '100%',
                    padding: '12px',
                    marginTop: '6px',
                    fontSize: '0.95rem',
                    background: isThemeAdmin ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' : undefined,
                    boxShadow: isThemeAdmin ? '0 4px 18px rgba(245, 158, 11, 0.35)' : undefined
                  }}
                >
                  <span>
                    {mode === 'signup'
                      ? (loading ? 'Sending Verification OTP...' : (isThemeAdmin ? 'Verify Email & Register Admin' : 'Verify Email & Create Account'))
                      : (isThemeAdmin ? 'Sign In as Administrator' : 'Sign In as User')}
                  </span>
                  <ArrowRight size={16} />
                </button>
              </form>
            )}

            {/* Google OAuth SSO Section (Opens Google's real account chooser popup when GOOGLE_CLIENT_ID is set) */}
            <div style={{ marginTop: '16px' }}>
              <button
                type="button"
                onClick={handleGoogleButtonClick}
                disabled={loading}
                className="btn-secondary"
                style={{
                  width: '100%',
                  padding: '11px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '10px',
                  borderColor: isThemeAdmin ? 'rgba(245, 158, 11, 0.3)' : undefined
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
                <span>
                  {isThemeAdmin ? 'Admin Google Workspace SSO' : 'Continue with Google'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* GOOGLE ACCOUNT CHOOSER MODAL */}
      {showGoogleModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100,
          padding: '20px'
        }}>
          <div style={{
            background: '#182234',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            borderRadius: '16px',
            width: '100%',
            maxWidth: '440px',
            padding: '28px 24px',
            boxShadow: '0 25px 60px rgba(0, 0, 0, 0.8), 0 0 30px rgba(66, 133, 244, 0.25)',
            position: 'relative'
          }}>
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <svg width="28" height="28" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
                <div>
                  <h3 style={{ fontSize: '1.15rem', color: '#f8fafc', fontWeight: 700 }}>
                    Choose an account
                  </h3>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    to continue to <strong style={{ color: '#38bdf8' }}>SWASTHYA</strong>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGoogleModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Setup Notice when Google OAuth Client ID is not configured */}
            {!googleClientId && (
              <div style={{
                marginBottom: '14px',
                padding: '12px',
                borderRadius: '10px',
                background: 'rgba(245, 158, 11, 0.1)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                fontSize: '0.76rem',
                color: '#fde68a',
                lineHeight: 1.5
              }}>
                <div style={{ fontWeight: 700, color: '#fbbf24', marginBottom: '4px' }}>
                  Enable the real Google &ldquo;Choose an account&rdquo; popup (like Canva)
                </div>
                <div>
                  1. Open{' '}
                  <a
                    href="https://console.cloud.google.com/apis/credentials"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: '#7dd3fc', textDecoration: 'underline' }}
                  >
                    Google Cloud Console → Credentials
                  </a>{' '}
                  and create an <strong>OAuth 2.0 Client ID (Web application)</strong>.
                </div>
                <div>
                  2. Add Authorized JavaScript origin:{' '}
                  <code style={{ color: '#fff', background: 'rgba(0,0,0,0.35)', padding: '1px 5px', borderRadius: '4px' }}>{window.location.origin}</code>
                </div>
                <div>
                  3. Paste the Client ID into <code>client/.env</code> (<code>VITE_GOOGLE_CLIENT_ID=...</code>) and <code>server/.env</code> (<code>GOOGLE_CLIENT_ID=...</code>), then restart the servers.
                </div>
              </div>
            )}

            {/* Account List */}
            {!isEnteringCustomGoogle ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {browserGoogleAccounts.length > 0 ? (
                  browserGoogleAccounts.map((acc, index) => (
                    <div
                      key={index}
                      onClick={() => handleSelectGoogleAccount(acc)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '14px',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        background: 'rgba(255, 255, 255, 0.04)',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        position: 'relative'
                      }}
                      className="hover-bg"
                    >
                      <img
                        src={acc.avatarUrl}
                        alt={acc.name}
                        style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          border: '2px solid rgba(66, 133, 244, 0.5)'
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.92rem', color: '#f8fafc' }}>
                          {acc.name}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {acc.email}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#38bdf8', marginTop: '2px' }}>
                          {acc.badge || 'Logged in on this browser'}
                        </div>
                      </div>

                      {/* Remove account from browser button */}
                      <button
                        type="button"
                        title="Remove from this device"
                        onClick={(e) => removeAccountFromBrowser(acc.email, e)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--text-muted)',
                          cursor: 'pointer',
                          padding: '6px',
                          borderRadius: '6px'
                        }}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))
                ) : (
                  <div style={{
                    padding: '24px 16px',
                    textAlign: 'center',
                    background: 'rgba(255, 255, 255, 0.02)',
                    borderRadius: '12px',
                    border: '1px dashed rgba(255, 255, 255, 0.15)'
                  }}>
                    <div style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '50%',
                      background: 'rgba(66, 133, 244, 0.15)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#38bdf8',
                      marginBottom: '10px'
                    }}>
                      <Mail size={22} />
                    </div>
                    <div style={{ fontWeight: 600, color: '#f8fafc', fontSize: '0.92rem', marginBottom: '4px' }}>
                      No Google accounts currently saved in this browser
                    </div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginBottom: '16px' }}>
                      Add your Google account below to sign in and save it to this device.
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsEnteringCustomGoogle(true)}
                      className="btn-primary"
                      style={{
                        padding: '10px 18px',
                        fontSize: '0.85rem',
                        background: 'linear-gradient(135deg, #4285F4 0%, #1a73e8 100%)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      <Plus size={16} />
                      <span>Add Google Account</span>
                    </button>
                  </div>
                )}

                {/* Option to add an account if some accounts exist */}
                {browserGoogleAccounts.length > 0 && (
                  <div
                    onClick={() => setIsEnteringCustomGoogle(true)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '14px',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px dashed rgba(255, 255, 255, 0.25)',
                      cursor: 'pointer',
                      marginTop: '4px',
                      background: 'rgba(66, 133, 244, 0.05)'
                    }}
                    className="hover-bg"
                  >
                    <div style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '50%',
                      background: 'rgba(66, 133, 244, 0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#38bdf8'
                    }}>
                      <Plus size={20} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#f8fafc' }}>
                        Add an account / Use another account
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        Sign in with any Gmail or Google Workspace ID
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Custom Google Email Form */
              <form onSubmit={handleCustomGoogleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Enter your Google Workspace or Gmail account:
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                    Google Email Address
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Mail size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                    <input
                      type="email"
                      required
                      placeholder="e.g. yourname@gmail.com"
                      className="input-field"
                      value={customGoogleEmail}
                      onChange={(e) => setCustomGoogleEmail(e.target.value)}
                      style={{ paddingLeft: '38px' }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                    Display Name (Optional)
                  </label>
                  <div style={{ position: 'relative' }}>
                    <User size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                    <input
                      type="text"
                      placeholder="e.g. Alex Yadav"
                      className="input-field"
                      value={customGoogleName}
                      onChange={(e) => setCustomGoogleName(e.target.value)}
                      style={{ paddingLeft: '38px' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setIsEnteringCustomGoogle(false)}
                    className="btn-secondary"
                    style={{ flex: 1, padding: '10px' }}
                  >
                    Back to Accounts
                  </button>

                  <button
                    type="submit"
                    className="btn-primary"
                    style={{
                      flex: 1.4,
                      padding: '10px',
                      background: 'linear-gradient(135deg, #4285F4 0%, #1a73e8 100%)'
                    }}
                  >
                    Continue with Google
                  </button>
                </div>
              </form>
            )}

            <div style={{ textAlign: 'center', marginTop: '18px', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              To continue, Google will share your name, email address, and profile picture with SWASTHYA.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
