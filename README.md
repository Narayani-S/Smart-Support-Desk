# 🎫 SupportDesk — AI-Powered IT Help Desk Portal

A full-stack, multi-role IT support portal with an AI-powered knowledge base, RAG pipeline, automated ticket classification, and agent ownership locking — built with FastAPI and Vanilla JS.

---

## 🏗️ Project Structure

```
support_portal/
├── main.py                    # FastAPI entry point + startup RAG indexing
├── init_db.py                 # DB init + seed data
├── requirements.txt
├── .env.example               # Copy to .env and fill in keys
├── routers/
│   ├── auth.py                # Login / Register / Logout
│   ├── tickets.py             # Ticket CRUD, AI classify, claim locking
│   ├── faq.py                 # FAQ CRUD
│   ├── kb.py                  # Knowledge Base + RAG agent
│   ├── customer.py            # Customer dashboard route
│   ├── agent.py               # Agent dashboard route
│   └── admin.py               # Admin dashboard + agent/customer mgmt
├── models/
│   ├── models.py              # SQLAlchemy ORM models
│   └── database.py            # DB connection
├── schemas/
│   └── schemas.py             # Pydantic schemas
├── services/
│   ├── auth_service.py        # JWT auth helpers
│   ├── rag_service.py         # ChromaDB indexing + semantic search
│   └── ai_service.py         # Groq AI: classify, summarize, RAG agent
├── templates/
│   ├── index.html             # Landing page — FAQ search + AI chat
│   ├── auth/
│   ├── customer/dashboard.html
│   ├── agent/dashboard.html
│   └── admin/dashboard.html
└── static/
    ├── css/
    └── js/main.js / customer.js / agent.js / admin.js
```

---

## 🚀 Setup

### 1. Clone and install dependencies
```bash
git clone https://github.com/Narayani-S/smart-helpdesk.git
cd smart-helpdesk/support_portal
pip install -r requirements.txt
```

### 2. Configure environment
```bash
cp .env.example .env
```
Edit `.env` and fill in:
- `GROQ_API_KEY` — get from https://console.groq.com
- `SECRET_KEY` — any long random string

### 3. Initialize database
```bash
python init_db.py
```

### 4. Run the server
```bash
uvicorn main:app --reload --port 8000
```

### 5. Open in browser
```
http://localhost:8000
```

---

## 🔐 Default Accounts

| Role  | Email | Password |
|-------|-------|----------|
| Admin | admin@portal.com | Set via init_db.py |
| Agent | Created by Admin only | Set by Admin |

Customers self-register at `/register`.

> ⚠️ Change default passwords immediately after first login.

---

## 🎯 Features by Role

### 👤 Customer
- Landing page with FAQ search and AI-powered Knowledge Base chat
- Self-registration and login
- Create support tickets with file attachments (.txt / .pdf)
- AI auto-classifies priority (High / Medium / Low) and queue (IT / HR / Facilities)
- View ticket history with status tracking
- Reply to agent responses — full conversation threading

### 🛠️ Agent
- Dashboard with charts — priority breakdown, queue distribution, response rate
- Priority-sorted ticket queue — AI-ordered (High first, then by time)
- Filter by queue and priority
- **Ticket claim locking** — when an agent opens a ticket it is locked to them; other agents cannot open or respond to it
- View AI-generated summary of uploaded files (Groq AI)
- Respond to tickets, update priority / queue / status
- Real-time conversation thread polling

### 🔑 Admin
- System-wide stats overview
- Add / Edit / Deactivate agents (agents cannot self-register)
- View all customers
- **FAQ Management** — add / edit / delete FAQs by category
- **Knowledge Base Management** — add / edit / delete KB articles (auto-indexed into ChromaDB)
- View all tickets with assigned agent and customer names

---

## 🤖 AI Features

| Feature | Description |
|---------|-------------|
| **Ticket Classification** | On ticket creation, Groq AI automatically assigns priority and queue |
| **File Summarization** | Agents see an AI-generated summary of PDF/TXT attachments |
| **RAG Knowledge Base** | Customer queries are matched against ChromaDB (semantic search) + FAQ keyword matching, then answered by LLaMA 3.1 |
| **Query Expansion** | Short or vague queries are expanded before semantic search for better retrieval |
| **Off-topic Detection** | Non-workplace questions are filtered and rejected before reaching the LLM |
| **Ticket Suggestion** | When no KB answer is found, AI auto-classifies and suggests raising a ticket |
| **Priority Queue Sorting** | Ticket queue re-sorted after every update using AI-determined priority |

---

## 🔌 API Endpoints

### Auth
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/auth/register/customer` | Customer self-registration |
| POST | `/auth/login` | Login — returns JWT cookie |
| POST | `/auth/logout` | Clear session |

### Tickets
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/tickets/create` | Create ticket with file upload |
| GET | `/tickets/my-tickets` | Customer's own tickets |
| GET | `/tickets/all` | All tickets (agent/admin) |
| GET | `/tickets/{id}` | Single ticket detail |
| POST | `/tickets/{id}/claim` | Agent claims a ticket (locks it) |
| PUT | `/tickets/{id}/respond` | Agent responds to ticket |
| POST | `/tickets/{id}/customer-reply` | Customer replies |
| GET | `/tickets/stats/summary` | Ticket statistics |
| GET | `/tickets/agent/inbox` | Agent inbox counts |

### Knowledge Base
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/kb/` | List KB articles |
| POST | `/kb/search` | AI-powered RAG search |
| POST | `/kb/` | Add article (admin) |
| PUT | `/kb/{id}` | Edit article (admin) |
| DELETE | `/kb/{id}` | Delete article (admin) |
| POST | `/kb/reindex` | Re-index all docs into ChromaDB |

### FAQ
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/faq/` | List all FAQs |
| GET | `/faq/search?q=` | Keyword FAQ search |
| POST | `/faq/` | Add FAQ (admin) |
| PUT | `/faq/{id}` | Edit FAQ (admin) |
| DELETE | `/faq/{id}` | Delete FAQ (admin) |

### Admin
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/admin/add-agent` | Create agent account |
| GET | `/admin/agents` | List all agents |
| PUT | `/admin/agents/{id}/toggle` | Activate/deactivate agent |
| PUT | `/admin/agents/{id}/edit` | Edit agent details |
| GET | `/admin/customers` | List all customers |
| PUT | `/admin/customers/{id}/toggle` | Activate/deactivate customer |

---

## 📦 Tech Stack

| Layer | Tech |
|-------|------|
| Backend | FastAPI + SQLAlchemy |
| Database | SQLite + ChromaDB |
| Auth | JWT (python-jose) + bcrypt + httpOnly cookies |
| AI / LLM | Groq API — LLaMA 3.1 8B Instant |
| Embeddings | Sentence Transformers (all-MiniLM-L6-v2) |
| Vector Store | ChromaDB (cosine similarity) |
| Frontend | HTML + CSS + Vanilla JS |
| Charts | Chart.js |
| File Parsing | PyPDF2 |

---

## 🔒 Security Notes

- Agent registration is admin-only — no public `/register/agent` endpoint
- JWT stored as `httpOnly` cookie — not accessible via JavaScript
- Ticket claim locking enforced server-side — cannot be bypassed from frontend
- `.env` is gitignored — never commit real API keys
