"use client";

import Image from "next/image";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { LoginForm } from "./form";
import styles from "./login.module.css";

export function LoginScreen() {
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.getAttribute("data-theme") === "black"); }, []);

  function toggleTheme() {
    const next = !dark;
    document.documentElement.setAttribute("data-theme", next ? "black" : "light");
    try { localStorage.setItem("surveyhub.theme", next ? "black" : "light"); } catch { /* theme remains active for this page */ }
    setDark(next);
  }

  return <main className={styles.shell}>
    <div className={styles.topRow}>
      <div className={styles.brand}>
        <span className={styles.mark}><Image src="/vornqis-mark.png" alt="" width={34} height={28} priority /></span>
        <span>VORNQIS</span>
      </div>
      <button type="button" className={styles.themeButton} onClick={toggleTheme} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}>
        {dark ? <Sun size={17} /> : <Moon size={17} />}
      </button>
    </div>
    <section className={styles.center}>
      <div className={styles.formCard}>
        <h1>Sign in</h1>
        <LoginForm />
      </div>
    </section>
  </main>;
}
