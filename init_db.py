"""Run this script once to initialize the database and seed with sample data.
Deletes all tickets, messages, files, and test users — keeps only admin and agent.
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from models.database import engine, SessionLocal
from models.models import Base, User, FAQ, KBDocument, Ticket, TicketFile, TicketMessage, RoleEnum
from services.auth_service import get_password_hash


def init_db():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    # ── Step 1: Clear all tickets, files, messages ──────────────────
    db.query(TicketMessage).delete()
    db.query(TicketFile).delete()
    db.query(Ticket).delete()
    print("🗑️  Cleared all tickets, messages, and files.")

    # ── Step 2: Delete all users except admin and agent ─────────────
    db.query(User).filter(User.role == RoleEnum.customer).delete()
    print("🗑️  Cleared all customer accounts.")

    # ── Step 3: Clear all FAQs and KB docs ──────────────────────────
    db.query(FAQ).delete()
    db.query(KBDocument).delete()
    print("🗑️  Cleared all FAQs and KB articles.")

    db.commit()

    # ── Step 4: Create admin (only if not exists) ────────────────────
    if not db.query(User).filter(User.email == "admin@gmail.com").first():
        db.add(User(
            name="System Admin",
            email="admin@gmail.com",
            password=get_password_hash("admin123"),
            role=RoleEnum.admin
        ))
        print("✅ Admin created: admin@gmail.com / admin123")
    else:
        print("ℹ️  Admin already exists.")

    # ── Step 5: Create agent (only if not exists) ────────────────────
    if not db.query(User).filter(User.email == "john@gmail.com").first():
        db.add(User(
            name="John Mathew",
            email="john@gmail.com",
            password=get_password_hash("agent123"),
            role=RoleEnum.agent
        ))
        print("✅ Agent created: john@gmail.com / agent123")
    else:
        print("ℹ️  Agent already exists.")

    db.commit()

    # ── Step 6: Seed FAQs ────────────────────────────────────────────
    faqs = [
        FAQ(
            question="How do I reset my password?",
            answer="Go to the login page and click Forgot Password. Enter your registered Gmail address and follow the instructions sent to your inbox. If the issue persists, raise an IT support ticket.",
            category="it"
        ),
        FAQ(
            question="How do I request VPN access?",
            answer="Raise an IT support ticket with subject VPN Access Request. Include your employee ID and reason. Processing takes 1 to 2 business days after manager approval.",
            category="it"
        ),
        FAQ(
            question="How do I apply for annual leave?",
            answer="Login to the HR portal, go to Leave Management, select Annual Leave, choose your dates, and submit for manager approval. Apply at least 3 days in advance.",
            category="hr"
        ),
        FAQ(
            question="Who do I contact for office maintenance issues?",
            answer="Raise a Facilities ticket in the support portal. Describe the issue and mention your floor and seat number. The facilities team responds within 4 working hours.",
            category="facilities"
        ),
        FAQ(
            question="How do I connect to the company Wi-Fi?",
            answer="Connect to the CompanyNet network using your employee Gmail and network password. If you face connection issues, raise an IT ticket.",
            category="it"
        ),
        FAQ(
            question="What is the process for expense reimbursement?",
            answer="Submit receipts via the Finance portal within 30 days of the expense. Expenses above 500 dollars require manager pre-approval before submission.",
            category="hr"
        ),
        FAQ(
            question="When is salary credited?",
            answer="Salary is credited on the last working day of every month. Salary slips are available for download from the HR portal under the Payroll section.",
            category="hr"
        ),
        FAQ(
            question="What file types can I attach to a ticket?",
            answer="You can attach PDF and TXT files to your support tickets. The AI will automatically summarize the file content for the agent so they can respond faster.",
            category="it"
        ),
    ]
    db.add_all(faqs)
    print(f"✅ {len(faqs)} FAQs added.")

    # ── Step 7: Seed KB Documents (plain text, no markdown) ──────────
    kb_docs = [
        KBDocument(
            title="VPN Setup and Remote Access Guide",
            category="it",
            content="""To access company systems from home or outside the office, you need VPN access set up on your device.

Step 1: Raise an IT ticket requesting VPN access. Manager approval is required before IT processes it.
Step 2: Once approved, IT will send you the Cisco AnyConnect installer link via your Gmail.
Step 3: Download and install Cisco AnyConnect on your laptop or desktop.
Step 4: Open AnyConnect, enter the VPN server address vpn.company.com in the connection field.
Step 5: Login using your company Gmail address and your Active Directory password.
Step 6: Once connected, you can access all internal systems, shared drives, and the company intranet.

