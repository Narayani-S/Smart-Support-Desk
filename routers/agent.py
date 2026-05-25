from fastapi import APIRouter, Depends, Request, Cookie
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session
from typing import Optional
from models.database import get_db
from models.models import User, RoleEnum
from services.auth_service import get_current_user_from_token

router = APIRouter()
templates = Jinja2Templates(directory="templates")

@router.get("/dashboard", response_class=HTMLResponse)
async def agent_dashboard(
    request: Request,
    access_token: Optional[str] = Cookie(default=None),
    db: Session = Depends(get_db)
):
    if not access_token:
        return RedirectResponse(url="/login?next=/agent/dashboard", status_code=302)
    user = get_current_user_from_token(access_token, db)
    if not user or user.role != RoleEnum.agent:
        return RedirectResponse(url="/login", status_code=302)
    return templates.TemplateResponse("agent/dashboard.html", {"request": request, "user": user})
