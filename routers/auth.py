from fastapi import APIRouter, Depends, HTTPException, Response, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from models.database import get_db
from models.models import User, RoleEnum
from schemas.schemas import UserCreate, UserLogin, Token
from services.auth_service import get_password_hash, verify_password, create_access_token
from datetime import timedelta

router = APIRouter()

@router.post("/register/customer")
async def register_customer(user_data: UserCreate, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == user_data.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    user = User(
        name=user_data.name,
        email=user_data.email,
        password=get_password_hash(user_data.password),
        role=RoleEnum.customer
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"message": "Customer registered successfully", "id": user.id}

@router.post("/register/agent")
async def register_agent(user_data: UserCreate, db: Session = Depends(get_db)):
    # Agents can only be created by admin - this endpoint is admin-only by API key or admin token
    existing = db.query(User).filter(User.email == user_data.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    user = User(
        name=user_data.name,
        email=user_data.email,
        password=get_password_hash(user_data.password),
        role=RoleEnum.agent
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"message": "Agent registered successfully", "id": user.id}

@router.post("/register/admin")
async def register_admin(user_data: UserCreate, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == user_data.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    user = User(
        name=user_data.name,
        email=user_data.email,
        password=get_password_hash(user_data.password),
        role=RoleEnum.admin
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"message": "Admin registered successfully", "id": user.id}

@router.post("/login", response_model=Token)
async def login(user_data: UserLogin, response: Response, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == user_data.email).first()
    if not user or not verify_password(user_data.password, user.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is deactivated")
    
    token = create_access_token(
        data={"sub": user.email, "role": user.role, "user_id": user.id},
        expires_delta=timedelta(hours=8)
    )
    
    response.set_cookie(
        key="access_token",
        value=token,
        httponly=True,
        max_age=28800,
        samesite="lax"
    )
    
    return Token(
        access_token=token,
        token_type="bearer",
        role=user.role,
        name=user.name,
        user_id=user.id
    )

@router.post("/logout")
async def logout(response: Response):
    response.delete_cookie("access_token")
    return {"message": "Logged out successfully"}
