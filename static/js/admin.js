const token = localStorage.getItem('token');
function authHeaders() { return { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }; }
function formatDate(iso) { return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); }

// ── Sidebar ──
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('collapsed');
  if (window.innerWidth <= 768) {
    document.getElementById('overlay').classList.toggle('active');
  }
}

// ── Section switching ──
function showSection(name) {
  document.querySelectorAll('.dash-section').forEach(s => s.style.display = 'none');
  document.getElementById(`section-${name}`).style.display = 'block';
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (name === 'overview')      loadAdminStats();
  if (name === 'agents')        loadAgents();
  if (name === 'customers')     loadCustomers();
  if (name === 'faq-mgmt')      loadFAQs();
  if (name === 'kb-mgmt')       loadKBDocs();
  if (name === 'tickets-mgmt')  loadAllTickets();
  if (window.innerWidth <= 768) {
    document.getElementById('sidebar').classList.add('collapsed');
    document.getElementById('overlay').classList.remove('active');
  }
}

function logout() {
  fetch('/auth/logout', { method: 'POST' }).finally(() => { localStorage.clear(); window.location.href = '/'; });
}

// ── Overview ──
async function loadAdminStats() {
  const row = document.getElementById('adminStatsRow');
  try {
    const [statsRes, agentsRes, custRes] = await Promise.all([
      fetch('/tickets/stats/summary', { headers: authHeaders() }),
      fetch('/admin/agents', { headers: authHeaders() }),
      fetch('/admin/customers', { headers: authHeaders() })
    ]);
    const d = await statsRes.json();
    const agents = await agentsRes.json();
    const customers = await custRes.json();
    row.innerHTML = `
      <div class="stat-card"><div class="stat-card-label">Total Tickets</div><div class="stat-card-value blue">${d.total}</div></div>
      <div class="stat-card"><div class="stat-card-label">Open</div><div class="stat-card-value green">${d.open}</div></div>
      <div class="stat-card"><div class="stat-card-label">Closed</div><div class="stat-card-value red">${d.closed}</div></div>
      <div class="stat-card"><div class="stat-card-label">Responded</div><div class="stat-card-value orange">${d.responded}</div></div>
      <div class="stat-card"><div class="stat-card-label">Agents</div><div class="stat-card-value purple">${agents.length}</div></div>
      <div class="stat-card"><div class="stat-card-label">Customers</div><div class="stat-card-value blue">${customers.length}</div></div>`;
  } catch(e) {
    row.innerHTML = '<p style="color:var(--text3);">Stats unavailable.</p>';
  }
}

// ── AGENTS ──
// Store agent data by id so we don't pass data through onclick strings
const agentDataMap = {};

async function openAgentForm(id) {
  // Ensure agent data is loaded before opening edit form
  if (id && !agentDataMap[Number(id)]) {
    await loadAgents();
  }
  document.getElementById('agentFormCard').style.display = 'block';
  document.getElementById('agentFormAlert').style.display = 'none';
  document.getElementById('editAgentId').value = id || '';
  document.getElementById('agentPassword').value = '';

  const agent = id ? agentDataMap[Number(id)] : null;
  if (id && agent) {
    document.getElementById('agentFormTitle').textContent = 'Edit Agent';
    document.getElementById('agentName').value = agent.name;
    document.getElementById('agentEmail').value = agent.email;
    document.getElementById('agentPasswordHint').style.display = 'block';
  } else {
    document.getElementById('agentFormTitle').textContent = 'Add New Agent';
    document.getElementById('agentName').value = '';
    document.getElementById('agentEmail').value = '';
    document.getElementById('agentPasswordHint').style.display = 'none';
  }
  document.getElementById('agentFormCard').scrollIntoView({ behavior: 'smooth' });
}

function closeAgentForm() {
  document.getElementById('agentFormCard').style.display = 'none';
  document.getElementById('editAgentId').value = '';
}

