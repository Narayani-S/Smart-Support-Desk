const token = localStorage.getItem('token');
const currentAgentId = parseInt(localStorage.getItem('user_id'));
let allTickets = [];
let charts = {};
let currentTab = 'open';

function authHeaders() { return { 'Authorization': `Bearer ${token}` }; }
function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function timeAgo(iso) {
  const diff = (Date.now() - new Date(iso)) / 1000;
  if (diff < 3600) return `${Math.floor(diff/60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff/3600)}h ago`;
  return `${Math.floor(diff/86400)}d ago`;
}

function showToast(message, type = 'info') {
  const existing = document.getElementById('toast-notification');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.id = 'toast-notification';
  toast.style.cssText = `
    position:fixed;top:1.5rem;right:1.5rem;z-index:9999;
    padding:0.9rem 1.4rem;border-radius:10px;font-size:0.9rem;font-weight:500;
    box-shadow:0 4px 20px rgba(0,0,0,0.3);max-width:360px;
    background:${type === 'error' ? '#c0392b' : type === 'success' ? '#27ae60' : '#4f8ef7'};
    color:#fff;`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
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
  if (name === 'overview') loadOverview();
  if (name === 'queue') {
    document.getElementById('fqTabOpen').classList.toggle('active', fullQueueStatus === 'open');
    document.getElementById('fqTabClosed').classList.toggle('active', fullQueueStatus === 'closed');
    loadFullQueue();
  }
  if (window.innerWidth <= 768) {
    document.getElementById('sidebar').classList.add('collapsed');
    document.getElementById('overlay').classList.remove('active');
  }
}

function logout() {
  fetch('/auth/logout', { method: 'POST' }).finally(() => { localStorage.clear(); window.location.href = '/'; });
}

async function loadOverview() {
  await loadStats();
}

// ── Stats ──
async function loadStats() {
  const row = document.getElementById('statsRow');
  try {
    const [statsRes, inboxRes] = await Promise.all([
      fetch('/tickets/stats/summary', { headers: authHeaders() }),
      fetch('/tickets/agent/inbox', { headers: authHeaders() })
    ]);
    const d = await statsRes.json();
    const inbox = await inboxRes.json();
    row.innerHTML = `
      <div class="stat-card"><div class="stat-card-label">Total Tickets</div><div class="stat-card-value blue">${d.total}</div></div>
      <div class="stat-card"><div class="stat-card-label">Open</div><div class="stat-card-value green">${d.open}</div></div>
      <div class="stat-card"><div class="stat-card-label">Closed</div><div class="stat-card-value red">${d.closed}</div></div>
      <div class="stat-card"><div class="stat-card-label">Responded</div><div class="stat-card-value orange">${d.responded}</div></div>
      <div class="stat-card"><div class="stat-card-label">Awaiting</div><div class="stat-card-value purple">${d.not_responded}</div></div>
      <div class="stat-card" style="border-color:rgba(79,142,247,0.3);"><div class="stat-card-label">New Messages</div><div class="stat-card-value blue">${inbox.customer_replied}</div></div>`;
    renderCharts(d);
  } catch(e) {
    row.innerHTML = '<p style="color:var(--text3);">Stats unavailable.</p>';
  }
}

function renderCharts(d) {
  const opts = { responsive: true, plugins: { legend: { labels: { color: '#8b93a8', font: { family: 'DM Sans' } } } } };
  const barOpts = { ...opts, scales: { x: { ticks: { color: '#8b93a8' }, grid: { color: '#1e2330' } }, y: { ticks: { color: '#8b93a8' }, grid: { color: '#1e2330' } } } };
  if (charts.priority) charts.priority.destroy();
  charts.priority = new Chart(document.getElementById('priorityChart'), {
    type: 'bar',
    data: { labels: ['High', 'Medium', 'Low'], datasets: [{ label: 'Tickets', data: [d.by_priority.high, d.by_priority.medium, d.by_priority.low], backgroundColor: ['rgba(239,68,68,0.7)', 'rgba(234,179,8,0.7)', 'rgba(34,197,94,0.7)'], borderRadius: 6 }] },
    options: barOpts
  });
  if (charts.queue) charts.queue.destroy();
  charts.queue = new Chart(document.getElementById('queueChart'), {
    type: 'doughnut',
    data: { labels: ['IT', 'HR', 'Facilities'], datasets: [{ data: [d.by_queue.it, d.by_queue.hr, d.by_queue.facilities], backgroundColor: ['rgba(79,142,247,0.8)', 'rgba(124,92,252,0.8)', 'rgba(249,115,22,0.8)'], borderColor: ['#1e2330'], borderWidth: 2 }] },
    options: opts
  });
  if (charts.response) charts.response.destroy();
  charts.response = new Chart(document.getElementById('responseChart'), {
    type: 'doughnut',
    data: { labels: ['Responded', 'Not Responded'], datasets: [{ data: [d.responded, d.not_responded], backgroundColor: ['rgba(34,197,94,0.8)', 'rgba(239,68,68,0.8)'], borderColor: ['#1e2330'], borderWidth: 2 }] },
    options: opts
  });
}

