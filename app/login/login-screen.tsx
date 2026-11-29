"use client";

import Image from "next/image";
import { Moon, Sun } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { LoginForm } from "./form";
import styles from "./login.module.css";

const metrics = [
  { label: "Completes", color: "#35c6a0", value: 72 },
  { label: "Terminates", color: "#fb6679", value: 38 },
  { label: "Overquota", color: "#f2b34b", value: 24 },
  { label: "Security", color: "#bb8aff", value: 18 },
  { label: "Incidence", color: "#55a8ff", value: 54 },
];

export function LoginScreen() {
  const [dark, setDark] = useState(false);
  const [levels, setLevels] = useState(() => metrics.map((metric) => metric.value));

  useEffect(() => {
    setDark(document.documentElement.getAttribute("data-theme") === "black");
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setLevels(metrics.map((metric) => Math.round(metric.value + (Math.random() - 0.5) * 14)));
    }, 1800);
    return () => window.clearInterval(timer);
  }, []);

  function toggleTheme() {
    const next = !dark;
    document.documentElement.setAttribute("data-theme", next ? "black" : "light");
    try { localStorage.setItem("surveyhub.theme", next ? "black" : "light"); } catch { /* theme remains active for this page */ }
    setDark(next);
  }

  return (
    <main className={styles.shell}>
      <aside className={styles.hero}>
        <div className={styles.glow} aria-hidden="true" />
        <div className={styles.brand}>
          <span className={styles.mark}><Image src="/vornqis-mark.png" alt="" width={40} height={32} priority /></span>
          <span className={styles.brandCopy}>
            <span className={styles.brandName}>VORNQIS</span>
            <span className={styles.brandDescriptor}>Research &amp; Insights</span>
          </span>
        </div>

        <div className={styles.heroContent}>
          <p className={styles.eyebrow}>RESEARCH &amp; FIELDWORK</p>
          <h1>Every click,<br />accounted for.</h1>
          <p className={styles.pitch}>Track completes, terminations, and quotas across every project as fieldwork happens.</p>

          <div className={styles.snapshot} aria-hidden="true">
            <div className={styles.snapshotHeading}><span>FIELDWORK SNAPSHOT</span><span className={styles.snapshotTag}><i />LIVE PREVIEW</span></div>
            <div className={styles.metricList}>
              {metrics.map((metric, index) => (
                <div className={styles.metric} key={metric.label} style={{ animationDelay: `${index * 90}ms` }}>
                  <span>{metric.label}</span>
                  <span className={styles.track}><span className={styles.fill} style={{ "--bar-color": metric.color, "--bar-width": `${levels[index]}%` } as CSSProperties} /></span>
                  <span className={styles.metricDot} style={{ background: metric.color, animationDelay: `${index * 180}ms` }} />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={styles.heroFooter}>
          <span className={styles.liveDot} />
          <span>One workspace for your fieldwork operations</span>
        </div>
      </aside>

      <section className={styles.panel}>
        <div className={styles.panelGlow} aria-hidden="true" />
        <div className={styles.topBar}>
          <button type="button" className={styles.themeButton} onClick={toggleTheme} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} title={dark ? "Switch to light theme" : "Switch to dark theme"}>
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
        <div className={styles.center}>
          <div className={styles.formCard}>
            <p className={styles.formEyebrow}>VORNQIS WORKSPACE</p>
            <h2>Welcome back</h2>
            <p className={styles.formSubtitle}>Sign in to continue to your workspace.</p>
            <LoginForm />
            <p className={styles.formFooter}>Need access? Ask your administrator.</p>
          </div>
        </div>
        <div className={styles.panelFooter}>Secure access for your research operations</div>
      </section>
    </main>
  );
}
