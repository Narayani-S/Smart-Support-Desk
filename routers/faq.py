from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List
from models.database import get_db
from models.models import FAQ, RoleEnum
from schemas.schemas import FAQCreate, FAQOut
from services.auth_service import require_role

router = APIRouter()

@router.get("/", response_model=List[FAQOut])
async def get_faqs(db: Session = Depends(get_db)):
    return db.query(FAQ).filter(FAQ.is_active == True).all()

@router.get("/search")
async def search_faq(q: str, db: Session = Depends(get_db)):
    all_faqs = db.query(FAQ).filter(FAQ.is_active == True).all()

    # Split query into individual keywords (ignore short words)
    keywords = [w.lower() for w in q.replace("?", "").split() if len(w) > 2]

    scored = []
    for faq in all_faqs:
        question_lower = faq.question.lower()
        answer_lower = faq.answer.lower()
        score = 0

        # Full phrase match gets highest score
        if q.lower() in question_lower or q.lower() in answer_lower:
            score += 20

        # Each keyword match adds to score
        for kw in keywords:
            if kw in question_lower:
                score += 3
            if kw in answer_lower:
                score += 1

        if score > 0:
            scored.append((score, faq))

    # Sort by score descending, return matched FAQs
    scored.sort(key=lambda x: x[0], reverse=True)
    return [faq for _, faq in scored]

@router.post("/", response_model=FAQOut)
async def create_faq(
    faq_data: FAQCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_role(RoleEnum.admin))
):
    faq = FAQ(**faq_data.dict())
    db.add(faq)
    db.commit()
    db.refresh(faq)
    return faq

@router.put("/{faq_id}", response_model=FAQOut)
async def update_faq(
    faq_id: int,
    faq_data: FAQCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_role(RoleEnum.admin))
):
    faq = db.query(FAQ).filter(FAQ.id == faq_id).first()
    if not faq:
        raise HTTPException(status_code=404, detail="FAQ not found")
    for k, v in faq_data.dict().items():
        setattr(faq, k, v)
    db.commit()
    db.refresh(faq)
    return faq

@router.delete("/{faq_id}")
async def delete_faq(
    faq_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_role(RoleEnum.admin))
):
    faq = db.query(FAQ).filter(FAQ.id == faq_id).first()
    if not faq:
        raise HTTPException(status_code=404, detail="FAQ not found")
    faq.is_active = False
    db.commit()
    return {"message": "FAQ deleted"}