async function saveAgent() {
  const alertEl = document.getElementById('agentFormAlert');
  alertEl.style.display = 'none';
  const editId = document.getElementById('editAgentId').value;
  const name = document.getElementById('agentName').value.trim();
  const email = document.getElementById('agentEmail').value.trim().toLowerCase();
  const password = document.getElementById('agentPassword').value;

  function showErr(msg) {
    alertEl.textContent = msg;
    alertEl.className = 'alert-box alert-error';
    alertEl.style.display = 'block';
  }

  // Name — letters and spaces only
  if (!name) return showErr('Full name is required.');
  if (!/^[A-Za-z ]+$/.test(name)) return showErr('Name can only contain letters and spaces — no numbers or special characters.');

  // Email — gmail only
  if (!email) return showErr('Email is required.');
  if (!email.endsWith('@gmail.com')) return showErr('Only Gmail addresses (@gmail.com) are allowed.');

  // Password — required for new, optional for edit
  if (!editId && !password) return showErr('Password is required for new agents.');
  if (password) {
    if (password.length < 8) return showErr('Password must be at least 8 characters.');
    if (!/[A-Z]/.test(password)) return showErr('Password must contain at least one uppercase letter.');
    if (!/[a-z]/.test(password)) return showErr('Password must contain at least one lowercase letter.');
    if (!/[0-9]/.test(password)) return showErr('Password must contain at least one number.');
    if (!/[^A-Za-z0-9]/.test(password)) return showErr('Password must contain at least one special character (e.g. @, #, !).');
  }

  try {
    let res;
    if (editId) {
      const body = { name, email };
      if (password) body.password = password;
      res = await fetch(`/admin/agents/${editId}/edit`, {
        method: 'PUT', headers: authHeaders(), body: JSON.stringify(body)
      });
    } else {
      res = await fetch('/admin/add-agent', {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ name, email, password, role: 'agent' })
      });
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed');
    alertEl.textContent = editId ? '✅ Agent updated!' : '✅ Agent added!';
    alertEl.className = 'alert-box alert-success';
    alertEl.style.display = 'block';
    loadAgents();
    setTimeout(() => { closeAgentForm(); }, 1200);
  } catch(e) {
    alertEl.textContent = e.message;
    alertEl.className = 'alert-box alert-error';
    alertEl.style.display = 'block';
  }
}

async function loadAgents() {
  const tbody = document.getElementById('agentsBody');
  try {
    const res = await fetch('/admin/agents', { headers: authHeaders() });
    const agents = await res.json();
    agents.forEach(a => { agentDataMap[a.id] = a; });
    if (!agents.length) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text3);padding:2rem;">No agents yet.</td></tr>';
      return;
    }
    tbody.innerHTML = agents.map(a => `
      <tr>
        <td style="color:var(--text);">${a.name}</td>
        <td style="color:var(--text2);">${a.email}</td>
        <td><span class="badge ${a.is_active ? 'badge-open' : 'badge-closed'}">${a.is_active ? 'Active' : 'Inactive'}</span></td>
        <td style="color:var(--text3);font-size:0.82rem;">${formatDate(a.created_at)}</td>
        <td style="display:flex;gap:0.5rem;">
          <button class="btn-edit" onclick="openAgentForm(${a.id})">Edit</button>
          <button class="${a.is_active ? 'btn-delete' : 'btn-edit'}" onclick="toggleAgent(${a.id})">
            ${a.is_active ? 'Deactivate' : 'Activate'}
          </button>
        </td>
      </tr>`).join('');
  } catch(e) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text3);">Could not load agents.</td></tr>';
  }
}

async function toggleAgent(id) {
  try {
    await fetch(`/admin/agents/${id}/toggle`, { method: 'PUT', headers: authHeaders() });
    loadAgents();
  } catch(e) {}
}