// ── Ticket Queue ──
async function loadTicketQueue(status = 'open') {
  currentTab = status;
  const tbody = document.getElementById('ticketTableBody');
  tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:2rem;"><div class="loading-spin"></div></td></tr>';
  document.getElementById('tabOpen').classList.toggle('active', status === 'open');
  document.getElementById('tabClosed').classList.toggle('active', status === 'closed');
  try {
    const res = await fetch(`/tickets/all?status=${status}`, { headers: authHeaders() });
    if (res.status === 401) { window.location.href = '/login'; return; }
    allTickets = await res.json();
    renderTable(allTickets);
  } catch(e) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:var(--text3);">Could not load tickets.</td></tr>';
  }
}

function filterQueue() {
  const queueF = document.getElementById('queueFilter').value;
  const priorityF = document.getElementById('priorityFilter').value;
  let filtered = allTickets;
  if (queueF !== 'all') filtered = filtered.filter(t => t.queue === queueF);
  if (priorityF !== 'all') filtered = filtered.filter(t => t.priority === priorityF);
  renderTable(filtered);
}

function renderTable(tickets) {
  const tbody = document.getElementById('ticketTableBody');
  if (!tickets.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:2rem;color:var(--text3);">No ${currentTab} tickets.</td></tr>`;
    return;
  }
  tbody.innerHTML = tickets.map((t, i) => {
    const hasCustomerReply = t.last_sender === 'customer' && t.status !== 'closed';
    const notResponded = (!t.agent_response || t.agent_response === '') && t.status !== 'closed';
    const indicator = hasCustomerReply
      ? `<span class="badge-new-reply" style="margin-right:0.4rem;">💬 New Reply</span>`
      : notResponded
        ? `<span class="badge-not-responded" style="margin-right:0.4rem;">🆕 New</span>`
        : '';

    // Claim badge
    const isMyTicket = t.agent_id === currentAgentId;
    const isClaimed = t.agent_id && !isMyTicket;
    const claimBadge = t.agent_id
      ? `<span style="font-size:0.72rem;padding:0.1rem 0.5rem;border-radius:4px;background:${isMyTicket ? 'rgba(39,174,96,0.15)' : 'rgba(231,76,60,0.15)'};color:${isMyTicket ? '#27ae60' : '#e74c3c'};">
           ${isMyTicket ? '✅ Yours' : '🔒 ' + (t.agent_name || 'Claimed')}
         </span>`
      : `<span style="font-size:0.72rem;padding:0.1rem 0.5rem;border-radius:4px;background:rgba(255,255,255,0.06);color:var(--text3);">Unassigned</span>`;

    return `
    <tr>
      <td style="color:var(--text3);">${t.queue_position || i+1}</td>
      <td><code style="font-size:0.78rem;color:var(--accent);">${t.token}</code></td>
      <td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text);">${indicator}${t.subject}</td>
      <td style="color:var(--text2);">Customer #${t.customer_id}</td>
      <td><span class="badge badge-${t.queue}">${t.queue.toUpperCase()}</span></td>
      <td><span class="badge badge-${t.priority}">${t.priority}</span></td>
      <td>${claimBadge}</td>
      <td style="color:var(--text3);font-size:0.82rem;">${timeAgo(t.created_at)}</td>
      <td><button class="btn-respond" onclick="openTicketResponse(${t.id})">View</button></td>
    </tr>`;
  }).join('');
}

let fullQueueStatus = 'open';

function switchFullQueueTab(status) {
  fullQueueStatus = status;
  document.getElementById('fqTabOpen').classList.toggle('active', status === 'open');
  document.getElementById('fqTabClosed').classList.toggle('active', status === 'closed');
  loadFullQueue();
}

