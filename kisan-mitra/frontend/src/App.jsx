import { useCallback, useEffect, useRef, useState } from "react";
import {
  api, clearOfflinePrivateCache, consumePrivateOfflineCacheUse, getOfflineCachedData, getToken,
  hasOfflineProfileCache, setToken, setUnauthorizedHandler
} from "./api.js";
import { makeT } from "./i18n.js";
import { evalScheme, detailsText } from "./utils.js";
import Auth from "./components/Auth.jsx";
import Home from "./components/Home.jsx";
import SchemeDetail from "./components/SchemeDetail.jsx";
import Profile from "./components/Profile.jsx";
import Loans from "./components/Loans.jsx";
import Chat from "./components/Chat.jsx";

export default function App() {
  const [lang, setLang] = useState(localStorage.getItem("lang") || "en");
  const [theme, setTheme] = useState(localStorage.getItem("theme") || "auto");
  const [includeBankInCopy, setIncludeBankInCopy] = useState(localStorage.getItem("includeBankInCopy") === "true");
  const [offlinePrivateCache, setOfflinePrivateCache] = useState(localStorage.getItem("offlinePrivateCache") === "true");
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isSyncing, setIsSyncing] = useState(false);
  const [offlineSession, setOfflineSession] = useState(false);
  const [token, setTok] = useState(getToken());
  const [tab, setTab] = useState("home");
  const [cur, setCur] = useState(null);          // scheme id whose documents are open
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);  // eligibility results
  const [schemes, setSchemes] = useState([]);
  const [P, setP] = useState({});                // profile
  const [accountLinks, setAccountLinks] = useState(null);
  const [applications, setApplications] = useState([]);
  const [L, setL] = useState([]);                // loans
  const [C, setC] = useState({});                // document checklist
  const [msgs, setMsgs] = useState([]);          // BhoomiBot chat
  const [busy, setBusy] = useState(false);
  const [gcid, setGcid] = useState("");
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const [emailLinkToken, setEmailLinkToken] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get("link-email") || ""
  );
  const [isConfirmingEmailLink, setIsConfirmingEmailLink] = useState(false);
  const [isDeletingData, setIsDeletingData] = useState(false);
  const confirmResolver = useRef(null);

  const t = makeT(lang);
  const canWrite = isOnline && !offlineSession;
  const showAuthBackground = ready && !token && !emailLinkToken;
  const notify = message => setToast(message);
  const fail = e => notify(e.message);
  const confirm = message => new Promise(resolve => {
    confirmResolver.current = resolve;
    setConfirmation(message);
  });
  const resolveConfirmation = value => {
    setConfirmation(null);
    if (confirmResolver.current) confirmResolver.current(value);
    confirmResolver.current = null;
  };

  const clearLocalSession = useCallback(() => {
    setToken(false); setTok(false); setOfflineSession(false); setP({}); setAccountLinks(null); setL([]); setC({});
    setApplications([]); setMsgs([]); setResults(null); setTab("home"); setCur(null);
    clearOfflinePrivateCache();
  }, []);
  const logout = useCallback(() => {
    clearLocalSession();
    api("/auth/logout", "POST").catch(error => setToast(error.message));
  }, [clearLocalSession]);
  useEffect(() => { setUnauthorizedHandler(clearLocalSession); }, [clearLocalSession]);
  useEffect(() => {
    document.body.classList.toggle("login-page", showAuthBackground);
    return () => document.body.classList.remove("login-page");
  }, [showAuthBackground]);
  useEffect(() => { document.documentElement.lang = lang; localStorage.setItem("lang", lang); }, [lang]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);
  useEffect(() => { localStorage.setItem("includeBankInCopy", String(includeBankInCopy)); }, [includeBankInCopy]);

  const load = async (fetchFromServer = true) => {
    if (!fetchFromServer) {
      consumePrivateOfflineCacheUse();
      const profile = getOfflineCachedData("/profile");
      if (profile === undefined) throw new Error(t("offlineCacheMissing"));
      setP(profile);
      setL(getOfflineCachedData("/loans") || []);
      setC(getOfflineCachedData("/checklist") || {});
      setApplications(getOfflineCachedData("/applications") || []);
      setAccountLinks(null);
      return false;
    }
    const [p, l, c, links, tracked] = await Promise.all([
      api("/profile"), api("/loans"), api("/checklist"), api("/account/links"), api("/applications")
    ]);
    setP(p); setL(l); setC(c); setAccountLinks(links); setApplications(tracked);
    const usedOfflineCache = consumePrivateOfflineCacheUse();
    if (usedOfflineCache) {
      setIsOnline(false);
      setOfflineSession(true);
    }
    return usedOfflineCache;
  };

  const syncNow = async () => {
    if (!token || isSyncing) return;
    setIsSyncing(true);
    try {
      await api("/auth/session");
      const usedOfflineCache = await load(true);
      setIsOnline(!usedOfflineCache);
      setOfflineSession(usedOfflineCache);
    } catch (error) {
      if (error.status !== 401) {
        setIsOnline(false);
        fail(error);
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const enterOfflineSession = async () => {
    if (!offlinePrivateCache || !hasOfflineProfileCache()) return false;
    setToken(true); setTok(true); setOfflineSession(true);
    setIsOnline(false);
    try {
      await load(false);
      return true;
    } catch (error) {
      clearLocalSession();
      return false;
    }
  };

  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      setIsSyncing(false);
    };
    const handleOnline = async () => {
      setIsOnline(true);
      if (!token) return;
      setIsSyncing(true);
      try {
        await api("/auth/session");
        const usedOfflineCache = await load(true);
        setIsOnline(!usedOfflineCache);
        setOfflineSession(usedOfflineCache);
      } catch (error) {
        if (error.status !== 401) {
          setIsOnline(false);
          fail(error);
        }
      } finally {
        setIsSyncing(false);
      }
    };
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [token]);

  useEffect(() => {
    (async () => {
      try { setGcid((await api("/config")).googleClientId || ""); } catch (e) { /* ignore */ }
      try { setSchemes(await api("/schemes")); } catch (e) { /* ignore */ }
      try {
        await api("/auth/session");
        setToken(true); setTok(true);
        await load();
      } catch (sessionError) {
        if (sessionError.status === 401) {
          try {
            await api("/auth/refresh", "POST");
            setToken(true); setTok(true); setOfflineSession(false);
            await load(true);
          } catch (refreshError) {
            if (refreshError.status !== 401) {
              if (!(await enterOfflineSession())) {
                notify(refreshError.message);
                clearLocalSession();
              }
            } else {
              clearLocalSession();
            }
          }
        } else if (!(await enterOfflineSession())) {
          notify(sessionError.message);
          clearLocalSession();
        }
      }
      setReady(true);
    })();
  }, []); // eslint-disable-line

  const onLoggedIn = async d => {
    setToken(true); setTok(true); setOfflineSession(false);
    await load(true);
    setTab(d.isNew ? "prof" : "home");
  };

  const saveProfile = async o => {
    if (!canWrite) throw new Error(t("offlineReadOnly"));
    await api("/profile", "PUT", o);
    setP(o); setTab("home");
  };
  const deleteData = async () => {
    if (isDeletingData) return;
    if (!canWrite) { notify(t("offlineReadOnly")); return; }
    setIsDeletingData(true);
    try {
      if (!(await confirm(t("delq")))) return;
      await api("/account", "DELETE");
      clearLocalSession();
    }
    catch (e) { fail(e); }
    finally { setIsDeletingData(false); }
  };
  const confirmEmailLink = async () => {
    if (!emailLinkToken || isConfirmingEmailLink) return;
    setIsConfirmingEmailLink(true);
    try {
      await api("/account/link/email/confirm", "POST", { token: emailLinkToken });
      setEmailLinkToken("");
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      notify(t("emailLinkConfirmed"));
      if (token) await load();
    } catch (error) {
      fail(error);
    } finally {
      setIsConfirmingEmailLink(false);
    }
  };
  const dismissEmailLink = () => {
    setEmailLinkToken("");
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  };

  const runCheck = () => {
    if (!P.name || !P.occ) { notify(t("fill")); setTab("prof"); return; }
    setResults(schemes.map(s => ({ s, r: evalScheme(s, P) })).sort((a, b) => b.r.ok - a.r.ok));
  };

  useEffect(() => {
    if (schemes.length && P.name && P.occ) {
      setResults(schemes.map(s => ({ s, r: evalScheme(s, P) })).sort((a, b) => b.r.ok - a.r.ok));
    } else {
      setResults(null);
    }
  }, [P, schemes]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const tick = (k, v) => {
    if (!canWrite) { notify(t("offlineReadOnly")); return; }
    setC(o => { const n = { ...o }; if (v) n[k] = true; else delete n[k]; return n; });
    api("/checklist", "PUT", { item: k, done: v }).catch(fail);
  };

  const saveScheme = async schemeId => {
    if (!canWrite) { notify(t("offlineReadOnly")); return false; }
    try {
      const application = await api(`/applications/${encodeURIComponent(schemeId)}`, "PUT", { status: "saved" });
      setApplications(current => [...current.filter(item => item.scheme_id !== application.scheme_id), application]);
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  };
  const updateApplication = async (schemeId, changes) => {
    if (!canWrite) { notify(t("offlineReadOnly")); return false; }
    try {
      const application = await api(`/applications/${encodeURIComponent(schemeId)}`, "PUT", changes);
      setApplications(current => current.map(item => item.scheme_id === application.scheme_id ? application : item));
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  };
  const removeApplication = async schemeId => {
    if (!canWrite) { notify(t("offlineReadOnly")); return false; }
    try {
      await api(`/applications/${encodeURIComponent(schemeId)}`, "DELETE");
      setApplications(current => current.filter(item => item.scheme_id !== schemeId));
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  };

  const updateOfflineCache = enabled => {
    if (!canWrite) { notify(t("offlineReadOnly")); return; }
    try {
      localStorage.setItem("offlinePrivateCache", String(enabled));
    } catch (error) {
      fail(error);
      return;
    }
    setOfflinePrivateCache(enabled);
    if (enabled && canWrite) load(true).catch(fail);
    if (!enabled) clearOfflinePrivateCache();
  };

  const applyTo = async id => {
    if (!canWrite) { notify(t("offlineReadOnly")); return; }
    const s = schemes.find(x => x.id === id);
    let target;
    try {
      target = new URL(s && s.link);
      if (target.protocol !== "https:") throw new Error(t("invalidSchemeUrl"));
    } catch (e) {
      notify(t("invalidSchemeUrl"));
      return;
    }
    try { await navigator.clipboard.writeText(detailsText(P, includeBankInCopy)); notify(t("copied")); }
    catch (e) { notify(t("copyUnavailable")); }
    window.open(target.href, "_blank", "noopener,noreferrer");
  };

  const ask = async (qn, shown) => {
    if (busy || !canWrite) { if (!canWrite) notify(t("offlineReadOnly")); return; }
    const hist = msgs.slice(-8).map(m => ({ role: m.r === "user" ? "user" : "assistant", content: m.q || m.c }));
    setMsgs(m => [...m, { r: "user", c: shown || qn, q: qn }, { r: "ai", c: "" }]);
    setBusy(true); setTab("agent"); setCur(null);
    let reply;
    try { reply = (await api("/chat", "POST", { message: qn, history: hist, lang })).reply; }
    catch (e) { reply = e.message; }
    setMsgs(m => { const c = [...m]; c[c.length - 1] = { r: "ai", c: reply }; return c; });
    setBusy(false);
  };
  const explain = id => {
    const s = schemes.find(x => x.id === id);
    ask('Explain the scheme "' + s.name.en + '" in simple words: what I get, who can apply, documents needed, and whether I look eligible from my profile.',
      "💡 " + (s.name[lang] || s.name.en));
  };

  const cardActions = { onDocs: setCur, onApply: applyTo, onExplain: explain, C };
  const goTab = k => { setTab(k); setCur(null); };

  let body;
  if (!ready) body = <div className="startup-skeleton" aria-label={t("loading")} aria-busy="true">
    <div className="skeleton skeleton-title" /><div className="skeleton skeleton-line" />
    <div className="skeleton skeleton-line short" /><div className="skeleton skeleton-card" />
  </div>;
  else if (emailLinkToken) body = <section className="card email-link-confirm">
    <h2>{t("confirmEmailLink")}</h2>
    <p>{t("confirmEmailLinkHelp")}</p>
    <button className="full" onClick={confirmEmailLink} disabled={isConfirmingEmailLink}>
      {isConfirmingEmailLink ? t("loading") : t("confirm")}
    </button>
    <button className="full alt" onClick={dismissEmailLink}>{t("cancel")}</button>
  </section>;
  else if (!token) body = <Auth t={t} gcid={gcid} onLoggedIn={onLoggedIn} fail={fail} notify={notify} />;
  else if (cur) body = <SchemeDetail s={schemes.find(x => x.id === cur)} lang={lang} t={t} C={C} onTick={tick}
    onBack={() => setCur(null)} onApply={applyTo} onExplain={explain} canWrite={canWrite} />;
  else if (tab === "home") body = <Home schemes={schemes} lang={lang} t={t} cat={cat} setCat={setCat} q={q} setQ={setQ}
    results={results} P={P} onCheck={runCheck} applications={applications} onSaveScheme={saveScheme}
    onUpdateApplication={updateApplication} onRemoveApplication={removeApplication} canWrite={canWrite} {...cardActions} />;
  else if (tab === "loans") body = <Loans t={t} L={L} setL={setL} fail={fail} confirm={confirm} canWrite={canWrite} />;
  else if (tab === "agent") body = <Chat t={t} msgs={msgs} onAsk={ask} busy={busy} lang={lang} canWrite={canWrite} />;
  else body = <Profile t={t} P={P} onSave={saveProfile} onDelete={deleteData} fail={fail} isDeleting={isDeletingData}
    includeBankInCopy={includeBankInCopy} onIncludeBankInCopy={setIncludeBankInCopy}
    accountLinks={accountLinks} gcid={gcid} onUpdated={load} notify={notify} canWrite={canWrite}
    offlinePrivateCache={offlinePrivateCache} onOfflineCacheChange={updateOfflineCache} />;

  const connectionText = !isOnline
    ? offlinePrivateCache && hasOfflineProfileCache() ? t("offlineCachedStatus") : t("offlineStatus")
    : isSyncing ? t("syncingStatus") : t("onlineStatus");

  const navItems = [["home", "🏛️", t("home")], ["loans", "💰", t("loans")], ["agent", "🤖", "BhoomiBot"], ["prof", "👤", t("prof")]];

  return (
    <>
      <header>
        <h1>🌾 {t("app")}</h1>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button type="button" className={`connection-status ${isOnline ? "connected" : "disconnected"}`}
            aria-label={connectionText} title={connectionText} disabled={!token || isSyncing} onClick={syncNow}>
            <span className="connection-dot" aria-hidden="true" />
            <span className="connection-status-text">{connectionText}</span>
          </button>
          {token && <button className="sm alt" onClick={logout}>{t("out")}</button>}
          <select id="languageSelect" name="language" value={lang} onChange={e => setLang(e.target.value)} style={{ width: "auto", margin: 0 }}>
            <option value="en">English</option><option value="te">తెలుగు</option><option value="hi">हिन्दी</option>
          </select>
          <label className="theme-control">
            <span className="sr-only">{t("theme")}</span>
            <select id="themeSelect" name="theme" aria-label={t("theme")} value={theme} onChange={e => setTheme(e.target.value)}>
              <option value="auto">{t("themeAuto")}</option>
              <option value="light">{t("themeLight")}</option>
              <option value="dark">{t("themeDark")}</option>
            </select>
          </label>
        </div>
      </header>
      <div className={"wrap" + (tab === "agent" && token ? " chat-wrap" : "")}>{body}</div>
      {toast && <div className="toast" role="status">{toast}<button className="toast-close" aria-label={t("close")} onClick={() => setToast("")}>×</button></div>}
      {confirmation && <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) resolveConfirmation(false); }}>
        <section className="modal card" role="alertdialog" aria-modal="true" aria-label={t("confirmTitle")}>
          <h2>{t("confirmTitle")}</h2><p>{confirmation}</p>
          <div className="row"><button className="alt" onClick={() => resolveConfirmation(false)}>{t("cancel")}</button>
            <button className="danger" onClick={() => resolveConfirmation(true)}>{t("confirm")}</button></div>
        </section>
      </div>}
      {token && (
        <nav aria-label={t("navigation")}>
          {navItems.map(([k, i, l]) => (
            <button key={k} type="button" className={tab === k && !cur ? "on" : ""} aria-current={tab === k && !cur ? "page" : undefined}
              onClick={() => goTab(k)}>{i}<br />{l}</button>
          ))}
        </nav>
      )}
    </>
  );
}
