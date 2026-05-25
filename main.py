from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
import uvicorn
import os
from dotenv import load_dotenv

load_dotenv()

from routers import auth, customer, agent, admin, tickets, faq, kb

app = FastAPI(title="IT Support Portal", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory="static"), name="static")
app.mount("/uploads", StaticFiles(directory="static/uploads"), name="uploads")

templates = Jinja2Templates(directory="templates")

app.include_router(auth.router, prefix="/auth", tags=["auth"])
app.include_router(customer.router, prefix="/customer", tags=["customer"])
app.include_router(agent.router, prefix="/agent", tags=["agent"])
app.include_router(admin.router, prefix="/admin", tags=["admin"])
app.include_router(tickets.router, prefix="/tickets", tags=["tickets"])
app.include_router(faq.router, prefix="/faq", tags=["faq"])
app.include_router(kb.router, prefix="/kb", tags=["kb"])

@app.on_event("startup")
async def startup_reindex():
    """Auto-index all KB documents into ChromaDB on startup."""
    try:
        from models.database import SessionLocal
        from models.models import KBDocument
        from services.rag_service import reindex_all
        db = SessionLocal()
        docs = db.query(KBDocument).filter(KBDocument.is_active == True).all()
        if docs:
            reindex_all(docs)
            print(f"✅ RAG: Indexed {len(docs)} KB documents into ChromaDB.")
        else:
            print("ℹ️ RAG: No KB documents to index.")
        db.close()
    except Exception as e:
        print(f"⚠️ RAG startup indexing failed: {e}")

@app.get("/")
async def root(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})

@app.get("/login")
async def login_page(request: Request):
    return templates.TemplateResponse("auth/login.html", {"request": request})

@app.get("/register")
async def register_page(request: Request):
    return templates.TemplateResponse("auth/register.html", {"request": request})

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)