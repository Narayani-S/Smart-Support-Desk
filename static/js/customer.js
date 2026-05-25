const token = localStorage.getItem('token');
function authHeaders() { return { 'Authorization': `Bearer ${token}` }; }
function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('collapsed');
  if (window.innerWidth <= 768) {
    document.getElementById('overlay').classList.toggle('active');
  }
}

function showSection(name) {
  document.querySelectorAll('.dash-section').forEach(s => s.style.display = 'none');
  document.getElementById(`section-${name}`).style.display = 'block';
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (name === 'tickets') loadMyTickets();
  if (name === 'new-ticket') resetTicketForm();
  if (window.innerWidth <= 768) {
    document.getElementById('sidebar').classList.add('collapsed');
    document.getElementById('overlay').classList.remove('active');
  }
}

function logout() {
  fetch('/auth/logout', { method: 'POST' }).finally(() => { localStorage.clear(); window.location.href = '/'; });
}

// ── Tickets List ──
async function loadMyTickets() {
  const list = document.getElementById('ticketsList');
  list.innerHTML = '<div class="loading-spin"></div>';
  try {
    const res = await fetch('/tickets/my-tickets', { headers: authHeaders() });
    if (res.status === 401) { window.location.href = '/login'; return; }
    const tickets = await res.json();
    if (!tickets.length) {
      list.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">🎫</div>
          <h3>No tickets yet</h3>
          <p>Haven't raised an issue yet? Click <strong>New Ticket</strong> in the sidebar to get started.</p>
        </div>`;
      return;
    }
    list.innerHTML = tickets.map(t => {
      const hasNewReply = t.last_sender === 'agent' && t.status !== 'closed';
      return `
      <div class="ticket-card" onclick="viewTicket(${t.id})">
        <div class="ticket-card-left">
          <div class="ticket-card-token">${t.token}</div>
          <div class="ticket-card-subject">${t.subject}</div>
          <div class="ticket-card-meta">
            <span class="badge badge-${t.status}">${t.status.toUpperCase()}</span>
            <span class="badge badge-${t.queue}">${t.queue.toUpperCase()}</span>
            ${hasNewReply ? `<span class="badge-new-reply">💬 New Reply</span>` : ''}
          </div>
        </div>
        <div class="ticket-card-right">
          <div class="ticket-card-date">${formatDate(t.created_at)}</div>
          <div class="ticket-card-arrow">›</div>
        </div>
      </div>`;
    }).join('');
  } catch(e) {
    list.innerHTML = '<p style="color:var(--text3);">Could not load tickets.</p>';
  }
}

// ── Ticket Detail ──
async function viewTicket(id) {
  showSection('ticket-detail');
  const detail = document.getElementById('ticketDetail');
  detail.innerHTML = '<div class="loading-spin" style="margin:3rem auto;"></div>';
  try {
    const res = await fetch(`/tickets/${id}`, { headers: authHeaders() });
    const data = await res.json();
    const t = data.ticket;
    const files = data.files;
    const messages = data.messages || [];
    const isClosed = t.status === 'closed';

    // Build conversation thread
    let threadItems = [];
    if (messages.length) {
      threadItems = messages.map(m => `
        <div class="thread-message ${m.sender_role}">
          <div class="thread-meta">
            <span class="thread-name">${m.sender_role === 'agent' ? '🧑‍💼 Support Agent' : '👤 You'}</span>
            <span class="thread-time">${formatDate(m.created_at)}</span>
          </div>
          <div class="thread-text">${m.message}</div>
        </div>`);
    } else {
      // Fallback for old tickets
      if (t.agent_response) threadItems.push(`
        <div class="thread-message agent">
          <div class="thread-meta">
            <span class="thread-name">🧑‍💼 Support Agent</span>
            <span class="thread-time">${formatDate(t.updated_at)}</span>
          </div>
          <div class="thread-text">${t.agent_response}</div>
        </div>`);
      if (t.customer_reply) threadItems.push(`
        <div class="thread-message customer">
          <div class="thread-meta">
            <span class="thread-name">👤 You</span>
            <span class="thread-time">${formatDate(t.updated_at)}</span>
          </div>
          <div class="thread-text">${t.customer_reply}</div>
        </div>`);
    }

    detail.innerHTML = `
      <div class="ticket-detail-header">
        <div>
          <div style="font-size:0.8rem;color:var(--text3);margin-bottom:0.3rem;">${t.token} · Queue #${t.queue_position}</div>
          <h3 style="font-family:var(--font-display);font-size:1.3rem;">${t.subject}</h3>
        </div>
        <div style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
          <span class="badge badge-${t.status}">${t.status.toUpperCase()}</span>
          <span class="badge badge-${t.queue}">${t.queue.toUpperCase()}</span>
        </div>
      </div>
      <div class="ticket-detail-body">

        <div class="detail-field">
          <div class="detail-label">Your Issue</div>
          <div class="detail-value" style="background:var(--bg3);padding:1rem;border-radius:8px;">${t.description}</div>
        </div>

        ${files.length ? `
        <div class="detail-field">
          <div class="detail-label">Attached Files</div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            ${files.map(f => `<span style="background:var(--bg3);border:1px solid var(--border);padding:0.3rem 0.8rem;border-radius:6px;font-size:0.8rem;color:var(--text2);">📎 ${f.filename}</span>`).join('')}
          </div>
        </div>` : ''}

        <div class="detail-field">
          <div class="detail-label">💬 Conversation</div>
          ${(() => {
            const custCount = messages.filter(m => m.sender_role === 'customer').length;
            if (custCount === 3) return `
              <div class="auto-close-warning">
                ⚠️ This is your <strong>last reply</strong>. After this the agent will close the ticket.
              </div>`;
            if (custCount >= 4) return `
              <div class="auto-close-warning" style="background:rgba(239,68,68,0.08);border-color:rgba(239,68,68,0.3);color:#f87171;">
                🔒 You have reached the reply limit. Awaiting agent to close this ticket.
              </div>`;
            return '';
          })()}
          <div class="conversation-thread" style="margin-top:0.75rem;">
            ${threadItems.length
              ? threadItems.join('')
              : `<div class="no-response" style="padding:1.5rem;text-align:center;">
                  <div style="font-size:1.5rem;margin-bottom:0.5rem;">⏳</div>
                  Awaiting agent response...
                </div>`}
          </div>
        </div>

        ${!isClosed && messages.filter(m => m.sender_role === 'customer').length < 4 ? `
        <div class="detail-field" id="replySection">
          <div class="detail-label">Reply</div>
          <div id="replyAlert" class="alert-box" style="display:none;"></div>
          <div style="background:var(--bg3);border:1px solid var(--border2);border-radius:12px;overflow:hidden;">
            <textarea id="customerReplyText" rows="3" placeholder="Type your reply here..." style="width:100%;background:none;border:none;color:var(--text);padding:1rem;font-family:var(--font-body);font-size:0.9rem;outline:none;resize:none;"></textarea>
            <div style="padding:0.5rem 0.75rem;display:flex;justify-content:flex-end;border-top:1px solid var(--border);">
              <button class="btn-primary" style="padding:0.5rem 1.5rem;" onclick="sendReply(${t.id})">Send ➤</button>
            </div>
          </div>
        </div>` : `
        <div style="text-align:center;padding:1.5rem;color:var(--text3);font-size:0.85rem;background:var(--bg3);border-radius:10px;">
          🔒 This ticket is closed. Create a new ticket if you need further help.
        </div>`}

        <div style="display:flex;gap:2rem;margin-top:1rem;font-size:0.82rem;color:var(--text3);">
          <span>Created: ${formatDate(t.created_at)}</span>
          <span>Updated: ${formatDate(t.updated_at)}</span>
        </div>
      </div>`;
  } catch(e) {
    detail.innerHTML = '<p style="color:var(--text3);padding:2rem;">Could not load ticket details.</p>';
  }
}

// ── Customer Reply ──
async function sendReply(ticketId) {
  const alertEl = document.getElementById('replyAlert');
  const reply = document.getElementById('customerReplyText').value.trim();
  alertEl.style.display = 'none';

  if (!reply) {
    alertEl.textContent = 'Please type a reply before sending.';
    alertEl.className = 'alert-box alert-error';
    alertEl.style.display = 'block';
    return;
  }

  try {
    const res = await fetch(`/tickets/${ticketId}/customer-reply`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply })
    });
    if (!res.ok) throw new Error((await res.json()).detail || 'Failed');
    alertEl.textContent = '✅ Reply sent successfully!';
    alertEl.className = 'alert-box alert-success';
    alertEl.style.display = 'block';
    setTimeout(() => viewTicket(ticketId), 1500);
  } catch(e) {
    alertEl.textContent = e.message;
    alertEl.className = 'alert-box alert-error';
    alertEl.style.display = 'block';
  }
}

// ── New Ticket Form ──
function resetTicketForm() {
  document.getElementById('newTicketForm').reset();
  document.getElementById('fileList').innerHTML = '';
  document.getElementById('ticketFormAlert').style.display = 'none';
}

function updateFileList() {
  const input = document.getElementById('ticketFiles');
  const list = document.getElementById('fileList');
  list.innerHTML = '';
  Array.from(input.files).forEach((file, i) => {
    const item = document.createElement('div');
    item.className = 'file-item';
    item.innerHTML = `
      <span class="file-item-name">📎 ${file.name} (${(file.size/1024).toFixed(1)}KB)</span>
      <button class="file-remove" type="button" onclick="removeFile(${i})">✕</button>`;
    list.appendChild(item);
  });
}

function removeFile(index) {
  const input = document.getElementById('ticketFiles');
  const dt = new DataTransfer();
  Array.from(input.files).forEach((f, i) => { if (i !== index) dt.items.add(f); });
  input.files = dt.files;
  updateFileList();
}

const fileZone = document.getElementById('fileZone');
fileZone.addEventListener('dragover', e => { e.preventDefault(); fileZone.style.borderColor = 'var(--accent)'; });
fileZone.addEventListener('dragleave', () => { fileZone.style.borderColor = ''; });
fileZone.addEventListener('drop', e => {
  e.preventDefault(); fileZone.style.borderColor = '';
  const dt = new DataTransfer();
  Array.from(document.getElementById('ticketFiles').files).forEach(f => dt.items.add(f));
  Array.from(e.dataTransfer.files).forEach(f => { if (f.name.match(/\.(txt|pdf)$/i)) dt.items.add(f); });
  document.getElementById('ticketFiles').files = dt.files;
  updateFileList();
});

document.getElementById('newTicketForm').addEventListener('submit', async e => {
  e.preventDefault();
  const alertEl = document.getElementById('ticketFormAlert');
  const btn = document.getElementById('submitTicketBtn');
  alertEl.style.display = 'none';
  btn.disabled = true;
  document.getElementById('submitBtnText').style.display = 'none';
  document.getElementById('submitSpinner').style.display = 'inline';

  const formData = new FormData();
  formData.append('subject', document.getElementById('ticketSubject').value);
  formData.append('description', document.getElementById('ticketDesc').value);
  formData.append('queue', document.getElementById('ticketQueue').value);
  Array.from(document.getElementById('ticketFiles').files).forEach(f => formData.append('files', f));

  try {
    const res = await fetch('/tickets/create', { method: 'POST', headers: authHeaders(), body: formData });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed to create ticket');
    alertEl.innerHTML = `✅ Ticket created! Token: <strong>${data.token}</strong> · Priority: <strong>${data.priority}</strong> · Queue: <strong>${data.queue.toUpperCase()}</strong>`;
    alertEl.className = 'alert-box alert-success';
    alertEl.style.display = 'block';
    setTimeout(() => showSection('tickets'), 2000);
  } catch(err) {
    alertEl.textContent = err.message;
    alertEl.className = 'alert-box alert-error';
    alertEl.style.display = 'block';
  } finally {
    btn.disabled = false;
    document.getElementById('submitBtnText').style.display = 'inline';
    document.getElementById('submitSpinner').style.display = 'none';
  }
});

if (!token) window.location.href = '/login?next=/customer/dashboard';
loadMyTickets();
if (window.location.hash === '#new-ticket') showSection('new-ticket');