async function loadFullQueue() {
  const tbody = document.getElementById('fullQueueBody');
  const queueF = document.getElementById('fqQueueFilter')?.value || 'all';
  const priorityF = document.getElementById('fqPriorityFilter')?.value || 'all';
  tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:2rem;"><div class="loading-spin"></div></td></tr>';
  try {
    const res = await fetch(`/tickets/all?status=${fullQueueStatus}`, { headers: authHeaders() });
    let tickets = await res.json();
    if (queueF !== 'all') tickets = tickets.filter(t => t.queue === queueF);
    if (priorityF !== 'all') tickets = tickets.filter(t => t.priority === priorityF);
    if (!tickets.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:2rem;color:var(--text3);">No ${fullQueueStatus} tickets.</td></tr>`;
      return;
    }
    tbody.innerHTML = tickets.map((t, i) => {
      const hasCustomerReply = t.last_sender === 'customer' && t.status !== 'closed';
      const notResponded = (!t.agent_response || t.agent_response === '') && t.status !== 'closed';
      const indicator = hasCustomerReply
        ? `<span class="badge-new-reply" style="margin-right:0.4rem;">💬 New Reply</span>`
        : notResponded
          ? `<span class="badge-not-responded" style="margin-right:0.4rem;">🆕 New</span>`
          : '';
      const isMyTicket = t.agent_id === currentAgentId;
      const claimBadge = t.agent_id
        ? `<span style="font-size:0.72rem;color:${isMyTicket ? '#27ae60' : '#e74c3c'};">${isMyTicket ? '✅ Yours' : '🔒 ' + (t.agent_name || 'Claimed')}</span>`
        : `<span style="font-size:0.72rem;color:var(--text3);">Unassigned</span>`;
      return `
      <tr>
        <td>${i+1}</td>
        <td><code style="color:var(--accent);font-size:0.78rem;">${t.token}</code></td>
        <td style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${indicator}${t.subject}</td>
        <td><span class="badge badge-${t.queue}">${t.queue.toUpperCase()}</span></td>
        <td><span class="badge badge-${t.priority}">${t.priority}</span></td>
        <td>${claimBadge}</td>
        <td style="font-size:0.82rem;color:var(--text3);">${formatDate(t.created_at)}</td>
        <td><button class="btn-respond" onclick="openTicketResponse(${t.id})">View</button></td>
      </tr>`;
    }).join('');
  } catch(e) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text3);">Could not load queue.</td></tr>';
  }
}

