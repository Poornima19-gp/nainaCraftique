// ============================================================
// naina14_craftique — Isolated Admin Portal (admin.html)
// ============================================================

const STORAGE_KEYS = {
  PRODUCTS: 'naina14_products_v5',
  ORDERS: 'naina14_orders_v3',
  USERS: 'naina14_users_v3',
  SESSION: 'naina14_session_v3'
};

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function loadStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    showToast('Browser storage is full — try smaller images or clear unused dresses.');
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeMapsUrl(url, fallbackAddress) {
  if (typeof url === 'string' && url.startsWith('https://www.google.com/maps')) return url;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackAddress || 'India')}`;
}

function generateSalt() {
  const bytes = new Uint8Array(16);
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, salt) {
  const input = `${salt}:${password}`;
  if (window.crypto && window.crypto.subtle) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'fnv_' + (h >>> 0).toString(16);
}

async function verifyPassword(password, user) {
  if (!user || !user.passwordHash || !user.passwordSalt) return false;
  return (await hashPassword(password, user.passwordSalt)) === user.passwordHash;
}

function validateStrongPassword(pwd) {
  if (!pwd || pwd.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) return 'Password must include at least one letter and one number.';
  return '';
}

function normalizeIdentifier(raw) {
  const cleaned = String(raw || '').trim();
  if (cleaned.includes('@')) {
    const email = cleaned.toLowerCase();
    return { valid: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), type: 'email', value: email };
  }
  const digits = cleaned.replace(/^\+91/, '').replace(/[\s-]/g, '');
  return { valid: /^\d{10}$/.test(digits), type: 'phone', value: digits };
}

const state = {
  products: loadStore(STORAGE_KEYS.PRODUCTS, INITIAL_PRODUCTS),
  orders: loadStore(STORAGE_KEYS.ORDERS, []),
  users: loadStore(STORAGE_KEYS.USERS, []),
  currentUser: loadStore(STORAGE_KEYS.SESSION, null),
  uploadedImageDataUrl: null,
  uploadedDominantRgb: null,
  failedAttempts: 0,
  lockUntil: 0
};

if (state.currentUser) {
  state.currentUser = state.users.find((u) => u.id === state.currentUser.id) || null;
  saveStore(STORAGE_KEYS.SESSION, state.currentUser);
}

let toastTimer;
function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 3000);
}

function hasAnyAdmin() {
  return state.users.some((u) => u.role === 'admin');
}

function isAdminUser() {
  return Boolean(state.currentUser && state.currentUser.role === 'admin');
}

function setErr(id, msg) {
  const el = document.getElementById(id);
  el.textContent = msg || '';
  el.classList.toggle('hidden', !msg);
}

function renderGateOrApp() {
  const gate = document.getElementById('adminAuthGate');
  const app = document.getElementById('adminApp');
  if (isAdminUser()) {
    gate.classList.add('hidden');
    app.classList.remove('hidden');
    document.getElementById('adminWelcomeSub').textContent = `Admin Portal · ${state.currentUser.name}`;
    renderAdminDashboard();
  } else {
    app.classList.add('hidden');
    gate.classList.remove('hidden');
    const adminExists = hasAnyAdmin();
    document.getElementById('gateLoginView').classList.toggle('hidden', !adminExists);
    document.getElementById('gateSetupView').classList.toggle('hidden', adminExists);
  }
}

// Show/Hide Password toggles
document.querySelectorAll('.toggle-pwd-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const inp = document.getElementById(btn.dataset.togglePwd);
    if (!inp) return;
    const isPwd = inp.type === 'password';
    inp.type = isPwd ? 'text' : 'password';
    btn.textContent = isPwd ? 'Hide' : 'Show';
  });
});

// First-Time Owner Admin Setup
document.getElementById('adminSetupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  setErr('asError', '');
  if (hasAnyAdmin()) {
    renderGateOrApp();
    return;
  }
  const name = document.getElementById('asName').value.trim();
  const idInfo = normalizeIdentifier(document.getElementById('asIdentifier').value);
  const pwd = document.getElementById('asPassword').value;
  const confirmPwd = document.getElementById('asConfirmPassword').value;

  if (name.length < 2) return setErr('asError', 'Please enter your name.');
  if (!idInfo.valid) return setErr('asError', 'Enter a valid email address or 10-digit mobile number.');
  const pwdErr = validateStrongPassword(pwd);
  if (pwdErr) return setErr('asError', pwdErr);
  if (pwd !== confirmPwd) return setErr('asError', 'Passwords do not match.');

  const salt = generateSalt();
  const passwordHash = await hashPassword(pwd, salt);
  const norm = idInfo.value.toLowerCase();
  const existing = state.users.find(
    (u) =>
      (u.identifier && u.identifier.toLowerCase() === norm) ||
      (u.email && u.email.toLowerCase() === norm) ||
      (u.phone && u.phone === idInfo.value)
  );

  let adminUser;
  if (existing) {
    existing.name = name;
    existing.role = 'admin';
    existing.passwordSalt = salt;
    existing.passwordHash = passwordHash;
    adminUser = existing;
  } else {
    adminUser = {
      id: 'usr-admin-' + Date.now(),
      name,
      identifier: idInfo.value,
      email: idInfo.type === 'email' ? idInfo.value : '',
      phone: idInfo.type === 'phone' ? idInfo.value : '',
      passwordSalt: salt,
      passwordHash,
      role: 'admin',
      verified: true,
      createdAt: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      savedAddress: null
    };
    state.users.unshift(adminUser);
  }
  state.currentUser = adminUser;
  saveStore(STORAGE_KEYS.USERS, state.users);
  saveStore(STORAGE_KEYS.SESSION, adminUser);
  e.target.reset();
  showToast(`Welcome, ${adminUser.name}! Admin Portal unlocked.`);
  renderGateOrApp();
});

// Admin Login Submit
document.getElementById('adminLoginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  setErr('alError', '');
  if (Date.now() < state.lockUntil) {
    const secs = Math.ceil((state.lockUntil - Date.now()) / 1000);
    return setErr('alError', `Too many failed attempts. Wait ${secs}s before trying again.`);
  }
  const idInfo = normalizeIdentifier(document.getElementById('alIdentifier').value);
  const pwd = document.getElementById('alPassword').value;
  if (!idInfo.valid) return setErr('alError', 'Enter a valid email or 10-digit mobile number.');

  const norm = idInfo.value.toLowerCase();
  const user = state.users.find(
    (u) =>
      (u.identifier && u.identifier.toLowerCase() === norm) ||
      (u.email && u.email.toLowerCase() === norm) ||
      (u.phone && u.phone === idInfo.value)
  );
  const ok = user ? await verifyPassword(pwd, user) : false;
  if (!user || !ok) {
    state.failedAttempts += 1;
    if (state.failedAttempts >= 5) {
      state.lockUntil = Date.now() + 60000;
      state.failedAttempts = 0;
    }
    return setErr('alError', 'Invalid Admin email/mobile or password.');
  }
  if (user.role !== 'admin') {
    return setErr('alError', 'This account is a Customer account and does not have Admin access.');
  }
  state.failedAttempts = 0;
  state.currentUser = user;
  saveStore(STORAGE_KEYS.SESSION, user);
  e.target.reset();
  showToast(`Signed in as Admin (${user.name})`);
  renderGateOrApp();
});

document.getElementById('adminLogoutBtn').addEventListener('click', () => {
  state.currentUser = null;
  saveStore(STORAGE_KEYS.SESSION, null);
  showToast('Signed out of Admin Portal.');
  renderGateOrApp();
});

// ============================================================
// Image Compression & Dominant Color Detection
// ============================================================
function compressImageDataUrl(rawDataUrl, maxDim, cb) {
  const img = new Image();
  img.onload = () => {
    let w = img.width, h = img.height;
    if (w > maxDim || h > maxDim) {
      if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
      else { w = Math.round((w * maxDim) / h); h = maxDim; }
    }
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    cb(canvas.toDataURL('image/jpeg', 0.82));
  };
  img.onerror = () => cb(rawDataUrl);
  img.src = rawDataUrl;
}

function extractDominantRgb(dataUrl, cb) {
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 48; canvas.height = 48;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 48, 48);
    const data = ctx.getImageData(0, 0, 48, 48).data;
    let r = 0, g = 0, b = 0, wSum = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      if (data[i] > 238 && data[i + 1] > 238 && data[i + 2] > 238) continue;
      const maxC = Math.max(data[i], data[i + 1], data[i + 2]);
      const minC = Math.min(data[i], data[i + 1], data[i + 2]);
      const w = 1 + (maxC === 0 ? 0 : (maxC - minC) / maxC) * 3;
      r += data[i] * w; g += data[i + 1] * w; b += data[i + 2] * w; wSum += w;
    }
    cb(wSum > 0 ? [Math.round(r / wSum), Math.round(g / wSum), Math.round(b / wSum)] : [244, 51, 151]);
  };
  img.onerror = () => cb([244, 51, 151]);
  img.src = dataUrl;
}

function detectClosestColorName(rgb) {
  let best = 'pink', bestDist = Infinity;
  Object.entries(COLOR_RGB_MAP).forEach(([name, t]) => {
    const d = Math.hypot(rgb[0] - t[0], rgb[1] - t[1], rgb[2] - t[2]);
    if (d < bestDist) { bestDist = d; best = name; }
  });
  return best;
}

// ============================================================
// Admin Dashboard Renderers
// ============================================================
function renderAdminDashboard() {
  const totalRevenue = state.orders.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const phonePeCount = state.orders.filter((o) => o.paymentMethod === 'PhonePe').length;
  const codCount = state.orders.length - phonePeCount;
  const delivered = state.orders.filter((o) => o.otpVerified || o.deliveryStatus === 'Delivered').length;

  document.getElementById('adminKpis').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Total Revenue</div>
      <div class="kpi-value">₹${totalRevenue.toLocaleString('en-IN')}</div>
      <div class="kpi-sub">${phonePeCount} PhonePe · ${codCount} COD</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Total Orders</div>
      <div class="kpi-value">${state.orders.length}</div>
      <div class="kpi-sub">${state.orders.length - delivered} Pending · ${delivered} Delivered</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Catalog Dresses</div>
      <div class="kpi-value">${state.products.length}</div>
      <div class="kpi-sub">${state.products.filter((p) => p.price).length} Live · ${state.products.filter((p) => !p.price).length} Pending</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Registered Users</div>
      <div class="kpi-value">${state.users.length}</div>
      <div class="kpi-sub">${state.users.filter((u) => u.role === 'customer').length} Customers · ${state.users.filter((u) => u.role === 'admin').length} Admin</div>
    </div>
  `;

  renderAdminProducts();
  renderAdminOrders();
  renderAdminUsers();
}

