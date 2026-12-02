"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { formatRange } from "@/lib/dates";
import { LOAN_LABEL, formatMoney, formatWhen } from "@/lib/labels";
import type { Loan, LoanStatus, Product } from "@/lib/types";

type Payload = {
  products: Product[];
  loans: Loan[];
  settings: {
    gemachName: string;
    dedication: string;
    phone: string;
    area: string;
    contactName: string;
    usageNote: string;
    deposit: number;
    payboxLink: string;
  };
};

type Tab = "alerts" | "products" | "history" | "settings";

const OPEN = new Set<LoanStatus>(["pending_payment", "payment_confirmed", "borrowed"]);

function stateOf(product: Product, loans: Loan[]) {
  const loan = loans.find((item) => item.productId === product.id && OPEN.has(item.status));
  if (loan) return LOAN_LABEL[loan.status];
  return product.available ? "זמין" : "לא זמין";
}

function chime() {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  const now = ctx.currentTime;
  [740, 988].forEach((freq, index) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.03 + index * 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4 + index * 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + index * 0.14);
    osc.stop(now + 0.45 + index * 0.14);
  });
}

export function AdminDashboard() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [data, setData] = useState<Payload | null>(null);
  const [tab, setTab] = useState<Tab>("alerts");
  const [error, setError] = useState("");
  const [popup, setPopup] = useState<Loan | null>(null);
  const [checked, setChecked] = useState(false);
  const [toast, setToast] = useState("");
  const seen = useRef<Set<string> | null>(null);
  const flight = useRef(false);

  const load = useCallback(async () => {
    if (flight.current) return;
    flight.current = true;
    try {
    const res = await fetch("/api/admin/products", { cache: "no-store" });
    if (res.status === 401) {
      setAuthed(false);
      setData(null);
      return;
    }
    if (!res.ok) return;
    const payload = (await res.json()) as Payload;
    setData(payload);
    setAuthed(true);
    const pending = payload.loans.filter((loan) => loan.status === "pending_payment");
    if (seen.current === null) {
      seen.current = new Set(pending.map((loan) => loan.id));
      if (pending[0]) {
        setPopup(pending[0]);
        setChecked(false);
        chime();
      }
      return;
    }
    const fresh = pending.filter((loan) => !seen.current?.has(loan.id));
    pending.forEach((loan) => seen.current?.add(loan.id));
    if (fresh.length > 0) {
      setPopup(fresh[0]);
      setChecked(false);
      const message = fresh.length > 1 ? `נכנסו ${fresh.length} שריונות חדשים` : "נכנס שריון חדש";
      setToast(message);
      window.setTimeout(() => setToast(""), 4000);
      chime();
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const loan = fresh[0];
        new Notification("שריון חדש בגמח", {
          body: `${loan.borrowerName} שריין ${loan.productName} ל־${formatRange(loan.startDate, loan.endDate)}. יש לאשר תשלום בפייבוקס לפני הלקיחה.`,
        });
      }
    }
    } finally {
      flight.current = false;
    }
  }, []);

  useEffect(() => {
    void fetch("/api/admin/session", { cache: "no-store" })
      .then((res) => res.json())
      .then((session) => {
        if (!session.ok) setAuthed(false);
        else void load();
      })
      .catch(() => setAuthed(false));
  }, [load]);

  useEffect(() => {
    if (!authed) return;
    const timer = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer);
  }, [authed, load]);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setLoginError("");
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const body = await res.json();
    if (!res.ok) {
      setLoginError(body.error || "הכניסה נכשלה");
      return;
    }
    seen.current = null;
    setPassword("");
    await load();
  }

  async function act(id: string, action: string) {
    setError("");
    const res = await fetch(`/api/admin/loans/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error || "הפעולה נכשלה");
      return;
    }
    if (popup?.id === id) setPopup(null);
    await load();
  }

  async function saveProduct(form: HTMLFormElement, id?: string) {
    setError("");
    const res = await fetch(id ? `/api/admin/products/${id}` : "/api/admin/products", {
      method: id ? "PATCH" : "POST",
      body: new FormData(form),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error || "שמירת המוצר נכשלה");
      return;
    }
    if (!id) form.reset();
    await load();
  }

  async function removeProduct(id: string) {
    if (!window.confirm("למחוק את המוצר? היסטוריית ההשאלות תישמר.")) return;
    const res = await fetch(`/api/admin/products/${id}`, { method: "DELETE" });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error || "המחיקה נכשלה");
      return;
    }
    await load();
  }

  async function toggleAvailable(product: Product) {
    const form = new FormData();
    form.set("name", product.name);
    form.set("details", product.details);
    form.set("price", String(product.price));
    form.set("available", product.available ? "false" : "true");
    const res = await fetch(`/api/admin/products/${product.id}`, { method: "PATCH", body: form });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error || "עדכון הזמינות נכשל");
      return;
    }
    await load();
  }

  const pending = data?.loans.filter((loan) => loan.status === "pending_payment") ?? [];

  if (authed === null) {
    return (
      <>
        <SiteHeader />
        <main className="shell"><p className="hero">טוענים...</p></main>
      </>
    );
  }

  if (!authed) {
    return (
      <>
        <SiteHeader />
        <main className="shell">
        <form className="login" onSubmit={login}>
          <h1>כניסת מנהל</h1>
          <p className="muted">מכאן מאשרים תשלום, מוסרים פריט, ועורכים את המלאי.</p>
          <label className="field">
            <span>סיסמה</span>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoFocus />
          </label>
          {loginError && <div className="error">{loginError}</div>}
          <button className="btn primary" style={{ width: "100%", marginTop: 14 }}>כניסה</button>
        </form>
        </main>
      </>
    );
  }

  return (
    <>
      <SiteHeader />
      <main className="shell">
      {toast && <div className="toast" role="status">{toast}</div>}
      <section className="hero">
        <h1>ניהול הגמח</h1>
        <p>שריון חדש קופץ כאן כדי לאשר שהתשלום בפייבוקס התקבל. בלי האישור אי אפשר למסור את המוצר.</p>
      </section>
      <div className="tabs">
        <button className="btn" aria-pressed={tab === "alerts"} onClick={() => setTab("alerts")}>שריונים ({pending.length})</button>
        <button className="btn" aria-pressed={tab === "products"} onClick={() => setTab("products")}>מוצרים</button>
        <button className="btn" aria-pressed={tab === "history"} onClick={() => setTab("history")}>היסטוריה</button>
        <button className="btn" aria-pressed={tab === "settings"} onClick={() => setTab("settings")}>הגדרות</button>
        <button
          className="btn"
          type="button"
          onClick={() => {
            if (typeof Notification !== "undefined") void Notification.requestPermission();
          }}
        >
          הפעלת התראות
        </button>
        <button className="btn-danger" onClick={async () => { await fetch("/api/admin/logout", { method: "POST" }); setAuthed(false); }}>יציאה</button>
      </div>
      {error && <div className="error">{error}</div>}

      {tab === "alerts" && (
        <section>
          {pending.length === 0 && <div className="note">אין כרגע שריון שממתין לאישור תשלום.</div>}
          {data?.loans.filter((loan) => loan.status === "pending_payment" || loan.status === "payment_confirmed" || loan.status === "borrowed").map((loan) => (
            <LoanCard key={loan.id} loan={loan} onAct={act} />
          ))}
        </section>
      )}

      {tab === "products" && data && (
        <section className="grid" style={{ alignItems: "start" }}>
          <form className="panel" onSubmit={(event) => { event.preventDefault(); void saveProduct(event.currentTarget); }}>
            <h2>מוצר חדש</h2>
            <label className="field"><span>שם</span><input name="name" required /></label>
            <label className="field"><span>פירוט</span><textarea name="details" /></label>
            <label className="field">
              <span>כשרות</span>
              <select name="kashrut" defaultValue="">
                <option value="">בלי סימון</option>
                <option value="בשרי">בשרי</option>
                <option value="חלבי">חלבי</option>
                <option value="פרווה">פרווה</option>
              </select>
            </label>
            <label className="field"><span>הוראות הפעלה</span><textarea name="instructions" /></label>
            <label className="field"><span>מחיר השאלה בשקלים</span><input name="price" type="number" min="0" step="1" required /></label>
            <label className="field">
              <span>זמינות</span>
              <select name="available" defaultValue="true">
                <option value="true">זמין לשריון</option>
                <option value="false">לא זמין</option>
              </select>
            </label>
            <label className="field"><span>תמונה</span><input name="image" type="file" accept="image/*" /></label>
            <button className="btn primary">הוספה</button>
          </form>
          <div>
            {data.products.map((product) => (
              <form key={product.id} className="editor" onSubmit={(event) => { event.preventDefault(); void saveProduct(event.currentTarget, product.id); }}>
                <div className="split">
                  <strong>{stateOf(product, data.loans)}</strong>
                  <button className="btn" type="button" onClick={() => void toggleAvailable(product)}>
                    {product.available ? "סימון כלא זמין" : "סימון כזמין"}
                  </button>
                </div>
                <label className="field"><span>שם</span><input name="name" defaultValue={product.name} required /></label>
                <label className="field"><span>פירוט</span><textarea name="details" defaultValue={product.details} /></label>
                <label className="field">
                  <span>כשרות</span>
                  <select name="kashrut" defaultValue={product.kashrut || ""}>
                    <option value="">בלי סימון</option>
                    <option value="בשרי">בשרי</option>
                    <option value="חלבי">חלבי</option>
                    <option value="פרווה">פרווה</option>
                  </select>
                </label>
                <label className="field"><span>הוראות הפעלה</span><textarea name="instructions" defaultValue={product.instructions || ""} /></label>
                <label className="field"><span>מחיר השאלה</span><input name="price" type="number" min="0" defaultValue={product.price} required /></label>
                {product.image && <img className="thumb" src={product.image} alt="" />}
                <label className="field"><span>החלפת תמונה</span><input name="image" type="file" accept="image/*" /></label>
                <div className="row">
                  <button className="btn primary" type="submit">שמירה</button>
                  <button className="btn-danger" type="button" onClick={() => void removeProduct(product.id)}>מחיקה</button>
                </div>
              </form>
            ))}
          </div>
        </section>
      )}

      {tab === "history" && (
        <section>
          {data?.loans.map((loan) => (
            <article className="loan" key={loan.id}>
              <header>
                <div>
                  <strong>{loan.productName}</strong>
                  <div>{loan.borrowerName} · {loan.borrowerPhone}</div>
                </div>
                <span className={`stamp s-${loan.status}`}>{LOAN_LABEL[loan.status]}</span>
              </header>
              <div className="meta">
                <div><small>השאלה + פיקדון</small>{formatMoney(loan.price)} + {formatMoney(loan.deposit || 0)}</div>
                <div><small>תאריכי השאלה</small>{formatRange(loan.startDate, loan.endDate)}</div>
                <div><small>שוריין</small>{formatWhen(loan.reservedAt)}</div>
                <div><small>תשלום אושר</small>{formatWhen(loan.paymentConfirmedAt)}</div>
                <div><small>נלקח</small>{formatWhen(loan.pickedUpAt)}</div>
                <div><small>הוחזר</small>{formatWhen(loan.returnedAt)}</div>
              </div>
              {loan.returnPhoto && <img className="thumb" src={loan.returnPhoto} alt={`החזרת ${loan.productName}`} style={{ marginTop: 10 }} />}
            </article>
          ))}
          {data?.loans.length === 0 && <p>עדיין אין היסטוריית השאלות.</p>}
        </section>
      )}

      {tab === "settings" && data && (
        <SettingsForm settings={data.settings} onSaved={load} onError={setError} />
      )}

      {popup && (
        <div className="overlay" role="presentation">
          <div className="sheet alert-pop" role="alertdialog" aria-modal="true" aria-labelledby="alert-title">
            <h2 id="alert-title">יש שריון חדש</h2>
            <p><strong>{popup.borrowerName}</strong> שריין את {popup.productName} ל־{formatRange(popup.startDate, popup.endDate)}, ב־{formatMoney(popup.price)}.</p>
            <p>טלפון: {popup.borrowerPhone}</p>
            <div className="note">אשרו רק אחרי שראיתם את התשלום בפייבוקס. בלי האישור המוצר לא יימסר.</div>
            <label className="check">
              <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
              <span>ראיתי שהתשלום בפייבוקס התקבל</span>
            </label>
            <div className="row">
              <button className="btn" onClick={() => setPopup(null)}>אחר כך</button>
              <button className="btn primary" disabled={!checked} onClick={() => void act(popup.id, "confirm_payment")}>אישור תשלום</button>
            </div>
          </div>
        </div>
      )}
      </main>
    </>
  );
}

function LoanCard({ loan, onAct }: { loan: Loan; onAct: (id: string, action: string) => Promise<void> }) {
  const [seenPay, setSeenPay] = useState(false);
  return (
    <article className="loan">
      <header>
        <div>
          <strong>{loan.productName}</strong>
          <div>{loan.borrowerName} · {loan.borrowerPhone}</div>
        </div>
        <span className={`stamp s-${loan.status}`}>{LOAN_LABEL[loan.status]}</span>
      </header>
      <div className="meta">
        <div><small>השאלה</small>{formatMoney(loan.price)}</div>
        <div><small>פיקדון</small>{formatMoney(loan.deposit || 0)}</div>
        <div><small>פייבוקס</small>{formatMoney(loan.price + (loan.deposit || 0))}</div>
        <div><small>תאריכים</small>{formatRange(loan.startDate, loan.endDate)}</div>
        <div><small>קוד</small>{loan.code}</div>
      </div>
      {loan.status === "pending_payment" && (
        <>
          <label className="check">
            <input type="checkbox" checked={seenPay} onChange={(event) => setSeenPay(event.target.checked)} />
            <span>התשלום בפייבוקס התקבל</span>
          </label>
          <div className="row">
            <button className="btn primary" disabled={!seenPay} onClick={() => void onAct(loan.id, "confirm_payment")}>אישור תשלום</button>
            <button className="btn-danger" onClick={() => void onAct(loan.id, "cancel")}>ביטול שריון</button>
          </div>
        </>
      )}
      {loan.status === "payment_confirmed" && (
        <div className="row">
          <button className="btn primary" onClick={() => void onAct(loan.id, "pickup")}>המוצר נמסר</button>
          <button className="btn-danger" onClick={() => void onAct(loan.id, "cancel")}>ביטול</button>
        </div>
      )}
      {loan.status === "borrowed" && <p className="muted">הפריט בחוץ. ההחזרה תיסגר כשהשואל יעלה תמונה.</p>}
    </article>
  );
}

function SettingsForm({
  settings,
  onSaved,
  onError,
}: {
  settings: Payload["settings"];
  onSaved: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [gemachName, setGemachName] = useState(settings.gemachName);
  const [dedication, setDedication] = useState(settings.dedication);
  const [phone, setPhone] = useState(settings.phone);
  const [area, setArea] = useState(settings.area);
  const [contactName, setContactName] = useState(settings.contactName);
  const [usageNote, setUsageNote] = useState(settings.usageNote);
  const [deposit, setDeposit] = useState(settings.deposit ?? 100);
  const [payboxLink, setPayboxLink] = useState(settings.payboxLink);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gemachName, dedication, phone, area, contactName, usageNote, deposit: Number(deposit), payboxLink, currentPassword, newPassword }),
    });
    const body = await res.json();
    if (!res.ok) {
      onError(body.error || "השמירה נכשלה");
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    onError("");
    await onSaved();
  }

  return (
    <form className="panel" onSubmit={save}>
      <h2>הגדרות</h2>
      <label className="field"><span>שם הגמח</span><input value={gemachName} onChange={(event) => setGemachName(event.target.value)} /></label>
      <label className="field"><span>הקדשה</span><input value={dedication} onChange={(event) => setDedication(event.target.value)} /></label>
      <label className="field"><span>איש קשר</span><input value={contactName} onChange={(event) => setContactName(event.target.value)} /></label>
      <label className="field"><span>יישוב</span><input value={area} onChange={(event) => setArea(event.target.value)} /></label>
      <label className="field"><span>טלפון</span><input value={phone} onChange={(event) => setPhone(event.target.value)} inputMode="tel" /></label>
      <label className="field"><span>הערה לשימוש</span><textarea value={usageNote} onChange={(event) => setUsageNote(event.target.value)} /></label>
      <label className="field"><span>פיקדון שחוזר בסיום ההשאלה</span><input type="number" min="0" value={deposit} onChange={(event) => setDeposit(Number(event.target.value))} /></label>
      <label className="field">
        <span>קישור פייבוקס</span>
        <input value={payboxLink} onChange={(event) => setPayboxLink(event.target.value)} placeholder="https://..." inputMode="url" />
      </label>
      <p className="muted">הקישור נפתח אצל מי שמשריין, עם הסכום של המוצר. האישור שהכסף הגיע נשאר אצלכם.</p>
      <label className="field"><span>סיסמה נוכחית</span><input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
      <label className="field"><span>סיסמה חדשה, אם מחליפים</span><input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
      <button className="btn primary">שמירה</button>
    </form>
  );
}
