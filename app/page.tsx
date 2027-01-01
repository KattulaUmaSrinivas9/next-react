"use client";

import { useState } from "react";
import Image from "next/image";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, Code2, Layers3, Mail, Menu, Pause, Play, Sparkles, X } from "lucide-react";
import { ProductTransitionLink } from "@/components/navigation/product-transition";

const projects = [
  {
    number: "01", category: "Wireless · Customer Experience", title: "AT&T WAM",
    subtitle: "Shared account journeys built for wireless customers.",
    description: "Customer-facing account and wireless experiences delivered across seven business journeys in a shared Nx monorepo. The work brings together reusable, accessible React and Next.js applications, full-stack integrations, and legacy flow modernization.",
    work: ["Improved consistency across seven customer-facing journeys by shaping reusable, responsive, WCAG-compliant experiences with product, UX, and engineering teams", "Shipped 12 features across account, profile, registration, and wireless journeys, including One Connect, earning stakeholder recognition for delivery quality", "Modernized five legacy Order Details flows and integrated backend services for complex, multi-step account journeys", "Supported dependable delivery with 90%+ unit test coverage, zero critical SonarQube or Veracode findings, and Jira-linked specifications for AI-assisted development"],
    stack: ["React", "Next.js", "Nx", "CMS", "WCAG", "Windsurf"], accent: "blue",
    links: [{ label: "AT&T", href: "https://www.att.com" }],
  },
  {
    number: "02", category: "Analytics · Retail", title: "Walmart Traffic Sense",
    subtitle: "Making customer behavior easier to understand.",
    description: "An internal analytics dashboard built to give teams more ownership of their data and reduce reliance on third-party analytics. The experience centers on clear KPIs, drill-down analysis, and useful export workflows.",
    work: ["Gave teams more ownership of analytics reporting and reduced reliance on third-party tools", "Made key performance indicators easier to interpret with focused dashboards and visual summaries", "Enabled deeper analysis through drill-down, filtering, and export workflows", "Kept reporting dependable by integrating backend services and validating analytics tracking across releases"],
    stack: ["React", "Next.js", "Java", "Spring Boot", "BigQuery", "REST APIs", "AG Grid", "AM Charts", "Accessibility"], accent: "lilac",
    links: [],
  },
  {
    number: "03", category: "Commerce · Product Experience", title: "Walmart Savings & Subscriptions",
    subtitle: "Accessible shopping flows, from savings to subscriptions.",
    description: "Responsive savings pages and server-rendered subscription flows built with reusable UI components. The work focused on accessibility, performance, and clear end-to-end customer journeys across devices.",
    work: ["Made savings easier to discover through clear, accessible shopping journeys across devices", "Simplified subscription management with reusable, server-rendered customer flows", "Improved page stability and responsiveness with feature flags, lazy loading, GraphQL, and API caching"],
    stack: ["Next.js", "React", "Node.js", "GraphQL", "WCAG"], accent: "mint",
    links: [
      { label: "Walmart Savings", href: "https://www.walmart.com/savings" },
      { label: "Walmart Subscriptions", href: "https://www.walmart.com/subscriptions" },
    ],
  },
  {
    number: "04", category: "Energy · Customer Experience", title: "DE Texas Acquisition",
    subtitle: "One place for plans, usage, and payments.",
    description: "A mobile-responsive energy web application for managing customer profiles, electricity plans, terms, utilization, and payments, designed around clear user workflows.",
    work: ["Brought customer profiles, energy plans, usage, and payments into clear mobile-ready journeys", "Made enrollment and payment flows easier to access with responsive, server-rendered experiences", "Protected account workflows through authenticated integrations with customer and billing services", "Expanded access with multilingual, WCAG 2.1 components and raised unit test coverage above 80%"],
    stack: ["React", "Next.js", "TypeScript", "Spring Boot", "REST APIs", "AWS Cognito", "Python", "FastAPI", "WCAG 2.1"], accent: "blue",
    links: [{ label: "Direct Energy", href: "https://www.directenergy.com/" }],
  },
  {
    number: "05", category: "Enterprise · Operations Platform", title: "Omnia",
    subtitle: "A configurable platform for web, desktop, and service operations.",
    description: "A suite of web and desktop applications for managing users, releases, regional flags, and service workflows. Dashboards surfaced container and process logs, while configurable services connected the UI to backend systems.",
    work: ["Made service and release operations available through responsive web and desktop workflows", "Enabled teams to manage user access, releases, and regional feature flags in a new admin application", "Improved operational visibility by streaming container and process logs into dashboards", "Secured cross-service workflows with authenticated APIs and shared backend integrations"],
    stack: ["React", "Next.js", "Electron", "FastAPI", "OAuth2 / JWT", "Sockets", "WCAG 2.1"], accent: "lilac",
    links: [{ label: "About Entain", href: "https://www.entaingroup.com/about-entain/" }],
  },
  {
    number: "06", category: "SaaS · Conversational AI", title: "Techforce Chatbot",
    subtitle: "A configurable chatbot platform built from connected services.",
    description: "A multi-service chatbot product with a React interface, NLP training, chat history, feedback, and content management. The SaaS release brought together nine containerized services behind configurable environment settings.",
    work: ["Helped teams configure chatbot conversations and content through dialog-modeling and catalogue workflows", "Connected training, chat history, and feedback into one multi-service product experience", "Kept NLP training workloads manageable with queued jobs instead of starting every process at once", "Prepared a nine-service SaaS release for cloud marketplace delivery"],
    stack: ["React", "Node.js", "Python", "WebSockets", "RabbitMQ", "Elasticsearch", "Docker"], accent: "gold",
    links: [{ label: "Supervity", href: "https://www.supervity.ai/" }],
  },
  {
    number: "07", category: "Education · Mobile", title: "Digital Books",
    subtitle: "Learning content that works across platforms.",
    description: "A digital books experience for web and mobile, with reusable Angular components and offline access. Automated content ingestion helped move book data and assets into MongoDB and AWS S3.",
    work: ["Expanded access to digital books across web, iOS, and Android, including offline reading for low-connectivity regions", "Cut new feature delivery time by 30% with a shared cross-platform application foundation", "Reduced manual content processing by 90% through automated ingestion pipelines", "Improved assessment and user-control workflows through optimized backend services"],
    stack: ["Angular", "Ionic", "TypeScript", "MongoDB", "AWS S3"], accent: "blue",
    links: [{ label: "OneLern Experience", href: "https://www.onelern.com/experience" }],
  },
];

