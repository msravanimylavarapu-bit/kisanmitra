import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Field } from "./Fields.jsx";
import GoogleButton from "./GoogleButton.jsx";

export default function AccountLinks({ t, account, gcid, onUpdated, notify, fail, canWrite }) {
  const [email, setEmail] = useState(account.email || "");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [demoOtp, setDemoOtp] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => setEmail(account.email || ""), [account.email]);
  useEffect(() => {
    if (!resendSeconds) return undefined;
    const timer = setTimeout(() => setResendSeconds(seconds => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  const linkEmail = async event => {
    event.preventDefault();
    if (isSubmitting || !canWrite) return;
    setIsSubmitting(true);
    try {
      await api("/account/link/email", "POST", { email, password });
      setPassword("");
      notify(t("verifyEmailSent"));
    } catch (error) {
      fail(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const sendOtp = async () => {
    if (isSubmitting || !canWrite || resendSeconds > 0) return;
    setIsSubmitting(true);
    try {
      const data = await api("/auth/otp/send", "POST", { phone, purpose: "link" });
      setOtpSent(true);
      setOtp("");
      setDemoOtp(data.devOtp || "");
      setResendSeconds(60);
    } catch (error) {
      fail(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const verifyOtp = async event => {
    event.preventDefault();
    if (isSubmitting || !canWrite) return;
    setIsSubmitting(true);
    try {
      await api("/auth/otp/verify", "POST", { phone, otp, purpose: "link" });
      setOtpSent(false);
      setDemoOtp("");
      await onUpdated();
      notify(t("accountLinkSaved"));
    } catch (error) {
      fail(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const linkGoogle = async credential => {
    if (isSubmitting || !canWrite) return;
    setIsSubmitting(true);
    try {
      await api("/account/link/google", "POST", { credential });
      await onUpdated();
      notify(t("accountLinkSaved"));
    } catch (error) {
      fail(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const changeNumber = () => {
    setOtpSent(false);
    setOtp("");
    setDemoOtp("");
    setResendSeconds(0);
  };

  return (
    <section className="card account-links">
      <h2>{t("linkedAccounts")}</h2>
      <p className="hint">{t("accountLinkHelp")}</p>
      <dl className="account-link-status">
        <div><dt>{t("emailaddr")}</dt><dd>{account.email ? `${account.email} · ${account.hasPassword ? t("linked") : t("noPasswordLogin")}` : t("notLinked")}</dd></div>
        <div><dt>{t("phone")}</dt><dd>{account.phone ? `+91 ${account.phone}` : t("notLinked")}</dd></div>
        <div><dt>Google</dt><dd>{account.hasGoogle ? account.googleEmail || t("linked") : t("notLinked")}</dd></div>
      </dl>

      {!account.hasPassword && (
        <form className="account-link-form" onSubmit={linkEmail}>
          <h3>{t("linkEmail")}</h3>
          <Field
            label={t("emailaddr")}
            type="email"
            autoComplete="email"
            value={email}
            onChange={setEmail}
            required
            disabled={Boolean(account.email) || !canWrite}
          />
          <Field
            label={t("pw")}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
            required
            minLength={10}
            maxLength={128}
            disabled={!canWrite}
          />
          <p className="hint">{t("passwordRequirements")} {t("emailLinkHelp")}</p>
          <button type="submit" className="alt"           disabled={isSubmitting || !canWrite}>
            {isSubmitting ? t("loading") : t("linkEmail")}
          </button>
        </form>
      )}

      {!account.phone && (
        <div className="account-link-form">
          <h3>{t("linkPhone")}</h3>
          {!otpSent ? (
            <>
              <label htmlFor="link-phone">{t("phone")}</label>
              <div className="phone-input">
                <span aria-hidden="true">+91</span>
                <input
                  id="link-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  value={phone}
                  maxLength={10}
                  pattern="[0-9]{10}"
                  required
                  disabled={!canWrite}
                  onChange={event => setPhone(event.target.value.replace(/\D/g, "").slice(0, 10))}
                />
              </div>
              <button type="button" className="alt" disabled={!canWrite || isSubmitting || phone.length !== 10} onClick={sendOtp}>
                {isSubmitting ? t("loading") : t("send")}
              </button>
            </>
          ) : (
            <form onSubmit={verifyOtp}>
              <p className="hint">{t("otpSentTo")} +91 {phone}</p>
              <label htmlFor="link-otp">{t("otp")}</label>
              <input
                id="link-otp"
                name="one-time-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={otp}
                maxLength={6}
                pattern="[0-9]{6}"
                required
                disabled={!canWrite}
                onChange={event => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
              />
              <div className="otp-actions">
                <button type="button" className="alt" disabled={!canWrite || isSubmitting || resendSeconds > 0} onClick={sendOtp}>
                  {resendSeconds ? `${t("resendOtp")} (${resendSeconds}s)` : t("resendOtp")}
                </button>
                <button type="button" className="link-button" onClick={changeNumber}>{t("changeNumber")}</button>
              </div>
              <button type="submit" className="alt" disabled={!canWrite || isSubmitting}>{isSubmitting ? t("loading") : t("verify")}</button>
            </form>
          )}
          {demoOtp && <div className="demo-otp-banner" role="status">{t("demo")} <strong>{demoOtp}</strong></div>}
        </div>
      )}

      {!account.hasGoogle && gcid && (
        <div className="account-link-form">
          <h3>{t("linkGoogle")}</h3>
          <div className="google-button-container">
            <GoogleButton
              clientId={gcid}
              onCredential={linkGoogle}
              label={t("linkGoogle")}
              enabled={canWrite && !isSubmitting}
            />
          </div>
        </div>
      )}
    </section>
  );
}
