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

export function SiteHeader() {
  const pathname = usePathname();
  const [name, setName] = useState('גמ"ח חסד חנה');
  const [dedication, setDedication] = useState('לעילוי נשמת חנה בת חיה שרה ז"ל');
  const [userName, setUserName] = useState("");

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.gemachName) setName(data.gemachName);
        if (data.dedication) setDedication(data.dedication);
      })
      .catch(() => undefined);
    setUserName(readUser()?.name ?? "");
  }, []);

  return (
    <header className="topbar">
      <Link href="/" className="brand">
        <span className="mark">ג</span>
        <span>
          <strong>{name}</strong>
          <small>{userName ? userName : dedication}</small>
        </span>
      </Link>
      <nav className="nav">
        {links.map((link) => (
          <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined}>
            {link.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
