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
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [popup, setPopup] = useState<Loan | null>(null);
  const [checked, setChecked] = useState(false);
  const [toast, setToast] = useState("");
  const seen = useRef<Set<string> | null>(null);
  const loadGen = useRef(0);

  const load = useCallback(async () => {
    const gen = ++loadGen.current;
    try {
    const res = await fetch("/api/admin/products", { cache: "no-store" });
    if (gen !== loadGen.current) return;
    if (res.status === 401) {
      setAuthed(false);
      setData(null);
      return;
    }
    if (!res.ok) return;
    const payload = (await res.json()) as Payload;
    if (gen !== loadGen.current) return;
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
    } catch {
      if (gen !== loadGen.current) return;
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

  async function saveProduct(form: FormData, id?: string): Promise<Product | null> {
    setError("");
    const res = await fetch(id ? `/api/admin/products/${id}` : "/api/admin/products", {
      method: id ? "PATCH" : "POST",
      body: form,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(body.error || "שמירת המוצר נכשלה");
      return null;
    }
    const product = body.product as Product | undefined;
    if (product) {
      setData((current) => {
        if (!current) return current;
        const exists = current.products.some((item) => item.id === product.id);
        const products = exists
          ? current.products.map((item) => (item.id === product.id ? { ...item, ...product } : item))
          : [product, ...current.products];
        return { ...current, products };
      });
    }
    void load();
    return product ?? null;
  }

  async function removeProduct(id: string) {
    if (!window.confirm("למחוק את המוצר? היסטוריית ההשאלות תישמר.")) return;
    setError("");
    const res = await fetch(`/api/admin/products/${id}`, { method: "DELETE" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(body.error || "המחיקה נכשלה");
      return;
    }
    setEditing((current) => (current === id ? null : current));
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
        <section>
          {editing === "new" ? (
            <ProductForm
              onCancel={() => setEditing(null)}
              onSubmit={(form) => saveProduct(form)}
              onDone={() => setEditing(null)}
            />
          ) : (
            <button className="btn" type="button" style={{ marginBottom: 12 }} onClick={() => setEditing("new")}>מוצר חדש</button>
          )}
          {data.products.map((product) => {
            const open = editing === product.id;
            return (
              <div key={product.id}>
                <button
                  type="button"
                  className="product-pick"
                  aria-expanded={open}
                  onClick={() => setEditing(open ? null : product.id)}
                >
                  {product.image ? <img key={product.image} className="thumb" src={product.image} alt="" /> : <span className="ph">{product.name.slice(0, 1)}</span>}
                  <span>
                    <strong>{product.name}</strong>
                    <span className="fine">{formatMoney(product.price)} · {stateOf(product, data.loans)}</span>
                  </span>
                </button>
                {open && (
                  <ProductForm
                    product={product}
                    onCancel={() => setEditing(null)}
                    onSubmit={(form) => saveProduct(form, product.id)}
                    onDelete={() => removeProduct(product.id)}
                  />
                )}
              </div>
            );
          })}
          {data.products.length === 0 && <p>עדיין אין מוצרים.</p>}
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

function ProductForm({
  product,
  onSubmit,
  onCancel,
  onDelete,
  onDone,
}: {
  product?: Product;
  onSubmit: (form: FormData) => Promise<Product | null>;
  onCancel: () => void;
  onDelete?: () => Promise<void> | void;
  onDone?: () => void;
}) {
  const [name, setName] = useState(product?.name ?? "");
  const [details, setDetails] = useState(product?.details ?? "");
  const [kashrut, setKashrut] = useState(product?.kashrut ?? "");
  const [instructions, setInstructions] = useState(product?.instructions ?? "");
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [available, setAvailable] = useState(product ? product.available : true);
  const [image, setImage] = useState(product?.image ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [fileKey, setFileKey] = useState(0);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const form = new FormData();
    form.set("name", name.trim());
    form.set("details", details.trim());
    form.set("kashrut", kashrut);
    form.set("instructions", instructions.trim());
    form.set("price", price);
    form.set("available", available ? "true" : "false");
    if (file && file.size > 0) form.set("image", file);
    const saved = await onSubmit(form);
    setBusy(false);
    if (!saved) return;
    setName(saved.name);
    setDetails(saved.details ?? "");
    setKashrut(saved.kashrut ?? "");
    setInstructions(saved.instructions ?? "");
    setPrice(String(saved.price));
    setAvailable(saved.available);
    setImage(saved.image ?? "");
    setFile(null);
    setFileKey((value) => value + 1);
    onDone?.();
  }

  const shown = preview || image;

  return (
    <form className="editor" onSubmit={(event) => void submit(event)}>
      <h2>{product ? product.name : "מוצר חדש"}</h2>
      <label className="field"><span>שם</span><input value={name} onChange={(event) => setName(event.target.value)} required /></label>
      <label className="field"><span>פירוט</span><textarea value={details} onChange={(event) => setDetails(event.target.value)} /></label>
      <label className="field">
        <span>כשרות</span>
        <select value={kashrut} onChange={(event) => setKashrut(event.target.value as Product["kashrut"])}>
          <option value="">בלי סימון</option>
          <option value="בשרי">בשרי</option>
          <option value="חלבי">חלבי</option>
          <option value="פרווה">פרווה</option>
        </select>
      </label>
      <label className="field"><span>הוראות הפעלה</span><textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} /></label>
      <label className="field"><span>מחיר השאלה בשקלים</span><input type="number" min="0" step="1" value={price} onChange={(event) => setPrice(event.target.value)} required /></label>
      <label className="field">
        <span>זמינות</span>
        <select value={available ? "true" : "false"} onChange={(event) => setAvailable(event.target.value === "true")}>
          <option value="true">זמין לשריון</option>
          <option value="false">לא זמין</option>
        </select>
      </label>
      {shown ? <img key={shown} className="thumb" src={shown} alt="" /> : null}
      <label className="field">
        <span>{product?.image || image ? "החלפת תמונה" : "תמונה"}</span>
        <input
          key={fileKey}
          type="file"
          accept="image/*"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </label>
      {file ? <p className="fine">התמונה החדשה תופיע ברשימה אחרי שמירה. בלי קובץ חדש, התמונה הקיימת נשארת.</p> : null}
      <div className="row">
        <button className="btn primary" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? <span className="spin" aria-hidden="true" /> : null}
          {busy ? "שומרים..." : product ? "שמירה" : "הוספה"}
        </button>
        <button className="btn" type="button" onClick={onCancel}>סגירה</button>
        {onDelete ? <button className="btn-danger" type="button" disabled={busy} onClick={() => void onDelete()}>מחיקה</button> : null}
      </div>
    </form>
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
      {loan.status === "borrowed" && (
        <div className="row">
          <button
            className="btn primary"
            onClick={() => {
              if (!window.confirm("לסמן את המוצר כהוחזר? הוא יחזור להיות זמין גם בלי תמונה מהשואל.")) return;
              void onAct(loan.id, "return");
            }}
          >
            סימון כהוחזר
          </button>
        </div>
      )}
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
