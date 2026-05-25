from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session, joinedload
from typing import List, Optional
from models.database import get_db
from models.models import User, Ticket, TicketFile, TicketMessage, RoleEnum, StatusEnum
from schemas.schemas import TicketCreate, TicketUpdate, TicketOut
from services.auth_service import get_current_user, require_role
from services.ai_service import determine_priority_and_queue, summarize_ticket_files, extract_text_from_file, sort_tickets_by_priority
import os
import uuid
import random
import string
from datetime import datetime

router = APIRouter()
templates = Jinja2Templates(directory="templates")

UPLOAD_DIR = "static/uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

def generate_token():
    return "TKT-" + "".join(random.choices(string.ascii_uppercase + string.digits, k=8))

@router.post("/create")
async def create_ticket(
    subject: str = Form(...),
    description: str = Form(...),
    queue: str = Form("it"),
    files: List[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.customer))
):
    ai_result = determine_priority_and_queue(subject, description)
    ticket = Ticket(
        token=generate_token(),
        subject=subject,
        description=description,
        queue=ai_result["queue"],
        priority=ai_result["priority"],
        customer_id=current_user.id,
        queue_position=0
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)

    files_content = []
    for upload in files:
        if upload.filename:
            ext = os.path.splitext(upload.filename)[1].lower()
            if ext not in ['.txt', '.pdf']:
                continue
            file_bytes = await upload.read()
            safe_name = f"{uuid.uuid4()}_{upload.filename}"
            filepath = os.path.join(UPLOAD_DIR, safe_name)
            with open(filepath, "wb") as f:
                f.write(file_bytes)
            ticket_file = TicketFile(
                ticket_id=ticket.id,
                filename=upload.filename,
                filepath=filepath,
                file_type=ext
            )
            db.add(ticket_file)
            text = extract_text_from_file(file_bytes, upload.filename)
            files_content.append({"name": upload.filename, "content": text})

    db.commit()

    if files_content:
        summary = summarize_ticket_files(subject, description, files_content)
        ticket.ai_summary = summary
        db.commit()

    open_tickets = db.query(Ticket).filter(
        Ticket.queue == ticket.queue,
        Ticket.status == StatusEnum.open
    ).all()
    sorted_tickets = sort_tickets_by_priority(open_tickets)
    for i, t in enumerate(sorted_tickets):
        t.queue_position = i + 1
    db.commit()

    return {
        "message": "Ticket created successfully",
        "token": ticket.token,
        "ticket_id": ticket.id,
        "priority": ai_result["priority"],
        "queue": ai_result["queue"]
    }

@router.get("/my-tickets")
async def get_my_tickets(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.customer))
):
    tickets = db.query(Ticket).filter(
        Ticket.customer_id == current_user.id
    ).order_by(Ticket.created_at.desc()).all()
    return tickets

@router.get("/all")
async def get_all_tickets(
    status: str = "open",
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.agent, RoleEnum.admin))
):
    load_relations = [joinedload(Ticket.customer), joinedload(Ticket.agent)]

    if status == "closed":
        if current_user.role == RoleEnum.admin:
            tickets = db.query(Ticket).options(*load_relations).filter(
                Ticket.status == "closed"
            ).order_by(Ticket.updated_at.desc()).all()
        else:
            tickets = db.query(Ticket).options(*load_relations).filter(
                Ticket.status == "closed",
                Ticket.agent_id == current_user.id
            ).order_by(Ticket.updated_at.desc()).all()
    else:
        if current_user.role == RoleEnum.admin:
            tickets = db.query(Ticket).options(*load_relations).filter(
                Ticket.status == StatusEnum.open
            ).all()
        else:
            tickets = db.query(Ticket).options(*load_relations).filter(
                Ticket.status == StatusEnum.open,
                (Ticket.agent_id == None) | (Ticket.agent_id == current_user.id)
            ).all()
        tickets = sort_tickets_by_priority(tickets)

    return [
        {
            "id": t.id,
            "token": t.token,
            "subject": t.subject,
            "status": t.status,
            "priority": t.priority,
            "queue": t.queue,
            "queue_position": t.queue_position,
            "customer_id": t.customer_id,
            "customer_name": t.customer.name if t.customer else None,
            "agent_id": t.agent_id,
            "agent_name": t.agent.name if t.agent else None,
            "agent_response": t.agent_response,
            "last_sender": t.last_sender,
            "created_at": t.created_at.isoformat(),
            "updated_at": t.updated_at.isoformat(),
        }
        for t in tickets
    ]

@router.get("/{ticket_id}")
async def get_ticket(
    ticket_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if current_user.role == RoleEnum.customer and ticket.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")

    files = db.query(TicketFile).filter(TicketFile.ticket_id == ticket_id).all()
    customer = db.query(User).filter(User.id == ticket.customer_id).first()
    agent = db.query(User).filter(User.id == ticket.agent_id).first() if ticket.agent_id else None
    messages = db.query(TicketMessage).filter(TicketMessage.ticket_id == ticket_id).order_by(TicketMessage.created_at).all()

    return {
        "ticket": {
            "id": ticket.id,
            "token": ticket.token,
            "subject": ticket.subject,
            "description": ticket.description,
            "status": ticket.status,
            "priority": ticket.priority,
            "queue": ticket.queue,
            "queue_position": ticket.queue_position,
            "agent_response": ticket.agent_response,
            "ai_summary": ticket.ai_summary,
            "customer_reply": ticket.customer_reply,
            "last_sender": ticket.last_sender,
            "agent_id": ticket.agent_id,
            "agent_name": agent.name if agent else None,
            "created_at": ticket.created_at.isoformat(),
            "updated_at": ticket.updated_at.isoformat(),
            "customer_name": customer.name if customer else "Unknown",
            "customer_email": customer.email if customer else "Unknown"
        },
        "files": [{"id": f.id, "filename": f.filename, "file_type": f.file_type} for f in files],
        "messages": [{"id": m.id, "sender_role": m.sender_role, "sender_name": m.sender_name, "message": m.message, "created_at": m.created_at.isoformat()} for m in messages]
    }

@router.post("/{ticket_id}/claim")
async def claim_ticket(
    ticket_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.agent, RoleEnum.admin))
):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    if ticket.agent_id and ticket.agent_id != current_user.id:
        claimer = db.query(User).filter(User.id == ticket.agent_id).first()
        raise HTTPException(
            status_code=409,
            detail=f"Ticket already claimed by {claimer.name if claimer else 'another agent'}"
        )

    ticket.agent_id = current_user.id
    ticket.updated_at = datetime.utcnow()
    db.commit()
    return {"message": "Ticket claimed successfully", "agent_id": current_user.id}