const experience = [
  { years: "Mar 2026 — Present", company: "AT&T", role: "Senior Software Engineer", focus: "Customer journeys · Frontend platform · Full stack", highlights: ["Drive frontend architecture and delivery across seven customer-facing journeys in a shared Nx monorepo, translating Figma specifications with product, UX, and engineering teams into reusable, responsive, WCAG-compliant React and Next.js applications.", "Shipped 12 customer-facing features across account management, profile, registration, and wireless journeys, including One Connect; recognized by stakeholders for delivery quality.", "Migrated five legacy Order Details flows into the shared Nx monorepo, improving code reuse, maintainability, and consistency across applications.", "Integrate backend services for account management and multi-step customer journeys.", "Maintain 90%+ unit test coverage across components, hooks, utilities, and workflows; address SonarQube and Veracode findings while maintaining zero critical findings.", "Use Windsurf and other AI coding tools with feature-specific Markdown specifications and Jira-linked technical documentation to support specification-driven development."] },
  { years: "2025 — 2026", company: "Walmart Inc.", role: "UI Full Stack Engineer", focus: "Retail analytics, subscriptions & accessible commerce", highlights: ["Built Java/Spring Boot REST APIs for Walmart’s Traffic Sense analytics workflows.", "Led delivery across internal analytics and customer-facing Savings and subscription experiences.", "Delivered KPI dashboards using BigQuery, AG Grid, and AM Charts, with filtering, drill-down, and export workflows.", "Improved rendering and API performance; validated quality with over 90% unit test coverage, Playwright/TestCafe flows, and NVDA/VoiceOver checks."] },
  { years: "2023 — 2025", company: "Zelante Technologies", role: "Senior UI Developer", focus: "Energy customer experiences · NRG Energy", highlights: ["Led full-stack delivery of mobile-ready customer journeys for profiles, plans, usage, and payments.", "Built React/Next.js experiences and secure Spring REST integrations using Cognito and JWT; explored an App Router/AWS Lambda proof of concept.", "Created reusable, multilingual Storybook components meeting WCAG 2.1 and used SSR/SSG to improve first-load performance and SEO.", "Raised unit test coverage above 80% and reduced deployment errors by 30% through Jenkins and SonarQube workflows."] },
  { years: "2021 — 2023", company: "Ivy Comptech / Entain", role: "Senior Software Engineer", focus: "Omnia · Web, desktop & operations platform", highlights: ["Turned product journeys and UX designs into responsive, WCAG-aligned Next.js web and Electron desktop workflows.", "Created an admin application from scratch for user management, releases, and regional feature flags.", "Developed Python/FastAPI REST APIs and integrated Java microservices behind product workflows.", "Secured API access with OAuth2/JWT and streamed live container/process logs to dashboards over sockets."] },
  { years: "2019 — 2021", company: "Digitamize / Techforce.ai", role: "Full Stack Developer", focus: "Conversational AI · SaaS · Microservices", highlights: ["Built React chatbot and NLP Trainer features with Node/Express APIs for dialog modeling, training, chat history, and feedback.", "Designed RabbitMQ-backed NLP job queues to control concurrent workloads and prevent VM overload.", "Integrated Keycloak and ForgeRock authentication and supported migration of auth data from MongoDB to PostgreSQL.", "Dockerized nine services and prepared build/release scripts for cloud marketplace delivery."] },
  { years: "2017 — 2019", company: "Fortunapix Pvt Ltd", role: "MERN Stack Developer", focus: "Education technology · Digital books", highlights: ["Delivered Angular and Ionic digital book experiences across web and mobile platforms.", "Implemented Java/Spring REST services for book, user, and assessment workflows, with offline reading in the mobile app.", "Automated content and asset ingestion into MongoDB and AWS S3, reducing manual processing by 90%.", "Built reusable UI components and supported a modular Kubernetes deployment."] },
];

