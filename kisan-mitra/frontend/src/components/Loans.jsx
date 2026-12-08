import { useState } from "react";
import { api } from "../api.js";
import { Field, Select } from "./Fields.jsx";

const today = () => new Date().toISOString().slice(0, 10);
const money = amount => `₹${Number(amount || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const interestFor = loan => {
  const years = Math.max(0, (Date.now() - new Date(loan.date).getTime()) / (365.25 * 864e5));
  if (loan.interest_mode === "compound") {
    const months = years * 12;
    return Number(loan.p) * (Math.pow(1 + Number(loan.r) / 1200, months) - 1);
  }
  return Number(loan.p) * Number(loan.r) / 100 * years;
};
const paidFor = loan => (loan.payments || []).reduce((total, payment) => total + Number(payment.amount), 0);
const csvCell = value => {
  const text = String(value ?? "");
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

function LoanCard({ loan, t, onPay, onEdit, onDelete, deleting, canWrite }) {
  const [amount, setAmount] = useState("");
  const [paying, setPaying] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const interest = interestFor(loan);
  const paid = paidFor(loan);
  const outstanding = Math.max(0, Number(loan.p) + interest - paid);

  const submitPayment = async event => {
    event.preventDefault();
    if (paying || !(Number(amount) > 0)) return;
    setPaying(true);
    try { if (await onPay(loan.id, amount)) setAmount(""); }
    finally { setPaying(false); }
  };

  return (
    <article className="card loan-card">
      <div className="loan-card-heading">
        <div><h3>{loan.who}</h3><span className="hint">{t("borrowedOn")} {loan.date}</span></div>
        <div className="loan-actions">
          <button type="button" className="sm alt" disabled={!canWrite} onClick={() => onEdit(loan)}>{t("edit")}</button>
          <button type="button" className="sm alt" disabled={!canWrite || deleting} onClick={() => onDelete(loan)}>
            {deleting ? t("loading") : t("delete")}
          </button>
        </div>
      </div>
      <p className="loan-detail">{t("prin")}: <strong>{money(loan.p)}</strong> · {Number(loan.r || 0)}% {t("perYear")} · {t(loan.interest_mode === "compound" ? "compound" : "simple")}</p>
      <p className="hint">{t("interest")}: {money(interest)} · {t("paid")}: {money(paid)}</p>
      <h3 className="loan-outstanding">{t("out2")}: {money(outstanding)}</h3>
      <form className="row repayment-entry" onSubmit={submitPayment}>
        <input aria-label={t("repaymentAmount")} type="number" min="1" placeholder={t("repaymentAmount")} value={amount}
          disabled={!canWrite} onChange={event => setAmount(event.target.value)} />
        <button type="submit" className="sm" disabled={!canWrite || paying || !(Number(amount) > 0)}>
          {paying ? t("loading") : t("recordPayment")}
        </button>
      </form>
      <button type="button" className="history-toggle" aria-expanded={historyOpen} onClick={() => setHistoryOpen(open => !open)}>
        {historyOpen ? "−" : "+"} {t("repaymentHistory")} ({(loan.payments || []).length})
      </button>
      {historyOpen && (
        <div className="repayment-history">
          {loan.payments && loan.payments.length ? [...loan.payments].reverse().map(payment => (
            <div className="repayment-row" key={payment.id}><span>{payment.paid_on}</span><strong>{money(payment.amount)}</strong></div>
          )) : <p className="hint">{t("noRepayments")}</p>}
        </div>
      )}
    </article>
  );
}

export default function Loans({ t, L, setL, fail, confirm, canWrite }) {
  const [who, setWho] = useState("");
  const [principal, setPrincipal] = useState("");
  const [rate, setRate] = useState("");
  const [monthlyVaddi, setMonthlyVaddi] = useState("");
  const [interestMode, setInterestMode] = useState("simple");
  const [date, setDate] = useState(today());
  const [editingId, setEditingId] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const totals = L.reduce((summary, loan) => {
    const principalAmount = Number(loan.p);
    const interest = interestFor(loan);
    const paid = paidFor(loan);
    summary.principal += principalAmount;
    summary.interest += interest;
    summary.paid += paid;
    summary.outstanding += Math.max(0, principalAmount + interest - paid);
    return summary;
  }, { principal: 0, interest: 0, paid: 0, outstanding: 0 });

  const resetForm = () => {
    setWho(""); setPrincipal(""); setRate(""); setMonthlyVaddi(""); setInterestMode("simple"); setDate(today()); setEditingId(null);
    setDrawerOpen(false);
  };
  const openNewLoan = () => {
    setWho(""); setPrincipal(""); setRate(""); setMonthlyVaddi(""); setInterestMode("simple"); setDate(today()); setEditingId(null); setDrawerOpen(true);
  };
  const openEditLoan = loan => {
    setWho(loan.who); setPrincipal(String(loan.p)); setRate(String(loan.r));
    setMonthlyVaddi(String(Number(loan.r || 0) / 12)); setInterestMode(loan.interest_mode || "simple"); setDate(loan.date);
    setEditingId(loan.id); setDrawerOpen(true);
  };
  const saveLoan = async event => {
    event.preventDefault();
    if (isSubmitting || !canWrite) return;
    setIsSubmitting(true);
    try {
      const payload = { who, principal, rate, interest_mode: interestMode, taken_on: date };
      if (editingId) await api(`/loans/${editingId}`, "PUT", payload);
      else await api("/loans", "POST", payload);
      setL(await api("/loans"));
      resetForm();
    } catch (error) { fail(error); }
    finally { setIsSubmitting(false); }
  };
  const addPayment = async (id, amount) => {
    if (!canWrite) return false;
    try { await api(`/loans/${id}/payments`, "POST", { amount }); setL(await api("/loans")); return true; }
    catch (error) { fail(error); return false; }
  };
  const deleteLoan = async loan => {
    if (!canWrite || deletingId !== null) return;
    setDeletingId(loan.id);
    try {
      if (!(await confirm(t("deleteLoanConfirm")))) return;
      await api(`/loans/${loan.id}`, "DELETE");
      setL(await api("/loans"));
    } catch (error) { fail(error); }
    finally { setDeletingId(null); }
  };
  const monthlyApr = Number(monthlyVaddi) * 12;
  const effectiveApr = (Math.pow(1 + Number(monthlyVaddi) / 100, 12) - 1) * 100;
  const applyMonthlyVaddi = () => {
    if (Number.isFinite(monthlyApr) && monthlyApr >= 0 && monthlyApr <= 100) setRate(String(monthlyApr));
  };
  const exportCsv = () => {
    const rows = [
      [t("lender"), t("prin"), t("rate"), t("interestMode"), t("interest"), t("totalPaid"), t("out2"), t("date")],
      ...L.map(loan => [
        loan.who, Number(loan.p), Number(loan.r), t(loan.interest_mode === "compound" ? "compound" : "simple"),
        interestFor(loan).toFixed(2), paidFor(loan).toFixed(2),
        Math.max(0, Number(loan.p) + interestFor(loan) - paidFor(loan)).toFixed(2), loan.date
      ])
    ];
    const csv = "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `kisan-mitra-loans-${today()}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      <section className="card totals-card">
        <h2>{t("loanTotals")}</h2>
        <div className="totals-grid">
          <div><span>{t("totalPrincipal")}</span><strong>{money(totals.principal)}</strong></div>
          <div><span>{t("totalInterest")}</span><strong>{money(totals.interest)}</strong></div>
          <div><span>{t("totalPaid")}</span><strong>{money(totals.paid)}</strong></div>
          <div className="total-outstanding"><span>{t("netOutstanding")}</span><strong>{money(totals.outstanding)}</strong></div>
        </div>
        <p className="hint">{t("interestEstimate")}</p>
      </section>
      <div className="loan-export-actions">
        <button type="button" className="alt" onClick={exportCsv} disabled={!L.length}>{t("exportCsv")}</button>
        <button type="button" className="alt" onClick={() => window.print()} disabled={!L.length}>{t("exportPdf")}</button>
      </div>
      <button type="button" className="full" aria-expanded={drawerOpen} disabled={!canWrite && !drawerOpen}
        onClick={drawerOpen ? resetForm : openNewLoan}>
        {drawerOpen ? t("cancel") : "＋ " + t("addloan")}
      </button>
      {drawerOpen && (
        <form className="card loan-form" onSubmit={saveLoan}>
          <h2>{editingId ? t("editLoan") : t("addloan")}</h2>
          <Field label={t("lender")} value={who} onChange={setWho} />
          <Field label={t("prin")} type="number" min="1" step="0.01" value={principal} onChange={setPrincipal} required />
          <Field label={t("rate")} type="number" min="0" max="100" step="0.01" value={rate} onChange={setRate} required />
          <Select label={t("interestMode")} value={interestMode} onChange={setInterestMode}
            options={[["simple", t("simple")], ["compound", t("compound")]]} />
          <section className="vaddi-helper">
            <h3>{t("vaddiConverter")}</h3>
            <p className="hint">{t("vaddiHelp")}</p>
            <Field label={t("monthlyVaddi")} type="number" min="0" max="8.33" step="0.01"
              value={monthlyVaddi} onChange={setMonthlyVaddi} />
            {monthlyVaddi !== "" && Number.isFinite(monthlyApr) && (
              <p className="hint">{t("nominalApr")}: <strong>{monthlyApr.toFixed(2)}%</strong> · {t("effectiveApr")}: <strong>{effectiveApr.toFixed(2)}%</strong></p>
            )}
            <button type="button" className="alt" disabled={!monthlyVaddi || monthlyApr > 100} onClick={applyMonthlyVaddi}>
              {t("useConvertedApr")}
            </button>
          </section>
          <Field label={t("date")} type="date" value={date} onChange={setDate} required />
          {!canWrite && <p className="hint">{t("offlineReadOnly")}</p>}
          <button className="full" disabled={!canWrite || isSubmitting || !who.trim() || !(Number(principal) > 0)}>
            {isSubmitting ? t("loading") : editingId ? t("saveChanges") : t("addloan")}
          </button>
        </form>
      )}
      {L.length ? <div className="loan-grid">{L.map(loan => <LoanCard key={loan.id} loan={loan} t={t} onPay={addPayment}
        onEdit={openEditLoan} onDelete={deleteLoan} deleting={deletingId === loan.id} canWrite={canWrite} />)}</div> : <p className="hint">{t("none")}</p>}
    </>
  );
}