// ── CUSTOMERS ──
async function loadCustomers() {
  const tbody = document.getElementById('customersBody');
  try {
    const res = await fetch('/admin/customers', { headers: authHeaders() });
    const customers = await res.json();
    if (!customers.length) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text3);padding:2rem;">No customers registered yet.</td></tr>';
      return;
    }
    tbody.innerHTML = customers.map(c => `
      <tr>
        <td style="color:var(--text);">${c.name}</td>
        <td style="color:var(--text2);">${c.email}</td>
        <td><span class="badge ${c.is_active ? 'badge-open' : 'badge-closed'}">${c.is_active ? 'Active' : 'Inactive'}</span></td>
        <td style="color:var(--text3);font-size:0.82rem;">${formatDate(c.created_at)}</td>
        <td>
          <button class="${c.is_active ? 'btn-delete' : 'btn-edit'}" onclick="toggleCustomer(${c.id})">
            ${c.is_active ? 'Deactivate' : 'Activate'}
          </button>
        </td>
      </tr>`).join('');
  } catch(e) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text3);">Could not load customers.</td></tr>';
  }
}

async function toggleCustomer(id) {
  try {
    await fetch(`/admin/customers/${id}/toggle`, { method: 'PUT', headers: authHeaders() });
    loadCustomers();
  } catch(e) {}
}

// ── FAQ Management ──
// Store FAQ data in a map — avoids broken inline onclick with special chars
const faqDataMap = {};

// Aliases for old HTML compatibility
function toggleFAQForm() { openFAQForm(null); }
function cancelFAQForm() { closeFAQForm(); }
function toggleKBForm() { openKBForm(null); }
function cancelKBForm() { closeKBForm(); }
function toggleAddAgentForm() { openAgentForm(null); }

function openFAQForm(id) {
  document.getElementById('faqFormCard').style.display = 'block';
  document.getElementById('faqFormAlert').style.display = 'none';
  document.getElementById('editFaqId').value = id || '';
  const faq = id ? faqDataMap[Number(id)] : null;
  if (id && faq) {
    document.getElementById('faqFormTitle').textContent = 'Edit FAQ';
    document.getElementById('faqQuestion').value = faq.question;
    document.getElementById('faqAnswer').value = faq.answer;
    document.getElementById('faqCategory').value = faq.category;
  } else {
    document.getElementById('faqFormTitle').textContent = 'Add FAQ';
    document.getElementById('faqQuestion').value = '';
    document.getElementById('faqAnswer').value = '';
    document.getElementById('faqCategory').value = 'general';
  }
  document.getElementById('faqFormCard').scrollIntoView({ behavior: 'smooth' });
}

function closeFAQForm() {
  document.getElementById('faqFormCard').style.display = 'none';
  document.getElementById('editFaqId').value = '';
}

async function loadFAQs() {
  const list = document.getElementById('faqAdminList');
  list.innerHTML = '<div class="loading-spin"></div>';
  try {
    const res = await fetch('/faq/', { headers: authHeaders() });
    const faqs = await res.json();
    faqs.forEach(f => { faqDataMap[f.id] = f; });
    if (!faqs.length) { list.innerHTML = '<p style="color:var(--text3);">No FAQs yet.</p>'; return; }
    list.innerHTML = faqs.map(f => `
      <div class="admin-faq-item">
        <div class="admin-item-content">
          <div class="admin-item-title">${f.question}</div>
          <div class="admin-item-preview">${f.answer}</div>
          <span class="faq-cat-badge ${f.category}" style="margin-top:0.4rem;display:inline-block;">${f.category.toUpperCase()}</span>
        </div>
        <div class="admin-item-actions">
          <button class="btn-edit" onclick="openFAQForm(${f.id})">Edit</button>
          <button class="btn-delete" onclick="deleteFAQ(${f.id})">Delete</button>
        </div>
      </div>`).join('');
  } catch(e) { list.innerHTML = '<p style="color:var(--text3);">Could not load FAQs.</p>'; }
}

