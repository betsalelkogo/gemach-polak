"use client";

import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { readUser, saveUser, type SavedUser } from "@/lib/user";
import { MAX_LOAN_DAYS, daysInclusive, formatRange, todayInIsrael } from "@/lib/dates";
import { generalSafety } from "@/lib/equipment";
import { STATE_LABEL, formatMoney, isValidPhone, kashrutStamp } from "@/lib/labels";
import type { PublicProduct } from "@/lib/types";

type Filter = "all" | "available" | "taken";

export function Catalog() {
  const [info, setInfo] = useState({
    phone: "0525522317",
    area: "כרםרעים",
    contactName: "משפחת פולק",
    usageNote: 'השימוש בגמ"ח הוא לשימוש פרטי בלבד, לא למטרות רווח ומסחר.',
    deposit: 100,
    payboxLink: "https://links.payboxapp.com/wOKfWhCFq3b",
  });
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<PublicProduct | null>(null);
  const [user, setUser] = useState<SavedUser | null>(null);
  const [borrower, setBorrower] = useState("");
  const [phone, setPhone] = useState("");
  const [startDate, setStartDate] = useState(todayInIsrael());
  const [endDate, setEndDate] = useState(todayInIsrael());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiver, setWaiver] = useState(false);
  const [done, setDone] = useState<{ id: string; productName: string; price: number; deposit: number; code: string; payboxLink: string; startDate: string; endDate: string; phone: string } | null>(null);

  async function load() {
    const [settingsRes, productsRes] = await Promise.all([
      fetch("/api/settings", { cache: "no-store" }),
      fetch("/api/products", { cache: "no-store" }),
    ]);
    const settings = await settingsRes.json();
    const data = await productsRes.json();
    setInfo({
      phone: settings.phone || "0525522317",
      area: settings.area || "כרם רעים",
      contactName: settings.contactName || "משפחת פולק",
      usageNote: settings.usageNote || "",
      deposit: Number.isFinite(settings.deposit) ? settings.deposit : 100,
      payboxLink: settings.payboxLink || "",
    });
    setProducts(data.products || []);
  }

  useEffect(() => {
    const saved = readUser();
    if (saved) {
      setUser(saved);
      setBorrower(saved.name);
      setPhone(saved.phone);
    }
    void load();
  }, []);

  const visible = products.filter((product) => {
    if (filter === "available") return product.canReserve;
    if (filter === "taken") return !product.canReserve;
    return true;
  });

  async function reserve(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setError("");
    const reserveName = (user?.name || borrower).trim();
    const reservePhone = user?.phone || phone;
    if (reserveName.length < 2) {
      setError("צריך למלא שם");
      return;
    }
    if (!isValidPhone(reservePhone)) {
      setError("צריך מספר טלפון ישראלי, למשל 0501234567");
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setError("צריך תאריך התחלה וסיום");
      return;
    }
    if (startDate < todayInIsrael()) {
      setError("אי אפשר לשריין תאריך שכבר עבר");
      return;
    }
    if (daysInclusive(startDate, endDate) > MAX_LOAN_DAYS) {
      setError(`אפשר לשריין עד ${MAX_LOAN_DAYS} ימים`);
      return;
    }
    if (!waiver) {
      setError("צריך לאשר את הסרת האחריות");
      return;
    }
    const clash = selected.booked.find((range) => startDate <= range.endDate && range.startDate <= endDate);
    if (clash) {
      setError(`התאריכים האלה תפוסים (${formatRange(clash.startDate, clash.endDate)}). בחרו טווח אחר.`);
      return;
    }
    setBusy(true);
    const registered = await fetch("/api/borrowers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: reserveName, phone: reservePhone }),
    });
    const registeredBody = await registered.json();
    if (!registered.ok) {
      setBusy(false);
      setError(registeredBody.error || "הרישום נכשל");
      return;
    }
    const saved = { name: reserveName, phone: registeredBody.borrower.phone as string };
    saveUser(saved);
    setUser(saved);
    const res = await fetch("/api/reservations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: selected.id, name: saved.name, phone: saved.phone, startDate, endDate, waiver: true }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error || "השריון נכשל");
      return;
    }
    setDone({ ...data.loan, payboxLink: data.payboxLink || "", phone: saved.phone });
    setSelected(null);
    await load();
  }

  return (
    <>
      <SiteHeader />
      <main className="shell">
      <section className="hero">
        <h1>הציוד</h1>
        <p>{info.usageNote} שריון לפי תאריכים, כדי שאותו פריט יוכל לצאת לכמה אירועים. לשריון: {info.contactName}{info.area ? `, ${info.area}` : ""}.</p>
        <div className="hero-links">
          {info.payboxLink ? (
            <a className="btn primary" href={info.payboxLink} target="_blank" rel="noreferrer">קבוצת פייבוקס</a>
          ) : null}
          <a className="doc-link" href="/horahot.pdf" target="_blank" rel="noreferrer">הוראות הפעלה</a>
        </div>
      </section>
      <div className="note safety">{generalSafety}</div>
      <div className="filters">
        <button className="btn" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>הכל</button>
        <button className="btn" aria-pressed={filter === "available"} onClick={() => setFilter("available")}>זמין</button>
        <button className="btn" aria-pressed={filter === "taken"} onClick={() => setFilter("taken")}>לא זמין</button>
      </div>
      <section className="catalog">
        {visible.map((product) => (
          <article className="card" key={product.id}>
            {product.image ? <img className="photo" src={product.image} alt="" /> : <div className="ph">{product.name.slice(0, 1)}</div>}
            <div className="body">
              <div className="tags">
                <span className={`stamp s-${product.state}`}>{STATE_LABEL[product.state]}</span>
                {product.kashrut ? <span className={`stamp ${kashrutStamp(product.kashrut)}`}>{product.kashrut}</span> : null}
              </div>
              <h2>{product.name}</h2>
              {product.details ? <p>{product.details}</p> : null}
              {product.instructions ? (
                <details>
                  <summary>הוראות הפעלה</summary>
                  <div className="instructions">{product.instructions}</div>
                </details>
              ) : null}
              <p className="fine">פיקדון {formatMoney(info.deposit)} חוזר בהחזרה · בפייבוקס {formatMoney(product.price + info.deposit)}</p>
              {product.booked.length > 0 && (
                <p className="fine">תפוס: {product.booked.map((range) => formatRange(range.startDate, range.endDate)).join(", ")}</p>
              )}
            </div>
            <div className="side">
              <div>
                <div className="price">{formatMoney(product.price)}</div>
                <div className="fine">מחיר השאלה</div>
              </div>
              <button
                className="btn primary"
                disabled={!product.canReserve}
                onClick={() => {
                  setSelected(product);
                  setStartDate(todayInIsrael());
                  setEndDate(todayInIsrael());
                  setWaiver(false);
                  setError("");
                }}
              >
                {product.canReserve ? "שריון לתאריך" : "לא זמין"}
              </button>
            </div>
          </article>
        ))}
      </section>
      {visible.length === 0 && <p className="muted">אין פריטים להצגה בסינון הזה.</p>}
      <p className="muted credit">התמונות להמחשה, ממקורות ברישיון פתוח בוויקימדיה קומונס ובפליקר.</p>

      {selected && (
        <div className="overlay" role="presentation" onClick={() => setSelected(null)}>
          <form className="sheet" role="dialog" aria-modal="true" aria-labelledby="reserve-title" onClick={(event) => event.stopPropagation()} onSubmit={reserve}>
            <h2 id="reserve-title">שריון {selected.name}</h2>
            {selected.kashrut ? <div className="note">כשרות: {selected.kashrut}</div> : null}
            <p className="muted">
              {user ? `השריון יישמר על ${user.name}. ` : "השם והטלפון נשמרים, ומכאן תראו רק את ההשאלות שלכם. "}
              בחרו מתי הפריט יוצא ומתי הוא חוזר. מחיר השאלה {formatMoney(selected.price)}, ועוד פיקדון {formatMoney(info.deposit)}.
            </p>
            {selected.booked.length > 0 && (
              <div className="note">תפוס: {selected.booked.map((range) => formatRange(range.startDate, range.endDate)).join(", ")}</div>
            )}
            <div className="note">
              <strong>בחרו תאריכים</strong>
              <label className="field">
                <span>מתאריך</span>
                <input type="date" value={startDate} min={todayInIsrael()} onChange={(event) => setStartDate(event.target.value)} required />
              </label>
              <label className="field">
                <span>עד תאריך, כולל יום ההחזרה</span>
                <input type="date" value={endDate} min={startDate || todayInIsrael()} onChange={(event) => setEndDate(event.target.value)} required />
              </label>
            </div>
            {user ? null : (
              <>
                <label className="field">
                  <span>שם מלא</span>
                  <input value={borrower} onChange={(event) => setBorrower(event.target.value)} autoComplete="name" required />
                </label>
                <label className="field">
                  <span>טלפון</span>
                  <input value={phone} onChange={(event) => setPhone(event.target.value)} inputMode="tel" autoComplete="tel" placeholder="0500000000" required />
                </label>
              </>
            )}
            <label className="check waiver">
              <input type="checkbox" checked={waiver} onChange={(event) => setWaiver(event.target.checked)} required />
              <span>
                <strong>הסרת אחריות. </strong>
                אני מאשר כי באישור זה, אני מודע לכך שהגמ״ח לא יהיה אחראי לכל נזק רכוש ו/או נזק גוף שייגרם כתוצאה מהשימוש, וכי על המבקש לשאת באחריות מלאה על השימוש, מרגע קבלת המוצר ועד החזרתו, ולא תהיה למבקש ו/או לצד ג׳ כל עילה כנגד הגמח ו/או מי מטעמו.
              </span>
            </label>
            {error && <div className="error">{error}</div>}
            <div className="row">
              <button className="btn" type="button" onClick={() => setSelected(null)}>ביטול</button>
              <button className="btn primary" disabled={busy || !waiver}>{busy ? "שומרים..." : "שמירת שריון"}</button>
            </div>
          </form>
        </div>
      )}

      {done && (
        <div className="overlay" role="presentation">
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="done-title">
            <h2 id="done-title">השריון נקלט</h2>
            <p>{done.productName} שוריין ל־{formatRange(done.startDate, done.endDate)}. בפייבוקס משלמים {formatMoney(done.price + done.deposit)}: {formatMoney(done.price)} השאלה ו־{formatMoney(done.deposit)} פיקדון. הפיקדון חוזר כשהפריט מוחזר.</p>
            <div className="code">{done.code}</div>
            <p className="muted">שמרו את הקוד. בהחזרה מזהים אתכם לפי הטלפון, מצלמים את המוצר ומעלים את התמונה.</p>
            <div className="note">אחרי שהמנהל יאשר את התשלום בפייבוקס, תוכלו לסמן בעצמכם שלקחתם את המוצר בהשריון שלי.</div>
            {done.payboxLink ? (
              <a className="btn primary" href={done.payboxLink} target="_blank" rel="noreferrer">פתיחת פייבוקס לתשלום</a>
            ) : (
              <div className="error">לגמח עדיין אין קישור פייבוקס. פנו למנהל כדי להשלים את התשלום.</div>
            )}
            <button
              className="btn-danger"
              style={{ width: "100%", marginTop: 8 }}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const res = await fetch("/api/reservations/cancel", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ loanId: done.id, phone: done.phone }),
                });
                setBusy(false);
                if (!res.ok) {
                  const body = await res.json();
                  setError(body.error || "הביטול נכשל");
                  return;
                }
                setDone(null);
                await load();
              }}
            >
              ביטול השריון
            </button>
            {error && <div className="error">{error}</div>}
            <button className="btn" style={{ width: "100%", marginTop: 8 }} onClick={() => setDone(null)}>סגירה</button>
          </div>
        </div>
      )}
      </main>
    </>
  );
}