function renderAdminProducts() {
  const q = (document.getElementById('adminProductSearch').value || '').toLowerCase().trim();
  const container = document.getElementById('adminProductsList');
  const filtered = state.products.filter((p) => {
    if (!q) return true;
    return [p.title, p.category, p.ageGroup, p.color, p.fabric, p.description].join(' ').toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    container.innerHTML = `<p style="color:var(--muted);">No dresses found. Click "📷 Upload New Dress" to add one.</p>`;
    return;
  }

  container.innerHTML = filtered
    .map(
      (p) => `
      <div class="admin-prod-card">
        <div class="admin-prod-img-wrap">
          <img src="${p.image}" alt="${escapeHtml(p.title)}" />
          <button type="button" class="admin-photo-btn" data-admin-photo="${escapeHtml(p.id)}">📷 Upload Photo</button>
        </div>
        <div class="admin-prod-info">
          <div class="admin-prod-title" title="${escapeHtml(p.title)}">${escapeHtml(p.title)}</div>
          <div class="admin-prod-meta">${escapeHtml(p.category)} · ${escapeHtml(p.ageGroup)} Yrs${!p.price ? ' · <b style="color:var(--brand);">Price pending</b>' : ''}</div>
          <div class="inline-price-row">
            <div class="inline-price-field">
              <label>Price (₹)</label>
              <input type="number" min="1" placeholder="Enter price" value="${p.price || ''}" data-inline-price="${escapeHtml(p.id)}" />
            </div>
            <div class="inline-price-field">
              <label>MRP (Opt.)</label>
              <input type="number" min="1" placeholder="None" value="${p.mrp && p.price && p.mrp > p.price ? p.mrp : ''}" data-inline-mrp="${escapeHtml(p.id)}" />
            </div>
            <div class="inline-price-field">
              <label>Stock</label>
              <input type="number" min="0" value="${p.stock ?? 20}" data-inline-stock="${escapeHtml(p.id)}" />
            </div>
          </div>
          <div class="admin-prod-actions">
            <button type="button" class="btn btn-sm btn-primary" data-admin-save-price="${escapeHtml(p.id)}">Save Price</button>
            <button type="button" class="btn btn-sm btn-outline" data-admin-edit="${escapeHtml(p.id)}">Edit All</button>
            <button type="button" class="btn btn-sm btn-danger-outline" data-admin-delete="${escapeHtml(p.id)}">Delete</button>
          </div>
        </div>
      </div>
    `
    )
    .join('');

  container.querySelectorAll('[data-admin-photo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById('adminCardPhotoInput');
      input.dataset.productId = btn.dataset.adminPhoto;
      input.value = '';
      input.click();
    });
  });

  container.querySelectorAll('[data-admin-save-price]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.adminSavePrice;
      const prod = state.products.find((x) => x.id === id);
      if (!prod) return;
      const newPrice = parseInt(container.querySelector(`[data-inline-price="${id}"]`).value, 10);
      const rawMrp = container.querySelector(`[data-inline-mrp="${id}"]`).value.trim();
      const parsedMrp = rawMrp ? parseInt(rawMrp, 10) : null;
      const newStock = parseInt(container.querySelector(`[data-inline-stock="${id}"]`).value, 10);
      if (!newPrice || newPrice < 1) return showToast('Enter a valid selling price.');
      prod.price = newPrice;
      prod.mrp = parsedMrp && parsedMrp > newPrice ? parsedMrp : null;
      prod.stock = Math.max(0, isNaN(newStock) ? 20 : newStock);
      prod.isSample = false;
      saveStore(STORAGE_KEYS.PRODUCTS, state.products);
      renderAdminDashboard();
      showToast(`Saved "${prod.title}" → ₹${prod.price}`);
    });
  });

  container.querySelectorAll('[data-admin-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openUploadDressModal(btn.dataset.adminEdit));
  });

  container.querySelectorAll('[data-admin-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.adminDelete;
      const prod = state.products.find((x) => x.id === id);
      if (!prod || !confirm(`Delete "${prod.title}" from the store?`)) return;
      state.products = state.products.filter((x) => x.id !== id);
      saveStore(STORAGE_KEYS.PRODUCTS, state.products);
      renderAdminDashboard();
      showToast(`Deleted "${prod.title}"`);
    });
  });
}

