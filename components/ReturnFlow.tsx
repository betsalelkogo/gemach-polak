"use client";

import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { formatRange } from "@/lib/dates";
import { LOAN_LABEL, formatMoney, isValidPhone } from "@/lib/labels";
import { clearUser, readUser, saveUser, type SavedUser } from "@/lib/user";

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
  const [user, setUser] = useState<SavedUser | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [ready, setReady] = useState(false);
  const [loans, setLoans] = useState<Mine[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [done, setDone] = useState("");

  async function loadMine(saved: SavedUser) {
    const res = await fetch(`/api/my-loans?phone=${encodeURIComponent(saved.phone)}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "החיפוש נכשל");
      return;
    }
    setLoans(data.loans);
  }

  useEffect(() => {
    const saved = readUser();
    setUser(saved);
    setReady(true);
    if (saved) {
      setName(saved.name);
      setPhone(saved.phone);
      void loadMine(saved);
    }
  }, []);

  async function enter(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setDone("");
    if (name.trim().length < 2) {
      setError("צריך למלא שם");
      return;
    }
    if (!isValidPhone(phone)) {
      setError("צריך מספר טלפון ישראלי");
      return;
    }
    const res = await fetch("/api/borrowers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, phone }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "הרישום נכשל");
      return;
    }
    const saved = { name: data.borrower.name as string, phone: data.borrower.phone as string };
    saveUser(saved);
    setUser(saved);
    await loadMine(saved);
  }

  async function cancelReservation(loanId: string) {
    setError("");
    setBusyId(loanId);
    const res = await fetch("/api/reservations/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ loanId, phone }),
    });
    const data = await res.json();
    setBusyId("");
    if (!res.ok) {
      setError(data.error || "הביטול נכשל");
      return;
    }
    setDone(`${data.loan.productName} בוטל, והתאריכים פנויים שוב.`);
    if (user) await loadMine(user);
  }

  async function pickup(loanId: string) {
    if (!user) return;
    setError("");
    setBusyId(loanId);
    const res = await fetch("/api/reservations/pickup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ loanId, phone: user.phone }),
    });
    const data = await res.json();
    setBusyId("");
    if (!res.ok) {
      setError(data.error || "הלקיחה נכשלה");
      return;
    }
    setDone(`${data.loan.productName} סומן כנלקח.`);
    await loadMine(user);
  }

  async function sendBack(loanId: string, file: File | undefined) {
    setError("");
    if (!file) {
      setError("בהחזרה חובה להעלות תמונה של המוצר");
      return;
    }
    setBusyId(loanId);
    const form = new FormData();
    form.set("loanId", loanId);
    form.set("phone", user?.phone || phone);
    form.set("photo", file);
    const res = await fetch("/api/returns", { method: "POST", body: form });
    const data = await res.json();
    setBusyId("");
    if (!res.ok) {
      setError(data.error || "ההחזרה נכשלה");
      return;
    }
    setDone(`${data.loan.productName} סומן כהוחזר.`);
    if (user) await loadMine(user);
  }

  return (
    <>
      <SiteHeader />
      <main className="shell">
      <section className="hero hero-row">
        <div>
          <h1>השריון שלי</h1>
          <p>
            {user
              ? `${user.name}, כאן רק ההשאלות של הטלפון שלכם. אחרי אישור התשלום אפשר לסמן שלקחתם.`
              : "נרשמים פעם אחת עם שם וטלפון. אחר כך רואים רק את המוצרים שלכם."}
          </p>
        </div>
        {user && (
          <button
            className="btn"
            type="button"
            onClick={() => {
              clearUser();
              setUser(null);
              setLoans(null);
              setName("");
              setPhone("");
            }}
          >
            יציאה
          </button>
        )}
      </section>
      {ready && !user && (
        <form className="panel" onSubmit={enter}>
          <label className="field">
            <span>שם מלא</span>
            <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
          </label>
          <label className="field">
            <span>טלפון</span>
            <input value={phone} onChange={(event) => setPhone(event.target.value)} inputMode="tel" placeholder="0500000000" />
          </label>
          <button className="btn primary" style={{ marginTop: 12 }}>שמירה וכניסה</button>
        </form>
      )}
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
            {loan.status === "payment_confirmed" ? (
              <div className="row">
                <button className="btn primary" type="button" disabled={busyId === loan.id} onClick={() => void pickup(loan.id)}>
                  {busyId === loan.id ? "מסמנים..." : "לקחתי את המוצר"}
                </button>
                <button className="btn-danger" type="button" disabled={busyId === loan.id} onClick={() => void cancelReservation(loan.id)}>
                  ביטול השריון
                </button>
              </div>
            ) : loan.status === "pending_payment" ? (
              <>
                <p className="muted">ממתינים לאישור התשלום מהמנהל. אחר כך יופיע כאן כפתור הלקיחה.</p>
                <button className="btn-danger" type="button" disabled={busyId === loan.id} onClick={() => void cancelReservation(loan.id)}>
                  {busyId === loan.id ? "מבטלים..." : "ביטול השריון"}
                </button>
              </>
            ) : loan.status === "borrowed" ? (
              <ReturnPhoto busy={busyId === loan.id} onSend={(file) => sendBack(loan.id, file)} />
            ) : loan.status === "returned" && loan.returnPhoto ? (
              <img className="thumb" src={loan.returnPhoto} alt="תמונת ההחזרה" />
            ) : (
              <p className="muted">השריון הזה כבר נסגר.</p>
            )}
            {busyId === loan.id && <p>מעלים את התמונה...</p>}
          </article>
        ))}
      </div>
      </main>
    </>
  );
}

function ReturnPhoto({ busy, onSend }: { busy: boolean; onSend: (file: File) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");

  return (
    <div>
      <label className="field">
        <span>תמונת המוצר בהחזרה</span>
        <input
          type="file"
          accept="image/*"
          onChange={(event) => {
            const next = event.target.files?.[0] ?? null;
            setFile(next);
            setPreview(next ? URL.createObjectURL(next) : "");
          }}
        />
      </label>
      <p className="fine">אפשר לצלם עכשיו, או לבחור תמונה שכבר שמורה בספרייה.</p>
      {preview && <img className="thumb" src={preview} alt="תצוגה לפני שליחה" />}
      <button className="btn primary" type="button" disabled={!file || busy} onClick={() => file && onSend(file)}>
        {busy ? "שולחים..." : "שליחת ההחזרה"}
      </button>
    </div>
  );
}