Troubleshooting: If VPN disconnects frequently, check that your internet speed is at least 10 Mbps. If 2FA is not working, raise an IT ticket with priority High. If you see a certificate error, click Accept and continue. Clear browser cache if using WebVPN through the browser."""
        ),
        KBDocument(
            title="Password Reset Procedure",
            category="it",
            content="""If you have forgotten your login password or your account is locked, follow these steps to reset it.

Self-service reset: Go to accounts.company.com and click Forgot Password. Enter your work Gmail address. Check your Gmail inbox for the reset link. The link expires in 30 minutes so use it immediately.

Password requirements: Minimum 12 characters. Must include at least one uppercase letter, one lowercase letter, one number, and one special character. You cannot reuse any of your last 5 passwords.

Admin-assisted reset: If self-service reset fails, raise an IT ticket with subject Password Reset Request. Include your employee ID. IT will verify your identity through your manager before resetting. Response time is within 2 hours for High priority tickets.

After resetting: Login immediately and change the temporary password to a new one. Do not share your password with anyone including IT staff."""
        ),
        KBDocument(
            title="Annual Leave and HR Leave Policy",
            category="hr",
            content="""All full-time employees are entitled to 21 days of annual leave per year. Part-time employees receive leave on a pro-rated basis based on working hours.

How to apply for leave: Login to the HR portal with your Gmail credentials. Go to Leave Management and click Apply Leave. Select the leave type as Annual Leave. Choose your start and end dates. Add a reason and submit. Your manager will receive an approval request and must respond within 3 business days. You will be notified by Gmail once approved or rejected.

Important rules: Annual leave must be applied at least 3 days in advance. Emergency leave of up to 3 days is allowed for immediate family emergencies with manager notification within 24 hours. Unused leave of up to 5 days can be carried forward to the next year.

Sick leave: Employees get 10 sick days per year. A doctor's certificate is required for any sick leave lasting 3 or more consecutive days."""
        ),
        KBDocument(
            title="Office Facilities and Services Guide",
            category="facilities",
            content="""The Facilities team manages all physical office requirements including meeting rooms, parking, AC, and office supplies.

Meeting room booking: Rooms can be booked through the Outlook calendar. Select the room, date, and time. Rooms are available from 7am to 9pm on weekdays. If you no longer need a room, cancel at least 2 hours before the booking to free it for others.

AC and temperature issues: The office temperature is set between 22 and 24 degrees Celsius. If you have a temperature complaint, raise a Facilities ticket with your floor number and seating area. The team will inspect within 4 working hours. Individual meeting room AC units can be adjusted using the wall remote.

Parking: Request a parking pass from the Facilities team by raising a ticket. Visitor parking is free for the first 2 hours. Overflow parking is available on Level B2.

Office supplies: Submit a request in the Facilities portal. Standard items are delivered next day. Special items take 3 to 5 business days."""
        ),
        KBDocument(
            title="Salary, Payroll and Tax Information",
            category="hr",
            content="""Salaries are processed and credited on the last working day of every month without exception.

Downloading your salary slip: Login to the HR portal using your Gmail. Navigate to the Payroll section and click Salary Slips. Select the month and year and click Download PDF.

Salary components: Your salary includes basic pay, house rent allowance, transport allowance, and performance bonus. Deductions include provident fund contribution and income tax.

Salary discrepancy: If you notice any error in your credited salary, raise an HR ticket immediately with subject Salary Discrepancy and the affected month. Attach your salary slip and describe the issue clearly. HR will investigate and resolve within 3 working days.

Tax documents: Form 16 is issued every year in June. Download it from the HR portal under the Tax Documents section. This document is required for filing your annual income tax return."""
        ),
        KBDocument(
            title="Laptop Replacement and Hardware Request",
            category="it",
            content="""Employees who have completed at least 1 year of service are eligible to request hardware upgrades or replacements.

When to request: If your laptop is physically damaged, running very slowly, or is more than 4 years old, you can raise a replacement request.

How to request: Raise an IT ticket with subject Hardware Request - Laptop Replacement. State your reason clearly such as performance degradation or physical damage. Attach a photo if there is visible physical damage. Your manager must approve the request before IT can process it. Replacement is completed within 5 to 7 working days after approval.

Temporary device: If your laptop is completely unusable and you cannot work, mention this in your ticket. IT can provide a temporary laptop within the same day.

New laptop setup: All standard company software including Microsoft Office, antivirus, and VPN client will be pre-installed. For any additional software, raise a separate IT request after receiving your new device."""
        ),
    ]
    db.add_all(kb_docs)
    db.commit()
    print(f"✅ {len(kb_docs)} KB articles added.")

    db.close()
    print("")
    print("🎉 Database reset complete and ready for demo!")
    print("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
    print("📧 Admin : admin@gmail.com  / admin123")
    print("📧 Agent : john@gmail.com   / agent123")
    print("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
    print("Next step: uvicorn main:app --reload --port 8000")


if __name__ == "__main__":
    init_db()