function renderAdminOrders() {
  const q = (document.getElementById('adminOrderSearch').value || '').toLowerCase().trim();
  const statusFilter = document.getElementById('adminOrderStatusFilter').value;
  const container = document.getElementById('adminOrdersList');

  const filtered = state.orders.filter((o) => {
    const st = o.otpVerified ? 'Delivered' : o.deliveryStatus || 'Out for Delivery';
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    if (!q) return true;
    return [o.id, o.customer, o.phone, o.email, o.address, o.paymentMethod].join(' ').toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    container.innerHTML = `<p style="color:var(--muted);">No customer orders yet.</p>`;
    return;
  }

  container.innerHTML = filtered
    .map((o) => {
      const isDelivered = Boolean(o.otpVerified);
      const st = isDelivered ? 'Delivered' : o.deliveryStatus || 'Out for Delivery';
      const mapsUrl = safeMapsUrl(o.location && o.location.mapsUrl, o.address);
      return `
        <div class="admin-order-card">
          <div class="admin-order-top">
            <div><strong>Order #${escapeHtml(o.id)}</strong> <span style="font-size:0.8rem; color:var(--muted);">${escapeHtml(o.date)}</span></div>
            <span class="status-pill ${isDelivered ? 'delivered' : 'pending'}">${isDelivered ? '✓ Delivered (OTP Verified)' : escapeHtml(st)}</span>
          </div>
          <div class="admin-order-grid">
            <div>
              <div><strong>Customer:</strong> ${escapeHtml(o.customer)} (${escapeHtml(o.phone)})</div>
              <div style="margin-top:0.2rem;"><strong>Address:</strong> ${escapeHtml(o.address)}</div>
              <a class="map-inline-link" href="${mapsUrl}" target="_blank" rel="noopener noreferrer">📍 Open Customer Pin in Google Maps ↗</a>
            </div>
            <div>
              <div><strong>Items:</strong> ${o.items.map((i) => `${escapeHtml(i.title)} (${escapeHtml(i.size)}) × ${i.qty}`).join(', ')}</div>
              <div style="margin-top:0.2rem;"><strong>Payment:</strong> <span style="color:var(--success); font-weight:700;">${escapeHtml(o.paymentStatus)}</span> · <strong>₹${o.total}</strong></div>
            </div>
          </div>
          <div class="admin-order-controls">
            <select data-admin-status="${escapeHtml(o.id)}">
              ${['Placed', 'Packed', 'Out for Delivery', 'Delivered'].map((x) => `<option value="${x}" ${st === x ? 'selected' : ''}>${x}</option>`).join('')}
            </select>
            ${
              isDelivered
                ? `<span style="font-size:0.8rem; color:var(--success); font-weight:700;">✓ Delivery OTP verified</span>`
                : `<span style="font-size:0.78rem; color:var(--brand); font-weight:700;">OTP: <code>${escapeHtml(o.deliveryOtp || '4829')}</code></span>
                   <input type="text" maxlength="4" inputmode="numeric" placeholder="Enter OTP" data-admin-otp-input="${escapeHtml(o.id)}" style="width:110px; padding:0.35rem; border:1.5px solid var(--border); border-radius:8px; text-align:center; font-weight:700;" />
                   <button type="button" class="btn btn-sm btn-primary" data-admin-verify-otp="${escapeHtml(o.id)}">Verify OTP</button>`
            }
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-admin-status]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const o = state.orders.find((x) => x.id === sel.dataset.adminStatus);
      if (!o) return;
      o.deliveryStatus = sel.value;
      o.otpVerified = sel.value === 'Delivered';
      if (o.otpVerified) o.deliveredAt = new Date().toLocaleString('en-IN');
      saveStore(STORAGE_KEYS.ORDERS, state.orders);
      renderAdminDashboard();
    });
  });

  container.querySelectorAll('[data-admin-verify-otp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.adminVerifyOtp;
      const entered = (container.querySelector(`[data-admin-otp-input="${id}"]`).value || '').trim();
      const o = state.orders.find((x) => x.id === id);
      if (!o) return;
      if (entered === (o.deliveryOtp || '4829')) {
        o.otpVerified = true;
        o.deliveryStatus = 'Delivered';
        o.deliveredAt = new Date().toLocaleString('en-IN');
        saveStore(STORAGE_KEYS.ORDERS, state.orders);
        renderAdminDashboard();
        showToast(`Order #${o.id} verified & Delivered!`);
      } else {
        showToast('Invalid 4-digit Delivery OTP.');
      }
    });
  });
}

