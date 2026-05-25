import os
import json
import re
from groq import Groq
from typing import Optional
import PyPDF2
import io

client = Groq(api_key=os.getenv("GROQ_API_KEY", ""))

def extract_text_from_pdf(file_bytes: bytes) -> str:
    try:
        reader = PyPDF2.PdfReader(io.BytesIO(file_bytes))
        text = ""
        for page in reader.pages:
            text += page.extract_text() + "\n"
        return text.strip()
    except Exception as e:
        return f"[Could not extract PDF text: {str(e)}]"

def extract_text_from_file(file_bytes: bytes, filename: str) -> str:
    if filename.lower().endswith('.pdf'):
        return extract_text_from_pdf(file_bytes)
    else:
        try:
            return file_bytes.decode('utf-8', errors='ignore')
        except:
            return "[Could not read file]"

def summarize_ticket_files(subject: str, description: str, files_content: list[dict]) -> str:
    if not files_content:
        return "No files attached to this ticket."
    file_texts = ""
    for f in files_content:
        file_texts += f"\n\n--- File: {f['name']} ---\n{f['content'][:3000]}"
    prompt = f"""You are an IT support AI assistant. A customer has submitted a support ticket with the following details:

Subject: {subject}
Description: {description}

Attached files content:
{file_texts}

Please provide a concise summary (3-5 bullet points) of:
1. What the customer's issue is based on the ticket and files
2. Key information from the uploaded files relevant to the issue
3. Any error messages or critical details found
4. Suggested action items for the support agent

Be clear, professional, and actionable."""
    try:
        response = client.chat.completions.create(
            model="llama-3.1-8b-instant",
            messages=[{"role": "user", "content": prompt}],
            max_tokens=800,
            temperature=0.3
        )
        return response.choices[0].message.content
    except Exception as e:
        return f"AI summary unavailable: {str(e)}"

def determine_priority_and_queue(subject: str, description: str) -> dict:
    prompt = f"""You are an IT support ticket classifier. Analyze this support ticket and return ONLY a JSON object.

Subject: {subject}
Description: {description}

Return this exact JSON format (no other text, no markdown):
{{
  "priority": "high|medium|low",
  "queue": "it|hr|facilities",
  "reasoning": "brief explanation"
}}

Rules:
- priority "high": system down, security breach, data loss, urgent business impact
- priority "medium": degraded performance, workarounds available, moderate impact
- priority "low": minor issues, feature requests, general questions
- queue "it": software, hardware, network, system, computer, email, access issues
- queue "hr": payroll, leave, benefits, onboarding, policy, employee relations
- queue "facilities": office space, AC, furniture, parking, building, supplies"""
    try:
        response = client.chat.completions.create(
            model="llama-3.1-8b-instant",
            messages=[{"role": "user", "content": prompt}],
            max_tokens=200,
            temperature=0.1
        )
        content = response.choices[0].message.content.strip()
        content = re.sub(r'```json\s*|\s*```', '', content).strip()
        result = json.loads(content)
        return {
            "priority": result.get("priority", "medium"),
            "queue": result.get("queue", "it"),
            "reasoning": result.get("reasoning", "")
        }
    except Exception as e:
        return {"priority": "medium", "queue": "it", "reasoning": f"Auto-classified: {str(e)}"}

def search_kb_with_rag(query: str, documents: list[dict]) -> str:
    if documents:
        docs_text = ""
        for i, doc in enumerate(documents[:8]):
            prefix = "FAQ" if doc['title'].startswith("FAQ:") else f"Article {i+1}"
            docs_text += f"\n\n[{prefix}: {doc['title']}]\n{doc['content'][:1500]}"
        kb_section = f"Reference Context (FAQ + Knowledge Base):{docs_text}"
    else:
        kb_section = "Reference Context: (none found)"
    prompt = f"""You are a support assistant for SupportDesk — an internal IT help desk system. You ONLY answer questions related to IT support, HR policies, and Facilities management.

User Message: {query}

{kb_section}

Instructions:
- ONLY answer questions about IT issues, HR policies, facilities, or workplace support topics.
- If the question is completely unrelated (e.g. sports, celebrities, general knowledge), respond: "I can only help with IT, HR, or Facilities-related questions. Please create a support ticket if you have a workplace issue."
- Use the FAQ answers and Knowledge Base articles above as your PRIMARY source of information.
- If a FAQ directly answers the question, use that answer as the basis of your response.
- Combine FAQ and KB information when both are relevant for a more complete answer.
- Only respond with a greeting if the message is PURELY a greeting with no question.
- Be concise, clear and professional."""
    try:
        response = client.chat.completions.create(
            model="llama-3.1-8b-instant",
            messages=[{"role": "user", "content": prompt}],
            max_tokens=600,
            temperature=0.3
        )
        return response.choices[0].message.content
    except Exception as e:
        return f"Knowledge base search unavailable: {str(e)}"

