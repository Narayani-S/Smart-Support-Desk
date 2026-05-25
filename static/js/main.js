let currentTab = 'faq-search';
let allFAQs = [];
let chatHistory = []; // tracks {role, content} for context

// ── On page load: clear search input & hide results panel ──
window.addEventListener('load', () => {
  document.getElementById('searchInput').value = '';
  document.getElementById('searchResults').style.display = 'none';
  loadFAQs();
});

// ── Tab switching ──
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentTab = btn.dataset.tab;
    document.getElementById('searchInput').placeholder =
      currentTab === 'faq-search' ? 'Search FAQs...' : 'Search knowledge base...';
    if (currentTab === 'kb-search') {
      document.getElementById('kb').scrollIntoView({ behavior: 'smooth' });
    }
  });
});

// ── Quick search chips ──
function quickSearch(term) {
  document.getElementById('searchInput').value = term;
  currentTab = 'faq-search';
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('[data-tab="faq-search"]').classList.add('active');
  doSearch();
}

function doSearch() {
  const q = document.getElementById('searchInput').value.trim();
  if (!q) return;
  if (currentTab === 'faq-search') searchFAQ(q);
  else {
    document.getElementById('chatInput').value = q;
    document.getElementById('kb').scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => sendChatMessage(), 400);
  }
}

document.getElementById('searchInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') doSearch();
});