function renderAdminUsers() {
  const q = (document.getElementById('adminUserSearch').value || '').toLowerCase().trim();
  const container = document.getElementById('adminUsersList');
  const filtered = state.users.filter((u) => !q || [u.name, u.email, u.phone, u.identifier, u.role].join(' ').toLowerCase().includes(q));

  container.innerHTML = filtered
    .map((u) => {
      const uOrders = state.orders.filter((o) => o.userId === u.id || (u.phone && o.phone === u.phone));
      const spend = uOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
      return `
        <div class="admin-user-card">
          <div>
            <div style="display:flex; align-items:center; gap:0.5rem;">
              <strong>${escapeHtml(u.name)}</strong>
              <span class="role-badge ${u.role === 'admin' ? 'admin-badge' : 'customer-badge'}">${u.role === 'admin' ? '🛡️ Admin' : 'Customer'}</span>
            </div>
            <div style="font-size:0.82rem; color:var(--muted); margin-top:0.2rem;">${escapeHtml([u.email, u.phone].filter(Boolean).join(' · ') || u.identifier)}</div>
          </div>
          <div style="text-align:right; display:flex; flex-direction:column; align-items:flex-end; gap:0.35rem;">
            <div style="font-weight:800;">₹${spend.toLocaleString('en-IN')} (${uOrders.length} orders)</div>
            ${
              state.currentUser && u.id !== state.currentUser.id
                ? `<button type="button" class="btn btn-sm ${u.role === 'admin' ? 'btn-danger-outline' : 'btn-outline'}" data-toggle-admin="${escapeHtml(u.id)}">${u.role === 'admin' ? 'Remove Admin' : 'Make Admin'}</button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-toggle-admin]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const u = state.users.find((x) => x.id === btn.dataset.toggleAdmin);
      if (!u) return;
      u.role = u.role === 'admin' ? 'customer' : 'admin';
      saveStore(STORAGE_KEYS.USERS, state.users);
      renderAdminDashboard();
      showToast(`${u.name} is now ${u.role === 'admin' ? 'an Admin' : 'a Customer'}.`);
    });
  });
}

