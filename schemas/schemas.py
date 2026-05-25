from pydantic import BaseModel, EmailStr
from typing import Optional, List
from datetime import datetime
from models.models import RoleEnum, PriorityEnum, QueueEnum, StatusEnum

class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: RoleEnum = RoleEnum.customer

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: RoleEnum
    is_active: bool
    created_at: datetime
    class Config:
        from_attributes = True

class TicketCreate(BaseModel):
    subject: str
    description: str
    queue: QueueEnum = QueueEnum.it

class TicketUpdate(BaseModel):
    agent_response: Optional[str] = None
    status: Optional[StatusEnum] = None
    priority: Optional[PriorityEnum] = None
    queue: Optional[QueueEnum] = None

class TicketOut(BaseModel):
    id: int
    token: str
    subject: str
    description: str
    status: StatusEnum
    priority: PriorityEnum
    queue: QueueEnum
    queue_position: int
    customer_id: int
    agent_id: Optional[int]
    agent_response: Optional[str]
    ai_summary: Optional[str]
    created_at: datetime
    updated_at: datetime
    class Config:
        from_attributes = True

class FAQCreate(BaseModel):
    question: str
    answer: str
    category: str = "general"

class FAQOut(BaseModel):
    id: int
    question: str
    answer: str
    category: str
    is_active: bool
    class Config:
        from_attributes = True

class KBDocCreate(BaseModel):
    title: str
    content: str
    category: str = "general"

class KBDocOut(BaseModel):
    id: int
    title: str
    content: str
    category: str
    is_active: bool
    file_name: Optional[str] = None
    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str
    role: str
    name: str
    user_id: int