// ── Ticket Response ──
async function openTicketResponse(id) {
  // Claim the ticket before opening — blocks other agents
  try {
    const claimRes = await fetch(`/tickets/${id}/claim`, {
      method: 'POST',
      headers: authHeaders()
    });
    if (!claimRes.ok) {
      const err = await claimRes.json();
      if (claimRes.status === 409) {
        showToast(err.detail, 'error');
        return; // Block opening — ticket is claimed by someone else
      }
    }
  } catch(e) {
    console.error('Claim failed', e);
  }

  showSection('ticket-response');
  startPolling(id);
  const content = document.getElementById('ticketResponseContent');
  content.innerHTML = '<div class="loading-spin" style="margin:3rem auto;"></div>';
  try {
    const res = await fetch(`/tickets/${id}`, { headers: authHeaders() });
    const data = await res.json();
    const t = data.ticket;
    const files = data.files;
    const isClosed = t.status === 'closed';

    // Show who owns this ticket
    const ownerBadge = t.agent_id
      ? `<span style="font-size:0.8rem;padding:0.25rem 0.75rem;border-radius:6px;background:rgba(39,174,96,0.15);color:#27ae60;">✅ Assigned to you</span>`
      : `<span style="font-size:0.8rem;padding:0.25rem 0.75rem;border-radius:6px;background:rgba(255,255,255,0.06);color:var(--text3);">Unassigned</span>`;

    content.innerHTML = `
      <div class="response-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:1rem;margin-bottom:1.5rem;">
          <div>
            <div style="font-size:0.78rem;color:var(--text3);margin-bottom:0.3rem;">Token: ${t.token} · Queue #${t.queue_position}</div>
            <h3 style="font-family:var(--font-display);font-size:1.3rem;">${t.subject}</h3>
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
            ${ownerBadge}
            <span class="badge badge-${t.status}">${t.status.toUpperCase()}</span>
            <span class="badge badge-${t.priority}">${t.priority.toUpperCase()}</span>
            <span class="badge badge-${t.queue}">${t.queue.toUpperCase()}</span>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.5rem;margin-bottom:1.5rem;">
          <div>
            <div class="detail-label" style="margin-bottom:0.5rem;">Customer Details</div>
            <div style="color:var(--text2);font-size:0.9rem;">
              <div>${t.customer_name}</div>
              <div style="color:var(--text3);">${t.customer_email}</div>
            </div>
          </div>
          <div>
            <div class="detail-label" style="margin-bottom:0.5rem;">Submitted</div>
            <div style="color:var(--text2);font-size:0.9rem;">${formatDate(t.created_at)}</div>
          </div>
        </div>

        <div class="detail-field">
          <div class="detail-label">Issue Description</div>
          <div class="detail-value" style="background:var(--bg3);padding:1rem;border-radius:8px;margin-top:0.4rem;">${t.description}</div>
        </div>

        ${files.length ? `
        <div class="detail-field">
          <div class="detail-label">Attached Files</div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.4rem;">
            ${files.map(f => `<span style="background:var(--bg3);border:1px solid var(--border);padding:0.3rem 0.8rem;border-radius:6px;font-size:0.8rem;color:var(--text2);">📎 ${f.filename}</span>`).join('')}
          </div>
        </div>` : ''}

        ${t.ai_summary ? `
        <div class="detail-field">
          <div class="detail-label">🤖 AI Summary <span style="background:rgba(124,92,252,0.15);color:var(--accent2);font-size:0.7rem;padding:0.15rem 0.5rem;border-radius:4px;margin-left:0.4rem;">Groq AI</span></div>
          <div class="ai-summary-box" style="margin-top:0.5rem;">${t.ai_summary}</div>
        </div>` : ''}

        <div class="detail-field">
          <div class="detail-label">💬 Conversation Thread</div>
          ${(() => {
            const agentCount = data.messages ? data.messages.filter(m => m.sender_role === 'agent').length : 0;
            const custCount = data.messages ? data.messages.filter(m => m.sender_role === 'customer').length : 0;
            if (agentCount >= 3 && custCount >= 3) return `
              <div class="auto-close-warning">
                ⚠️ Conversation limit reached. Please <strong>close this ticket</strong> after your response.
              </div>`;
            return '';
          })()}
          <div class="conversation-thread" style="margin-top:0.75rem;">
            ${(() => {
              let items = [];
              if (data.messages && data.messages.length) {
                items = data.messages.map(m => `
                  <div class="thread-message ${m.sender_role}">
                    <div class="thread-meta">
                      <span class="thread-name">${m.sender_role === 'agent' ? '🧑‍💼 ' : '👤 '}${m.sender_name}</span>
                      <span class="thread-time">${formatDate(m.created_at)}</span>
                    </div>
                    <div class="thread-text">${m.message}</div>
                  </div>`);
              } else {
                if (t.agent_response) items.push(`
                  <div class="thread-message agent">
                    <div class="thread-meta">
                      <span class="thread-name">🧑‍💼 Agent</span>
                      <span class="thread-time">${formatDate(t.updated_at)}</span>
                    </div>
                    <div class="thread-text">${t.agent_response}</div>
                  </div>`);
                if (t.customer_reply) items.push(`
                  <div class="thread-message customer">
                    <div class="thread-meta">
                      <span class="thread-name">👤 ${t.customer_name}</span>
                      <span class="thread-time">${formatDate(t.updated_at)}</span>
                    </div>
                    <div class="thread-text">${t.customer_reply}</div>
                  </div>`);
              }
              return items.length ? items.join('') : '<p style="color:var(--text3);font-size:0.85rem;">No messages yet.</p>';
            })()}
          </div>
        </div>

        <hr style="border:none;border-top:1px solid var(--border);margin:1.5rem 0;">

        <div class="response-meta">
          <div class="meta-item">
            <label>Priority</label>
            <select id="respPriority" ${isClosed ? 'disabled' : ''}>
              <option value="high" ${t.priority==='high'?'selected':''}>🔴 High</option>
              <option value="medium" ${t.priority==='medium'?'selected':''}>🟡 Medium</option>
              <option value="low" ${t.priority==='low'?'selected':''}>🟢 Low</option>
            </select>
          </div>
          <div class="meta-item">
            <label>Queue</label>
            <select id="respQueue" ${isClosed ? 'disabled' : ''}>
              <option value="it" ${t.queue==='it'?'selected':''}>IT</option>
              <option value="hr" ${t.queue==='hr'?'selected':''}>HR</option>
              <option value="facilities" ${t.queue==='facilities'?'selected':''}>Facilities</option>
            </select>
          </div>
          <div class="meta-item">
            <label>Status</label>
            <select id="respStatus" ${isClosed ? 'disabled' : ''}>
              <option value="open" ${t.status==='open'?'selected':''}>Open</option>
              <option value="closed" ${t.status==='closed'?'selected':''}>Closed</option>
            </select>
          </div>
        </div>

        <div class="form-group" style="margin-bottom:1.5rem;">
          <label style="font-size:0.78rem;color:var(--text3);text-transform:uppercase;letter-spacing:0.08em;">Your Response</label>
          <textarea id="agentResponseText" rows="6" style="margin-top:0.5rem;" placeholder="Write your response to the customer..." ${isClosed ? 'disabled' : ''}></textarea>
        </div>

        <div id="respondAlert" class="alert-box" style="display:none;"></div>

        <div class="form-actions">
          <button class="btn-secondary" onclick="stopPolling(); showSection('queue')">← Back</button>
          ${!isClosed ? `<button class="btn-primary" onclick="saveResponse(${t.id})">
            <span id="saveBtnText">Save Response</span>
            <span id="saveSpinner" style="display:none;">Saving...</span>
          </button>` : '<span style="color:var(--text3);font-size:0.85rem;">🔒 Ticket is closed</span>'}
        </div>
      </div>`;
  } catch(e) {
    content.innerHTML = '<p style="color:var(--text3);padding:2rem;">Could not load ticket.</p>';
  }
}

