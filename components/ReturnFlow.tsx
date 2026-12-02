"use client";

import { useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { formatRange } from "@/lib/dates";
import { LOAN_LABEL, formatMoney, isValidPhone } from "@/lib/labels";

type Mine = {
  id: string;
  code: string;
  productName: string;
  price: number;
  deposit?: number;
  status: string;
  startDate?: string;
  endDate?: string;
  returnPhoto?: string;
};

export function ReturnFlow() {
  const [phone, setPhone] = useState("");
  const [loans, setLoans] = useState<Mine[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [done, setDone] = useState("");

  async function lookup(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setDone("");
    if (!isValidPhone(phone)) {
      setError("צריך את אותו מספר טלפון שמילאתם בשריון");
      return;
    }
    const res = await fetch(`/api/my-loans?phone=${encodeURIComponent(phone)}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "החיפוש נכשל");
      return;
    }
    setLoans(data.loans);
  }

  async function sendBack(loanId: string, file: File | undefined) {
    setError("");
    if (!file) {
      setError("בהחזרה חובה לצלם את המוצר ולהעלות את התמונה");
      return;
    }
    setBusyId(loanId);
    const form = new FormData();
    form.set("loanId", loanId);
    form.set("phone", phone);
    form.set("photo", file);
    const res = await fetch("/api/returns", { method: "POST", body: form });
    const data = await res.json();
    setBusyId("");
    if (!res.ok) {
      setError(data.error || "ההחזרה נכשלה");
      return;
    }
    setDone(`${data.loan.productName} סומן כהוחזר.`);
    const refresh = await fetch(`/api/my-loans?phone=${encodeURIComponent(phone)}`, { cache: "no-store" });
    const next = await refresh.json();
    setLoans(next.loans || []);
  }

  return (
    <main className="shell">
      <SiteHeader />
      <section className="hero">
        <h1>החזרת פריט</h1>
        <p>מאתרים לפי הטלפון מהשריון. אפשר להחזיר רק פריט שכבר נלקח, וצריך לצרף צילום שלו.</p>
      </section>
      <form className="panel" onSubmit={lookup}>
        <label className="field">
          <span>טלפון</span>
          <input value={phone} onChange={(event) => setPhone(event.target.value)} inputMode="tel" placeholder="0500000000" />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="btn primary" style={{ marginTop: 12 }}>חיפוש השאלות</button>
      </form>
      {done && <div className="note">{done}</div>}
      <div style={{ marginTop: 14 }}>
        {loans?.length === 0 && <p>לא נמצאו השאלות למספר הזה.</p>}
        {loans?.map((loan) => (
          <article className="loan" key={loan.id}>
            <header>
              <div>
                <strong>{loan.productName}</strong>
                <div className="muted">קוד {loan.code} · {formatRange(loan.startDate, loan.endDate)} · השאלה {formatMoney(loan.price)} · פיקדון {formatMoney(loan.deposit || 0)} חוזר בהחזרה</div>
              </div>
              <span className={`stamp s-${loan.status}`}>{LOAN_LABEL[loan.status] || loan.status}</span>
            </header>
            {loan.status === "borrowed" ? (
              <ReturnPhoto busy={busyId === loan.id} onSend={(file) => sendBack(loan.id, file)} />
            ) : loan.status === "returned" && loan.returnPhoto ? (
              <img className="thumb" src={loan.returnPhoto} alt="תמונת ההחזרה" />
            ) : (
              <p className="muted">את הפריט הזה עדיין אי אפשר להחזיר. קודם המנהל מאשר תשלום ומוסר אותו.</p>
            )}
            {busyId === loan.id && <p>מעלים את התמונה...</p>}
          </article>
        ))}
      </div>
    </main>
  );
}

function ReturnPhoto({ busy, onSend }: { busy: boolean; onSend: (file: File) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");

  return (
    <div>
      <label className="field">
        <span>צילום המוצר בהחזרה</span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(event) => {
            const next = event.target.files?.[0] ?? null;
            setFile(next);
            setPreview(next ? URL.createObjectURL(next) : "");
          }}
        />
      </label>
      {preview && <img className="thumb" src={preview} alt="תצוגה לפני שליחה" />}
      <button className="btn primary" type="button" disabled={!file || busy} onClick={() => file && onSend(file)}>
        {busy ? "שולחים..." : "שליחת ההחזרה"}
      </button>
    </div>
  );
}