// ── FAQ Search ──
async function searchFAQ(q) {
  const panel = document.getElementById('searchResults');
  const content = document.getElementById('resultsContent');
  const title = document.getElementById('resultsTitle');
  panel.style.display = 'block';
  content.innerHTML = '<div class="loading-spin"></div>';
  title.textContent = `FAQ results for "${q}"`;
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  try {
    const res = await fetch(`/faq/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    if (!data.length) {
      content.innerHTML = `
        <p class="no-results">No FAQ results found for "<strong>${q}</strong>".</p>
        <p class="no-results-hint">Try the <a href="#kb" onclick="closeResults()">AI Assistant</a> below for a detailed answer.</p>`;
    } else {
      content.innerHTML = data.map(f => `
        <div class="faq-result-item">
          <h4>${f.question}</h4>
          <p>${f.answer}</p>
        </div>`).join('');
    }
  } catch(e) {
    content.innerHTML = '<p class="no-results">Search unavailable. Please try again.</p>';
  }
}

function closeResults() {
  document.getElementById('searchResults').style.display = 'none';
  document.getElementById('searchInput').value = '';
}

// ── FAQ Cards ──
async function loadFAQs(cat = 'all') {
  const grid = document.getElementById('faqGrid');
  grid.innerHTML = '<div class="loading-spin"></div>';
  try {
    if (!allFAQs.length) {
      const res = await fetch('/faq/');
      allFAQs = await res.json();
    }
    const filtered = cat === 'all' ? allFAQs : allFAQs.filter(f => f.category === cat);
    if (!filtered.length) {
      grid.innerHTML = '<p style="color:var(--text3);padding:1rem;">No FAQs in this category.</p>';
      return;
    }
    grid.innerHTML = filtered.map(f => `
      <div class="faq-card" onclick="toggleFAQ(this)">
        <div class="faq-question">
          <span>${f.question}</span>
          <div style="display:flex;align-items:center;gap:0.5rem;">
            <span class="faq-cat-badge ${f.category}">${f.category.toUpperCase()}</span>
            <span class="faq-toggle">▼</span>
          </div>
        </div>
        <div class="faq-answer"><p>${f.answer}</p></div>
      </div>`).join('');
  } catch(e) {
    grid.innerHTML = '<p style="color:var(--text3);">Could not load FAQs.</p>';
  }
}

function toggleFAQ(card) {
  card.classList.toggle('open');
}

document.querySelectorAll('.cat-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    loadFAQs(btn.dataset.cat);
  });
});

// ── Chat / KB ──
function sendSuggestion(text) {
  document.getElementById('chatInput').value = text;
  sendChatMessage();
}

function handleChatKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChatMessage();
  }
}

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

async function sendChatMessage() {
  const input = document.getElementById('chatInput');
  const q = input.value.trim();
  if (!q) return;

  document.getElementById('chatSuggestions').style.display = 'none';
  document.getElementById('chatFooter').style.display = 'flex';

  appendChatBubble('user', q);
  input.value = '';
  input.style.height = 'auto';

  const sendBtn = document.getElementById('chatSendBtn');
  sendBtn.disabled = true;

  const typingId = appendTypingIndicator();

  try {
    const res = await fetch('/kb/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: q,
        history: chatHistory.slice(-6)   // send last 3 exchanges for context
      })
    });

    const data = await res.json();
    removeTypingIndicator(typingId);

    const answer = data.answer || "I'm sorry, I couldn't generate a response. Please try again.";
    appendChatBubble('assistant', answer);

    // Only show ticket suggestion if agent explicitly recommends it
    if (data.ticket_suggestion) {
      appendTicketSuggestion(data.ticket_suggestion);
    }

    // Save to history only after successful response
    chatHistory.push({ role: 'user', content: q });
    chatHistory.push({ role: 'assistant', content: answer });

  } catch(e) {
    removeTypingIndicator(typingId);
    appendChatBubble('assistant', 'Sorry, I could not connect to the AI. Please try again or create a support ticket.');
  } finally {
    sendBtn.disabled = false;
    input.focus();
  }
}

function appendChatBubble(role, text) {
  const messages = document.getElementById('chatMessages');
  const div = document.createElement('div');
  div.className = `chat-bubble ${role}`;

  const avatar = document.createElement('div');
  avatar.className = 'chat-avatar';
  avatar.textContent = role === 'assistant' ? '🤖' : '👤';

  const textDiv = document.createElement('div');
  textDiv.className = 'chat-text';
  const p = document.createElement('p');
  p.innerHTML = text.replace(/\n/g, '<br>');
  textDiv.appendChild(p);

  if (role === 'user') {
    div.appendChild(textDiv);
    div.appendChild(avatar);
  } else {
    div.appendChild(avatar);
    div.appendChild(textDiv);
  }

  messages.appendChild(div);
  messages.scrollTop = messages.scrollHeight;
  return div;
}

function appendTicketSuggestion(suggestion) {
  const messages = document.getElementById('chatMessages');
  const div = document.createElement('div');
  div.className = 'chat-bubble assistant';
  div.innerHTML = `
    <div class="chat-avatar">🤖</div>
    <div class="chat-text">
      <p style="margin-bottom:0.5rem;">I couldn't find a solution in the knowledge base. I recommend raising a support ticket.</p>
      <p style="font-size:0.85rem;opacity:0.7;margin-bottom:0.75rem;">
        Suggested: <strong>${suggestion.priority}</strong> priority → <strong>${suggestion.queue.toUpperCase()}</strong> queue
      </p>
      <button onclick="goToTicket()" style="padding:0.4rem 1rem;border-radius:6px;background:#4f8ef7;color:#fff;border:none;cursor:pointer;">
        Create Ticket
      </button>
    </div>`;
  messages.appendChild(div);
  messages.scrollTop = messages.scrollHeight;
}

function appendTypingIndicator() {
  const messages = document.getElementById('chatMessages');
  const id = 'typing-' + Date.now();
  const div = document.createElement('div');
  div.className = 'chat-bubble assistant';
  div.id = id;
  div.innerHTML = `
    <div class="chat-avatar">🤖</div>
    <div class="chat-text typing-indicator"><span></span><span></span><span></span></div>`;
  messages.appendChild(div);
  messages.scrollTop = messages.scrollHeight;
  return id;
}

function removeTypingIndicator(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

function clearChat() {
  chatHistory = [];
  const messages = document.getElementById('chatMessages');
  messages.innerHTML = `
    <div class="chat-bubble assistant">
      <div class="chat-avatar">🤖</div>
      <div class="chat-text">
        <p>Chat cleared! How can I help you?</p>
      </div>
    </div>`;
  document.getElementById('chatSuggestions').style.display = 'flex';
  document.getElementById('chatFooter').style.display = 'none';
}

function goToTicket() {
  const token = localStorage.getItem('token');
  const role = localStorage.getItem('role');
  if (token && role === 'customer') {
    window.location.href = '/customer/dashboard#new-ticket';
  } else {
    window.location.href = '/login?next=/customer/dashboard';
  }
}