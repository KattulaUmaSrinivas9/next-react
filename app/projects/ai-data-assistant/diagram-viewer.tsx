"use client";

import { type FormEvent, type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { LockKeyhole, LogOut, Maximize2, X } from "lucide-react";
import styles from "./page.module.css";
import { announceChatSessionChange, listenForChatSessionChange } from "@/lib/chat-session-client";

const diagrams = [
  {
    id: "architecture",
    label: "Architecture",
    figure: "FIG. 01",
    src: "/chatbot-architecture.png",
    alt: "Architecture diagram: the React and Next.js chat UI exchanges requests through RabbitMQ with a Python chatbot service. A Python trainer publishes SQL and Markdown knowledge into a PostgreSQL and pgvector schema index. The worker uses the index and AI models, queries the separate business PostgreSQL database, and returns JSON for a table or chart.",
    caption: "Architecture overview · onboarding sources feed the schema index; the worker uses that index to answer chat requests.",
    width: 1516,
    height: 734,
  },
  {
    id: "message-flow",
    label: "Message flow",
    figure: "FIG. 02",
    src: "/chatbot-flow-diagram.png",
    alt: "Sequence diagram tracing a report question from the React chat UI through Next.js Socket.IO, RabbitMQ, the Python worker, embeddings, schema retrieval, SQL generation and validation, the business database, and back to the user.",
    caption: "Request and response sequence · from chat:message through validated SQL to the rendered report.",
    width: 4722,
    height: 3960,
  },
] as const;

export default function DiagramViewer() {
  const [activeId, setActiveId] = useState<(typeof diagrams)[number]["id"]>("architecture");
  const [expanded, setExpanded] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const active = diagrams.find((diagram) => diagram.id === activeId) ?? diagrams[0];

  useEffect(() => {
    let cancelled = false;
    let checking = false;
    const checkSession = async () => {
      if (checking) return;
      checking = true;
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store" });
        const session = await response.json() as { authenticated?: boolean };
        if (!cancelled) setAuthenticated(Boolean(session.authenticated));
      } catch {
        if (!cancelled) setAuthError("Could not check your session. Please try signing in.");
      } finally {
        if (!cancelled) setSessionChecked(true);
        checking = false;
      }
    };
    void checkSession();
    const interval = window.setInterval(() => void checkSession(), 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void checkSession();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  useEffect(() => listenForChatSessionChange((nextAuthenticated) => {
    setAuthenticated(nextAuthenticated);
    setSessionChecked(true);
    if (!nextAuthenticated) setExpanded(false);
  }), []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const result = await response.json() as { userId?: string; error?: string };
      if (!response.ok || !result.userId) throw new Error(result.error ?? "Sign in failed.");
      setAuthenticated(true);
      announceChatSessionChange(true);
      setPassword("");
      setAuthError("");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Sign in failed.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function signOut() {
    setAuthError("");
    try {
      const response = await fetch("/api/auth/session", { method: "DELETE" });
      if (!response.ok) throw new Error("Could not sign out. Please try again.");
      setAuthenticated(false);
      setExpanded(false);
      setPassword("");
      announceChatSessionChange(false);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not sign out. Please try again.");
    }
  }

  function accessForm() {
    return (
      <div className={styles.diagramAccessCard}>
        <span className={styles.diagramLock}><LockKeyhole size={19} aria-hidden="true" /></span>
        <p className={styles.diagramAccessEyebrow}>RESTRICTED PROJECT MATERIAL</p>
        <h3>Sign in to view the diagrams</h3>
        <p className={styles.diagramAccessDescription}>Use the same demo credentials as the AI assistant.</p>
        <form className={styles.diagramAccessForm} onSubmit={signIn}>
          <label>Username<input autoComplete="username" required maxLength={64} value={username} onChange={(event) => setUsername(event.target.value)} /></label>
          <label>Password<input autoComplete="current-password" required type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          {authError && <p className={styles.diagramAccessError} role="alert">{authError}</p>}
          <button type="submit" disabled={isSubmitting || !sessionChecked}>
            {isSubmitting ? "Signing in…" : sessionChecked ? "Unlock diagrams" : "Checking session…"}
          </button>
        </form>
      </div>
    );
  }

  useEffect(() => {
    if (!expanded) return;
    closeButton.current?.focus();
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded]);

  function onTabKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const currentIndex = diagrams.findIndex((diagram) => diagram.id === activeId);
    const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? diagrams.length - 1 : (currentIndex + (event.key === "ArrowRight" ? 1 : diagrams.length - 1)) % diagrams.length;
    const next = diagrams[nextIndex];
    setActiveId(next.id);
    document.getElementById(`diagram-tab-${next.id}`)?.focus();
  }

  return (
    <>
      <div className={styles.architectureShell}>
        <div className={styles.diagramToolbar}>
          <div className={styles.diagramTabs} role="tablist" aria-label="System diagrams" onKeyDown={onTabKeyDown}>
            {diagrams.map((diagram) => (
              <button
                key={diagram.id}
                id={`diagram-tab-${diagram.id}`}
                className={activeId === diagram.id ? styles.diagramTabActive : styles.diagramTab}
                type="button"
                role="tab"
                aria-selected={activeId === diagram.id}
                aria-controls="diagram-panel"
                tabIndex={activeId === diagram.id ? 0 : -1}
                onClick={() => setActiveId(diagram.id)}
              >
                {diagram.label}
              </button>
            ))}
          </div>
          {authenticated && <button className={styles.diagramSignOut} type="button" onClick={() => void signOut()}><LogOut size={13} aria-hidden="true" /> <span>Sign out</span></button>}
          <button className={styles.diagramExpand} type="button" onClick={() => setExpanded(true)} aria-label={`Expand ${active.label} diagram`}>
            <Maximize2 size={14} aria-hidden="true" /> <span>Expand</span>
          </button>
        </div>
        <div id="diagram-panel" className={styles.diagramPanel} role="tabpanel" aria-labelledby={`diagram-tab-${active.id}`}>
          <div className={`${styles.diagramProtectedFrame} ${!authenticated ? styles.diagramLockedFrame : ""}`}>
            <figure className={`${styles.architectureFigure} ${!authenticated ? styles.diagramBlurred : ""}`}>
              <Image src={active.src} alt={active.alt} width={active.width} height={active.height} sizes="(max-width: 900px) 100vw, 1160px" />
              <figcaption>{active.caption}</figcaption>
            </figure>
            {!authenticated && <div className={styles.diagramAccessOverlay}>{accessForm()}</div>}
          </div>
        </div>
      </div>

      {expanded && (
        <div className={styles.diagramOverlay} role="dialog" aria-modal="true" aria-label={`${active.label} diagram full view`} onClick={() => setExpanded(false)}>
          <div className={styles.diagramOverlayContent} onClick={(event) => event.stopPropagation()}>
            <div className={styles.diagramOverlayTop}>
              <span>{active.label} <i>·</i> {active.figure}</span>
              <button ref={closeButton} className={styles.diagramClose} type="button" onClick={() => setExpanded(false)} aria-label="Close full view">
                <X size={17} aria-hidden="true" /> Close
              </button>
            </div>
            <div className={styles.diagramOverlayImage}>
              <div className={`${styles.diagramExpandedFrame} ${!authenticated ? styles.diagramBlurred : ""}`}>
                <Image src={active.src} alt={active.alt} width={active.width} height={active.height} sizes="96vw" />
              </div>
              {!authenticated && <div className={styles.diagramAccessOverlay}>{accessForm()}</div>}
            </div>
            <p className={styles.diagramOverlayCaption}>{active.caption}</p>
          </div>
        </div>
      )}
    </>
  );
}