async function saveFAQ() {
  const alertEl = document.getElementById('faqFormAlert');
  alertEl.style.display = 'none';
  const editId = document.getElementById('editFaqId').value;
  const body = {
    question: document.getElementById('faqQuestion').value.trim(),
    answer: document.getElementById('faqAnswer').value.trim(),
    category: document.getElementById('faqCategory').value
  };
  if (!body.question || !body.answer) {
    alertEl.textContent = 'Question and answer are required.';
    alertEl.className = 'alert-box alert-error';
    alertEl.style.display = 'block';
    return;
  }
  try {
    const url = editId ? `/faq/${editId}` : '/faq/';
    const method = editId ? 'PUT' : 'POST';
    const res = await fetch(url, { method, headers: authHeaders(), body: JSON.stringify(body) });
    if (!res.ok) throw new Error('Failed to save FAQ');
    closeFAQForm();
    loadFAQs();
  } catch(e) {
    alertEl.textContent = e.message;
    alertEl.className = 'alert-box alert-error';
    alertEl.style.display = 'block';
  }
}

async function deleteFAQ(id) {
  if (!confirm('Delete this FAQ?')) return;
  await fetch(`/faq/${id}`, { method: 'DELETE', headers: authHeaders() });
  loadFAQs();
}

// ── KB Management ──
const kbDataMap = {};

function openKBForm(id) {
  document.getElementById('kbFormCard').style.display = 'block';
  document.getElementById('kbFormAlert').style.display = 'none';
  document.getElementById('editKbId').value = id || '';
  document.getElementById('kbFile').value = '';
  document.getElementById('kbFileName').style.display = 'none';
  const doc = id ? kbDataMap[Number(id)] : null;
  if (id && doc) {
    document.getElementById('kbFormTitle').textContent = 'Edit KB Article';
    document.getElementById('kbTitle').value = doc.title;
    document.getElementById('kbContent').value = doc.content;
    document.getElementById('kbCategory').value = doc.category;
    if (doc.file_name) {
      document.getElementById('kbFileName').textContent = `📄 Current file: ${doc.file_name}`;
      document.getElementById('kbFileName').style.display = 'block';
    }
  } else {
    document.getElementById('kbFormTitle').textContent = 'Add KB Article';
    document.getElementById('kbTitle').value = '';
    document.getElementById('kbContent').value = '';
    document.getElementById('kbCategory').value = 'general';
  }
  document.getElementById('kbFile').onchange = function() {
    const f = this.files[0];
    if (f) {
      document.getElementById('kbFileName').textContent = `📄 Selected: ${f.name}`;
      document.getElementById('kbFileName').style.display = 'block';
    }
  };
  document.getElementById('kbFormCard').scrollIntoView({ behavior: 'smooth' });
}

function closeKBForm() {
  document.getElementById('kbFormCard').style.display = 'none';
  document.getElementById('editKbId').value = '';
}

async function loadKBDocs() {
  const list = document.getElementById('kbAdminList');
  list.innerHTML = '<div class="loading-spin"></div>';
  try {
    const res = await fetch('/kb/', { headers: authHeaders() });
    const docs = await res.json();
    docs.forEach(d => { kbDataMap[d.id] = d; });
    if (!docs.length) { list.innerHTML = '<p style="color:var(--text3);">No KB articles yet.</p>'; return; }
    list.innerHTML = docs.map(d => `
      <div class="admin-kb-item">
        <div class="admin-item-content">
          <div class="admin-item-title">📄 ${d.title} ${d.file_name ? '<span style="font-size:0.75rem;color:var(--accent);margin-left:0.5rem;">📎 ' + d.file_name + '</span>' : ''}</div>
          <div class="admin-item-preview">${d.content.substring(0, 120)}...</div>
          <span class="faq-cat-badge ${d.category}" style="margin-top:0.4rem;display:inline-block;">${d.category.toUpperCase()}</span>
        </div>
        <div class="admin-item-actions">
          <button class="btn-edit" onclick="openKBForm(${d.id})">Edit</button>
          <button class="btn-delete" onclick="deleteKB(${d.id})">Delete</button>
        </div>
      </div>`).join('');
  } catch(e) { list.innerHTML = '<p style="color:var(--text3);">Could not load KB.</p>'; }
}

