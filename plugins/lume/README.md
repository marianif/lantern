# Lume

Lume is a local UI plugin for Lantern that teaches a practice in short paths (2–3 hours) mixing just-enough theory with hands-on work. It is built only on the public plugin contract: sandboxed UI, repository-scoped storage and workspace, plugin skills and the Agent context bridge. Lume makes no network requests and never executes learner code.

## What it does

- **Curated paths** — *DevOps for developers* (six lessons: containers, Dockerfile, Compose, CI, deploy/rollback, when not to reach for Kubernetes), *Rust for TypeScript developers* (five lessons: ownership, borrowing, enums/Result, traits/iterators, when Rust is wrong), *SQL & databases for backend developers* (five lessons: indexes, query plans, transactions and isolation, migrations, when Postgres is enough) and *Infrastructure as Code with Terraform* (five lessons: declared desired state, state as the map, reading plans, modules and variables, drift, secrets and when not to use Terraform) and *Testing that earns its keep* (five lessons: what a test is for, choosing the boundary, deterministic fixtures, fixing flaky tests, and why coverage is not confidence) and *Security for developers* (five lessons: secrets are not config, authentication is not authorization, sessions, tokens and expiry, untrusted input, and supply chain and DIY crypto) and *Networking for developers* (five lessons: what happens when you curl, TLS and certificates, proxies and load balancers, timeouts, retries and backoff, and when a service mesh is overkill) and *Kubernetes: debug a workload* (five lessons: pods, deployments and services, requests, limits and scheduling, probes and rollouts, logs, events and CrashLoops, and when Kubernetes is the wrong default).
- **A lesson runner** — a split view: guidance on the left, workbench on the right. Theory is brief; practice uses closed labs (scenario, predict, diagnose, order, fill), written artifacts with deterministic static checks (`build`), guided local labs that write files into this repository's Lume workspace, and explain-back prompts with a rubric.
- **Calibration** — declare role, stack and one goal; rate five words from Never to Decide; check one claimed strength with a quick probe. The Profile shows solid knowledge, gaps and anything to check first.
- **At the table** — a pushback scenario (`Vendor call: “it's your defect”`) with citable Evidence, three turns, coach notes and a ground-truth debrief; the bridge card *Service accounts, conversation-ready* ties it together. The service-account case is one scenario in a library, not Lume's whole identity.
- **Custom paths** — the plugin chat's `track-author` skill writes a new track in the same schema under `.lantern/lume/tracks/custom/`; press *Generate a path…* to attach a brief and *Refresh library* (or wait) to pick it up.
- **Agent skills** — `tutor`, `examiner`, `track-author`, `interviewer`, `sparring`, injected only into Lume's own plugin-scoped chat.
- **Review** — lesson review cards are scheduled on a 1/3/7/21-day ladder; a missed card resets to step 0.

## Install

Add this folder as a local plugin in Lantern (*Plugins & Marketplace → Add local plugin*) and open **Lume**. The plugin reads/writes inside the open repository:

- `.lantern/plugin-data/lume.json` — progress, profile, review schedule and settings.
- `.lantern/lume/tracks/custom/*.json` — generated paths.
- `.lantern/lume/labs/<track>/<lesson>/…` — files for guided local labs.

## Boundaries

- No code execution: checks are local static predicates; guided labs run in your own terminal.
- No network from the plugin surface; no repository edits from the plugin UI.
- The UI inherits the active Lantern theme through the host's theme payload; without it, the plugin's fallback tokens match Lantern's dark theme.
- Content is markdown-lite (bold, inline code, paragraphs, bullet lists); raw HTML is escaped. Generated paths use the same restricted format.