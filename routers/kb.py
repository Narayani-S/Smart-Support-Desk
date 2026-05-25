from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session
from typing import List, Optional
from models.database import get_db
from models.models import KBDocument, RoleEnum
from schemas.schemas import KBDocOut
from services.auth_service import require_role
from services.ai_service import search_kb_with_rag, extract_text_from_file, run_support_agent
from services.rag_service import index_document, delete_document, semantic_search, reindex_all
import os
import uuid

router = APIRouter()

KB_UPLOAD_DIR = "static/kb_uploads"
os.makedirs(KB_UPLOAD_DIR, exist_ok=True)


@router.get("/", response_model=List[KBDocOut])
async def get_kb_docs(db: Session = Depends(get_db)):
    return db.query(KBDocument).filter(KBDocument.is_active == True).all()


@router.post("/search")
async def search_kb(query: dict, db: Session = Depends(get_db)):
    q = query.get("query", "")
    history = query.get("history", [])
    if not q:
        raise HTTPException(status_code=400, detail="Query required")

    # Only keep plain user/assistant text messages — strip any tool-related entries
    clean_history = [
        msg for msg in history
        if msg.get("role") in ("user", "assistant")
        and isinstance(msg.get("content"), str)
        and msg.get("content", "").strip()
    ]

    result = run_support_agent(q, db, clean_history)
    return result


@router.post("/reindex")
async def reindex_kb(
    db: Session = Depends(get_db),
    current_user=Depends(require_role(RoleEnum.admin))
):
    docs = db.query(KBDocument).filter(KBDocument.is_active == True).all()
    reindex_all(docs)
    return {"message": f"Re-indexed {len(docs)} documents successfully."}


@router.post("/")
async def create_kb_doc(
    title: str = Form(...),
    category: str = Form("general"),
    content: str = Form(""),
    file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user=Depends(require_role(RoleEnum.admin))
):
    extracted_content = content
    file_path = None
    file_name = None

    if file and file.filename:
        ext = os.path.splitext(file.filename)[1].lower()
        if ext not in ['.txt', '.pdf']:
            raise HTTPException(status_code=400, detail="Only .txt and .pdf files are supported.")
        file_bytes = await file.read()
        safe_name = f"{uuid.uuid4()}_{file.filename}"
        file_path = os.path.join(KB_UPLOAD_DIR, safe_name)
        with open(file_path, "wb") as f:
            f.write(file_bytes)
        file_name = file.filename
        extracted_content = extract_text_from_file(file_bytes, file.filename)
        if not extracted_content.strip():
            extracted_content = content or f"[Content from {file.filename}]"

    if not extracted_content.strip():
        raise HTTPException(status_code=400, detail="Content or file is required.")

    doc = KBDocument(
        title=title,
        content=extracted_content,
        category=category,
        file_path=file_path,
        file_name=file_name
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    index_document(doc.id, doc.title, doc.content, doc.category)
    return doc


@router.put("/{doc_id}")
async def update_kb_doc(
    doc_id: int,
    title: str = Form(...),
    category: str = Form("general"),
    content: str = Form(""),
    file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user=Depends(require_role(RoleEnum.admin))
):
    doc = db.query(KBDocument).filter(KBDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    doc.title = title
    doc.category = category

    if file and file.filename:
        ext = os.path.splitext(file.filename)[1].lower()
        if ext not in ['.txt', '.pdf']:
            raise HTTPException(status_code=400, detail="Only .txt and .pdf files are supported.")
        file_bytes = await file.read()
        safe_name = f"{uuid.uuid4()}_{file.filename}"
        file_path = os.path.join(KB_UPLOAD_DIR, safe_name)
        with open(file_path, "wb") as f:
            f.write(file_bytes)
        doc.file_path = file_path
        doc.file_name = file.filename
        extracted = extract_text_from_file(file_bytes, file.filename)
        doc.content = extracted if extracted.strip() else content
    elif content.strip():
        doc.content = content

    db.commit()
    db.refresh(doc)
    index_document(doc.id, doc.title, doc.content, doc.category)
    return doc


@router.delete("/{doc_id}")
async def delete_kb_doc(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_role(RoleEnum.admin))
):
    doc = db.query(KBDocument).filter(KBDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    doc.is_active = False
    db.commit()
    delete_document(doc_id)
    return {"message": "Document deleted"}