async function saveResponse(id) {
  const alertEl = document.getElementById('respondAlert');
  const btn = document.getElementById('saveBtnText');
  const spinner = document.getElementById('saveSpinner');
  btn.style.display = 'none'; spinner.style.display = 'inline';
  alertEl.style.display = 'none';
  try {
    const res = await fetch(`/tickets/${id}/respond`, {
      method: 'PUT',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent_response: document.getElementById('agentResponseText').value,
        priority: document.getElementById('respPriority').value,
        queue: document.getElementById('respQueue').value,
        status: document.getElementById('respStatus').value
      })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to save');
    }
    alertEl.textContent = '✅ Response saved!';
    alertEl.className = 'alert-box alert-success';
    alertEl.style.display = 'block';
    setTimeout(() => {
      stopPolling();
      showSection('queue');
    }, 1200);
  } catch(e) {
    alertEl.textContent = e.message || 'Failed to save response.';
    alertEl.className = 'alert-box alert-error';
    alertEl.style.display = 'block';
  } finally {
    btn.style.display = 'inline'; spinner.style.display = 'none';
  }
}

// ── Silent thread polling ──
let pollInterval = null;
let currentOpenTicketId = null;

function startPolling(ticketId) {
  currentOpenTicketId = ticketId;
  stopPolling();
  pollInterval = setInterval(async () => {
    const threadEl = document.querySelector('.conversation-thread');
    if (!threadEl || !currentOpenTicketId) return;
    try {
      const res = await fetch(`/tickets/${currentOpenTicketId}`, { headers: authHeaders() });
      const data = await res.json();
      const messages = data.messages || [];
      if (!messages.length) return;
      if (threadEl.querySelectorAll('.thread-message').length !== messages.length) {
        threadEl.innerHTML = messages.map(m => `
          <div class="thread-message ${m.sender_role}">
            <div class="thread-meta">
              <span class="thread-name">${m.sender_role === 'agent' ? '🧑‍💼 ' : '👤 '}${m.sender_name}</span>
              <span class="thread-time">${formatDate(m.created_at)}</span>
            </div>
            <div class="thread-text">${m.message}</div>
          </div>`).join('');
        threadEl.scrollTop = threadEl.scrollHeight;
      }
    } catch(e) {}
  }, 10000);
}

function stopPolling() {
  if (pollInterval) { clearInterval(pollInterval); pollInterval = null; }
}

if (!token) window.location.href = '/login?next=/agent/dashboard';
loadOverview();