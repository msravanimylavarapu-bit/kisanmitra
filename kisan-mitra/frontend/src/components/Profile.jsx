import { useEffect, useState } from "react";
import { Field, Select } from "./Fields.jsx";
import AccountLinks from "./AccountLinks.jsx";

const KEYS = ["name", "phone", "state", "district", "village", "occ", "land", "landdoc", "age", "inc", "tax", "govt", "bank"];
const DEFAULTS = { state: "Andhra Pradesh", occ: "farmer", landdoc: "passbook", tax: "no", govt: "no" };

export default function Profile({
  t, P, onSave, onDelete, fail, isDeleting, includeBankInCopy,
  onIncludeBankInCopy, accountLinks, gcid, onUpdated, notify,
  offlinePrivateCache, onOfflineCacheChange, canWrite
}) {
  const [f, setF] = useState({ ...DEFAULTS, ...P });
  const [isSubmitting, setIsSubmitting] = useState(false);
  useEffect(() => setF({ ...DEFAULTS, ...P }), [P]);
  const set = k => v => setF(o => ({ ...o, [k]: v }));
  const yn = [["no", t("no")], ["yes", t("yes")]];

  const save = async event => {
    event.preventDefault();
    if (isSubmitting) return;
    const o = {}; KEYS.forEach(k => o[k] = f[k] ?? "");
    setIsSubmitting(true);
    try { await onSave(o); } catch (e) { fail(e); }
    finally { setIsSubmitting(false); }
  };
  const states = ["Andhra Pradesh", "Telangana", "Karnataka", "Tamil Nadu", "Maharashtra", "Other"];
  const section = (title, children) => <section className="card profile-section"><h3>{title}</h3>{children}</section>;

  return (
    <>
    <form className="profile-form" onSubmit={save}>
      {section(t("personal"), <>
        <Field label={t("name")} value={f.name} onChange={set("name")} />
        <Field label={t("phone")} type="tel" value={f.phone} onChange={set("phone")} />
        <Field label={t("age")} type="number" value={f.age} onChange={set("age")} />
        <Field label={t("district")} value={f.district} onChange={set("district")} />
        <Field label={t("village")} value={f.village} onChange={set("village")} />
      </>)}
      {section(t("farmLand"), <>
        <Select label={t("state")} value={f.state} onChange={set("state")} options={states.map((s, i) => [s, t("state" + i)])} />
        <Select label={t("occ")} value={f.occ} onChange={set("occ")}
          options={[["farmer", t("farmer")], ["tenant", t("tenant")], ["labour", t("labour")], ["other", t("other")]]} />
        <Field label={t("land")} type="number" value={f.land} onChange={set("land")} />
        <Select label={t("landdoc")} value={f.landdoc} onChange={set("landdoc")}
          options={[["passbook", t("docPassbook")], ["pahani", t("docPahani")], ["tenant", t("docTenant")], ["none", t("docNone")]]} />
      </>)}
      {section(t("financial"), <>
        <Field label={t("inc")} type="number" value={f.inc} onChange={set("inc")} />
        <Select label={t("tax")} value={f.tax} onChange={set("tax")} options={yn} />
        <Select label={t("govt")} value={f.govt} onChange={set("govt")} options={yn} />
        <Field label={t("bank")} value={f.bank} onChange={set("bank")} />
        <label className="sensitive-copy-optin">
          <input type="checkbox" checked={includeBankInCopy} onChange={event => onIncludeBankInCopy(event.target.checked)} />
          {t("includeBankCopy")}
        </label>
      </>)}
      <button type="submit" className="full" disabled={isSubmitting || !canWrite}>{isSubmitting ? t("loading") : t("save")}</button>
      <button type="button" className="full alt" style={{ marginTop: 8 }} onClick={onDelete} disabled={isDeleting || !canWrite}>
        🗑 {isDeleting ? t("loading") : t("del")}
      </button>
    </form>
    <section className="card offline-cache-setting">
      <h3>{t("offlinePrivateCacheTitle")}</h3>
      <label className="offline-cache-toggle">
        <input type="checkbox" checked={offlinePrivateCache} disabled={!canWrite}
          onChange={event => onOfflineCacheChange(event.target.checked)} />
        <span>{t("offlinePrivateCacheLabel")}</span>
      </label>
      <p className="hint">{t("offlinePrivateCacheHelp")}</p>
    </section>
    {accountLinks && <AccountLinks
      t={t}
      account={accountLinks}
      gcid={gcid}
      onUpdated={onUpdated}
      notify={notify}
      fail={fail}
      canWrite={canWrite}
    />}
    </>
  );
}
