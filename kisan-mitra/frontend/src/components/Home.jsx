import { useEffect, useState } from "react";
import SchemeCard from "./SchemeCard.jsx";

const PROFILE_FIELDS = ["name", "phone", "state", "district", "village", "occ", "land", "landdoc", "age", "inc", "tax", "govt", "bank"];

function ApplicationEntry({ application, scheme, lang, t, canWrite, onUpdate, onRemove }) {
  const [status, setStatus] = useState(application.status);
  const [reference, setReference] = useState(application.reference || "");
  const [renewalDate, setRenewalDate] = useState(application.renewal_date || "");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const id = application.scheme_id.replace(/[^A-Za-z0-9_-]/g, "-");

  useEffect(() => {
    setStatus(application.status);
    setReference(application.reference || "");
    setRenewalDate(application.renewal_date || "");
  }, [application]);

  const save = async event => {
    event.preventDefault();
    if (!canWrite || saving) return;
    setSaving(true);
    try { await onUpdate(application.scheme_id, { status, reference, renewal_date: renewalDate }); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    if (!canWrite || removing) return;
    setRemoving(true);
    try { await onRemove(application.scheme_id); }
    finally { setRemoving(false); }
  };

  return (
    <article className="tracker-entry">
      <h3>{scheme?.name[lang] || scheme?.name.en || application.scheme_id}</h3>
      <form className="tracker-form" onSubmit={save}>
        <label htmlFor={`tracker-status-${id}`}>{t("applicationStatus")}</label>
        <select id={`tracker-status-${id}`} value={status} disabled={!canWrite}
          onChange={event => setStatus(event.target.value)}>
          <option value="saved">{t("statusSaved")}</option>
          <option value="applied">{t("statusApplied")}</option>
          <option value="approved">{t("statusApproved")}</option>
        </select>
        <label htmlFor={`tracker-reference-${id}`}>{t("applicationReference")}</label>
        <input id={`tracker-reference-${id}`} value={reference} maxLength={100} disabled={!canWrite}
          onChange={event => setReference(event.target.value)} />
        <label htmlFor={`tracker-renewal-${id}`}>{t("renewalDate")}</label>
        <input id={`tracker-renewal-${id}`} type="date" value={renewalDate} disabled={!canWrite}
          onChange={event => setRenewalDate(event.target.value)} />
        <div className="tracker-actions">
          <button type="submit" className="alt" disabled={!canWrite || saving}>
            {saving ? t("loading") : t("saveTracking")}
          </button>
          <button type="button" className="link-button" disabled={!canWrite || removing} onClick={remove}>
            {removing ? t("loading") : t("removeSavedScheme")}
          </button>
        </div>
      </form>
    </article>
  );
}

export default function Home({
  schemes, lang, t, cat, setCat, q, setQ, results, P, onCheck,
  applications = [], onSaveScheme, onUpdateApplication, onRemoveApplication, canWrite, ...cardActions
}) {
  const cats = ["all", ...new Set(schemes.map(s => s.cat))];
  const matches = s => (cat === "all" || s.cat === cat) &&
    ((s.name[lang] || s.name.en) + (s.desc[lang] || s.desc.en)).toLowerCase().includes(q.trim().toLowerCase());
  const list = schemes.filter(matches);
  const card = (s, res) => <SchemeCard
    key={s.id} s={s} res={res} lang={lang} t={t}
    application={applications.find(item => item.scheme_id === s.id)}
    onSaveScheme={onSaveScheme} canWrite={canWrite} {...cardActions}
  />;

  const R = results && results.filter(x => matches(x.s));
  const completion = Math.round(PROFILE_FIELDS.filter(k => String(P[k] || "").trim()).length / PROFILE_FIELDS.length * 100);
  return (
    <>
      <section className="card completion-card">
        <div className="completion-heading"><strong>{t("profileCompletion")}</strong><span>{completion}%</span></div>
        <div className="progress-track" role="progressbar" aria-valuenow={completion} aria-valuemin="0" aria-valuemax="100">
          <div className="progress-fill" style={{ width: completion + "%" }} />
        </div>
        {completion < 100 && <p className="hint">{t("completeProfilePrompt")}</p>}
      </section>
      {applications.length > 0 && (
        <section className="card application-tracker">
          <h2>{t("applicationTracker")} <span className="tag">{applications.length}</span></h2>
          <p className="hint">{t("applicationTrackerHelp")}</p>
          <div className="tracker-grid">
            {applications.map(application => (
              <ApplicationEntry
                key={application.scheme_id}
                application={application}
                scheme={schemes.find(item => item.id === application.scheme_id)}
                lang={lang}
                t={t}
                canWrite={canWrite}
                onUpdate={onUpdateApplication}
                onRemove={onRemoveApplication}
              />
            ))}
          </div>
        </section>
      )}
      <input placeholder={"🔎 " + t("search")} value={q} onChange={e => setQ(e.target.value)} />
      <div className="chips">
        {cats.map(c => (
          <button key={c} className={"sm " + (c === cat ? "" : "alt")} onClick={() => setCat(c)}>
            {c === "all" ? t("all") : t("cat_" + c)}
          </button>
        ))}
      </div>
      <button type="button" className="full" onClick={onCheck}>✅ {t("check")}</button>
      <main className="scheme-results">
        {R ? (
          <>
            <section>
              <h3 className="grid-section-title">{t("elig")}</h3>
              <div className="scheme-grid">{R.filter(x => x.r.ok).map(x => card(x.s, x.r))}</div>
            </section>
            <section>
              <h3 className="grid-section-title">{t("noelig")}</h3>
              <div className="scheme-grid">{R.filter(x => !x.r.ok).map(x => card(x.s, x.r))}</div>
            </section>
            {!R.length && <p className="hint">{t("noResults")}</p>}
          </>
        ) : list.length ? <div className="scheme-grid">{list.map(s => card(s))}</div> : <p className="hint">{t("noResults")}</p>}
      </main>
    </>
  );
}
