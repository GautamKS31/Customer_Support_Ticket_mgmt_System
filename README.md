# Customer Support Ticket Management System (SupportDesk AI)

A full-stack **MERN + Agentic AI** support workspace that prevents duplicate tickets, prioritizes urgent issues with SLA tracking, detects cross-customer outages, and drafts RAG-grounded replies for human approval.

---

## Tech Stack

- **Frontend:** React, Vite, React Router, Axios, Lucide Icons
- **Backend:** Node.js, Express, JWT (Access + Rotating Refresh Tokens), RBAC Middleware
- **Database & Vector Store:** MongoDB Atlas + Mongoose
- **AI & RAG:** Google Gemini (`gemini-2.5-flash` + `gemini-embedding-001`) with deterministic local fallbacks

---

## How to Run Locally

### 1. Backend
```bash
cd backend
npm install
# Copy backend/.env.example to backend/.env and fill in your values
npm run dev
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (e.g., `http://localhost:5173` or `http://localhost:5174`).

---

## How to Use (Quick Walkthrough for Reviewers)

The Login page provides **1-click Auto-Fill** buttons for all three roles (`Customer`, `Support Agent`, and `Manager / Admin`), or you can register new accounts via the **Register** tab.

### 1. Customer Flow (`/portal`)
1. Sign in as **Customer** → click **+ Raise New Ticket**.
2. Choose category (preset or custom under *Other*), channel (*Web Portal* / *Email*), and priority (`1 · Urgent` → `4 · Low`).
3. While typing, **Live Deflection** surfaces existing tickets, Help Articles, and active Major Incidents.
4. Submitting a near-identical active ticket (`>= 80%` match) is blocked (`409 Conflict`) and redirected to the existing ticket.
5. Track progress on the **5-Step Status Bar** (`Received → AI Triaged → Agent Reviewing → Reply Sent → Resolved`) and add follow-up updates directly in the thread.

### 2. Support Agent Flow (`/tickets` & `/tickets/:id`)
1. Sign in as **Support Agent** → open **Ticket Inbox** (active tickets sort above resolved tickets by `Priority 1 → 4` and earliest SLA; type `1`–`4` in search to filter by priority).
2. Open any ticket to view the auto-populated **4-Box AI Panel** and persisted MongoDB `AgentContext`:
   - **Box 1:** Summary, intent, sentiment, routing queue, and **1-click Split into Linked Sub-Tickets** if multiple issues were bundled.
   - **Box 2:** Vector RAG duplicate history match (`Merge & Close` or `Not a Duplicate`).
   - **Box 3:** Vector RAG Knowledge Base articles.
   - **Box 4:** Deterministic draft verification checks.
3. Review/edit the pending AI draft and click **Approve & Send to Customer** (customers never see unapproved drafts or internal notes).
4. Click **Merge Spam Duplicates** in the inbox banner to collapse identical same-customer spam tickets into one active ticket.

### 3. Major Incidents Flow (`/incidents`)
1. When `>= 2` **different customers** report the same outage, private threads are never merged — the system auto-creates a P1 **Master Incident (`INC-xxx`)** (and flags **Regressions** if a resolved outage recurs).
2. Update investigation status once, click **AI Draft Resolution Broadcast**, and click **Resolve & Notify All Customers** to privately message and resolve all linked tickets in one click.

### 4. Manager / Admin Flow (`/dashboard` & `/knowledge-base`)
1. Sign in as **Manager / Admin** to monitor live KPIs, the **Urgent & SLA Escalation Radar**, **Detected Duplicate Watchlist**, and **Category Breakdown**.
2. Use **AI Triage All Open Tickets** for bulk triage, or open **Knowledge Base** to publish new Help Articles (automatically embedded for RAG).

### Optional Demo Seed Scripts (run inside `backend/`)
- Same-customer spam test: `node src/seed/seedData.js "Laptop problem" "My laptop keeps freezing" 10`
- Cross-customer outage test: `node src/seed/seedIncident.js "Payment checkout failing with 502 error" "Billing"`

---

## Application Flow

```mermaid
flowchart TD
    A["1. Login & Role Check (JWT + RBAC)"]
    A -->|Customer| B["Customer Portal: Raise Ticket & Live Deflection"]
    A -->|Support Agent / Manager| E["Support Queue, Major Incidents & Dashboard"]
    B --> C{"Duplicate Check"}
    C -->|Same User >= 80% Match| C1["Block (409) & Redirect to Existing Ticket"]
    C -->|Valid Ticket| D["Save in MongoDB + Auto 5-Agent RAG Pipeline"]
    D --> E
    E --> F["Human Approval / Merge Spam / Split / Broadcast Incident"]
    F --> G["Customer Sees Approved Reply & 5-Step Status Tracker"]
```

---

## System Architecture

```mermaid
flowchart LR
    FE["Frontend\nReact + Vite"] -->|REST API + JWT| BE["Backend\nNode.js + Express"]
    BE --> ORCH["5-Agent Deterministic Orchestrator\n(Gemini LLM + Rule Guardrails)"]
    ORCH --> DB[("MongoDB Atlas\nOperational Records + Vector Embeddings\n+ Global Agent Context + Audit Logs")]
    BE --> DB
```

---

## Deployment Overview

- **Database:** MongoDB Atlas
- **Backend:** Render (Node.js Web Service, root `backend/`, start `npm start`)
- **Frontend:** Vercel (Vite build, root `frontend/`, output `dist/`)