// ============================================================
// Upload / Edit Dress Modal & Photo Input
// ============================================================
function updateDiscountPreview() {
  const price = parseInt(document.getElementById('upPrice').value, 10);
  const mrp = parseInt(document.getElementById('upMrp').value, 10);
  const el = document.getElementById('upDiscountPreview');
  if (price > 0 && mrp > price) {
    const off = Math.round(((mrp - price) / mrp) * 100);
    el.textContent = `✓ Customer saves ₹${mrp - price} (${off}% OFF)`;
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
}

document.getElementById('upPrice').addEventListener('input', updateDiscountPreview);
document.getElementById('upMrp').addEventListener('input', updateDiscountPreview);

function handleModalImageFile(file) {
  if (!file || !ALLOWED_IMAGE_TYPES.includes(file.type)) return showToast('Only JPG, PNG, or WEBP images allowed.');
  if (file.size > MAX_IMAGE_BYTES) return showToast('Max image size is 2 MB.');
  const reader = new FileReader();
  reader.onload = (ev) => {
    compressImageDataUrl(ev.target.result, 800, (opt) => {
      state.uploadedImageDataUrl = opt;
      document.getElementById('uploadPreviewImg').src = opt;
      document.getElementById('uploadPreviewWrap').classList.remove('hidden');
      document.getElementById('uploadPlaceholder').classList.add('hidden');
      extractDominantRgb(opt, (rgb) => {
        state.uploadedDominantRgb = rgb;
        const c = detectClosestColorName(rgb);
        document.getElementById('upColor').value = c;
        const hint = document.getElementById('uploadColorHint');
        hint.textContent = `Auto-detected color: ${c.toUpperCase()}`;
        hint.classList.remove('hidden');
      });
    });
  };
  reader.readAsDataURL(file);
}

const dropzone = document.getElementById('uploadDropzone');
const dressInput = document.getElementById('dressImageInput');
dropzone.addEventListener('click', () => dressInput.click());
document.getElementById('changePhotoBtn').addEventListener('click', (e) => { e.stopPropagation(); dressInput.click(); });
dressInput.addEventListener('change', (e) => { if (e.target.files[0]) handleModalImageFile(e.target.files[0]); });
dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('drag-over'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault(); dropzone.classList.remove('drag-over');
  if (e.dataTransfer.files[0]) handleModalImageFile(e.dataTransfer.files[0]);
});