const skillGroups = {
  Frontend: ["HTML", "CSS", "JavaScript", "jQuery", "AJAX", "Bootstrap", "React", "Next.js", "Angular", "TypeScript", "WordPress", "Socket.IO", "Strapi Headless CMS", "Storybook", "JSON", "API integration"],
  Backend: ["Node.js", "Express.js", "Java", "Spring Boot", "JPA", "Thymeleaf", "Play Framework", "Python", "Bottle", "FastAPI", "Microsoft Bot Framework", "REST APIs", "GraphQL", "RabbitMQ"],
  Data: ["SQL", "NoSQL", "PostgreSQL", "MongoDB", "BigQuery", "Elasticsearch", "AG Grid", "AM Charts"],
  AI: ["Rasa", "TensorFlow", "Apache OpenNLP", "GitHub Copilot", "Claude Opus 4.6", "Wibey"],
  Testing: ["RTL / React Testing Library", "Jest", "Enzyme", "JUnit", "Playwright", "TestCafe", "WCAG 2.1", "NVDA / VoiceOver", "SonarQube"],
  DevOps: ["AWS", "CI/CD", "Docker", "Kubernetes", "NGINX", "Jenkins", "GitHub Actions", "Git", "TFS", "Bitbucket", "ESLint", "npm", "Webpack"],
  "Platforms & Methods": ["Windows", "Linux", "Test Driven Development", "Waterfall", "Agile", "Scrum"],
};
const featuredSkills = new Set(["React", "Node.js", "Elasticsearch", "GitHub Copilot", "Jest", "CI/CD", "Test Driven Development"]);

