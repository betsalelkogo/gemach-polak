"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { readUser } from "@/lib/user";

const links = [
  { href: "/", label: "המלאי" },
  { href: "/return", label: "השריון שלי" },
  { href: "/admin", label: "ניהול" },
];

function prettyPhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("972") ? `0${digits.slice(3)}` : digits;
  if (local.length === 10) return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
  if (local.length === 9) return `${local.slice(0, 2)}-${local.slice(2, 5)}-${local.slice(5)}`;
  return raw;
}

export function SiteHeader() {
  const pathname = usePathname();
  const [name, setName] = useState('גמ"ח חסד חנה');
  const [dedication, setDedication] = useState('לעילוי נשמת חנה בת חיה שרה ז"ל');
  const [phone, setPhone] = useState("");
  const [userName, setUserName] = useState("");

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.gemachName) setName(data.gemachName);
        if (data.dedication) setDedication(data.dedication);
        if (data.phone) setPhone(String(data.phone));
      })
      .catch(() => undefined);
    setUserName(readUser()?.name ?? "");
  }, []);

  const tel = phone.replace(/\D/g, "");

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand">
          <strong>{name}</strong>
          <small>{dedication}</small>
          {userName ? <small className="who">שלום, {userName}</small> : null}
        </Link>
        <nav className="nav">
          {links.map((link) => (
            <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined}>
              {link.label}
            </Link>
          ))}
          {tel ? (
            <a className="head-phone" href={`tel:${tel}`}>
              {prettyPhone(phone)}
            </a>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