function openUploadDressModal(editId = null) {
  document.getElementById('uploadForm').reset();
  state.uploadedImageDataUrl = null;
  state.uploadedDominantRgb = null;
  document.getElementById('uploadColorHint').classList.add('hidden');
  document.getElementById('upDiscountPreview').classList.add('hidden');

  if (editId) {
    const p = state.products.find((x) => x.id === editId);
    if (!p) return;
    document.getElementById('editProductId').value = p.id;
    document.getElementById('uploadModalTitle').textContent = 'Edit Dress Photo, Price & Description';
    document.getElementById('uploadSubmitBtn').textContent = 'Save Dress Changes';
    document.getElementById('upTitle').value = p.title;
    document.getElementById('upCategory').value = p.category;
    document.getElementById('upAge').value = p.ageGroup;
    document.getElementById('upColor').value = p.color;
    document.getElementById('upPrice').value = p.price || '';
    document.getElementById('upMrp').value = p.mrp && p.price && p.mrp > p.price ? p.mrp : '';
    document.getElementById('upBadge').value = p.badge || '';
    document.getElementById('upTags').value = (p.tags || []).join(', ');
    document.getElementById('upFabric').value = p.fabric || '';
    document.getElementById('upStock').value = p.stock ?? 20;
    document.getElementById('upDesc').value = p.description || '';
    state.uploadedImageDataUrl = p.image;
    state.uploadedDominantRgb = p.dominantRgb || null;
    document.getElementById('uploadPreviewImg').src = p.image;
    document.getElementById('uploadPreviewWrap').classList.remove('hidden');
    document.getElementById('uploadPlaceholder').classList.add('hidden');
    updateDiscountPreview();
  } else {
    document.getElementById('editProductId').value = '';
    document.getElementById('uploadModalTitle').textContent = 'Upload New Dress';
    document.getElementById('uploadSubmitBtn').textContent = 'Publish Dress to Store';
    document.getElementById('uploadPreviewWrap').classList.add('hidden');
    document.getElementById('uploadPlaceholder').classList.remove('hidden');
  }
  document.getElementById('uploadModal').classList.remove('hidden');
}

