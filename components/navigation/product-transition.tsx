"use client";

import { createContext, type AnchorHTMLAttributes, type MouseEvent, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import styles from "./product-transition.module.css";

type TransitionContextValue = (href: string) => boolean;
const TransitionContext = createContext<TransitionContextValue | null>(null);

export function ProductTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [phase, setPhase] = useState<"idle" | "launch" | "reveal">("idle");
  const [darkTheme, setDarkTheme] = useState(false);
  const targetPath = useRef<string | null>(null);
  const startedAt = useRef(0);

  const navigate = useCallback((href: string) => {
    if (phase !== "idle") return false;
    targetPath.current = new URL(href, window.location.href).pathname;
    setDarkTheme(targetPath.current === "/projects/ai-data-assistant");
    startedAt.current = performance.now();
    setPhase("launch");
    router.push(href);
    return true;
  }, [phase, router]);

  useEffect(() => {
    if (phase !== "launch" || !targetPath.current || pathname !== targetPath.current) return;
    targetPath.current = null;
    if (performance.now() - startedAt.current < 120) {
      setPhase("idle");
      return;
    }
    setPhase("reveal");
    const timer = setTimeout(() => {
      setPhase("idle");
    }, 220);
    return () => clearTimeout(timer);
  }, [pathname, phase]);

  return (
    <TransitionContext.Provider value={navigate}>
      {children}
      {phase !== "idle" && (
        <div className={`${styles.overlay} ${darkTheme ? styles.darkTheme : styles.lightTheme} ${phase === "reveal" ? styles.reveal : styles.launch}`} role="status" aria-live="polite" aria-label="Changing page">
          <svg className={styles.skull} viewBox="0 0 180 190" role="img" aria-label="An original stylized alien skull with glowing eyes">
              <defs>
                <linearGradient id="skull-surface" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fffdf7" /><stop offset=".52" stopColor="#c4e8ca" /><stop offset="1" stopColor="#8aa891" /></linearGradient>
                <filter id="eye-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
              </defs>
              <path className={styles.skullOutline} d="M90 9C54 9 28 31 23 64c-4 27 5 48 17 64l8 31c2 9 9 15 18 15h48c9 0 16-6 18-15l8-31c12-16 21-37 17-64C152 31 126 9 90 9Z" fill="url(#skull-surface)" />
              <path d="M36 58c13-23 31-35 54-35s41 12 54 35" fill="none" stroke="#fffdf7" strokeOpacity=".8" strokeWidth="2" />
              <path d="M37 78c11-12 26-17 39-10l11 12-4 19-23 12-24-11Zm106 0c-11-12-26-17-39-10L93 80l4 19 23 12 24-11Z" fill="#182224" />
              <ellipse className={styles.eyeLeft} cx="63" cy="91" rx="13" ry="8" fill="#f4775b" />
              <ellipse className={styles.eyeRight} cx="117" cy="91" rx="13" ry="8" fill="#f4775b" />
              <path d="m90 94-9 24 9 7 9-7Z" fill="#284638" stroke="#fffdf7" strokeOpacity=".75" strokeWidth="1.5" />
              <path d="M57 134c10-8 22-11 33-11s23 3 33 11l-5 25H62Z" fill="#182224" />
              <path d="M67 133v17m12-21v25m22-25v25m12-21v17" stroke="#c4e8ca" strokeOpacity=".9" strokeWidth="2" />
              <path d="M48 119c-6 4-9 10-10 16m94-16c6 4 9 10 10 16" fill="none" stroke="#263b32" strokeOpacity=".58" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
      )}
    </TransitionContext.Provider>
  );
}

type ProductTransitionLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

export function ProductTransitionLink({ href, onClick, children, ...props }: ProductTransitionLinkProps) {
  const navigate = useContext(TransitionContext);
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || props.target === "_blank" || !navigate) return;
    if (navigate(href)) event.preventDefault();
  }
  return <a href={href} {...props} onClick={handleClick}>{children}</a>;
}
