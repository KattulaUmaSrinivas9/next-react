"use client";

import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Maximize2, X } from "lucide-react";
import styles from "./page.module.css";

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
  const closeButton = useRef<HTMLButtonElement>(null);
  const active = diagrams.find((diagram) => diagram.id === activeId) ?? diagrams[0];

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
          <button className={styles.diagramExpand} type="button" onClick={() => setExpanded(true)} aria-label={`Expand ${active.label} diagram`}>
            <Maximize2 size={14} aria-hidden="true" /> <span>Expand</span>
          </button>
        </div>
        <div id="diagram-panel" className={styles.diagramPanel} role="tabpanel" aria-labelledby={`diagram-tab-${active.id}`}>
          <figure className={styles.architectureFigure}>
            <Image src={active.src} alt={active.alt} width={active.width} height={active.height} sizes="(max-width: 900px) 100vw, 1160px" />
            <figcaption>{active.caption}</figcaption>
          </figure>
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
              <Image src={active.src} alt={active.alt} width={active.width} height={active.height} sizes="96vw" />
            </div>
            <p className={styles.diagramOverlayCaption}>{active.caption}</p>
          </div>
        </div>
      )}
    </>
  );
}