def sort_tickets_by_priority(tickets: list) -> list:
    priority_order = {"high": 0, "medium": 1, "low": 2}
    queue_order = {"it": 0, "hr": 1, "facilities": 2}
    return sorted(
        tickets,
        key=lambda t: (
            priority_order.get(t.priority, 2),
            queue_order.get(t.queue, 2),
            t.created_at
        )
    )


def run_support_agent(user_query: str, db_session, conversation_history: list = []) -> dict:
    from services.rag_service import semantic_search
    from models.models import FAQ

    # ── Step 1: Safety net — common IT/HR keywords always work-related ──
    always_work_keywords = [
        "password", "vpn", "wifi", "wi-fi", "laptop", "email", "login",
        "leave", "salary", "payroll", "office", "ticket", "reset", "access",
        "hr", "install", "network", "account", "computer", "printer",
        "software", "hardware", "internet", "system", "server", "database",
        "backup", "antivirus", "firewall", "monitor", "keyboard", "mouse",
        "headset", "webcam", "zoom", "teams", "outlook", "excel", "word",
        "onedrive", "sharepoint", "portal", "employee", "manager", "department",
        "reimbursement", "expense", "tax", "payslip", "attendance", "wfh",
        "remote", "maintenance", "ac", "parking", "cafeteria", "desk", "chair",
        "set up", "apply for", "office issue", "report", "facilities", "issue"
    ]
    query_lower = user_query.lower()
    is_work_related = any(kw in query_lower for kw in always_work_keywords)

    # ── Step 2: AI off-topic check only if no keyword matched ──
    if not is_work_related:
        try:
            off_topic_check = client.chat.completions.create(
                model="llama-3.1-8b-instant",
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "You are a classifier. Answer only YES or NO. "
                            "Say YES if the question is about: passwords, VPN, IT, software, hardware, "
                            "email, HR, leave, salary, payroll, office, facilities, maintenance, wifi, "
                            "laptop, or any workplace/company topic. "
                            "Say NO only if it is clearly about sports, celebrities, entertainment, "
                            "cooking, history, science, or other non-workplace topics."
                        )
                    },
                    {"role": "user", "content": f"Question: {user_query}"}
                ],
                max_tokens=5,
                temperature=0.0
            )
            is_work_related = "yes" in off_topic_check.choices[0].message.content.strip().lower()
        except Exception:
            is_work_related = True

    if not is_work_related:
        print(f"[AGENT] Off-topic rejected: {user_query}")
        return {
            "answer": "I can only help with IT, HR, or Facilities-related questions. Please create a support ticket if you have a workplace issue.",
            "tool_calls_made": [],
            "ticket_suggestion": None
        }

    # ── Step 3: Fetch FAQs ──
    all_faqs = db_session.query(FAQ).filter(FAQ.is_active == True).all()
    faq_data = [{"question": f.question, "answer": f.answer} for f in all_faqs]
    print(f"[AGENT] Loaded {len(faq_data)} FAQs")

    # ── Step 4: Query expansion map ──
    query_expansions = {
        "how do i reset my password": "password reset procedure forgot login",
        "how do i set up vpn": "VPN setup remote access guide",
        "how do i apply for leave": "annual leave HR policy apply",
        "report an office issue": "office facilities maintenance services",
        "set up vpn": "VPN setup remote access guide",
        "set vpn": "VPN setup remote access guide",
        "setup vpn": "VPN setup remote access guide",
        "install vpn": "VPN setup remote access guide",
        "vpn access": "VPN setup remote access guide",
        "vpn": "VPN setup remote access guide",
        "reset password": "password reset procedure forgot login",
        "forgot password": "password reset procedure forgot login",
        "change password": "password reset procedure",
        "password reset": "password reset procedure forgot login",
        "reset my password": "password reset procedure forgot login",
        "password": "password reset procedure",
        "annual leave": "annual leave HR policy apply",
        "apply leave": "annual leave HR policy apply",
        "apply for leave": "annual leave HR policy apply",
        "leave policy": "annual leave HR policy apply",
        "sick leave": "annual leave HR policy sick leave",
        "salary": "salary payroll tax information",
        "payroll": "salary payroll tax information",
        "salary slip": "salary payroll tax information",
        "payslip": "salary payroll tax information",
        "laptop": "laptop replacement hardware request",
        "hardware": "laptop replacement hardware request",
        "new laptop": "laptop replacement hardware request",
        "office maintenance": "office facilities maintenance services",
        "office issue": "office facilities maintenance services",
        "maintenance": "office facilities maintenance services",
        "facilities": "office facilities maintenance services",
        "ac problem": "office facilities maintenance services",
        "parking": "office facilities maintenance services",
    }

    # ── Step 5: Search KB and FAQs directly (no tool calling) ──
    expanded_query = user_query
    for trigger, expansion in query_expansions.items():
        if trigger in query_lower:
            expanded_query = expansion
            print(f"[AGENT] Query expanded: '{user_query}' -> '{expanded_query}'")
            break

    # ChromaDB semantic search
    kb_result = ""
    try:
        chunks = semantic_search(expanded_query, n_results=4)
        print(f"[AGENT] ChromaDB chunks: {len(chunks)}")
        for chunk in chunks:
            kb_result += f"KB Article ({chunk['title']}):\n{chunk['content']}\n\n"
    except Exception as e:
        print(f"[AGENT] semantic_search error: {e}")

    # FAQ keyword match
    keywords = [w for w in query_lower.replace("?", "").split() if len(w) > 1]
    faq_result = ""
    for faq in faq_data:
        if any(kw in faq["question"].lower() or kw in faq["answer"].lower() for kw in keywords):
            faq_result += f"FAQ: {faq['question']}\nAnswer: {faq['answer']}\n\n"

    search_results = (kb_result + faq_result).strip()
    print(f"[AGENT] Total search content: {len(search_results)} chars")

    # ── Step 6: Build conversation context ──
    # Only plain user/assistant messages — no tool messages
    clean_history = [
        msg for msg in conversation_history
        if msg.get("role") in ("user", "assistant")
        and isinstance(msg.get("content"), str)
        and msg.get("content", "").strip()
    ]

    # ── Step 7: Ask Groq to answer using search results ──
    if search_results:
        context_section = f"""
Knowledge Base Search Results:
{search_results}
"""
    else:
        context_section = "Knowledge Base Search Results: No relevant articles found."

    system_prompt = (
        "You are a helpful support agent AI for SupportDesk, an IT help desk. "
        "Answer the user's question using ONLY the Knowledge Base Search Results provided. "
        "Give a COMPLETE and DETAILED answer — include every step, every detail, every troubleshooting tip. "
        "Use numbered steps when the content has steps. Do not shorten or summarize. "
        "Do NOT mention the knowledge base, tools, or your process. Just answer naturally. "
        "If the search results say 'No relevant articles found.', respond: "
        "'I wasn't able to find an answer in our knowledge base. I recommend creating a support ticket so our team can assist you.' "
        "Only help with IT, HR, and facilities questions."
    )

    messages = [{"role": "system", "content": system_prompt}]
    messages += clean_history
    messages.append({
        "role": "user",
        "content": f"{user_query}\n\n{context_section}"
    })

    try:
        response = client.chat.completions.create(
            model="llama-3.1-8b-instant",
            messages=messages,
            max_tokens=800,
            temperature=0.3
        )
        answer = response.choices[0].message.content or "I'm sorry, I couldn't generate a response. Please try again."
    except Exception as e:
        print(f"[AGENT] Groq error: {e}")
        answer = "I'm sorry, there was an error connecting to the AI. Please try again."

    print(f"[AGENT] Answer preview: {answer[:150]}")

    # ── Step 8: Decide if ticket suggestion needed ──
    no_answer_phrases = [
        "wasn't able to find",
        "recommend creating a support ticket",
        "not able to find",
        "couldn't find",
        "no information available",
    ]
    needs_ticket = any(phrase in answer.lower() for phrase in no_answer_phrases)

    ticket_suggestion = None
    if needs_ticket:
        classification = determine_priority_and_queue(user_query, user_query)
        ticket_suggestion = {
            "action": "suggest_ticket",
            "reason": user_query,
            "priority": classification["priority"],
            "queue": classification["queue"]
        }

    return {
        "answer": answer,
        "tool_calls_made": [{"tool": "search_knowledge_base", "args": {"query": expanded_query}}],
        "ticket_suggestion": ticket_suggestion
    }