document.getElementById('uploadForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const editId = document.getElementById('editProductId').value.trim();
  const title = document.getElementById('upTitle').value.trim();
  const category = document.getElementById('upCategory').value;
  const ageGroup = document.getElementById('upAge').value;
  const color = document.getElementById('upColor').value;
  const price = parseInt(document.getElementById('upPrice').value, 10);
  const rawMrp = document.getElementById('upMrp').value.trim();
  const parsedMrp = rawMrp ? parseInt(rawMrp, 10) : null;
  const mrp = parsedMrp && parsedMrp > price ? parsedMrp : null;
  const badge = document.getElementById('upBadge').value.trim();
  const customTags = document.getElementById('upTags').value.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  const fabric = document.getElementById('upFabric').value.trim() || 'Soft Kids-Friendly Cotton Blend';
  const stock = Math.max(0, parseInt(document.getElementById('upStock').value, 10) || 20);
  const description = document.getElementById('upDesc').value.trim() || 'Original dress uploaded by naina14_craftique Admin.';

  const image =
    state.uploadedImageDataUrl ||
    makeDressSvg({
      bg: '#fdf2f8',
      primary: `rgb(${(COLOR_RGB_MAP[color] || [244, 51, 151]).join(',')})`,
      accent: '#fde047',
      style: category.includes('Gown') ? 'gown' : category.includes('Lehenga') ? 'lehenga' : 'frock',
      pattern: 'dots',
      label: `${ageGroup} Years · New Arrival`
    });

  const tags = Array.from(new Set([color, category.toLowerCase(), ageGroup, ...customTags, ...title.toLowerCase().split(/\s+/)]));

  if (editId) {
    const idx = state.products.findIndex((p) => p.id === editId);
    if (idx !== -1) {
      state.products[idx] = {
        ...state.products[idx],
        title, category, ageGroup, sizes: AGE_SIZES_MAP[ageGroup] || [`${ageGroup} Yrs`],
        color, price, mrp, badge, tags, fabric, stock, description, image, isSample: false,
        dominantRgb: state.uploadedDominantRgb || state.products[idx].dominantRgb || COLOR_RGB_MAP[color]
      };
    }
    showToast('Dress updated!');
  } else {
    state.products.unshift({
      id: 'lb-u-' + Date.now(),
      title, category, ageGroup, sizes: AGE_SIZES_MAP[ageGroup] || [`${ageGroup} Yrs`],
      color, price, mrp, badge, rating: 4.8, reviews: 1, stock, fabric, description, tags, image,
      isSample: false, dominantRgb: state.uploadedDominantRgb || COLOR_RGB_MAP[color]
    });
    showToast('New dress published to customer store!');
  }

  saveStore(STORAGE_KEYS.PRODUCTS, state.products);
  document.getElementById('uploadModal').classList.add('hidden');
  renderAdminDashboard();
});

