from fastapi import APIRouter, Depends, Request, Cookie, HTTPException
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session
from typing import Optional
from models.database import get_db
from models.models import User, RoleEnum
from schemas.schemas import UserCreate
from services.auth_service import get_current_user_from_token, get_password_hash, require_role

router = APIRouter()
templates = Jinja2Templates(directory="templates")

@router.get("/dashboard", response_class=HTMLResponse)
async def admin_dashboard(
    request: Request,
    access_token: Optional[str] = Cookie(default=None),
    db: Session = Depends(get_db)
):
    if not access_token:
        return RedirectResponse(url="/login?next=/admin/dashboard", status_code=302)
    user = get_current_user_from_token(access_token, db)
    if not user or user.role != RoleEnum.admin:
        return RedirectResponse(url="/login", status_code=302)
    return templates.TemplateResponse("admin/dashboard.html", {"request": request, "user": user})

@router.post("/add-agent")
async def add_agent(
    user_data: UserCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.admin))
):
    existing = db.query(User).filter(User.email == user_data.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    agent = User(
        name=user_data.name,
        email=user_data.email,
        password=get_password_hash(user_data.password),
        role=RoleEnum.agent
    )
    db.add(agent)
    db.commit()
    db.refresh(agent)
    return {"message": "Agent added successfully", "id": agent.id}

@router.get("/agents")
async def list_agents(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.admin))
):
    agents = db.query(User).filter(User.role == RoleEnum.agent).all()
    return [{"id": a.id, "name": a.name, "email": a.email, "is_active": a.is_active, "created_at": a.created_at} for a in agents]

@router.put("/agents/{agent_id}/toggle")
async def toggle_agent(
    agent_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.admin))
):
    agent = db.query(User).filter(User.id == agent_id, User.role == RoleEnum.agent).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    agent.is_active = not agent.is_active
    db.commit()
    return {"message": f"Agent {'activated' if agent.is_active else 'deactivated'}", "is_active": agent.is_active}

@router.get("/customers")
async def list_customers(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.admin))
):
    customers = db.query(User).filter(User.role == RoleEnum.customer).all()
    return [{"id": c.id, "name": c.name, "email": c.email, "is_active": c.is_active, "created_at": c.created_at} for c in customers]

@router.put("/agents/{agent_id}/edit")
async def edit_agent(
    agent_id: int,
    user_data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.admin))
):
    agent = db.query(User).filter(User.id == agent_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    if user_data.get("name"):
        agent.name = user_data["name"]
    if user_data.get("email"):
        existing = db.query(User).filter(User.email == user_data["email"], User.id != agent_id).first()
        if existing:
            raise HTTPException(status_code=400, detail="Email already in use")
        agent.email = user_data["email"]
    if user_data.get("password"):
        agent.password = get_password_hash(user_data["password"])
    db.commit()
    return {"message": "Agent updated"}

@router.put("/customers/{customer_id}/toggle")
async def toggle_customer(
    customer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(RoleEnum.admin))
):
    customer = db.query(User).filter(User.id == customer_id, User.role == RoleEnum.customer).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    customer.is_active = not customer.is_active
    db.commit()
    return {"message": "Customer status updated", "is_active": customer.is_active}