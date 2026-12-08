import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Field } from "./Fields.jsx";
import GoogleButton from "./GoogleButton.jsx";

const resetFromHash = () =>
  new URLSearchParams(window.location.hash.slice(1)).get("reset") || "";

const isStrongPassword = password =>
  password.length >= 10 && password.length <= 128 &&
  /[A-Za-z]/.test(password) && /\d/.test(password);

function passwordStrength(password) {
  if (!password) return "";
  if (!isStrongPassword(password)) return "passwordWeak";
  if (password.length >= 14 && /[A-Z]/.test(password) && /[^A-Za-z0-9]/.test(password)) {
    return "passwordStrong";
  }
  return "passwordFair";
}

export default function Auth({ t, gcid, onLoggedIn, fail }) {
  const [tab, setTab] = useState("email");
  const [emailMode, setEmailMode] = useState(() => resetFromHash() ? "reset" : "login");
  const [resetToken, setResetToken] = useState(resetFromHash);
  const [otpSent, setOtpSent] = useState(false);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [consent, setConsent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [demoOtp, setDemoOtp] = useState("");
  const [notice, setNotice] = useState("");
  const isPhone = tab === "otp";
  const strength = passwordStrength(pw);

  useEffect(() => {
    if (!resendSeconds) return undefined;
    const timer = setTimeout(() => setResendSeconds(seconds => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  const needConsent = () => {
    if (consent) return false;
    fail(new Error(t("needconsent")));
    return true;
  };

  const submitEmail = async event => {
    event.preventDefault();
    if (isSubmitting || needConsent()) return;
    if (emailMode === "signup" && !isStrongPassword(pw)) {
      fail(new Error(t("passwordRequirements")));
      return;
    }
    if (emailMode === "signup" && pw !== confirmPw) {
      fail(new Error(t("passwordMismatch")));
      return;
    }
    setIsSubmitting(true);
    try {
      const path = emailMode === "signup" ? "/auth/email/signup" : "/auth/email/login";
      await onLoggedIn(await api(path, "POST", { email, password: pw }));
    } catch (error) {
      fail(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const sendOtp = async () => {
    if (isSubmitting || resendSeconds > 0 || needConsent()) return;
    setIsSubmitting(true);
    setNotice("");
    try {
      const data = await api("/auth/otp/send", "POST", { phone });
      setOtpSent(true);
      setOtp("");
      setResendSeconds(60);
      setDemoOtp(data.devOtp || "");
    } catch (error) {
      fail(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const verifyOtp = async () => {
    if (isSubmitting || needConsent()) return;
    setIsSubmitting(true);
    try {
      const data = await api("/auth/otp/verify", "POST", { phone, otp });
      setOtpSent(false);
      await onLoggedIn(data);
    } catch (error) {
      fail(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const forgotPassword = async event => {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setNotice("");
    try {
      const data = await api("/auth/password/forgot", "POST", { email });
      setNotice(data.message);
    } catch (error) {
      fail(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetPassword = async event => {
    event.preventDefault();
    if (isSubmitting) return;
    if (!isStrongPassword(pw)) {
      fail(new Error(t("passwordRequirements")));
      return;
    }
    if (pw !== confirmPw) {
      fail(new Error(t("passwordMismatch")));
      return;
    }
    setIsSubmitting(true);
    try {
      await api("/auth/password/reset", "POST", { token: resetToken, password: pw });
      setResetToken("");
      setPw("");
      setConfirmPw("");
      setEmailMode("login");
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      setNotice(t("passwordResetDone"));
    } catch (error) {
      fail(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const google = async credential => {
    if (isSubmitting || needConsent()) return;
    setIsSubmitting(true);
    try {
      await onLoggedIn(await api("/auth/google", "POST", { credential }));
    } catch (error) {
      fail(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const submit = event => {
    if (isPhone) {
      event.preventDefault();
      if (otpSent) verifyOtp();
      else sendOtp();
      return;
    }
    if (emailMode === "forgot") return forgotPassword(event);
    if (emailMode === "reset") return resetPassword(event);
    return submitEmail(event);
  };

  const changeNumber = () => {
    setOtpSent(false);
    setOtp("");
    setResendSeconds(0);
    setDemoOtp("");
  };

  const switchEmailMode = mode => {
    if (emailMode === "reset" && mode === "login") {
      setResetToken("");
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    setEmailMode(mode);
    setNotice("");
    setPw("");
    setConfirmPw("");
  };
  const switchTab = mode => {
    setTab(mode);
    if (emailMode !== "reset") {
      setEmailMode("login");
      setNotice("");
    }
  };

  return (
    <form className="card auth-card" onSubmit={submit}>
      <h2 className="title">
        {emailMode === "reset" ? t("resetPassword") : emailMode === "signup" ? t("signup") : emailMode === "forgot" ? t("forgotPassword") : t("loginTitle")}
      </h2>
      <div className="hint" style={{ marginBottom: 12 }}>{t("welcome")}</div>

      {emailMode !== "reset" && (
        <div className="tabs">
          <button type="button" className={isPhone ? "" : "alt"} onClick={() => switchTab("email")}>{t("emailaddr")}</button>
          <button type="button" className={isPhone ? "alt" : ""} onClick={() => switchTab("otp")}>{t("phone")}</button>
        </div>
      )}

      {isPhone && emailMode !== "reset" ? (
        <>
          <label htmlFor="auth-phone">{t("phone")}</label>
          <div className="phone-input">
            <span aria-hidden="true">+91</span>
            <input
              id="auth-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={phone}
              maxLength={10}
              pattern="[0-9]{10}"
              required
              disabled={otpSent}
              aria-describedby={otpSent ? "otp-sent-status" : undefined}
              onChange={event => setPhone(event.target.value.replace(/\D/g, "").slice(0, 10))}
            />
          </div>
          {otpSent && (
            <div className="otp-panel">
              <p id="otp-sent-status" className="hint">{t("otpSentTo")} +91 {phone}</p>
              <label htmlFor="auth-otp">{t("otp")}</label>
              <input
                id="auth-otp"
                name="one-time-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={otp}
                maxLength={6}
                pattern="[0-9]{6}"
                required
                onChange={event => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
              />
              <div className="otp-actions">
                <button type="button" className="alt" disabled={isSubmitting || resendSeconds > 0} onClick={sendOtp}>
                  {resendSeconds ? `${t("resendOtp")} (${resendSeconds}s)` : t("resendOtp")}
                </button>
                <button type="button" className="link-button" onClick={changeNumber}>{t("changeNumber")}</button>
              </div>
            </div>
          )}
          {demoOtp && <div className="demo-otp-banner" role="status">{t("demo")} <strong>{demoOtp}</strong></div>}
        </>
      ) : emailMode === "forgot" ? (
        <>
          <Field label={t("emailaddr")} type="email" autoComplete="email" value={email} onChange={setEmail} required />
          <p className="hint">{t("resetEmailHelp")}</p>
        </>
      ) : (
        <>
          {emailMode !== "reset" && <Field label={t("emailaddr")} type="email" autoComplete="email" value={email} onChange={setEmail} required />}
          <Field
            label={t("pw")}
            type="password"
            autoComplete={emailMode === "signup" || emailMode === "reset" ? "new-password" : "current-password"}
            value={pw}
            onChange={setPw}
            required
            minLength={emailMode === "signup" || emailMode === "reset" ? 10 : undefined}
            maxLength={128}
          />
          {(emailMode === "signup" || emailMode === "reset") && (
            <>
              <p className={"password-strength " + strength}>{t("passwordRequirements")} {strength && <strong>{t(strength)}</strong>}</p>
              <Field
                label={t("confirmPassword")}
                type="password"
                autoComplete="new-password"
                value={confirmPw}
                onChange={setConfirmPw}
                required
                minLength={10}
                maxLength={128}
              />
            </>
          )}
        </>
      )}

      {emailMode !== "forgot" && emailMode !== "reset" && (
        <label className="auth-consent">
          <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
          <span>{t("consent")}</span>
        </label>
      )}

      <button type="submit" className="full" style={{ marginTop: 12 }} disabled={isSubmitting}>
        {isSubmitting
          ? t("loading")
          : emailMode === "forgot"
            ? t("sendResetLink")
            : emailMode === "reset"
              ? t("resetPassword")
              : isPhone
                ? otpSent ? t("verify") : t("send")
                : emailMode === "signup" ? t("signup") : t("login")}
      </button>

      {notice && <p className="inline-notice" role="status">{notice}</p>}

      {!isPhone && emailMode === "login" && (
        <div className="auth-secondary-actions">
          <button type="button" className="link-button" onClick={() => switchEmailMode("forgot")}>{t("forgotPassword")}</button>
          <button type="button" className="link-button" onClick={() => switchEmailMode("signup")}>{t("createAccountPrompt")}</button>
        </div>
      )}
      {!isPhone && emailMode === "signup" && (
        <div className="auth-secondary-actions">
          <button type="button" className="link-button" onClick={() => switchEmailMode("login")}>{t("backToLogin")}</button>
        </div>
      )}
      {(emailMode === "forgot" || emailMode === "reset") && (
        <div className="auth-secondary-actions">
          <button type="button" className="link-button" onClick={() => switchEmailMode("login")}>{t("backToLogin")}</button>
        </div>
      )}

      {!isPhone && (emailMode === "login" || emailMode === "signup") && gcid && (
        <>
          <p className="hint center" style={{ margin: "14px 0 6px" }}>{t("orContinueWith")}</p>
          <div className="google-button-container">
            <GoogleButton
              clientId={gcid}
              onCredential={google}
              label={t("googleContinue")}
              enabled={consent && !isSubmitting}
            />
          </div>
        </>
      )}
    </form>
  );
}
