import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Check } from "lucide-react";
import DiagramViewer from "./diagram-viewer";
import { ProductTransitionLink } from "@/components/navigation/product-transition";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "AI Data Assistant | Uma Srinivas",
  description: "A reusable text-to-SQL framework that grounds business questions in indexed schema and context, validates read-only queries, and presents results as tables or charts.",
};

const stages = [
  { number: "01", title: "Prepare business knowledge", text: "A SQL schema and Markdown guide capture the tables, relationships, metrics, and reporting rules that matter to a business." },
  { number: "02", title: "Train and publish the index", text: "The trainer parses the source files, creates searchable schema documents and embeddings, and publishes a versioned index with relationship paths." },
  { number: "03", title: "Retrieve relevant context", text: "For each question, the worker retrieves matching schema guidance and expands the relevant joins before asking the model for SQL." },
  { number: "04", title: "Validate and report", text: "The worker checks the generated query, runs it read-only against business data, then returns structured results for a table or chart." },
];

const stack = ["Next.js", "React", "TypeScript", "Python", "RabbitMQ", "PostgreSQL", "pgvector", "OpenAI embeddings", "SQL generation", "Read-only query validation"];

export default function AiDataAssistantPage() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <ProductTransitionLink className={styles.wordmark} href="/" aria-label="Uma Srinivas portfolio home">
          <span className={styles.mark}>K<span>.</span></span><span>UMA SRINIVAS</span>
        </ProductTransitionLink>
        <ProductTransitionLink className={styles.backLink} href="/"><ArrowLeft size={15} aria-hidden="true" /> Back to portfolio</ProductTransitionLink>
      </header>

      <div className={styles.wrap}>
        <section className={styles.hero} aria-labelledby="page-title">
          <div className={styles.heroCopy}>
            <div className={styles.eyebrow}><span className={styles.pulse} /> CASE STUDY 07 <i> / </i> APPLIED AI</div>
            <h1 id="page-title">Ask your business data<br /><em>a better question.</em></h1>
            <p className={styles.lede}>
              A reusable text-to-SQL framework that helps teams explore business data in plain language. Each business brings its own schema and context; the framework indexes that knowledge, retrieves what a question needs, and returns a checked report as a table or chart.
            </p>
            <div className={styles.heroMeta}>
              <span><b>01</b> Business context</span>
              <span><b>02</b> Schema-guided SQL</span>
              <span><b>03</b> Report in chat</span>
            </div>
          </div>
          <aside className={styles.heroAside} aria-label="Project overview">
            <div className={styles.asideTop}><span>FRAMEWORK STATUS</span><span className={styles.status}>READY TO ONBOARD</span></div>
            <div className={styles.asideMetric}><strong>01</strong><span>Reusable runtime<br />for business reporting</span></div>
            <div className={styles.asideRule} />
            <div className={styles.asideBottom}><span>BUSINESS INPUTS</span><b>SCHEMA <i>+</i> CONTEXT</b></div>
            <div className={styles.asideBottom}><span>REPORT OUTPUT</span><b>TABLE <i>/</i> CHART</b></div>
          </aside>
        </section>

        <section className={styles.demoSection} aria-labelledby="demo-title">
          <div className={styles.demoInner}>
            <div className={styles.sectionHeading}>
              <div><p className={styles.kicker}>PRODUCT WALKTHROUGH <span>01:02</span></p><h2 id="demo-title">From question to report.</h2></div>
              <p>A short walkthrough of the chat experience and the report formats it can return.</p>
            </div>
            <div className={styles.videoPanel}>
              <div className={styles.videoBar}><span><i /> PRODUCT DEMO <b>·</b> TEXT-TO-SQL</span><span>PLAY WALKTHROUGH <b>↘</b></span></div>
              <div className={styles.videoFrame}>
                <video controls playsInline preload="metadata" aria-label="Demo of the AI data assistant chatbot">
                  <source src="/ai-assistant-data-tool.mp4" type="video/mp4" />
                  Your browser does not support embedded video. You can <a href="/ai-assistant-data-tool.mp4">open the demo video</a> directly.
                </video>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.problemGrid} aria-label="Problem and approach">
          <article className={styles.storyCard}>
            <p className={styles.kicker}>THE BUSINESS PROBLEM</p>
            <h2>Useful answers can get stuck behind technical steps.</h2>
            <p>Business users may know what they want to understand but not which tables, joins, or reporting definitions produce a reliable answer. New questions can turn into repeated report requests or internal-tool changes.</p>
          </article>
          <article className={`${styles.storyCard} ${styles.approachCard}`}>
            <p className={styles.kicker}>THE FRAMEWORK</p>
            <h2>Keep the engine reusable. Bring the business context.</h2>
            <p>The runtime stays the same while business-specific schema and guidance are indexed for retrieval. The worker grounds SQL generation in that context, validates the query, and sends a structured response back to the chat.</p>
          </article>
        </section>

        <section className={styles.architectureSection} aria-labelledby="architecture-title">
          <div className={styles.sectionHeading}>
            <div><p className={styles.kicker}>SYSTEM DESIGN</p><h2 id="architecture-title">Three parts, one reporting flow.</h2></div>
            <p>The web experience, Python retrieval worker, and schema trainer work together while keeping business data separate from the searchable schema index.</p>
          </div>
          <DiagramViewer />
        </section>

        <section className={styles.onboarding} aria-labelledby="onboarding-title">
          <div className={styles.onboardingIntro}>
            <p className={styles.kicker}>BUSINESS ONBOARDING</p>
            <h2 id="onboarding-title">Index the knowledge behind the questions.</h2>
            <p>The framework is ready to onboard a business by turning its schema and reporting context into a versioned index the chatbot can retrieve from.</p>
          </div>
          <ol className={styles.stageList}>
            {stages.map((stage) => (
              <li key={stage.number}>
                <span className={styles.stageNumber}>{stage.number}</span>
                <div><h3>{stage.title}</h3><p>{stage.text}</p></div>
                <Check size={17} aria-hidden="true" />
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.flowSummary} aria-labelledby="flow-title">
          <div><p className={styles.kicker}>REQUEST LIFECYCLE</p><h2 id="flow-title">Ask. Retrieve. Validate. Answer.</h2></div>
          <div className={styles.flowSteps}>
            <span><b>01</b> Ask in plain language</span><i aria-hidden="true" />
            <span><b>02</b> Retrieve schema context</span><i aria-hidden="true" />
            <span><b>03</b> Generate and validate SQL</span><i aria-hidden="true" />
            <span><b>04</b> Render a report</span>
          </div>
        </section>

        <section className={styles.stackSection} aria-labelledby="stack-title">
          <div><p className={styles.kicker}>TECHNOLOGY</p><h2 id="stack-title">Built across the stack.</h2></div>
          <div className={styles.stackList}>{stack.map((item) => <span key={item}>{item}</span>)}</div>
        </section>

        <section className={styles.closing}>
          <p className={styles.kicker}>A REUSABLE APPROACH TO BUSINESS REPORTING</p>
          <h2>Give the framework the context.<br /><em>Let teams ask better questions.</em></h2>
          <div className={styles.closingLinks}>
            <ProductTransitionLink href="/#work"><ArrowLeft size={15} aria-hidden="true" /> Back to selected work</ProductTransitionLink>
            <Link href="mailto:umasrinivas9k@gmail.com">Get in touch <ArrowUpRight size={15} aria-hidden="true" /></Link>
          </div>
        </section>
      </div>
    </main>
  );
}