type SkillGroup = keyof typeof skillGroups;
const groupNames = Object.keys(skillGroups) as SkillGroup[];
const remainingTechnologies = ["Angular", "JavaScript", "TypeScript", "Storybook", "Express.js", "Spring Boot", "FastAPI", "GraphQL", "RabbitMQ", "PostgreSQL", "MongoDB", "Kubernetes", "Jenkins", "GitHub Actions", "Rasa", "TensorFlow", "Playwright", "NGINX", "Elasticsearch", "Strapi Headless CMS", "WordPress"];
const blogArticles = [
  { title: "React deployments with runtime configuration", href: "https://umasrinivask.medium.com/React-application-deployments-with-runtime-configuration-dd42820e3f50", type: "DEPLOYMENT" },
  { title: "Multi-stage Docker images for React apps", href: "https://umasrinivask.medium.com/build-a-multi-stage-docker-image-for-React-app-to-load-runtime-environment-settings-911517f5f58d", type: "DOCKER" },
  { title: "Dockerize Elasticsearch & Kibana securely", href: "https://umasrinivask.medium.com/dockerize-elasticsearch-kibana-with-x-packs-security-237589acb3fd", type: "ELASTICSEARCH" },
  { title: "Nginx as a reverse proxy with Docker Compose", href: "https://umasrinivask.medium.com/configure-nginx-as-a-reverse-proxy-with-docker-compose-file-4ebba2b75c89", type: "INFRASTRUCTURE" },
];
const techStarPositions: [number, number][] = (() => {
  const positions: [number, number][] = [];
  let seed = 42817;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let attempt = 0; positions.length < remainingTechnologies.length && attempt < 5000; attempt += 1) {
    const left = 5 + random() * 90;
    const top = 7 + random() * 86;
    const portraitClearance = ((left - 50) / 18.5) ** 2 + ((top - 50) / 26.5) ** 2;
    const spacedFromStars = positions.every(([x, y]) => Math.hypot((left - x) * 3.4, (top - y) * 2.5) > 25);
    if (portraitClearance > 1.12 && spacedFromStars) positions.push([left, top]);
  }

  return positions;
})();