@router.post("/{ticket_id}/customer-reply")
async def customer_reply(
    ticket_id: int,
    reply_data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.customer))
):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    if ticket.status == "closed":
        raise HTTPException(status_code=400, detail="Cannot reply to a closed ticket")

    reply = reply_data.get("reply", "").strip()
    if not reply:
        raise HTTPException(status_code=400, detail="Reply cannot be empty")

    ticket.customer_reply = reply
    ticket.last_sender = 'customer'
    ticket.updated_at = datetime.utcnow()

    msg = TicketMessage(
        ticket_id=ticket_id,
        sender_role="customer",
        sender_name=current_user.name,
        message=reply
    )
    db.add(msg)
    db.commit()

    return {"message": "Reply sent successfully"}

@router.put("/{ticket_id}/respond")
async def respond_to_ticket(
    ticket_id: int,
    update_data: TicketUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.agent, RoleEnum.admin))
):
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    if (ticket.agent_id and
        ticket.agent_id != current_user.id and
        current_user.role != RoleEnum.admin):
        claimer = db.query(User).filter(User.id == ticket.agent_id).first()
        raise HTTPException(
            status_code=403,
            detail=f"This ticket is assigned to {claimer.name if claimer else 'another agent'}"
        )

    if update_data.agent_response is not None:
        ticket.agent_response = update_data.agent_response
        ticket.agent_id = current_user.id
        if update_data.agent_response.strip():
            ticket.last_sender = 'agent'
            msg = TicketMessage(
                ticket_id=ticket_id,
                sender_role="agent",
                sender_name=current_user.name,
                message=update_data.agent_response
            )
            db.add(msg)
    if update_data.status is not None:
        ticket.status = update_data.status
    if update_data.priority is not None:
        ticket.priority = update_data.priority
    if update_data.queue is not None:
        ticket.queue = update_data.queue

    ticket.updated_at = datetime.utcnow()
    db.commit()

    open_tickets = db.query(Ticket).filter(
        Ticket.queue == ticket.queue,
        Ticket.status == StatusEnum.open
    ).all()
    sorted_tickets = sort_tickets_by_priority(open_tickets)
    for i, t in enumerate(sorted_tickets):
        t.queue_position = i + 1
    db.commit()

    return {"message": "Ticket updated successfully"}

@router.get("/stats/summary")
async def get_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.agent, RoleEnum.admin))
):
    total = db.query(Ticket).count()
    open_count = db.query(Ticket).filter(Ticket.status == StatusEnum.open).count()
    closed_count = db.query(Ticket).filter(Ticket.status == "closed").count()
    responded = db.query(Ticket).filter(Ticket.agent_response != None, Ticket.agent_response != "").count()
    not_responded = db.query(Ticket).filter(
        Ticket.status == StatusEnum.open,
        (Ticket.agent_response == None) | (Ticket.agent_response == "")
    ).count()

    by_priority = {
        "high": db.query(Ticket).filter(Ticket.priority == "high", Ticket.status == StatusEnum.open).count(),
        "medium": db.query(Ticket).filter(Ticket.priority == "medium", Ticket.status == StatusEnum.open).count(),
        "low": db.query(Ticket).filter(Ticket.priority == "low", Ticket.status == StatusEnum.open).count(),
    }
    by_queue = {
        "it": db.query(Ticket).filter(Ticket.queue == "it", Ticket.status == StatusEnum.open).count(),
        "hr": db.query(Ticket).filter(Ticket.queue == "hr", Ticket.status == StatusEnum.open).count(),
        "facilities": db.query(Ticket).filter(Ticket.queue == "facilities", Ticket.status == StatusEnum.open).count(),
    }

    return {
        "total": total,
        "open": open_count,
        "closed": closed_count,
        "responded": responded,
        "not_responded": not_responded,
        "by_priority": by_priority,
        "by_queue": by_queue
    }

@router.get("/agent/inbox")
async def agent_inbox(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.agent, RoleEnum.admin))
):
    new_unassigned = db.query(Ticket).filter(
        Ticket.status == StatusEnum.open,
        Ticket.agent_id == None
    ).count()

    waiting_customer_reply = db.query(Ticket).filter(
        Ticket.status == StatusEnum.open,
        Ticket.agent_response != None,
        Ticket.agent_response != "",
        Ticket.last_sender == 'agent'
    ).count()

    customer_replied = db.query(Ticket).filter(
        Ticket.status == StatusEnum.open,
        Ticket.last_sender == 'customer'
    ).count()

    return {
        "new_tickets": new_unassigned,
        "waiting_customer": waiting_customer_reply,
        "customer_replied": customer_replied
    }