// Per-card quick photo upload
document.getElementById('adminCardPhotoInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  const id = e.target.dataset.productId;
  if (!file || !id) return;
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) return showToast('Only JPG, PNG, or WEBP images allowed.');
  if (file.size > MAX_IMAGE_BYTES) return showToast('Max image size is 2 MB.');
  const prod = state.products.find((x) => x.id === id);
  if (!prod) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    compressImageDataUrl(ev.target.result, 800, (opt) => {
      extractDominantRgb(opt, (rgb) => {
        prod.image = opt;
        prod.dominantRgb = rgb;
        saveStore(STORAGE_KEYS.PRODUCTS, state.products);
        renderAdminDashboard();
        showToast(`Photo updated for "${prod.title}". Set price & click Save Price.`);
      });
    });
  };
  reader.readAsDataURL(file);
});

// Tabs, Filters, Clear Samples, Export/Import & Modal Close
document.querySelectorAll('.admin-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const t = tab.dataset.adminTab;
    document.querySelectorAll('.admin-tab').forEach((b) => b.classList.toggle('active', b.dataset.adminTab === t));
    document.getElementById('adminProductsPanel').classList.toggle('hidden', t !== 'products');
    document.getElementById('adminOrdersPanel').classList.toggle('hidden', t !== 'orders');
    document.getElementById('adminUsersPanel').classList.toggle('hidden', t !== 'users');
  });
});

document.getElementById('adminProductSearch').addEventListener('input', renderAdminProducts);
document.getElementById('adminOrderSearch').addEventListener('input', renderAdminOrders);
document.getElementById('adminOrderStatusFilter').addEventListener('change', renderAdminOrders);
document.getElementById('adminUserSearch').addEventListener('input', renderAdminUsers);
document.getElementById('adminQuickUploadBtn').addEventListener('click', () => openUploadDressModal());
document.getElementById('adminAddProductBtn').addEventListener('click', () => openUploadDressModal());

document.getElementById('adminClearSamplesBtn').addEventListener('click', () => {
  const count = state.products.filter((p) => p.isSample || String(p.id).startsWith('lb-1')).length;
  if (count === 0) return showToast('No sample dresses left.');
  if (!confirm(`Remove all ${count} sample placeholder dresses?`)) return;
  state.products = state.products.filter((p) => !(p.isSample || String(p.id).startsWith('lb-1')));
  saveStore(STORAGE_KEYS.PRODUCTS, state.products);
  renderAdminDashboard();
  showToast('Sample dresses cleared!');
});

document.getElementById('adminExportBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ store: 'naina14_craftique', exportedAt: new Date().toISOString(), products: state.products, orders: state.orders }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `naina14_craftique-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click(); URL.revokeObjectURL(url);
  showToast('Backup exported!');
});

document.getElementById('adminImportBtn').addEventListener('click', () => document.getElementById('adminImportFile').click());
document.getElementById('adminImportFile').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (Array.isArray(parsed.products)) { state.products = parsed.products; saveStore(STORAGE_KEYS.PRODUCTS, state.products); }
      if (Array.isArray(parsed.orders)) { state.orders = parsed.orders; saveStore(STORAGE_KEYS.ORDERS, state.orders); }
      renderAdminDashboard();
      showToast('Backup imported!');
    } catch {
      showToast('Invalid JSON backup file.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => document.getElementById(btn.dataset.close).classList.add('hidden'));
});
document.getElementById('uploadModal').addEventListener('click', (e) => {
  if (e.target.id === 'uploadModal') e.target.classList.add('hidden');
});

renderGateOrApp();