async function saveKBDoc() {
  const alertEl = document.getElementById('kbFormAlert');
  alertEl.style.display = 'none';
  const editId = document.getElementById('editKbId').value;
  const title = document.getElementById('kbTitle').value.trim();
  const content = document.getElementById('kbContent').value.trim();
  const category = document.getElementById('kbCategory').value;
  const fileInput = document.getElementById('kbFile');
  const file = fileInput.files[0];

  if (!title) {
    alertEl.textContent = 'Title is required.';
    alertEl.className = 'alert-box alert-error';
    alertEl.style.display = 'block';
    return;
  }
  if (!file && !content && !editId) {
    alertEl.textContent = 'Please upload a file or enter content.';
    alertEl.className = 'alert-box alert-error';
    alertEl.style.display = 'block';
    return;
  }

  const formData = new FormData();
  formData.append('title', title);
  formData.append('category', category);
  formData.append('content', content);
  if (file) formData.append('file', file);

  try {
    const url = editId ? `/kb/${editId}` : '/kb/';
    const method = editId ? 'PUT' : 'POST';
    const res = await fetch(url, { method, headers: { 'Authorization': `Bearer ${token}` }, body: formData });
    if (!res.ok) { const err = await res.json(); throw new Error(err.detail || 'Failed to save'); }
    alertEl.textContent = '✅ Article saved and indexed into knowledge base!';
    alertEl.className = 'alert-box alert-success';
    alertEl.style.display = 'block';
    setTimeout(() => { closeKBForm(); loadKBDocs(); }, 1200);
  } catch(e) {
    alertEl.textContent = e.message;
    alertEl.className = 'alert-box alert-error';
    alertEl.style.display = 'block';
  }
}

async function deleteKB(id) {
  if (!confirm('Delete this article?')) return;
  await fetch(`/kb/${id}`, { method: 'DELETE', headers: authHeaders() });
  loadKBDocs();
}

// ── All Tickets ──
async function loadAllTickets() {
  const tbody = document.getElementById('allTicketsBody');
  try {
    const [openRes, closedRes] = await Promise.all([
      fetch('/tickets/all?status=open', { headers: authHeaders() }),
      fetch('/tickets/all?status=closed', { headers: authHeaders() })
    ]);
    const open = await openRes.json();
    const closed = await closedRes.json();
    const tickets = [...open, ...closed].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (!tickets.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text3);padding:2rem;">No tickets yet.</td></tr>';
      return;
    }
    tbody.innerHTML = tickets.map(t => `
      <tr>
        <td><code style="color:var(--accent);font-size:0.78rem;">${t.token}</code></td>
        <td style="max-width:220px;">
          <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${t.subject}</div>
          <div style="font-size:0.75rem;color:var(--text3);margin-top:0.2rem;">🧑‍💼 ${t.agent_name ? 'Assigned to: ' + t.agent_name : 'Unassigned'}</div>
        </td>
        <td>${t.customer_name || 'Customer #' + t.customer_id}</td>
        <td><span class="badge badge-${t.queue}">${t.queue.toUpperCase()}</span></td>
        <td><span class="badge badge-${t.priority}">${t.priority}</span></td>
        <td><span class="badge badge-${t.status}">${t.status}</span></td>
        <td style="font-size:0.82rem;color:var(--text3);">${formatDate(t.created_at)}</td>
      </tr>`).join('');
  } catch(e) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text3);">Could not load tickets.</td></tr>';
  }
}

if (!token) window.location.href = '/login?next=/admin/dashboard';
loadAdminStats();