export default function Portfolio() {
  const [activeProject, setActiveProject] = useState(0);
  const [openExperience, setOpenExperience] = useState<number | null>(0);
  const [skillGroup, setSkillGroup] = useState<SkillGroup>("Frontend");
  const [menuOpen, setMenuOpen] = useState(false);
  const [motionPaused, setMotionPaused] = useState(false);
  const project = projects[activeProject];

  const moveProject = (direction: number) => setActiveProject((current) => (current + direction + projects.length) % projects.length);

  return (
    <>
      <a className="skip-link" href="#top">Skip to main content</a>
      <main>
      <header className="site-header">
        <a className="wordmark" href="#top" aria-label="K. Uma Srinivas, home"><span className="wordmark-mark">K<span>.</span></span><span>UMA SRINIVAS</span></a>
        <button className="mobile-menu" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} aria-controls="primary-navigation" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}</button>
        <nav id="primary-navigation" className={menuOpen ? "nav-links nav-open" : "nav-links"} aria-label="Main navigation">
          <a href="#about" onClick={() => setMenuOpen(false)}>About</a>
          <a href="#experience" onClick={() => setMenuOpen(false)}>Work</a>
          <ProductTransitionLink href="/projects/ai-data-assistant" onClick={() => setMenuOpen(false)}>Product</ProductTransitionLink>
          <a href="#skills" onClick={() => setMenuOpen(false)}>Skills</a>
          <a className="nav-external" href="https://www.linkedin.com/feed/update/urn:li:activity:6713165668218499072" target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)}>LinkedIn <ArrowUpRight size={13} aria-hidden="true" /></a>
          <a className="nav-external" href="https://github.com/KattulaUmaSrinivas9" target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)}>GitHub <ArrowUpRight size={13} aria-hidden="true" /></a>
          <a className="nav-contact" href="mailto:umasrinivas9k@gmail.com">Let&apos;s talk <ArrowUpRight size={15} /></a>
        </nav>
      </header>

      <section className="hero section-wrap" id="top" tabIndex={-1}>
        <div className="hero-copy">
          <div className="eyebrow"><span className="status-dot" /> UI ENGINEERING · FULL STACK</div>
          <h1>Thoughtful interfaces.<br /><span>Systems that scale.</span></h1>
          <p className="hero-intro">I&apos;m Uma, a UI full stack engineer turning complex products into clear, reliable experiences.</p>
          <div className="hero-actions"><a className="button button-primary" href="#work">Browse my work <ArrowDown size={16} aria-hidden="true" /></a><a className="text-link" href="mailto:umasrinivas9k@gmail.com"><Mail size={16} aria-hidden="true" /> Get in touch</a></div>
          <div className="hero-meta"><span><Code2 size={14} /> UI · Full Stack</span><span>10 years building for the web</span></div>
        </div>
        <div className="hero-visual-column">
        <div className={motionPaused ? "hero-art motion-paused" : "hero-art"} aria-label="Portrait surrounded by interactive technology stars" role="group" onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const x = (event.clientX - bounds.left) / bounds.width - 0.5;
          const y = (event.clientY - bounds.top) / bounds.height - 0.5;
          event.currentTarget.style.setProperty("--grid-shift-x", `${x * 4}px`);
          event.currentTarget.style.setProperty("--grid-shift-y", `${y * 4}px`);
          event.currentTarget.style.setProperty("--orbit-shift-x", `${x * 7}px`);
          event.currentTarget.style.setProperty("--orbit-shift-y", `${y * 6}px`);
          event.currentTarget.style.setProperty("--portrait-shift-x", `${x * -6}px`);
          event.currentTarget.style.setProperty("--portrait-shift-y", `${y * -5}px`);
        }} onPointerLeave={(event) => {
          ["--grid-shift-x", "--grid-shift-y", "--orbit-shift-x", "--orbit-shift-y", "--portrait-shift-x", "--portrait-shift-y"].forEach((property) => event.currentTarget.style.setProperty(property, "0px"));
        }}>
          <button type="button" className="motion-toggle" aria-label={motionPaused ? "Play decorative motion" : "Pause decorative motion"} aria-pressed={motionPaused} title={motionPaused ? "Play decorative motion" : "Pause decorative motion"} onClick={() => setMotionPaused(!motionPaused)}>{motionPaused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}</button>
          <div className="art-grid" />
          <div className="tech-starfield" role="group" aria-label="Additional technology stars">
            {remainingTechnologies.map((technology, index) => {
              const [left, top] = techStarPositions[index];
              const edgeClass = left < 16 ? "tech-star-left" : left > 84 ? "tech-star-right" : "";
              const verticalClass = top > 72 ? "tech-star-above" : "";
              return <button key={technology} type="button" className={`tech-star ${edgeClass} ${verticalClass}`} style={{ left: `${left}%`, top: `${top}%` }} aria-label={technology} data-tech={technology} />;
            })}
          </div>
          <div className="profile-planets" role="group" aria-label="External profiles">
            <div className="jupiter-system" role="group" aria-label="GitHub profile with orbiting particles">
              <div className="jupiter-granules jupiter-granules-outer" aria-hidden="true">{Array.from({ length: 44 }, (_, index) => { const angle = index * 2.39996; const wobble = ((index * 37) % 17) / 17; const radiusX = 43 + wobble * 13; const radiusY = 41 + ((index * 23) % 19) / 19 * 13; const left = (50 + Math.cos(angle) * radiusX).toFixed(3); const top = (50 + Math.sin(angle) * radiusY).toFixed(3); const size = (.8 + ((index * 11) % 13) / 13 * 1.5).toFixed(2); return <i key={index} style={{ left: `${left}%`, top: `${top}%`, width: `${size}px`, height: `${size}px` }} />; })}</div>
              <div className="jupiter-granules jupiter-granules-inner" aria-hidden="true">{Array.from({ length: 32 }, (_, index) => { const angle = index * 2.39996 + .6; const wobble = ((index * 29) % 15) / 15; const radiusX = 42 + wobble * 12; const radiusY = 40 + ((index * 17) % 17) / 17 * 12; const left = (50 + Math.cos(angle) * radiusX).toFixed(3); const top = (50 + Math.sin(angle) * radiusY).toFixed(3); const size = (.8 + ((index * 7) % 11) / 11 * 1.4).toFixed(2); return <i key={index} style={{ left: `${left}%`, top: `${top}%`, width: `${size}px`, height: `${size}px` }} />; })}</div>
              <a className="profile-planet profile-planet-code" href="https://github.com/KattulaUmaSrinivas9" target="_blank" rel="noreferrer" aria-label="GitHub" />
            </div>
            <a className="profile-planet profile-planet-network" href="https://www.linkedin.com/feed/update/urn:li:activity:6713165668218499072" target="_blank" rel="noreferrer" aria-label="LinkedIn" />
            <div className="writing-planet-system" role="group" aria-label="Writing profile with four orbiting articles">
              <div className="blog-orbit">
                {blogArticles.map((article, index) => <a key={article.href} className={`blog-moon blog-moon-${index + 1}`} href={article.href} target="_blank" rel="noreferrer" aria-label={article.title} title={article.title} />)}
              </div>
              <a className="profile-planet profile-planet-writing" href="https://umasrinivask.medium.com/" target="_blank" rel="noreferrer" aria-label="Blogs" />
            </div>
          </div>
          <div className="orbit orbit-one" role="group" aria-label="Featured technologies orbiting Uma">
            <span className="orbit-tech orbit-tech-one"><span>React</span></span><span className="orbit-tech orbit-tech-two"><span>Next.js</span></span><span className="orbit-tech orbit-tech-three"><span>Node.js</span></span><span className="orbit-tech orbit-tech-seven"><span>Docker</span></span>
          </div>
          <div className="orbit orbit-two" role="group" aria-label="More featured technologies">
            <span className="orbit-tech orbit-tech-four"><span>Applied AI</span></span><span className="orbit-tech orbit-tech-five"><span>AWS</span></span><span className="orbit-tech orbit-tech-six"><span>Java</span></span><span className="orbit-tech orbit-tech-eight"><span>Python</span></span>
          </div>
          <div className="portrait-frame"><Image src="/photo.png" alt="Portrait of K. Uma Srinivas" width={220} height={220} priority className="portrait-image" /></div>
        </div>
        <ProductTransitionLink className="hero-project-link" href="/projects/ai-data-assistant" aria-label="View the AI Data Assistant product">
          <span className="hero-project-copy"><span className="hero-project-kicker">AI PRODUCT · BUSINESS INTELLIGENCE</span><strong>AI Data Assistant</strong></span>
          <span className="hero-project-action">See the product <ArrowUpRight size={14} aria-hidden="true" /></span>
        </ProductTransitionLink>
        </div>
        <div className="hero-bottom"><span><span className="hero-specialty-highlight">FRONTEND × FULL STACK × PRODUCT THINKING × APPLIED AI</span></span><a href="#about" aria-label="Scroll to about"><ArrowDown size={16} /></a><span>SCROLL TO EXPLORE</span></div>
      </section>

      <section className="section-wrap work-section" id="work">
        <div className="section-heading"><div><div className="eyebrow">PRODUCTS, PLATFORMS &amp; EXPERIENCES</div><h2>What I&apos;ve helped build<span className="heading-period">.</span></h2></div><p>Product stories across retail and e-commerce, sports betting, energy, SaaS, and education—told through the decisions and details behind the UI.</p></div>
        <div className={`project-feature accent-${project.accent}`}>
          <div className="project-index-panel">
            <span className="project-index-number">{project.number}</span>
            <div className="project-topline"><span className="eyebrow">{project.category}</span><span className="project-count">{project.number} <i>/</i> 0{projects.length}</span></div>
            <h3>{project.title}</h3><p className="project-subtitle">{project.subtitle}</p>
            <div className="tag-list">{project.stack.map((tag) => <span key={tag}>{tag}</span>)}</div>
          </div>
          <div className="project-info">
            <div className="project-summary-label"><span className="status-dot" /> CASE STUDY</div>
            <p className="project-description">{project.description}</p>
            <div className="project-contribution"><span className="contribution-label">WHAT I CONTRIBUTED</span><ul>{project.work.map((item) => <li key={item}><Check size={15} aria-hidden="true" />{item}</li>)}</ul></div>
            <div className="project-link-actions">{project.links.length > 0 ? project.links.map((link) => <a key={link.href} href={link.href} target="_blank" rel="noreferrer">{link.label}<ArrowUpRight size={14} /></a>) : <span className="project-confidential"><strong>INTERNAL TOOL · CONFIDENTIAL</strong><small>Details are kept high level.</small></span>}</div>
            <div className="project-controls"><span className="project-current">STORY 0{activeProject + 1} OF 0{projects.length}</span><div className="arrow-controls"><button type="button" onClick={() => moveProject(-1)} aria-label="Previous project"><ArrowLeft size={17} aria-hidden="true" /></button><button type="button" onClick={() => moveProject(1)} aria-label="Next project"><ArrowRight size={17} aria-hidden="true" /></button></div></div>
          </div>
        </div>
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">Project {activeProject + 1} of {projects.length}: {project.title}</p>
        <div className="project-selector" role="group" aria-label="Choose a project">{projects.map((item, index) => <button type="button" key={item.number} onClick={() => setActiveProject(index)} className={activeProject === index ? "selector-item selector-active" : "selector-item"} aria-pressed={activeProject === index}><span className="selector-number">{item.number}</span><span className="selector-text"><strong>{item.title}</strong><small>{item.category}</small></span><ArrowUpRight size={15} aria-hidden="true" /></button>)}</div>
      </section>

      <section className="about-section" id="about"><div className="section-wrap about-grid"><div className="about-aside"><div className="eyebrow">A LITTLE ABOUT HOW I WORK</div><div className="about-stamp"><Code2 size={32} aria-hidden="true" /><span>HUMAN FIRST<br />SYSTEMS MINDED</span></div><div className="about-aside-note">From the first sketch to the production dashboard, I enjoy the whole path from problem to shipped product.</div></div><div className="about-copy"><h2>Curious by default.<br /><span>Practical by design.</span></h2><p className="about-lead">For 10 years, I&apos;ve worked across the full product journey—from shaping an idea and building its interface to connecting services and making releases dependable.</p><p>I like the hard middle: untangling a complex workflow, finding the simplest useful shape, and making sure the result works for more people and more devices. I bring a systems mindset to UI work, and a care for detail to the systems behind it.</p><div className="about-facts"><div><strong>10<span>+</span></strong><small>YEARS IN SOFTWARE</small></div><div><strong>5</strong><small>INDUSTRIES</small></div><div><strong>12<span>+</span></strong><small>APPS &amp; PROJECTS DELIVERED</small></div></div><div className="credentials"><span>AWS CERTIFIED DEVELOPER — ASSOCIATE</span><span>APOLLO CERTIFIED DEVELOPER</span></div></div></div></section>

      <section className="section-wrap experience-section" id="experience"><div className="section-heading"><div><div className="eyebrow">WHERE I&apos;VE BEEN</div><h2>Experience<span className="heading-period">.</span></h2></div><p>Growing from cross-platform product work into full-stack experiences and large-scale retail products.</p></div><div className="timeline">{experience.map((item, index) => <article className={openExperience === index ? "experience-item experience-open" : "experience-item"} key={item.company}><span className="timeline-marker">0{index + 1}</span><button id={`experience-toggle-${index}`} className="experience-toggle" onClick={() => setOpenExperience(openExperience === index ? null : index)} aria-expanded={openExperience === index} aria-controls={`experience-panel-${index}`}><span className="experience-years">{item.years}</span><span className="experience-main"><strong>{item.company}</strong><span>{item.role}</span></span><span className="experience-focus">{item.focus}</span><span className="experience-chevron"><ChevronDown size={18} aria-hidden="true" /></span></button><div id={`experience-panel-${index}`} className="experience-details" role="region" aria-labelledby={`experience-toggle-${index}`} hidden={openExperience !== index}><ul>{item.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul></div></article>)}</div></section>

      <section className="skills-section" id="skills"><div className="section-wrap skills-layout"><div className="skills-intro"><div className="eyebrow">TOOLS &amp; TECHNOLOGIES</div><h2>How I build<br /><span>across the stack.</span></h2><p>Explore the tools and practices I use across frontend, backend, AI, cloud, data, testing, and delivery.</p><div className="skill-categories" role="group" aria-label="Filter skills by category">{groupNames.map((group) => <button type="button" key={group} aria-pressed={skillGroup === group} className={skillGroup === group ? "skill-tab skill-tab-active" : "skill-tab"} onClick={() => setSkillGroup(group)}>{group}<ArrowUpRight size={13} aria-hidden="true" /></button>)}</div></div><div className="skills-panel" role="region" aria-label={`${skillGroup} skills`} aria-live="polite"><div className="skills-panel-top"><span><Layers3 size={16} aria-hidden="true" /> {skillGroup}</span><span>0{groupNames.indexOf(skillGroup) + 1} / 0{groupNames.length}</span></div><div className="skills-cloud">{skillGroups[skillGroup].map((skill) => <span key={skill} className={featuredSkills.has(skill) ? "skill-pill skill-pill-featured" : "skill-pill"}>{skill}{featuredSkills.has(skill) && <Sparkles size={13} aria-hidden="true" />}</span>)}</div><div className="skills-note"><span className="status-dot" /> ALWAYS LEARNING, ALWAYS SHIPPING</div></div></div></section>

      <section className="writing-section section-wrap"><div className="section-heading"><div><div className="eyebrow">NOTES FROM THE BUILD</div><h2>Writing &amp; community<span className="heading-period">.</span></h2></div><p>Practical notes on shipping, deployment, and the infrastructure that supports great product experiences.</p></div><div className="writing-list">{blogArticles.map((article, index) => <a key={article.href} href={article.href} target="_blank" rel="noreferrer"><span className="writing-number">0{index + 1}</span><span className="writing-title">{article.title}</span><span className="writing-type">{article.type}</span><ArrowUpRight size={17} /></a>)}</div></section>

      <footer className="footer"><div className="section-wrap"><div className="footer-cta"><div><div className="eyebrow">HAVE A GOOD PROBLEM TO SOLVE?</div><h2>Let&apos;s make it<br /><span>make sense.</span></h2></div><div className="footer-contact-links"><a className="footer-email" href="mailto:umasrinivas9k@gmail.com">umasrinivas9k@gmail.com <ArrowUpRight size={20} /></a></div></div><div className="footer-bottom"><a className="wordmark" href="#top" aria-label="K. Uma Srinivas, home"><span className="wordmark-mark">K<span>.</span></span><span>UMA SRINIVAS</span></a><span>UI FULL STACK ENGINEER · 2026</span><div><a href="https://github.com/KattulaUmaSrinivas9" target="_blank" rel="noreferrer">CODE <ArrowUpRight size={12} /></a><a href="https://www.linkedin.com/feed/update/urn:li:activity:6713165668218499072" target="_blank" rel="noreferrer">PROFILE <ArrowUpRight size={12} /></a></div></div></div></footer>
      </main>
    </>
  );
}
