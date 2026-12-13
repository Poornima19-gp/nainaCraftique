// ============================================================
// naina14_craftique — Baby & Girls Dresses (0–15 Years) Storefront
// ============================================================

const STORAGE_KEYS = {
  PRODUCTS: 'naina14_products_v5',
  CART: 'naina14_cart_v3',
  WISHLIST: 'naina14_wishlist_v3',
  ORDERS: 'naina14_orders_v3',
  USERS: 'naina14_users_v3',
  SESSION: 'naina14_session_v3'
};

function loadFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveToStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore localStorage quota errors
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

// Security: Safe Google Maps URL validator
function safeMapsUrl(url, fallbackAddress) {
  if (typeof url === 'string' && url.startsWith('https://www.google.com/maps')) {
    return url;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackAddress || 'India')}`;
}

// Security: Salted SHA-256 Password Hashing (Web Crypto API)
function generateSalt() {
  const bytes = new Uint8Array(16);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, salt) {
  const input = `${salt}:${password}`;
  if (window.crypto && window.crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuf = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic hash if non-secure context
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'fnv_' + (h >>> 0).toString(16);
}

async function verifyPassword(password, user) {
  if (!user || !user.passwordHash || !user.passwordSalt) return false;
  const computed = await hashPassword(password, user.passwordSalt);
  return computed === user.passwordHash;
}

function validateStrongPassword(pwd) {
  if (!pwd || pwd.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) return 'Password must include at least one letter and one number.';
  return '';
}

function hasAnyAdmin() {
  return state.users.some((u) => u.role === 'admin');
}

// Login brute-force protection (5 failed tries -> 60s lockout)
const authSecurity = {
  failedAttempts: 0,
  lockUntil: 0
};

function checkAuthLockout() {
  const now = Date.now();
  if (now < authSecurity.lockUntil) {
    const secs = Math.ceil((authSecurity.lockUntil - now) / 1000);
    return `Too many failed attempts. Please wait ${secs}s before trying again.`;
  }
  return '';
}

function recordAuthFailure() {
  authSecurity.failedAttempts += 1;
  if (authSecurity.failedAttempts >= 5) {
    authSecurity.lockUntil = Date.now() + 60000;
    authSecurity.failedAttempts = 0;
  }
}

function resetAuthFailures() {
  authSecurity.failedAttempts = 0;
  authSecurity.lockUntil = 0;
}

function initUsers() {
  const stored = loadFromStorage(STORAGE_KEYS.USERS, null);
  return Array.isArray(stored) ? stored : [];
}

function initOrders() {
  const stored = loadFromStorage(STORAGE_KEYS.ORDERS, null);
  return Array.isArray(stored) ? stored : [];
}

const state = {
  products: loadFromStorage(STORAGE_KEYS.PRODUCTS, INITIAL_PRODUCTS),
  cart: loadFromStorage(STORAGE_KEYS.CART, []),
  wishlist: loadFromStorage(STORAGE_KEYS.WISHLIST, []),
  orders: initOrders(),
  users: initUsers(),
  currentUser: loadFromStorage(STORAGE_KEYS.SESSION, null),
  filters: {
    search: '',
    category: 'all',
    ages: [],
    price: 'all',
    color: 'all',
    rating: 0,
    sort: 'relevance'
  },
  visualSearch: null, // { colorName, rgb, thumb, label }
  uploadedImageDataUrl: null,
  uploadedDominantRgb: null,
  checkoutLocation: {
    lat: 12.9716,
    lng: 77.5946,
    mapsUrl: 'https://www.google.com/maps?q=12.9716,77.5946'
  },
  pendingOtp: null, // { purpose: 'signup'|'login'|'forgot', code, identifier, payload, userId }
  otpTimerInterval: null,
  forgotVerifiedUserId: null,
  pendingEditProductId: null,
  activeAdminTab: 'orders'
};

// Re-sync currentUser reference with state.users on boot
if (state.currentUser) {
  const fresh = state.users.find((u) => u.id === state.currentUser.id);
  state.currentUser = fresh || null;
  saveToStorage(STORAGE_KEYS.SESSION, state.currentUser);
}

// ============================================================
// DOM References & Shared Helpers
// ============================================================
const productGrid = document.getElementById('productGrid');
const resultCount = document.getElementById('resultCount');
const emptyState = document.getElementById('emptyState');
const searchInput = document.getElementById('searchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');
const searchSuggestions = document.getElementById('searchSuggestions');
const cartCountEl = document.getElementById('cartCount');
const wishlistCountEl = document.getElementById('wishlistCount');

let toastTimer;
function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 3000);
}

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function isAdminUser() {
  return Boolean(state.currentUser && state.currentUser.role === 'admin');
}

// ============================================================
// Smart Search Engine (Price, Age 0-15, Category, Color, Fabric)
// ============================================================
function ageNumberToGroup(ageNum) {
  if (ageNum >= 0 && ageNum <= 2) return '0-2';
  if (ageNum > 2 && ageNum <= 5) return '2-5';
  if (ageNum > 5 && ageNum <= 10) return '5-10';
  if (ageNum > 10 && ageNum <= 15) return '10-15';
  return null;
}

function matchesSmartSearch(product, query) {
  if (!query.trim()) return true;
  let q = query.toLowerCase().trim();

  // Price range: "500 to 1000" or "between 400 and 900"
  const rangeMatch = q.match(/(?:between\s*)?₹?\s*(\d+)\s*(?:to|and|-)\s*₹?\s*(\d+)/);
  if (rangeMatch && parseInt(rangeMatch[2], 10) >= 100) {
    const minP = parseInt(rangeMatch[1], 10);
    const maxP = parseInt(rangeMatch[2], 10);
    if (product.price < minP || product.price > maxP) return false;
    q = q.replace(rangeMatch[0], '').trim();
  }

  // Max price: "under 600" / "below 1000" / "less than 500"
  const underMatch = q.match(/(?:under|below|less than|upto|up to)\s*₹?\s*(\d+)/);
  if (underMatch) {
    const maxP = parseInt(underMatch[1], 10);
    if (product.price > maxP) return false;
    q = q.replace(underMatch[0], '').trim();
  }

  // Min price: "above 700" / "over 500"
  const aboveMatch = q.match(/(?:above|over|more than)\s*₹?\s*(\d+)/);
  if (aboveMatch) {
    const minP = parseInt(aboveMatch[1], 10);
    if (product.price < minP) return false;
    q = q.replace(aboveMatch[0], '').trim();
  }

  // Months query: "6 months", "9 month", "12m"
  const monthMatch = q.match(/\b(\d{1,2})\s*(?:months?|mos?|m)\b/);
  if (monthMatch) {
    if (product.ageGroup !== '0-2') return false;
    q = q.replace(monthMatch[0], '').trim();
  }

  // Single age query: "12 years", "3 yr", "8 year old", "15 yrs"
  const singleAgeMatch = q.match(/\b(\d{1,2})\s*(?:years?|yrs?|yr)\b/);
  if (singleAgeMatch) {
    const yr = parseInt(singleAgeMatch[1], 10);
    const targetGroup = ageNumberToGroup(yr);
    if (targetGroup && product.ageGroup !== targetGroup) return false;
    q = q.replace(singleAgeMatch[0], '').trim();
  }

  // Clean helper filler words
  q = q.replace(/\b(old|for|girl|girls|dress|dresses|kids|kid)\b/g, '').trim();
  if (!q) return true;

  const haystack = [
    product.title,
    product.category,
    product.ageGroup,
    `${product.ageGroup} years`,
    `${product.ageGroup} yrs`,
    product.color,
    product.fabric || '',
    product.description || '',
    ...(product.sizes || []),
    ...(product.tags || [])
  ]
    .join(' ')
    .toLowerCase();

  const words = q.split(/\s+/).filter(Boolean);
  return words.every((w) => haystack.includes(w));
}

// ============================================================
// Visual Image Search (Dominant Color Extraction & Matching)
// ============================================================
function colorDistance(rgb1, rgb2) {
  return Math.sqrt(
    Math.pow(rgb1[0] - rgb2[0], 2) +
    Math.pow(rgb1[1] - rgb2[1], 2) +
    Math.pow(rgb1[2] - rgb2[2], 2)
  );
}

function detectClosestColorName(rgb) {
  let bestName = 'pink';
  let bestDist = Infinity;
  Object.entries(COLOR_RGB_MAP).forEach(([name, target]) => {
    const d = colorDistance(rgb, target);
    if (d < bestDist) {
      bestDist = d;
      bestName = name;
    }
  });
  return bestName;
}

function extractDominantRgbFromDataUrl(dataUrl, callback) {
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 48, 48);
    const data = ctx.getImageData(0, 0, 48, 48).data;

    let r = 0, g = 0, b = 0, weightSum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const pr = data[i];
      const pg = data[i + 1];
      const pb = data[i + 2];
      const pa = data[i + 3];
      if (pa < 128) continue;
      // Skip near-white and near-black background pixels unless image is mostly white
      const maxC = Math.max(pr, pg, pb);
      const minC = Math.min(pr, pg, pb);
      const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
      if (pr > 238 && pg > 238 && pb > 238) continue;
      // Give higher weight to colorful center garment pixels
      const weight = 1 + sat * 3;
      r += pr * weight;
      g += pg * weight;
      b += pb * weight;
      weightSum += weight;
    }
    const avgRgb =
      weightSum > 0
        ? [Math.round(r / weightSum), Math.round(g / weightSum), Math.round(b / weightSum)]
        : [241, 245, 249];
    callback(avgRgb);
  };
  img.onerror = () => callback([244, 51, 151]);
  img.src = dataUrl;
}

function getVisualMatchScore(product, targetRgb) {
  const prodRgb = product.dominantRgb || COLOR_RGB_MAP[product.color] || [200, 200, 200];
  const dist = colorDistance(prodRgb, targetRgb);
  const maxDist = 441.67;
  return Math.max(42, Math.min(99, Math.round((1 - dist / maxDist) * 100)));
}

function getDiscountPercent(p) {
  if (!p.price || !p.mrp || p.mrp <= p.price) return 0;
  return Math.round(((p.mrp - p.price) / p.mrp) * 100);
}

// ============================================================
// Product Catalog Filtering & Rendering
// ============================================================
function getFilteredProducts() {
  const { search, category, ages, price, color, rating, sort } = state.filters;

  let list = state.products.filter((p) => {
    if (!matchesSmartSearch(p, search)) return false;
    if (category !== 'all' && p.category !== category) return false;
    if (ages.length > 0 && !ages.includes(p.ageGroup)) return false;
    if (color !== 'all' && p.color !== color) return false;
    if (p.rating < rating) return false;

    if (price !== 'all') {
      if (!p.price) return false;
      const [min, max] = price.split('-').map(Number);
      if (p.price < min || p.price > max) return false;
    }
    return true;
  });

  if (state.visualSearch) {
    list = list
      .map((p) => ({
        ...p,
        _matchScore: getVisualMatchScore(p, state.visualSearch.rgb)
      }))
      .sort((a, b) => b._matchScore - a._matchScore);
  } else {
    if (sort === 'price-asc') list.sort((a, b) => (a.price || 999999) - (b.price || 999999));
    else if (sort === 'price-desc') list.sort((a, b) => (b.price || 0) - (a.price || 0));
    else if (sort === 'rating') list.sort((a, b) => b.rating - a.rating);
    else if (sort === 'discount') {
      list.sort((a, b) => getDiscountPercent(b) - getDiscountPercent(a));
    }
  }

  return list;
}

function renderProducts() {
  const list = getFilteredProducts();
  const isAdmin = isAdminUser();
  resultCount.textContent = `Showing ${list.length} dress${list.length === 1 ? '' : 'es'}`;

  if (list.length === 0) {
    productGrid.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  productGrid.innerHTML = list
    .map((p) => {
      const isPending = Boolean(p.isSample || !p.price);
      const off = getDiscountPercent(p);
      const hasMrp = Boolean(!isPending && p.mrp && p.mrp > p.price);
      const isWished = state.wishlist.includes(p.id);
      return `
        <article class="product-card" data-id="${escapeHtml(p.id)}">
          <div class="card-img-wrap">
            <img src="${p.image}" alt="${escapeHtml(p.title)}" loading="lazy" />
            ${
              p._matchScore
                ? `<span class="card-match-tag">${p._matchScore}% Visual Match</span>`
                : p.badge
                ? `<span class="card-custom-badge">${escapeHtml(p.badge)}</span>`
                : isPending
                ? `<span class="card-custom-badge">Sample Preview</span>`
                : ''
            }
            <span class="card-age-tag">${escapeHtml(p.ageGroup)} Yrs</span>
            <button class="wish-btn ${isWished ? 'active' : ''}" data-wish="${escapeHtml(p.id)}" title="Wishlist">
              ${isWished ? '♥' : '♡'}
            </button>
          </div>
          <div class="card-body">
            <h3 class="card-title">${escapeHtml(p.title)}</h3>
            ${
              isPending
                ? `<div class="price-pending-tag">✨ Photo &amp; Price Pending</div>
                   <div class="admin-card-actions">
                     <button type="button" class="admin-card-edit-btn" data-card-admin-edit="${escapeHtml(p.id)}">＋ Add Details (Admin)</button>
                     ${isAdmin ? `<button type="button" class="admin-card-remove-btn" data-card-admin-remove="${escapeHtml(p.id)}" title="Remove dress">🗑️</button>` : ''}
                   </div>`
                : `<div class="price-line">
                     <span class="price-now">₹${p.price}</span>
                     ${hasMrp ? `<span class="price-mrp">₹${p.mrp}</span><span class="price-off">${off}% off</span>` : ''}
                   </div>
                   <div class="card-meta">
                     <span class="rating-pill">${p.rating} ★</span>
                     <span class="free-delivery-pill">Free Delivery</span>
                   </div>
                   ${
                     isAdmin
                       ? `<div class="admin-card-actions">
                            <button type="button" class="admin-card-edit-btn" data-card-admin-edit="${escapeHtml(p.id)}">✏️ Edit Photo &amp; Price</button>
                            <button type="button" class="admin-card-remove-btn" data-card-admin-remove="${escapeHtml(p.id)}" title="Remove dress">🗑️</button>
                          </div>`
                       : ''
                   }`
            }
          </div>
        </article>
      `;
    })
    .join('');
}

function updateHeaderAuthUI() {
  const authBtn = document.getElementById('openAuthBtn');
  const authLabel = document.getElementById('authBtnLabel');
  const adminBtn = document.getElementById('openAdminBtn');
  const uploadBtn = document.getElementById('openUploadBtn');
  const adminBar = document.getElementById('adminQuickBar');
  const isAdmin = isAdminUser();

  if (state.currentUser) {
    const firstName = (state.currentUser.name || 'Account').split(' ')[0];
    authLabel.textContent = isAdmin ? `${firstName} (Admin)` : firstName;
    authBtn.classList.add('logged-in');
  } else {
    authLabel.textContent = 'Login';
    authBtn.classList.remove('logged-in');
  }

  // Keep Admin button easy to find; show Upload & Admin Quick Bar only to authenticated Admins
  adminBtn.classList.toggle('active-admin', isAdmin);
  uploadBtn.classList.toggle('hidden', !isAdmin);
  adminBar.classList.toggle('hidden', !isAdmin);
}

function updateBadges() {
  const totalQty = state.cart.reduce((sum, item) => sum + item.qty, 0);
  cartCountEl.textContent = totalQty;
  document.getElementById('drawerCartCount').textContent = totalQty;

  wishlistCountEl.textContent = state.wishlist.length;
  wishlistCountEl.classList.toggle('hidden', state.wishlist.length === 0);
}

// ============================================================
// Product Detail Modal
// ============================================================
function openProductDetail(productId) {
  const p = state.products.find((x) => x.id === productId);
  if (!p) return;

  const isPending = Boolean(p.isSample || !p.price);
  const off = getDiscountPercent(p);
  const hasMrp = Boolean(!isPending && p.mrp && p.mrp > p.price);
  const sizes = p.sizes && p.sizes.length ? p.sizes : AGE_SIZES_MAP[p.ageGroup] || [`${p.ageGroup} Yrs`];
  let selectedSize = sizes[0];

  const container = document.getElementById('productDetailContent');
  container.innerHTML = `
    <div>
      <img class="detail-img" src="${p.image}" alt="${escapeHtml(p.title)}" />
    </div>
    <div>
      <span class="free-delivery-pill">${escapeHtml(p.category)} · ${escapeHtml(p.ageGroup)} Years</span>
      ${p.badge ? `<span class="role-badge admin-badge" style="margin-left:0.35rem;">${escapeHtml(p.badge)}</span>` : ''}
      <h2 style="margin:0.5rem 0 0.4rem;">${escapeHtml(p.title)}</h2>
      ${
        isPending
          ? `<div class="price-pending-tag" style="margin:0.5rem 0 0.85rem;">✨ Original Photo &amp; Price Coming Soon (Admin Upload Pending)</div>`
          : `<div class="price-line" style="margin-bottom:0.75rem;">
               <span class="price-now" style="font-size:1.5rem;">₹${p.price}</span>
               ${hasMrp ? `<span class="price-mrp">₹${p.mrp}</span><span class="price-off">${off}% off</span>` : ''}
             </div>
             <div style="display:flex; gap:0.6rem; align-items:center; margin-bottom:1rem; flex-wrap:wrap;">
               <span class="rating-pill">${p.rating} ★</span>
               <span style="font-size:0.84rem; color:var(--muted);">${p.reviews} Ratings · ${p.stock || 15} in stock · Free Delivery</span>
             </div>`
      }
      <p style="font-size:0.9rem; color:#374151; margin-bottom:0.75rem;">${escapeHtml(p.description)}</p>
      <p style="font-size:0.84rem; color:var(--muted); margin-bottom:1rem;"><strong>Fabric:</strong> ${escapeHtml(p.fabric || 'Soft Kids-Friendly Cotton Blend')}</p>

      <div>
        <strong style="font-size:0.88rem;">Select Size / Age:</strong>
        <div class="size-pills" id="detailSizePills">
          ${sizes.map((s, idx) => `<button type="button" class="size-pill ${idx === 0 ? 'active' : ''}" data-size="${escapeHtml(s)}">${escapeHtml(s)}</button>`).join('')}
        </div>
      </div>

      <div style="background:#f9fafb; padding:0.75rem; border-radius:10px; font-size:0.82rem; color:#374151;">
        ✓ Cash on Delivery &nbsp;|&nbsp; ✓ PhonePe UPI &nbsp;|&nbsp; ✓ OTP-Verified Doorstep Delivery &nbsp;|&nbsp; ✓ 7-Day Easy Return
      </div>

      <div class="detail-actions">
        ${
          isPending
            ? `<button class="btn btn-primary" id="detailAdminFillBtn" style="flex:1;">🛡️ Admin: Add Original Photo &amp; Price</button>`
            : `<button class="btn btn-outline" id="detailAddCartBtn" style="flex:1;">🛒 Add to Cart</button>
               <button class="btn btn-primary" id="detailBuyNowBtn" style="flex:1;">⚡ Buy Now</button>`
        }
      </div>
    </div>
  `;

  container.querySelectorAll('.size-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.size-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedSize = btn.dataset.size;
    });
  });

  if (isPending) {
    document.getElementById('detailAdminFillBtn').addEventListener('click', () => {
      closeModal('productModal');
      openUploadDressModal(p.id);
    });
  } else {
    document.getElementById('detailAddCartBtn').addEventListener('click', () => {
      addToCart(p.id, selectedSize);
      closeModal('productModal');
    });

    document.getElementById('detailBuyNowBtn').addEventListener('click', () => {
      addToCart(p.id, selectedSize, false);
      closeModal('productModal');
      openCheckoutModal();
    });
  }

  openModal('productModal');
}

// ============================================================
// Shopping Cart
// ============================================================
function addToCart(productId, size, notify = true) {
  const existing = state.cart.find((c) => c.productId === productId && c.size === size);
  if (existing) existing.qty += 1;
  else state.cart.push({ productId, size, qty: 1 });

  saveToStorage(STORAGE_KEYS.CART, state.cart);
  updateBadges();
  renderCart();
  if (notify) showToast('Added to cart!');
}

function updateCartQty(productId, size, delta) {
  const idx = state.cart.findIndex((c) => c.productId === productId && c.size === size);
  if (idx === -1) return;
  state.cart[idx].qty += delta;
  if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);

  saveToStorage(STORAGE_KEYS.CART, state.cart);
  updateBadges();
  renderCart();
}

function removeFromCart(productId, size) {
  state.cart = state.cart.filter((c) => !(c.productId === productId && c.size === size));
  saveToStorage(STORAGE_KEYS.CART, state.cart);
  updateBadges();
  renderCart();
  showToast('Item removed from cart');
}

function getCartTotals() {
  let mrp = 0;
  let total = 0;
  state.cart.forEach((item) => {
    const p = state.products.find((x) => x.id === item.productId);
    if (p) {
      const effectiveMrp = p.mrp && p.mrp > p.price ? p.mrp : p.price;
      mrp += effectiveMrp * item.qty;
      total += p.price * item.qty;
    }
  });
  return { mrp, total, discount: Math.max(0, mrp - total) };
}

function renderCart() {
  const container = document.getElementById('cartItemsContainer');
  const footer = document.getElementById('cartFooter');

  if (state.cart.length === 0) {
    container.innerHTML = `<div style="text-align:center; padding:3rem 1rem; color:var(--muted);">
      <div style="font-size:2.5rem; margin-bottom:0.5rem;">🛒</div>
      <p>Your cart is empty.</p>
    </div>`;
    footer.classList.add('hidden');
    return;
  }

  footer.classList.remove('hidden');
  container.innerHTML = state.cart
    .map((item) => {
      const p = state.products.find((x) => x.id === item.productId);
      if (!p) return '';
      return `
        <div class="cart-item">
          <img src="${p.image}" alt="${escapeHtml(p.title)}" />
          <div class="cart-item-info">
            <div class="cart-item-title">${escapeHtml(p.title)}</div>
            <div class="cart-item-meta">Size: ${escapeHtml(item.size)} · ₹${p.price}</div>
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <div>
                <div class="qty-controls">
                  <button data-qty-minus="${escapeHtml(p.id)}" data-size="${escapeHtml(item.size)}">−</button>
                  <span>${item.qty}</span>
                  <button data-qty-plus="${escapeHtml(p.id)}" data-size="${escapeHtml(item.size)}">+</button>
                </div>
                <button class="cart-remove-btn" data-remove-cart="${escapeHtml(p.id)}" data-size="${escapeHtml(item.size)}">Remove</button>
              </div>
              <strong>₹${p.price * item.qty}</strong>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-qty-minus]').forEach((btn) => {
    btn.addEventListener('click', () => updateCartQty(btn.dataset.qtyMinus, btn.dataset.size, -1));
  });
  container.querySelectorAll('[data-qty-plus]').forEach((btn) => {
    btn.addEventListener('click', () => updateCartQty(btn.dataset.qtyPlus, btn.dataset.size, 1));
  });
  container.querySelectorAll('[data-remove-cart]').forEach((btn) => {
    btn.addEventListener('click', () => removeFromCart(btn.dataset.removeCart, btn.dataset.size));
  });

  const { mrp, total, discount } = getCartTotals();
  document.getElementById('cartMrp').textContent = `₹${mrp}`;
  document.getElementById('cartDiscount').textContent = `-₹${discount}`;
  document.getElementById('cartTotal').textContent = `₹${total}`;
}

// ============================================================
// Google Maps & Auto-Detect GPS Location for Delivery Address
// ============================================================
function updateMapPreview(lat, lng, labelText) {
  const cleanLat = Number(lat).toFixed(5);
  const cleanLng = Number(lng).toFixed(5);
  const mapsUrl = `https://www.google.com/maps?q=${cleanLat},${cleanLng}`;
  state.checkoutLocation = { lat: Number(cleanLat), lng: Number(cleanLng), mapsUrl };

  document.getElementById('checkoutMapFrame').src = `https://maps.google.com/maps?q=${cleanLat},${cleanLng}&z=15&output=embed`;
  document.getElementById('coordsDisplay').textContent = labelText
    ? `📍 ${labelText} (${cleanLat}, ${cleanLng})`
    : `📍 Pin: ${cleanLat}, ${cleanLng}`;
  document.getElementById('openGoogleMapsLink').href = mapsUrl;
}

function updateMapByAddressQuery(query) {
  if (!query || query.trim().length < 3) return;
  const encoded = encodeURIComponent(query.trim());
  document.getElementById('checkoutMapFrame').src = `https://maps.google.com/maps?q=${encoded}&z=14&output=embed`;
  document.getElementById('openGoogleMapsLink').href = `https://www.google.com/maps/search/?api=1&query=${encoded}`;
  state.checkoutLocation.mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encoded}`;
}

function setLocationStatus(text, type = '') {
  const el = document.getElementById('locationStatus');
  el.textContent = text;
  el.className = `location-status ${type}`;
}

async function reverseGeocodeAndFill(lat, lng) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1`
    );
    if (!res.ok) throw new Error('Reverse geocode failed');
    const data = await res.json();
    const a = data.address || {};

    const streetParts = [a.house_number, a.building, a.road, a.neighbourhood, a.suburb].filter(Boolean);
    const city = a.city || a.town || a.village || a.county || a.state_district || '';
    const stateName = a.state || '';
    const pincode = (a.postcode || '').replace(/\D/g, '').slice(0, 6);

    if (streetParts.length > 0) document.getElementById('coAddress').value = streetParts.join(', ');
    else if (data.display_name) document.getElementById('coAddress').value = data.display_name.split(',').slice(0, 3).join(', ');
    if (city) document.getElementById('coCity').value = city;
    if (stateName) document.getElementById('coState').value = stateName;
    if (pincode.length === 6) document.getElementById('coPincode').value = pincode;

    setLocationStatus(`✓ Location detected: ${city || 'Address auto-filled'}`, 'ok');
    showToast('GPS location detected & delivery address auto-filled!');
  } catch {
    setLocationStatus('✓ GPS pinned on Google Maps. Please verify street & pincode below.', 'ok');
    showToast('GPS coordinates pinned on Google Maps!');
  }
}

document.getElementById('detectLocationBtn').addEventListener('click', () => {
  if (!navigator.geolocation) {
    setLocationStatus('Geolocation is not supported by your browser. Search an address below.', 'err');
    return;
  }
  const btn = document.getElementById('detectLocationBtn');
  btn.disabled = true;
  btn.textContent = '📡 Detecting GPS...';
  setLocationStatus('Requesting location permission from your device...');

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const { latitude, longitude } = pos.coords;
      updateMapPreview(latitude, longitude, 'My Live GPS');
      await reverseGeocodeAndFill(latitude, longitude);
      btn.disabled = false;
      btn.textContent = '📍 Auto-Detect My Location (GPS)';
    },
    (err) => {
      btn.disabled = false;
      btn.textContent = '📍 Auto-Detect My Location (GPS)';
      const reason =
        err.code === 1
          ? 'Location permission denied. Allow location in browser or use "Find on Map" below.'
          : 'Unable to fetch GPS signal. Use "Find on Map" or Quick City Pin below.';
      setLocationStatus(reason, 'err');
      showToast('Could not auto-detect GPS — use Find on Map instead.');
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
  );
});

async function searchMapLocation() {
  const q = document.getElementById('mapSearchInput').value.trim();
  if (!q) {
    showToast('Enter an area, landmark, or pincode to search');
    return;
  }
  setLocationStatus(`Searching "${q}" on map...`);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=in&limit=1&q=${encodeURIComponent(q)}`
    );
    const results = await res.json();
    if (results && results.length > 0) {
      const best = results[0];
      const lat = parseFloat(best.lat);
      const lng = parseFloat(best.lon);
      const a = best.address || {};
      const city = a.city || a.town || a.village || a.state_district || '';
      const stateName = a.state || '';
      const pin = (a.postcode || '').replace(/\D/g, '').slice(0, 6);

      updateMapPreview(lat, lng, city || q);
      if (!document.getElementById('coAddress').value.trim()) {
        document.getElementById('coAddress').value = best.display_name.split(',').slice(0, 3).join(', ');
      }
      if (city) document.getElementById('coCity').value = city;
      if (stateName) document.getElementById('coState').value = stateName;
      if (pin.length === 6) document.getElementById('coPincode').value = pin;

      setLocationStatus(`✓ Pinned "${q}" on Google Maps`, 'ok');
    } else {
      updateMapByAddressQuery(q);
      setLocationStatus(`Showing "${q}" on Google Maps`, 'ok');
    }
  } catch {
    updateMapByAddressQuery(q);
    setLocationStatus(`Showing "${q}" on Google Maps`, 'ok');
  }
}

document.getElementById('mapSearchBtn').addEventListener('click', searchMapLocation);
document.getElementById('mapSearchInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    searchMapLocation();
  }
});

document.querySelectorAll('.city-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const lat = parseFloat(chip.dataset.lat);
    const lng = parseFloat(chip.dataset.lng);
    updateMapPreview(lat, lng, chip.dataset.city);
    document.getElementById('coCity').value = chip.dataset.city;
    document.getElementById('coState').value = chip.dataset.state;
    document.getElementById('coPincode').value = chip.dataset.pin;
    setLocationStatus(`✓ Pinned ${chip.dataset.city} on Google Maps`, 'ok');
  });
});

['coAddress', 'coCity', 'coPincode'].forEach((id) => {
  document.getElementById(id).addEventListener('blur', () => {
    const addr = [
      document.getElementById('coAddress').value.trim(),
      document.getElementById('coCity').value.trim(),
      document.getElementById('coPincode').value.trim()
    ]
      .filter(Boolean)
      .join(', ');
    if (addr.length >= 6) updateMapByAddressQuery(addr);
  });
});

// ============================================================
// Checkout (PhonePe UPI & Cash on Delivery + Delivery OTP)
// ============================================================
function openCheckoutModal() {
  if (state.cart.length === 0) {
    showToast('Add a dress to cart first!');
    return;
  }

  document.getElementById('checkoutFormView').classList.remove('hidden');
  document.getElementById('orderSuccessView').classList.add('hidden');

  const itemsList = document.getElementById('checkoutItemsList');
  itemsList.innerHTML = state.cart
    .map((item) => {
      const p = state.products.find((x) => x.id === item.productId);
      if (!p) return '';
      return `<div class="co-mini-item">
        <span>${escapeHtml(p.title)} (${escapeHtml(item.size)}) × ${item.qty}</span>
        <strong>₹${p.price * item.qty}</strong>
      </div>`;
    })
    .join('');

  const { total } = getCartTotals();
  document.getElementById('coItemsTotal').textContent = `₹${total}`;
  document.getElementById('coPayable').textContent = `₹${total}`;
  document.getElementById('phonePeAmountText').textContent = `₹${total}`;

  // Pre-fill checkout fields & saved map pin if logged in
  if (state.currentUser) {
    const sa = state.currentUser.savedAddress;
    document.getElementById('coName').value = (sa && sa.name) || state.currentUser.name || '';
    document.getElementById('coPhone').value =
      (sa && sa.phone) ||
      state.currentUser.phone ||
      (/^\d{10}$/.test(state.currentUser.identifier) ? state.currentUser.identifier : '');
    if (sa) {
      document.getElementById('coAddress').value = sa.address || '';
      document.getElementById('coLandmark').value = sa.landmark || '';
      document.getElementById('coCity').value = sa.city || '';
      document.getElementById('coState').value = sa.state || '';
      document.getElementById('coPincode').value = sa.pincode || '';
      if (sa.lat && sa.lng) {
        updateMapPreview(sa.lat, sa.lng, sa.city || 'Saved Pin');
        setLocationStatus(`✓ Loaded saved address pin (${sa.city || 'Saved'})`, 'ok');
      }
    }
  }

  closeModal('cartDrawer');
  openModal('checkoutModal');
}

document.querySelectorAll('input[name="paymentMethod"]').forEach((radio) => {
  radio.addEventListener('change', (e) => {
    const isPhonePe = e.target.value === 'PhonePe';
    document.getElementById('payPhonePeCard').classList.toggle('active', isPhonePe);
    document.getElementById('payCodCard').classList.toggle('active', !isPhonePe);
    document.getElementById('phonePeDetails').classList.toggle('hidden', !isPhonePe);
    document.getElementById('placeOrderBtn').textContent = isPhonePe
      ? 'Pay with PhonePe & Place Order'
      : 'Confirm Cash on Delivery Order';
  });
});

document.getElementById('checkoutForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const paymentMethod = document.querySelector('input[name="paymentMethod"]:checked').value;
  const upiId = document.getElementById('upiIdInput').value.trim();

  if (paymentMethod === 'PhonePe' && upiId && !/^[\w.-]+@[\w.-]+$/.test(upiId)) {
    showToast('Please enter a valid UPI ID (e.g. priya@ybl)');
    return;
  }

  const name = document.getElementById('coName').value.trim();
  const phone = document.getElementById('coPhone').value.trim();
  const street = document.getElementById('coAddress').value.trim();
  const landmark = document.getElementById('coLandmark').value.trim();
  const city = document.getElementById('coCity').value.trim();
  const stateName = document.getElementById('coState').value.trim();
  const pincode = document.getElementById('coPincode').value.trim();

  const fullAddress = [street, landmark ? `Near ${landmark}` : '', `${city}, ${stateName} - ${pincode}`]
    .filter(Boolean)
    .join(', ');

  // Save address & map pin to user profile if checked
  if (state.currentUser && document.getElementById('saveAddressCheckbox').checked) {
    const uIdx = state.users.findIndex((u) => u.id === state.currentUser.id);
    const savedAddr = {
      name,
      phone,
      address: street,
      landmark,
      city,
      state: stateName,
      pincode,
      lat: state.checkoutLocation.lat,
      lng: state.checkoutLocation.lng
    };
    if (uIdx !== -1) {
      state.users[uIdx].savedAddress = savedAddr;
      if (!state.users[uIdx].phone) state.users[uIdx].phone = phone;
      state.currentUser = state.users[uIdx];
      saveToStorage(STORAGE_KEYS.USERS, state.users);
      saveToStorage(STORAGE_KEYS.SESSION, state.currentUser);
    }
  }

  const { total } = getCartTotals();
  const orderId = 'LB' + Math.floor(100000 + Math.random() * 900000);
  const deliveryDate = new Date(Date.now() + 4 * 86400000).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  const deliveryOtp = String(Math.floor(1000 + Math.random() * 9000));
  const paymentRef =
    paymentMethod === 'PhonePe'
      ? `PP${Date.now().toString().slice(-9)}`
      : `COD-${orderId.slice(2)}`;

  const order = {
    id: orderId,
    date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    deliveryDate,
    customer: name,
    phone,
    email: state.currentUser ? state.currentUser.email || state.currentUser.identifier : '',
    address: fullAddress,
    location: {
      lat: state.checkoutLocation.lat,
      lng: state.checkoutLocation.lng,
      mapsUrl: state.checkoutLocation.mapsUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`
    },
    paymentMethod,
    paymentStatus:
      paymentMethod === 'PhonePe'
        ? `Paid via PhonePe UPI${upiId ? ` (${upiId})` : ''}`
        : 'Pay on Delivery (COD)',
    paymentRef,
    deliveryOtp,
    deliveryStatus: 'Out for Delivery',
    otpVerified: false,
    deliveredAt: null,
    userId: state.currentUser ? state.currentUser.id : null,
    total,
    items: state.cart.map((c) => {
      const p = state.products.find((x) => x.id === c.productId);
      return { title: p ? p.title : 'Dress', size: c.size, qty: c.qty, price: p ? p.price : 0 };
    })
  };

  state.orders.unshift(order);
  saveToStorage(STORAGE_KEYS.ORDERS, state.orders);

  state.cart = [];
  saveToStorage(STORAGE_KEYS.CART, state.cart);
  updateBadges();
  renderCart();

  document.getElementById('checkoutFormView').classList.add('hidden');
  document.getElementById('orderSuccessView').classList.remove('hidden');
  document.getElementById('orderSuccessMsg').textContent =
    paymentMethod === 'PhonePe'
      ? `PhonePe payment of ₹${total} verified (Ref: ${paymentRef})! Your dresses are being packed.`
      : `Your Cash on Delivery order of ₹${total} is confirmed!`;

  document.getElementById('orderReceipt').innerHTML = `
    <div><strong>Order ID:</strong> ${order.id}</div>
    <div><strong>Payment:</strong> ${escapeHtml(order.paymentStatus)}</div>
    <div><strong>Deliver To:</strong> ${escapeHtml(order.customer)} (${escapeHtml(order.phone)})</div>
    <div><strong>Address:</strong> ${escapeHtml(order.address)}</div>
    <div>
      <a class="map-inline-link" href="${order.location.mapsUrl}" target="_blank" rel="noopener noreferrer">
        📍 View Delivery Pin on Google Maps ↗
      </a>
    </div>
    <div style="margin-top:0.35rem;"><strong>Estimated Delivery:</strong> ${order.deliveryDate}</div>
    <div class="delivery-otp-box">
      <div>
        <strong style="font-size:0.84rem; color:var(--brand);">🔐 Delivery Verification OTP</strong>
        <div style="font-size:0.76rem; color:var(--muted);">Share this 4-digit OTP with the delivery partner ONLY when you receive your parcel.</div>
      </div>
      <span class="delivery-otp-digits">${order.deliveryOtp}</span>
    </div>
  `;
});

document.getElementById('viewOrdersAfterSuccessBtn').addEventListener('click', () => {
  closeModal('checkoutModal');
  renderOrdersModal();
});

// ============================================================
// Upload / Edit Dress Modal (Admin-Managed with Auto-Color)
// ============================================================
const uploadDropzone = document.getElementById('uploadDropzone');
const dressImageInput = document.getElementById('dressImageInput');

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

function compressImageDataUrl(rawDataUrl, maxDim, callback) {
  const img = new Image();
  img.onload = () => {
    let w = img.width;
    let h = img.height;
    if (w > maxDim || h > maxDim) {
      if (w >= h) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    callback(canvas.toDataURL('image/jpeg', 0.82));
  };
  img.onerror = () => callback(rawDataUrl);
  img.src = rawDataUrl;
}

function updateUploadDiscountPreview() {
  const price = parseInt(document.getElementById('upPrice').value, 10);
  const mrp = parseInt(document.getElementById('upMrp').value, 10);
  const el = document.getElementById('upDiscountPreview');
  if (price > 0 && mrp > 0) {
    if (price > mrp) {
      el.textContent = '⚠️ Selling price is higher than MRP — MRP will automatically match Selling Price.';
    } else {
      const off = Math.round(((mrp - price) / mrp) * 100);
      el.textContent = `✓ Customer saves ₹${mrp - price} (${off}% OFF)`;
    }
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
}

document.getElementById('upPrice').addEventListener('input', updateUploadDiscountPreview);
document.getElementById('upMrp').addEventListener('input', updateUploadDiscountPreview);

function handleDressImageFile(file) {
  if (!file || !ALLOWED_IMAGE_TYPES.includes(file.type)) {
    showToast('Only JPG, PNG, or WEBP images are allowed.');
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    showToast('Image is too large (max 2 MB). Please choose a smaller photo.');
    return;
  }
  const reader = new FileReader();
  reader.onload = (ev) => {
    compressImageDataUrl(ev.target.result, 800, (optimizedDataUrl) => {
      state.uploadedImageDataUrl = optimizedDataUrl;
      document.getElementById('uploadPreviewImg').src = optimizedDataUrl;
      document.getElementById('uploadPreviewWrap').classList.remove('hidden');
      document.getElementById('uploadPlaceholder').classList.add('hidden');

      extractDominantRgbFromDataUrl(optimizedDataUrl, (rgb) => {
        state.uploadedDominantRgb = rgb;
        const detected = detectClosestColorName(rgb);
        document.getElementById('upColor').value = detected;
        const hint = document.getElementById('uploadColorHint');
        hint.textContent = `Auto-detected color: ${detected.toUpperCase()}`;
        hint.classList.remove('hidden');
      });
    });
  };
  reader.readAsDataURL(file);
}

uploadDropzone.addEventListener('click', () => dressImageInput.click());
document.getElementById('changePhotoBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  dressImageInput.click();
});
dressImageInput.addEventListener('change', (e) => {
  if (e.target.files[0]) handleDressImageFile(e.target.files[0]);
});

// Drag & Drop for Dress Upload
uploadDropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  uploadDropzone.classList.add('drag-over');
});
uploadDropzone.addEventListener('dragleave', () => uploadDropzone.classList.remove('drag-over'));
uploadDropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  uploadDropzone.classList.remove('drag-over');
  if (e.dataTransfer.files[0]) handleDressImageFile(e.dataTransfer.files[0]);
});

function openUploadDressModal(editProductId = null) {
  if (!isAdminUser()) {
    if (!hasAnyAdmin()) {
      openModal('authModal');
      openAdminSetupView();
      showToast('Create your Store Owner Admin account first to upload photos & prices.');
      return;
    }
    showToast('Sign in as Admin to add or edit dress photos & prices.');
    openAuthModal('login');
    return;
  }

  const form = document.getElementById('uploadForm');
  form.reset();
  state.uploadedImageDataUrl = null;
  state.uploadedDominantRgb = null;
  document.getElementById('uploadColorHint').classList.add('hidden');

  if (editProductId) {
    const prod = state.products.find((p) => p.id === editProductId);
    if (!prod) return;
    document.getElementById('editProductId').value = prod.id;
    document.getElementById('uploadModalTitle').textContent = 'Edit Dress';
    document.getElementById('uploadModalSub').textContent = `Updating "${prod.title}" in the live catalog.`;
    document.getElementById('uploadSubmitBtn').textContent = 'Save Dress Changes';

    document.getElementById('upTitle').value = prod.title;
    document.getElementById('upCategory').value = prod.category;
    document.getElementById('upAge').value = prod.ageGroup;
    document.getElementById('upColor').value = prod.color;
    document.getElementById('upPrice').value = prod.price || '';
    document.getElementById('upMrp').value = prod.mrp && prod.price && prod.mrp > prod.price ? prod.mrp : '';
    document.getElementById('upBadge').value = prod.badge || '';
    document.getElementById('upTags').value = (prod.tags || []).join(', ');
    document.getElementById('upFabric').value = prod.fabric || '';
    document.getElementById('upStock').value = prod.stock ?? 20;
    document.getElementById('upDesc').value = prod.description || '';
    updateUploadDiscountPreview();

    state.uploadedImageDataUrl = prod.image;
    state.uploadedDominantRgb = prod.dominantRgb || null;
    document.getElementById('uploadPreviewImg').src = prod.image;
    document.getElementById('uploadPreviewWrap').classList.remove('hidden');
    document.getElementById('uploadPlaceholder').classList.add('hidden');
  } else {
    document.getElementById('editProductId').value = '';
    document.getElementById('uploadModalTitle').textContent = 'Upload New Dress';
    document.getElementById('uploadModalSub').textContent = 'Add a baby girl or teen dress (0–15 years) with your own photo to the live store.';
    document.getElementById('uploadSubmitBtn').textContent = 'Publish Dress to Store';
    document.getElementById('uploadPreviewWrap').classList.add('hidden');
    document.getElementById('uploadPlaceholder').classList.remove('hidden');
  }

  openModal('uploadModal');
}

document.getElementById('uploadForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!isAdminUser()) {
    showToast('Please log in as Admin to publish dresses.');
    return;
  }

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
  const rawTags = document.getElementById('upTags').value.trim();
  const customTags = rawTags
    ? rawTags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)
    : [];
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

  const mergedTags = Array.from(
    new Set([color, category.toLowerCase(), ageGroup, ...customTags, ...title.toLowerCase().split(/\s+/)])
  );

  if (editId) {
    const idx = state.products.findIndex((p) => p.id === editId);
    if (idx !== -1) {
      state.products[idx] = {
        ...state.products[idx],
        title,
        category,
        ageGroup,
        sizes: AGE_SIZES_MAP[ageGroup] || [`${ageGroup} Yrs`],
        color,
        price,
        mrp,
        badge,
        tags: mergedTags,
        fabric,
        stock,
        description,
        image,
        isSample: false,
        dominantRgb: state.uploadedDominantRgb || state.products[idx].dominantRgb || COLOR_RGB_MAP[color]
      };
    }
    showToast('Dress updated successfully!');
  } else {
    const newProduct = {
      id: 'lb-u-' + Date.now(),
      title,
      category,
      ageGroup,
      sizes: AGE_SIZES_MAP[ageGroup] || [`${ageGroup} Yrs`],
      color,
      price,
      mrp,
      badge,
      rating: 4.8,
      reviews: 1,
      stock,
      fabric,
      description,
      tags: mergedTags,
      image,
      isSample: false,
      dominantRgb: state.uploadedDominantRgb || COLOR_RGB_MAP[color]
    };
    state.products.unshift(newProduct);
    showToast('New dress published to store!');
  }

  saveToStorage(STORAGE_KEYS.PRODUCTS, state.products);
  e.target.reset();
  state.uploadedImageDataUrl = null;
  state.uploadedDominantRgb = null;

  closeModal('uploadModal');
  renderProducts();
  if (!document.getElementById('adminModal').classList.contains('hidden')) {
    renderAdminDashboard();
  }
});

// ============================================================
// Visual Search Modal (File Picker + Drag & Drop + Sample Chips)
// ============================================================
const visualDropzone = document.getElementById('visualDropzone');
const visualImageInput = document.getElementById('visualImageInput');

visualDropzone.addEventListener('click', () => visualImageInput.click());

function applyVisualSearch(rgb, thumbUrl, label) {
  const detectedColor = detectClosestColorName(rgb);
  state.visualSearch = { rgb, colorName: detectedColor, thumb: thumbUrl, label };

  document.getElementById('visualBannerThumb').src = thumbUrl;
  document.getElementById('visualBannerTitle').textContent = label || 'Visual matches for your uploaded photo';
  document.getElementById('visualBannerSubtitle').textContent = `Detected dominant tone: ${detectedColor.toUpperCase()} — ranked by visual similarity`;
  document.getElementById('visualBannerSwatch').style.background = `rgb(${rgb.join(',')})`;
  document.getElementById('visualSearchBanner').classList.remove('hidden');

  closeModal('visualSearchModal');
  renderProducts();
  document.getElementById('catalogSection').scrollIntoView({ behavior: 'smooth' });
  showToast(`Found visually similar ${detectedColor} dresses!`);
}

function handleVisualSearchFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('Please choose an image file');
    return;
  }
  const reader = new FileReader();
  reader.onload = (ev) => {
    extractDominantRgbFromDataUrl(ev.target.result, (avgRgb) => {
      applyVisualSearch(avgRgb, ev.target.result, `Visual matches for "${file.name}"`);
    });
  };
  reader.readAsDataURL(file);
}

visualImageInput.addEventListener('change', (e) => {
  if (e.target.files[0]) handleVisualSearchFile(e.target.files[0]);
  visualImageInput.value = '';
});

visualDropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  visualDropzone.classList.add('drag-over');
});
visualDropzone.addEventListener('dragleave', () => visualDropzone.classList.remove('drag-over'));
visualDropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  visualDropzone.classList.remove('drag-over');
  if (e.dataTransfer.files[0]) handleVisualSearchFile(e.dataTransfer.files[0]);
});

document.querySelectorAll('.sample-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const c = chip.dataset.sampleColor;
    const rgb = COLOR_RGB_MAP[c];
    const thumb = makeDressSvg({
      bg: '#fdf2f8',
      primary: `rgb(${rgb.join(',')})`,
      accent: '#ffffff',
      style: 'frock',
      pattern: 'dots',
      label: c
    });
    applyVisualSearch(rgb, thumb, `Visual matches for ${chip.textContent}`);
  });
});

document.getElementById('clearVisualSearchBtn').addEventListener('click', () => {
  state.visualSearch = null;
  document.getElementById('visualSearchBanner').classList.add('hidden');
  renderProducts();
});

// ============================================================
// Dynamic Search Suggestions & Catalog Filters
// ============================================================
const POPULAR_SEARCHES = [
  { text: 'Pink party frock', tag: 'Popular' },
  { text: 'Lehenga 5-10', tag: 'Ethnic' },
  { text: 'Cotton under 500', tag: 'Budget' },
  { text: '12 year gown', tag: 'Teens (10–15)' },
  { text: 'Baby dress 0-2', tag: 'Infants' }
];

function renderSearchSuggestions(query) {
  const q = (query || '').trim();
  let items = [];
  if (!q) {
    items = POPULAR_SEARCHES;
  } else {
    const matched = state.products
      .filter((p) => matchesSmartSearch(p, q))
      .slice(0, 5)
      .map((p) => ({ text: p.title, tag: `₹${p.price} · ${p.ageGroup} Yrs` }));
    items = matched.length ? matched : POPULAR_SEARCHES.slice(0, 3);
  }

  searchSuggestions.innerHTML = items
    .map(
      (s) => `<div class="suggestion-item" data-suggest="${escapeHtml(s.text)}">
        <span>🔍 ${escapeHtml(s.text)}</span>
        <span class="suggestion-tag">${escapeHtml(s.tag)}</span>
      </div>`
    )
    .join('');
  searchSuggestions.classList.remove('hidden');
}

searchInput.addEventListener('focus', () => renderSearchSuggestions(searchInput.value));

searchSuggestions.addEventListener('click', (e) => {
  const item = e.target.closest('.suggestion-item');
  if (!item) return;
  searchInput.value = item.dataset.suggest;
  state.filters.search = item.dataset.suggest;
  clearSearchBtn.classList.remove('hidden');
  searchSuggestions.classList.add('hidden');
  renderProducts();
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-wrap')) searchSuggestions.classList.add('hidden');
});

searchInput.addEventListener('input', (e) => {
  state.filters.search = e.target.value;
  clearSearchBtn.classList.toggle('hidden', !e.target.value);
  renderSearchSuggestions(e.target.value);
  renderProducts();
});

clearSearchBtn.addEventListener('click', () => {
  searchInput.value = '';
  state.filters.search = '';
  clearSearchBtn.classList.add('hidden');
  renderProducts();
});

document.getElementById('categoryNav').addEventListener('click', (e) => {
  const pill = e.target.closest('.cat-pill');
  if (!pill) return;
  document.querySelectorAll('.cat-pill').forEach((p) => p.classList.remove('active'));
  pill.classList.add('active');
  state.filters.category = pill.dataset.category;
  renderProducts();
});

document.querySelectorAll('.age-quick-card').forEach((card) => {
  card.addEventListener('click', () => {
    const age = card.dataset.age;
    document.querySelectorAll('input[name="age"]').forEach((cb) => {
      cb.checked = cb.value === age;
    });
    state.filters.ages = [age];
    renderProducts();
    document.getElementById('catalogSection').scrollIntoView({ behavior: 'smooth' });
  });
});

document.querySelectorAll('input[name="age"]').forEach((cb) => {
  cb.addEventListener('change', () => {
    state.filters.ages = Array.from(document.querySelectorAll('input[name="age"]:checked')).map((el) => el.value);
    renderProducts();
  });
});

document.querySelectorAll('input[name="price"]').forEach((r) => {
  r.addEventListener('change', (e) => {
    state.filters.price = e.target.value;
    renderProducts();
  });
});

document.querySelectorAll('input[name="rating"]').forEach((r) => {
  r.addEventListener('change', (e) => {
    state.filters.rating = parseFloat(e.target.value);
    renderProducts();
  });
});

document.getElementById('colorSwatches').addEventListener('click', (e) => {
  const sw = e.target.closest('.swatch');
  if (!sw) return;
  document.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
  sw.classList.add('active');
  state.filters.color = sw.dataset.color;
  renderProducts();
});

document.getElementById('sortSelect').addEventListener('change', (e) => {
  state.filters.sort = e.target.value;
  renderProducts();
});

function resetAllFilters() {
  state.filters = { search: '', category: 'all', ages: [], price: 'all', color: 'all', rating: 0, sort: 'relevance' };
  state.visualSearch = null;
  searchInput.value = '';
  clearSearchBtn.classList.add('hidden');
  document.getElementById('visualSearchBanner').classList.add('hidden');
  document.querySelectorAll('.cat-pill').forEach((p) => p.classList.toggle('active', p.dataset.category === 'all'));
  document.querySelectorAll('input[name="age"]').forEach((cb) => (cb.checked = false));
  document.querySelector('input[name="price"][value="all"]').checked = true;
  document.querySelector('input[name="rating"][value="0"]').checked = true;
  document.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', s.dataset.color === 'all'));
  document.getElementById('sortSelect').value = 'relevance';
  renderProducts();
}

document.getElementById('resetFiltersBtn').addEventListener('click', resetAllFilters);
document.getElementById('emptyResetBtn').addEventListener('click', resetAllFilters);
document.getElementById('logoReset').addEventListener('click', (e) => {
  e.preventDefault();
  resetAllFilters();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

// Product Grid Click (Detail, Wishlist, or Admin Quick Edit / Remove)
productGrid.addEventListener('click', (e) => {
  const adminEditBtn = e.target.closest('[data-card-admin-edit]');
  if (adminEditBtn) {
    e.stopPropagation();
    openUploadDressModal(adminEditBtn.dataset.cardAdminEdit);
    return;
  }

  const adminRemoveBtn = e.target.closest('[data-card-admin-remove]');
  if (adminRemoveBtn) {
    e.stopPropagation();
    if (!isAdminUser()) return;
    const id = adminRemoveBtn.dataset.cardAdminRemove;
    const prod = state.products.find((x) => x.id === id);
    if (!prod) return;
    if (!confirm(`Remove "${prod.title}" from the store?`)) return;
    state.products = state.products.filter((x) => x.id !== id);
    saveToStorage(STORAGE_KEYS.PRODUCTS, state.products);
    renderProducts();
    showToast(`Removed "${prod.title}"`);
    return;
  }

  const wishBtn = e.target.closest('.wish-btn');
  if (wishBtn) {
    e.stopPropagation();
    const id = wishBtn.dataset.wish;
    const idx = state.wishlist.indexOf(id);
    if (idx === -1) {
      state.wishlist.push(id);
      showToast('Saved to wishlist');
    } else {
      state.wishlist.splice(idx, 1);
      showToast('Removed from wishlist');
    }
    saveToStorage(STORAGE_KEYS.WISHLIST, state.wishlist);
    updateBadges();
    renderProducts();
    return;
  }

  const card = e.target.closest('.product-card');
  if (card) openProductDetail(card.dataset.id);
});

// ============================================================
// Authentication: Email/Phone, Password, Forgot Password & OTP
// ============================================================
function normalizeIdentifier(raw) {
  const cleaned = String(raw || '').trim();
  if (cleaned.includes('@')) {
    const email = cleaned.toLowerCase();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    return { valid, type: 'email', value: email };
  }
  const digits = cleaned.replace(/^\+91/, '').replace(/[\s-]/g, '');
  const valid = /^\d{10}$/.test(digits);
  return { valid, type: 'phone', value: digits };
}

function findUserByIdentifier(identifierVal) {
  const norm = identifierVal.toLowerCase();
  return state.users.find(
    (u) =>
      (u.identifier && u.identifier.toLowerCase() === norm) ||
      (u.email && u.email.toLowerCase() === norm) ||
      (u.phone && u.phone === identifierVal)
  );
}

function setAuthError(elId, msg) {
  const el = document.getElementById(elId);
  if (!msg) {
    el.textContent = '';
    el.classList.add('hidden');
  } else {
    el.textContent = msg;
    el.classList.remove('hidden');
  }
}

function clearAllAuthErrors() {
  ['loginError', 'loginOtpError', 'signupError', 'fpError', 'fpResetError', 'otpVerifyError', 'adminSetupError'].forEach((id) =>
    setAuthError(id, '')
  );
}

function hideOtpSimBanner() {
  document.getElementById('otpSimBanner').classList.add('hidden');
}

function showOtpSimBanner(identifier, code, label) {
  const banner = document.getElementById('otpSimBanner');
  document.getElementById('otpSimText').innerHTML = `
    ${escapeHtml(label)} sent to <strong>${escapeHtml(identifier)}</strong>:
    <span class="otp-sim-code">${code}</span>
    <button type="button" class="link-btn" id="autoFillOtpBtn" style="margin-left:0.35rem;">Auto-fill</button>
  `;
  banner.classList.remove('hidden');
  document.getElementById('autoFillOtpBtn').addEventListener('click', () => {
    document.getElementById('otpCodeInput').value = code;
    document.getElementById('otpCodeInput').focus();
  });
}

function startOtpCountdown() {
  clearInterval(state.otpTimerInterval);
  let secs = 30;
  const timerEl = document.getElementById('otpTimerText');
  const resendBtn = document.getElementById('resendOtpBtn');
  timerEl.classList.remove('hidden');
  resendBtn.classList.add('hidden');
  timerEl.textContent = `Resend available in ${secs}s`;

  state.otpTimerInterval = setInterval(() => {
    secs -= 1;
    if (secs <= 0) {
      clearInterval(state.otpTimerInterval);
      timerEl.classList.add('hidden');
      resendBtn.classList.remove('hidden');
    } else {
      timerEl.textContent = `Resend available in ${secs}s`;
    }
  }, 1000);
}

function triggerOtpStep({ purpose, identifier, title, subtitle, payload = null, userId = null }) {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  state.pendingOtp = {
    purpose,
    code,
    identifier,
    payload,
    userId,
    expiresAt: Date.now() + 5 * 60 * 1000, // 5-minute expiry
    attempts: 0
  };

  document.getElementById('authTabsWrap').classList.add('hidden');
  document.getElementById('forgotPwdView').classList.add('hidden');
  document.getElementById('authProfileView').classList.add('hidden');
  document.getElementById('adminSetupView').classList.add('hidden');
  document.getElementById('otpVerifyView').classList.remove('hidden');

  document.getElementById('otpVerifyTitle').textContent = title;
  document.getElementById('otpVerifySubtitle').textContent = subtitle;
  document.getElementById('otpCodeInput').value = '';
  setAuthError('otpVerifyError', '');

  const purposeLabel =
    purpose === 'forgot'
      ? 'Password Reset OTP'
      : purpose === 'signup'
      ? 'Account Verification OTP'
      : 'Login OTP';
  showOtpSimBanner(identifier, code, purposeLabel);
  startOtpCountdown();
}

function switchAuthTab(tabName) {
  clearAllAuthErrors();
  hideOtpSimBanner();
  document.getElementById('authProfileView').classList.add('hidden');
  document.getElementById('forgotPwdView').classList.add('hidden');
  document.getElementById('otpVerifyView').classList.add('hidden');
  document.getElementById('adminSetupView').classList.add('hidden');
  document.getElementById('authTabsWrap').classList.remove('hidden');

  document.querySelectorAll('.auth-tab').forEach((t) => t.classList.toggle('active', t.dataset.authTab === tabName));
  document.getElementById('loginForm').classList.toggle('hidden', tabName !== 'login');
  document.getElementById('loginOtpForm').classList.add('hidden');
  document.getElementById('signupForm').classList.toggle('hidden', tabName !== 'signup');

  // Show one-time Store Owner Admin Setup prompt ONLY if no Admin exists yet
  document.getElementById('adminSetupPromptBox').classList.toggle('hidden', hasAnyAdmin());
}

function openAdminSetupView() {
  if (hasAnyAdmin()) {
    showToast('Store Admin is already configured. Please log in with Admin credentials.');
    switchAuthTab('login');
    return;
  }
  clearAllAuthErrors();
  hideOtpSimBanner();
  document.getElementById('authTabsWrap').classList.add('hidden');
  document.getElementById('forgotPwdView').classList.add('hidden');
  document.getElementById('otpVerifyView').classList.add('hidden');
  document.getElementById('authProfileView').classList.add('hidden');
  document.getElementById('adminSetupView').classList.remove('hidden');
}

function renderProfileView() {
  hideOtpSimBanner();
  document.getElementById('authTabsWrap').classList.add('hidden');
  document.getElementById('forgotPwdView').classList.add('hidden');
  document.getElementById('otpVerifyView').classList.add('hidden');
  document.getElementById('adminSetupView').classList.add('hidden');
  document.getElementById('authProfileView').classList.remove('hidden');

  const u = state.currentUser;
  document.getElementById('profileAvatar').textContent = (u.name || 'U')[0].toUpperCase();
  document.getElementById('profileName').textContent = u.name;
  document.getElementById('profileContact').textContent = [u.email, u.phone].filter(Boolean).join(' · ') || u.identifier;

  const badge = document.getElementById('profileRoleBadge');
  badge.textContent = u.role === 'admin' ? '🛡️ Admin' : 'Customer';
  badge.className = `role-badge ${u.role === 'admin' ? 'admin-badge' : 'customer-badge'}`;

  const userOrders = state.orders.filter((o) => o.userId === u.id || o.phone === u.phone || o.email === u.email);
  document.getElementById('profileOrdersCount').textContent = u.role === 'admin' ? state.orders.length : userOrders.length;
  document.getElementById('profileWishCount').textContent = state.wishlist.length;
  document.getElementById('profileCartCount').textContent = state.cart.reduce((s, c) => s + c.qty, 0);

  const addrBox = document.getElementById('profileSavedAddressBox');
  if (u.savedAddress && u.savedAddress.address) {
    const sa = u.savedAddress;
    const mapsHref = sa.lat && sa.lng ? `https://www.google.com/maps?q=${sa.lat},${sa.lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(sa.city || sa.address)}`;
    addrBox.innerHTML = `
      <strong>📍 Saved Delivery Address</strong>
      <div style="margin-top:0.2rem;">${escapeHtml(sa.address)}, ${escapeHtml(sa.city)}, ${escapeHtml(sa.state)} - ${escapeHtml(sa.pincode)}</div>
      <a class="map-inline-link" href="${mapsHref}" target="_blank" rel="noopener noreferrer">Open Pin on Google Maps ↗</a>
    `;
    addrBox.classList.remove('hidden');
  } else {
    addrBox.classList.add('hidden');
  }

  document.getElementById('profileOpenAdminBtn').classList.toggle('hidden', u.role !== 'admin');
}

function openAuthModal(defaultTab = 'login') {
  clearAllAuthErrors();
  if (state.currentUser) {
    renderProfileView();
  } else {
    switchAuthTab(defaultTab);
  }
  openModal('authModal');
}

function completeLogin(user, message) {
  state.currentUser = user;
  saveToStorage(STORAGE_KEYS.SESSION, user);
  updateHeaderAuthUI();
  renderProducts();
  hideOtpSimBanner();
  clearInterval(state.otpTimerInterval);
  closeModal('authModal');
  showToast(message || `Welcome back, ${user.name}!`);
}

// Auth Tab clicks
document.querySelectorAll('.auth-tab').forEach((tab) => {
  tab.addEventListener('click', () => switchAuthTab(tab.dataset.authTab));
});

// Show/Hide Password buttons
document.querySelectorAll('.toggle-pwd-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.togglePwd);
    if (!input) return;
    const isPwd = input.type === 'password';
    input.type = isPwd ? 'text' : 'password';
    btn.textContent = isPwd ? 'Hide' : 'Show';
  });
});

// Owner Admin Setup View Buttons & Submit
document.getElementById('openAdminSetupBtn').addEventListener('click', openAdminSetupView);
document.getElementById('adminSetupBackBtn').addEventListener('click', () => switchAuthTab('login'));

document.getElementById('adminSetupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  setAuthError('adminSetupError', '');
  if (hasAnyAdmin()) {
    setAuthError('adminSetupError', 'Admin account already exists. Please sign in.');
    return;
  }
  const name = document.getElementById('asName').value.trim();
  const idInfo = normalizeIdentifier(document.getElementById('asIdentifier').value);
  const pwd = document.getElementById('asPassword').value;
  const confirmPwd = document.getElementById('asConfirmPassword').value;

  if (name.length < 2) {
    setAuthError('adminSetupError', 'Please enter your name.');
    return;
  }
  if (!idInfo.valid) {
    setAuthError('adminSetupError', 'Enter a valid email address or 10-digit mobile number.');
    return;
  }
  const pwdErr = validateStrongPassword(pwd);
  if (pwdErr) {
    setAuthError('adminSetupError', pwdErr);
    return;
  }
  if (pwd !== confirmPwd) {
    setAuthError('adminSetupError', 'Passwords do not match.');
    return;
  }
  if (findUserByIdentifier(idInfo.value)) {
    setAuthError('adminSetupError', 'An account already exists with this email or mobile number.');
    return;
  }

  const salt = generateSalt();
  const hashed = await hashPassword(pwd, salt);
  const adminUser = {
    id: 'usr-admin-' + Date.now(),
    name,
    identifier: idInfo.value,
    email: idInfo.type === 'email' ? idInfo.value : '',
    phone: idInfo.type === 'phone' ? idInfo.value : '',
    passwordSalt: salt,
    passwordHash: hashed,
    role: 'admin',
    verified: true,
    createdAt: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    savedAddress: null
  };

  state.users.unshift(adminUser);
  saveToStorage(STORAGE_KEYS.USERS, state.users);
  e.target.reset();
  completeLogin(adminUser, `Owner Admin "${adminUser.name}" created securely!`);
  openAdminDashboard();
});

// Password Login Submit (with SHA-256 verification + lockout protection)
document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  setAuthError('loginError', '');
  const lockMsg = checkAuthLockout();
  if (lockMsg) {
    setAuthError('loginError', lockMsg);
    return;
  }

  const idInfo = normalizeIdentifier(document.getElementById('loginIdentifier').value);
  const pwd = document.getElementById('loginPassword').value;

  if (!idInfo.valid) {
    setAuthError('loginError', 'Enter a valid email address or 10-digit mobile number.');
    return;
  }
  const user = findUserByIdentifier(idInfo.value);
  const validPwd = user ? await verifyPassword(pwd, user) : false;
  if (!user || !validPwd) {
    recordAuthFailure();
    setAuthError('loginError', checkAuthLockout() || 'Invalid email/mobile number or password. Try Forgot Password or Login with OTP.');
    return;
  }
  resetAuthFailures();
  e.target.reset();
  completeLogin(user, user.role === 'admin' ? `Welcome Admin, ${user.name}!` : `Welcome back, ${user.name}!`);
});

// Switch between Password Login and OTP Login
document.getElementById('loginWithOtpSwitchBtn').addEventListener('click', () => {
  clearAllAuthErrors();
  document.getElementById('loginForm').classList.add('hidden');
  document.getElementById('loginOtpForm').classList.remove('hidden');
});

document.getElementById('backToPwdLoginBtn').addEventListener('click', () => {
  clearAllAuthErrors();
  document.getElementById('loginOtpForm').classList.add('hidden');
  document.getElementById('loginForm').classList.remove('hidden');
});

// Login via OTP Submit
document.getElementById('loginOtpForm').addEventListener('submit', (e) => {
  e.preventDefault();
  setAuthError('loginOtpError', '');
  const idInfo = normalizeIdentifier(document.getElementById('loginOtpIdentifier').value);
  if (!idInfo.valid) {
    setAuthError('loginOtpError', 'Enter a valid email address or 10-digit mobile number.');
    return;
  }
  const user = findUserByIdentifier(idInfo.value);
  if (!user) {
    setAuthError('loginOtpError', 'No account found with that email or mobile number. Please Create Account first.');
    return;
  }
  triggerOtpStep({
    purpose: 'login',
    identifier: idInfo.value,
    userId: user.id,
    title: 'Verify Login OTP',
    subtitle: `Enter the 6-digit OTP sent to ${idInfo.value} to sign in.`
  });
});

// Sign Up Submit -> Hashes password with salted SHA-256 & Sends 6-Digit OTP
document.getElementById('signupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  setAuthError('signupError', '');
  const name = document.getElementById('suName').value.trim();
  const idInfo = normalizeIdentifier(document.getElementById('suIdentifier').value);
  const pwd = document.getElementById('suPassword').value;
  const confirmPwd = document.getElementById('suConfirmPassword').value;

  if (name.length < 2) {
    setAuthError('signupError', 'Please enter your full name.');
    return;
  }
  if (!idInfo.valid) {
    setAuthError('signupError', 'Please enter a valid email address or 10-digit mobile number.');
    return;
  }
  const pwdErr = validateStrongPassword(pwd);
  if (pwdErr) {
    setAuthError('signupError', pwdErr);
    return;
  }
  if (pwd !== confirmPwd) {
    setAuthError('signupError', 'Passwords do not match.');
    return;
  }
  if (findUserByIdentifier(idInfo.value)) {
    setAuthError('signupError', 'An account already exists with this email or mobile number. Please login.');
    return;
  }

  const salt = generateSalt();
  const passwordHash = await hashPassword(pwd, salt);

  triggerOtpStep({
    purpose: 'signup',
    identifier: idInfo.value,
    payload: { name, idInfo, passwordSalt: salt, passwordHash },
    title: 'Verify Your Account',
    subtitle: `Enter the 6-digit verification OTP sent to ${idInfo.value}.`
  });
});

// Forgot Password Entry
document.getElementById('openForgotPwdBtn').addEventListener('click', () => {
  clearAllAuthErrors();
  hideOtpSimBanner();
  document.getElementById('authTabsWrap').classList.add('hidden');
  document.getElementById('forgotPwdView').classList.remove('hidden');
  document.getElementById('forgotRequestForm').classList.remove('hidden');
  document.getElementById('forgotResetForm').classList.add('hidden');
});

document.getElementById('fpBackToLoginBtn').addEventListener('click', () => switchAuthTab('login'));

document.getElementById('forgotRequestForm').addEventListener('submit', (e) => {
  e.preventDefault();
  setAuthError('fpError', '');
  const idInfo = normalizeIdentifier(document.getElementById('fpIdentifier').value);
  if (!idInfo.valid) {
    setAuthError('fpError', 'Enter a valid registered email or 10-digit mobile number.');
    return;
  }
  const user = findUserByIdentifier(idInfo.value);
  if (!user) {
    setAuthError('fpError', 'No account found with this email or mobile number.');
    return;
  }
  triggerOtpStep({
    purpose: 'forgot',
    identifier: idInfo.value,
    userId: user.id,
    title: 'Verify Identity (Forgot Password)',
    subtitle: `Enter the 6-digit OTP sent to ${idInfo.value} to reset your password.`
  });
});

// Shared 6-Digit OTP Verification Submit (with expiry & max 5 attempts)
document.getElementById('otpVerifyForm').addEventListener('submit', (e) => {
  e.preventDefault();
  setAuthError('otpVerifyError', '');
  const entered = document.getElementById('otpCodeInput').value.trim();

  if (!state.pendingOtp) return;
  if (Date.now() > state.pendingOtp.expiresAt) {
    setAuthError('otpVerifyError', 'This OTP has expired. Click Resend OTP to get a new code.');
    return;
  }
  if (entered !== state.pendingOtp.code) {
    state.pendingOtp.attempts += 1;
    if (state.pendingOtp.attempts >= 5) {
      state.pendingOtp = null;
      clearInterval(state.otpTimerInterval);
      setAuthError('otpVerifyError', 'Too many wrong OTP attempts. Please go back and request a new OTP.');
      return;
    }
    setAuthError('otpVerifyError', `Incorrect 6-digit OTP (${5 - state.pendingOtp.attempts} attempts left).`);
    return;
  }

  const { purpose, payload, userId } = state.pendingOtp;
  clearInterval(state.otpTimerInterval);
  state.pendingOtp = null;

  if (purpose === 'signup') {
    const newUser = {
      id: 'usr-' + Date.now(),
      name: payload.name,
      identifier: payload.idInfo.value,
      email: payload.idInfo.type === 'email' ? payload.idInfo.value : '',
      phone: payload.idInfo.type === 'phone' ? payload.idInfo.value : '',
      passwordSalt: payload.passwordSalt,
      passwordHash: payload.passwordHash,
      role: 'customer',
      verified: true,
      createdAt: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      savedAddress: null
    };
    state.users.unshift(newUser);
    saveToStorage(STORAGE_KEYS.USERS, state.users);
    document.getElementById('signupForm').reset();
    completeLogin(newUser, `Account verified & created! Welcome, ${newUser.name}!`);
  } else if (purpose === 'login') {
    const user = state.users.find((u) => u.id === userId);
    if (user) {
      document.getElementById('loginOtpForm').reset();
      completeLogin(user, `OTP verified! Welcome back, ${user.name}!`);
    }
  } else if (purpose === 'forgot') {
    state.forgotVerifiedUserId = userId;
    hideOtpSimBanner();
    document.getElementById('otpVerifyView').classList.add('hidden');
    document.getElementById('forgotPwdView').classList.remove('hidden');
    document.getElementById('forgotRequestForm').classList.add('hidden');
    document.getElementById('forgotResetForm').classList.remove('hidden');
    document.getElementById('fpNewPassword').value = '';
    document.getElementById('fpConfirmPassword').value = '';
  }
});

// Resend OTP button
document.getElementById('resendOtpBtn').addEventListener('click', () => {
  if (!state.pendingOtp) return;
  const newCode = String(Math.floor(100000 + Math.random() * 900000));
  state.pendingOtp.code = newCode;
  state.pendingOtp.expiresAt = Date.now() + 5 * 60 * 1000;
  state.pendingOtp.attempts = 0;
  showOtpSimBanner(state.pendingOtp.identifier, newCode, 'New Resent OTP');
  startOtpCountdown();
  showToast('New 6-digit OTP sent!');
});

document.getElementById('otpCancelBtn').addEventListener('click', () => {
  clearInterval(state.otpTimerInterval);
  state.pendingOtp = null;
  switchAuthTab('login');
});

// Forgot Password Step 2: Save New Salted SHA-256 Hashed Password
document.getElementById('forgotResetForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  setAuthError('fpResetError', '');
  const newPwd = document.getElementById('fpNewPassword').value;
  const confirmPwd = document.getElementById('fpConfirmPassword').value;

  const pwdErr = validateStrongPassword(newPwd);
  if (pwdErr) {
    setAuthError('fpResetError', pwdErr);
    return;
  }
  if (newPwd !== confirmPwd) {
    setAuthError('fpResetError', 'Passwords do not match.');
    return;
  }

  const idx = state.users.findIndex((u) => u.id === state.forgotVerifiedUserId);
  if (idx === -1) {
    setAuthError('fpResetError', 'Session expired. Please restart password reset.');
    return;
  }
  const salt = generateSalt();
  state.users[idx].passwordSalt = salt;
  state.users[idx].passwordHash = await hashPassword(newPwd, salt);
  saveToStorage(STORAGE_KEYS.USERS, state.users);
  state.forgotVerifiedUserId = null;
  e.target.reset();
  completeLogin(state.users[idx], 'Password updated securely! You are now logged in.');
});

// Profile View Buttons
document.getElementById('profileOpenAdminBtn').addEventListener('click', () => {
  closeModal('authModal');
  openAdminDashboard();
});

document.getElementById('profileViewOrdersBtn').addEventListener('click', () => {
  closeModal('authModal');
  renderOrdersModal();
});

document.getElementById('logoutBtn').addEventListener('click', () => {
  state.currentUser = null;
  saveToStorage(STORAGE_KEYS.SESSION, null);
  updateHeaderAuthUI();
  renderProducts();
  closeModal('authModal');
  showToast('Logged out successfully.');
});

// ============================================================
// Admin Dashboard (KPIs, Orders + Delivery OTP, Products CRUD, Users)
// ============================================================
function openAdminDashboard() {
  if (!isAdminUser()) {
    if (!hasAnyAdmin()) {
      openModal('authModal');
      openAdminSetupView();
      showToast('Set up your private Store Owner Admin account first.');
      return;
    }
    showToast('Please sign in with your Admin credentials to open the Admin Dashboard.');
    openAuthModal('login');
    return;
  }
  renderAdminDashboard();
  openModal('adminModal');
}

function renderAdminDashboard() {
  // 1. KPIs
  const totalRevenue = state.orders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const phonePeCount = state.orders.filter((o) => o.paymentMethod === 'PhonePe').length;
  const codCount = state.orders.length - phonePeCount;
  const deliveredCount = state.orders.filter((o) => o.otpVerified || o.deliveryStatus === 'Delivered').length;
  const pendingCount = state.orders.length - deliveredCount;

  document.getElementById('adminKpis').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Total Revenue</div>
      <div class="kpi-value">₹${totalRevenue.toLocaleString('en-IN')}</div>
      <div class="kpi-sub">${phonePeCount} PhonePe · ${codCount} COD</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Total Orders</div>
      <div class="kpi-value">${state.orders.length}</div>
      <div class="kpi-sub">${pendingCount} Pending · ${deliveredCount} Delivered</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Catalog Dresses</div>
      <div class="kpi-value">${state.products.length}</div>
      <div class="kpi-sub">Ages 0–15 Years</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Registered Users</div>
      <div class="kpi-value">${state.users.length}</div>
      <div class="kpi-sub">${state.users.filter((u) => u.role === 'customer').length} Customers · ${state.users.filter((u) => u.role === 'admin').length} Admin</div>
    </div>
  `;

  renderAdminOrders();
  renderAdminProducts();
  renderAdminUsers();
}

function renderAdminOrders() {
  const q = (document.getElementById('adminOrderSearch').value || '').toLowerCase().trim();
  const statusFilter = document.getElementById('adminOrderStatusFilter').value;
  const container = document.getElementById('adminOrdersList');

  const filtered = state.orders.filter((o) => {
    const status = o.otpVerified ? 'Delivered' : o.deliveryStatus || 'Out for Delivery';
    if (statusFilter !== 'all' && status !== statusFilter) return false;
    if (!q) return true;
    return [o.id, o.customer, o.phone, o.email, o.address, o.paymentMethod]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  if (filtered.length === 0) {
    container.innerHTML = `<p style="color:var(--muted); padding:1rem 0;">No matching orders found.</p>`;
    return;
  }

  container.innerHTML = filtered
    .map((o) => {
      const isDelivered = Boolean(o.otpVerified);
      const currentStatus = isDelivered ? 'Delivered' : o.deliveryStatus || 'Out for Delivery';
      const mapsUrl =
        (o.location && o.location.mapsUrl) ||
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address)}`;
      return `
        <div class="admin-order-card">
          <div class="admin-order-top">
            <div>
              <strong>Order #${escapeHtml(o.id)}</strong>
              <span style="font-size:0.8rem; color:var(--muted); margin-left:0.4rem;">${escapeHtml(o.date)} · Est: ${escapeHtml(o.deliveryDate)}</span>
            </div>
            <span class="status-pill ${isDelivered ? 'delivered' : 'pending'}">
              ${isDelivered ? '✓ Delivered (OTP Verified)' : escapeHtml(currentStatus)}
            </span>
          </div>

          <div class="admin-order-grid">
            <div>
              <div><strong>Customer:</strong> ${escapeHtml(o.customer)} (${escapeHtml(o.phone)})</div>
              ${o.email ? `<div style="font-size:0.78rem; color:var(--muted);">Email: ${escapeHtml(o.email)}</div>` : ''}
              <div style="margin-top:0.25rem;"><strong>Address:</strong> ${escapeHtml(o.address)}</div>
              <a class="map-inline-link" href="${mapsUrl}" target="_blank" rel="noopener noreferrer">
                📍 Open Customer Pin in Google Maps ↗
              </a>
            </div>
            <div>
              <div><strong>Items:</strong> ${o.items.map((i) => `${escapeHtml(i.title)} (${escapeHtml(i.size)}) × ${i.qty}`).join(', ')}</div>
              <div style="margin-top:0.25rem;"><strong>Payment:</strong> <span style="color:var(--success); font-weight:700;">${escapeHtml(o.paymentStatus)}</span></div>
              <div style="margin-top:0.2rem; font-size:0.95rem;"><strong>Total: ₹${o.total}</strong></div>
            </div>
          </div>

          <div class="admin-order-controls">
            <label style="font-size:0.78rem; font-weight:700; color:var(--muted);">Status:</label>
            <select data-admin-status="${escapeHtml(o.id)}">
              ${['Placed', 'Packed', 'Out for Delivery', 'Delivered']
                .map((st) => `<option value="${st}" ${currentStatus === st ? 'selected' : ''}>${st}</option>`)
                .join('')}
            </select>

            ${
              isDelivered
                ? `<span style="font-size:0.8rem; color:var(--success); font-weight:700;">✓ Delivery OTP (${escapeHtml(o.deliveryOtp)}) verified${o.deliveredAt ? ` on ${escapeHtml(o.deliveredAt)}` : ''}</span>`
                : `<span style="font-size:0.78rem; color:var(--brand); font-weight:700;">Customer OTP: <code>${escapeHtml(o.deliveryOtp || '4829')}</code></span>
                   <input type="text" maxlength="4" inputmode="numeric" placeholder="Enter 4-digit OTP" data-admin-otp-input="${escapeHtml(o.id)}" style="width:130px; padding:0.38rem 0.55rem; border:1.5px solid var(--border); border-radius:8px; text-align:center; font-weight:700;" />
                   <button type="button" class="btn btn-sm btn-primary" data-admin-verify-otp="${escapeHtml(o.id)}">Verify OTP &amp; Deliver</button>`
            }
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-admin-status]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const order = state.orders.find((x) => x.id === sel.dataset.adminStatus);
      if (!order) return;
      order.deliveryStatus = sel.value;
      if (sel.value === 'Delivered') {
        order.otpVerified = true;
        order.deliveredAt = new Date().toLocaleString('en-IN');
      } else {
        order.otpVerified = false;
      }
      saveToStorage(STORAGE_KEYS.ORDERS, state.orders);
      renderAdminDashboard();
      showToast(`Order #${order.id} status updated to ${sel.value}`);
    });
  });

  container.querySelectorAll('[data-admin-verify-otp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const orderId = btn.dataset.adminVerifyOtp;
      const input = container.querySelector(`[data-admin-otp-input="${orderId}"]`);
      const entered = (input ? input.value : '').trim();
      const order = state.orders.find((x) => x.id === orderId);
      if (!order) return;
      if (entered === (order.deliveryOtp || '4829')) {
        order.otpVerified = true;
        order.deliveryStatus = 'Delivered';
        order.deliveredAt = new Date().toLocaleString('en-IN');
        saveToStorage(STORAGE_KEYS.ORDERS, state.orders);
        renderAdminDashboard();
        showToast(`Order #${order.id} OTP verified & marked Delivered!`);
      } else {
        showToast('Wrong Delivery OTP! Ask the customer for their 4-digit Delivery OTP.');
      }
    });
  });
}

function renderAdminProducts() {
  const q = (document.getElementById('adminProductSearch').value || '').toLowerCase().trim();
  const container = document.getElementById('adminProductsList');
  const filtered = state.products.filter((p) => {
    if (!q) return true;
    return [p.title, p.category, p.ageGroup, p.color, p.fabric].join(' ').toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    container.innerHTML = `<p style="color:var(--muted);">No dresses match your search.</p>`;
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
          <div class="admin-prod-meta">${escapeHtml(p.category)} · ${escapeHtml(p.ageGroup)} Yrs${p.isSample && !p.price ? ' · <b style="color:var(--brand);">Price pending</b>' : ''}</div>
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

  // Per-card "Upload Photo" buttons open the shared hidden file input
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
      const rawMrpVal = container.querySelector(`[data-inline-mrp="${id}"]`).value.trim();
      const parsedMrp = rawMrpVal ? parseInt(rawMrpVal, 10) : null;
      const newStock = parseInt(container.querySelector(`[data-inline-stock="${id}"]`).value, 10);
      if (!newPrice || newPrice < 1) {
        showToast('Please enter a valid selling price.');
        return;
      }
      prod.price = newPrice;
      prod.mrp = parsedMrp && parsedMrp > newPrice ? parsedMrp : null;
      prod.stock = Math.max(0, isNaN(newStock) ? 20 : newStock);
      saveToStorage(STORAGE_KEYS.PRODUCTS, state.products);
      renderProducts();
      renderAdminProducts();
      showToast(`Updated "${prod.title}" → ₹${prod.price}${prod.mrp ? ` (MRP ₹${prod.mrp})` : ''}`);
    });
  });

  container.querySelectorAll('[data-admin-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openUploadDressModal(btn.dataset.adminEdit));
  });

  container.querySelectorAll('[data-admin-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.adminDelete;
      const prod = state.products.find((x) => x.id === id);
      if (!prod) return;
      if (!confirm(`Delete "${prod.title}" from the store catalog?`)) return;
      state.products = state.products.filter((x) => x.id !== id);
      saveToStorage(STORAGE_KEYS.PRODUCTS, state.products);
      renderProducts();
      renderAdminDashboard();
      showToast(`Deleted "${prod.title}"`);
    });
  });
}

function renderAdminUsers() {
  const q = (document.getElementById('adminUserSearch').value || '').toLowerCase().trim();
  const container = document.getElementById('adminUsersList');
  const filtered = state.users.filter((u) => {
    if (!q) return true;
    return [u.name, u.email, u.phone, u.identifier, u.role].join(' ').toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    container.innerHTML = `<p style="color:var(--muted);">No users found.</p>`;
    return;
  }

  container.innerHTML = filtered
    .map((u) => {
      const userOrders = state.orders.filter(
        (o) => o.userId === u.id || (u.phone && o.phone === u.phone) || (u.email && o.email === u.email)
      );
      const totalSpend = userOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
      const sa = u.savedAddress;
      const addrHtml =
        sa && sa.address
          ? `<div style="font-size:0.8rem; color:#374151; margin-top:0.25rem;">
               📍 ${escapeHtml(sa.address)}, ${escapeHtml(sa.city)} - ${escapeHtml(sa.pincode)}
               ${sa.lat && sa.lng ? `<a class="map-inline-link" style="margin-left:0.35rem;" href="https://www.google.com/maps?q=${sa.lat},${sa.lng}" target="_blank" rel="noopener noreferrer">Maps ↗</a>` : ''}
             </div>`
          : `<div style="font-size:0.78rem; color:var(--muted); margin-top:0.2rem;">No saved delivery address yet</div>`;

      return `
        <div class="admin-user-card">
          <div>
            <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
              <strong>${escapeHtml(u.name)}</strong>
              <span class="role-badge ${u.role === 'admin' ? 'admin-badge' : 'customer-badge'}">${u.role === 'admin' ? '🛡️ Admin' : 'Customer'}</span>
              <span style="font-size:0.76rem; color:var(--muted);">Joined ${escapeHtml(u.createdAt || 'Recently')}</span>
            </div>
            <div style="font-size:0.82rem; color:var(--muted); margin-top:0.2rem;">
              ${escapeHtml([u.email, u.phone].filter(Boolean).join(' · ') || u.identifier)}
            </div>
            ${addrHtml}
          </div>
          <div style="text-align:right; display:flex; flex-direction:column; align-items:flex-end; gap:0.35rem;">
            <div style="font-weight:800; font-size:0.95rem;">₹${totalSpend.toLocaleString('en-IN')}</div>
            <div style="font-size:0.76rem; color:var(--muted);">${userOrders.length} Order${userOrders.length === 1 ? '' : 's'}</div>
            ${
              state.currentUser && u.id !== state.currentUser.id
                ? `<button type="button" class="btn btn-sm ${u.role === 'admin' ? 'btn-danger-outline' : 'btn-outline'}" data-toggle-admin-role="${escapeHtml(u.id)}">
                     ${u.role === 'admin' ? 'Remove Admin' : 'Make Admin'}
                   </button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-toggle-admin-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const userId = btn.dataset.toggleAdminRole;
      const u = state.users.find((x) => x.id === userId);
      if (!u) return;
      u.role = u.role === 'admin' ? 'customer' : 'admin';
      saveToStorage(STORAGE_KEYS.USERS, state.users);
      renderAdminDashboard();
      showToast(`${u.name} is now ${u.role === 'admin' ? 'an Admin' : 'a Customer'}.`);
    });
  });
}

// Admin Tab Switching & Filters
document.querySelectorAll('.admin-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.adminTab;
    state.activeAdminTab = target;
    document.querySelectorAll('.admin-tab').forEach((t) => t.classList.toggle('active', t.dataset.adminTab === target));
    document.getElementById('adminOrdersPanel').classList.toggle('hidden', target !== 'orders');
    document.getElementById('adminProductsPanel').classList.toggle('hidden', target !== 'products');
    document.getElementById('adminUsersPanel').classList.toggle('hidden', target !== 'users');
  });
});

document.getElementById('adminOrderSearch').addEventListener('input', renderAdminOrders);
document.getElementById('adminOrderStatusFilter').addEventListener('change', renderAdminOrders);
document.getElementById('adminProductSearch').addEventListener('input', renderAdminProducts);
document.getElementById('adminUserSearch').addEventListener('input', renderAdminUsers);
document.getElementById('adminQuickUploadBtn').addEventListener('click', () => openUploadDressModal());
document.getElementById('adminAddProductBtn').addEventListener('click', () => openUploadDressModal());

// Shared hidden input used by the per-card "📷 Upload Photo" buttons
document.getElementById('adminCardPhotoInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  const id = e.target.dataset.productId;
  if (!file || !id) return;
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    showToast('Only JPG, PNG, or WEBP images are allowed.');
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    showToast('Image is too large (max 2 MB).');
    return;
  }
  const prod = state.products.find((x) => x.id === id);
  if (!prod) return;

  const reader = new FileReader();
  reader.onload = (ev) => {
    compressImageDataUrl(ev.target.result, 800, (optimized) => {
      extractDominantRgbFromDataUrl(optimized, (rgb) => {
        prod.image = optimized;
        prod.dominantRgb = rgb;
        saveToStorage(STORAGE_KEYS.PRODUCTS, state.products);
        renderProducts();
        renderAdminProducts();
        showToast(`Photo updated for "${prod.title}". Now set the price and click Save Price.`);
      });
    });
  };
  reader.readAsDataURL(file);
});

document.getElementById('adminClearSamplesBtn').addEventListener('click', () => {
  if (!isAdminUser()) return;
  const sampleCount = state.products.filter((p) => p.isSample || String(p.id).startsWith('lb-1')).length;
  if (sampleCount === 0) {
    showToast('No sample dresses left to clear.');
    return;
  }
  if (!confirm(`Remove all ${sampleCount} sample placeholder dresses and keep only your uploaded dresses?`)) return;
  state.products = state.products.filter((p) => !(p.isSample || String(p.id).startsWith('lb-1')));
  saveToStorage(STORAGE_KEYS.PRODUCTS, state.products);
  renderProducts();
  renderAdminDashboard();
  showToast('Cleared sample dresses — upload your original dress photos now!');
});

// Admin Export & Import Store Backup (JSON)
document.getElementById('adminExportBtn').addEventListener('click', () => {
  if (!isAdminUser()) return;
  const backup = {
    store: 'naina14_craftique',
    exportedAt: new Date().toISOString(),
    products: state.products,
    orders: state.orders
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `naina14_craftique-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Store catalog & orders backup downloaded!');
});

document.getElementById('adminImportBtn').addEventListener('click', () => {
  if (!isAdminUser()) return;
  document.getElementById('adminImportFile').click();
});

document.getElementById('adminImportFile').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (Array.isArray(parsed.products)) {
        state.products = parsed.products;
        saveToStorage(STORAGE_KEYS.PRODUCTS, state.products);
      }
      if (Array.isArray(parsed.orders)) {
        state.orders = parsed.orders;
        saveToStorage(STORAGE_KEYS.ORDERS, state.orders);
      }
      renderProducts();
      renderAdminDashboard();
      showToast('Backup restored successfully!');
    } catch {
      showToast('Invalid backup JSON file.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

// ============================================================
// Customer Orders & Wishlist Modals
// ============================================================
function renderOrdersModal() {
  document.getElementById('listModalTitle').textContent = isAdminUser()
    ? 'All Store Orders & Delivery OTPs'
    : 'My Orders & Delivery OTPs';
  const body = document.getElementById('listModalBody');

  const visibleOrders = isAdminUser()
    ? state.orders
    : state.currentUser
    ? state.orders.filter(
        (o) =>
          o.userId === state.currentUser.id ||
          (state.currentUser.phone && o.phone === state.currentUser.phone) ||
          (state.currentUser.email && o.email === state.currentUser.email) ||
          !o.userId
      )
    : state.orders;

  if (visibleOrders.length === 0) {
    body.innerHTML = `<p style="color:var(--muted);">No orders placed yet. Shop your favorite dresses!</p>`;
  } else {
    body.innerHTML = visibleOrders
      .map((o) => {
        const isDelivered = Boolean(o.otpVerified);
        const otpCode = o.deliveryOtp || '4829';
        const mapsUrl =
          (o.location && o.location.mapsUrl) ||
          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address)}`;
        return `<div class="order-card">
          <div class="order-card-head">
            <span>Order #${escapeHtml(o.id)}</span>
            <span class="status-pill ${isDelivered ? 'delivered' : 'pending'}">
              ${isDelivered ? '✓ Delivered (OTP Verified)' : '🚚 ' + escapeHtml(o.deliveryStatus || 'Out for Delivery')}
            </span>
          </div>
          <div style="font-size:0.84rem; color:var(--muted); margin-bottom:0.35rem;">
            Placed on ${escapeHtml(o.date)} · Est. Delivery: ${escapeHtml(o.deliveryDate)} · <strong style="color:var(--success);">${escapeHtml(o.paymentStatus)}</strong>
          </div>
          <div style="font-size:0.86rem;">
            ${o.items.map((i) => `${escapeHtml(i.title)} (${escapeHtml(i.size)}) × ${i.qty}`).join(', ')}
          </div>
          <div style="font-size:0.82rem; color:#374151; margin-top:0.3rem;">
            <strong>Deliver to:</strong> ${escapeHtml(o.address)}
            <div><a class="map-inline-link" href="${mapsUrl}" target="_blank" rel="noopener noreferrer">📍 View Delivery Location on Google Maps ↗</a></div>
          </div>
          <div style="margin-top:0.45rem; font-weight:800;">Total: ₹${o.total}</div>
          ${
            isDelivered
              ? `<div style="margin-top:0.6rem; font-size:0.82rem; color:var(--success); font-weight:600;">
                  ✓ Handover verified with Delivery OTP${o.deliveredAt ? ` on ${escapeHtml(o.deliveredAt)}` : ''}.
                </div>`
              : `<div class="delivery-otp-box">
                  <div>
                    <strong style="font-size:0.82rem; color:var(--brand);">🔐 Delivery OTP</strong>
                    <div style="font-size:0.74rem; color:var(--muted);">Share with delivery agent at handover</div>
                  </div>
                  <span class="delivery-otp-digits">${escapeHtml(otpCode)}</span>
                </div>
                <div class="delivery-verify-row">
                  <input type="text" maxlength="4" inputmode="numeric" placeholder="Enter OTP" data-delivery-input="${escapeHtml(o.id)}" />
                  <button type="button" class="btn btn-sm btn-primary" data-verify-delivery="${escapeHtml(o.id)}">Verify Delivery OTP</button>
                </div>`
          }
        </div>`;
      })
      .join('');

    body.querySelectorAll('[data-verify-delivery]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const orderId = btn.dataset.verifyDelivery;
        const input = body.querySelector(`[data-delivery-input="${orderId}"]`);
        const entered = (input ? input.value : '').trim();
        const order = state.orders.find((x) => x.id === orderId);
        if (!order) return;
        const expected = order.deliveryOtp || '4829';
        if (entered === expected) {
          order.otpVerified = true;
          order.deliveryStatus = 'Delivered';
          order.deliveredAt = new Date().toLocaleString('en-IN');
          saveToStorage(STORAGE_KEYS.ORDERS, state.orders);
          showToast(`Order #${order.id} marked as Delivered!`);
          renderOrdersModal();
        } else {
          showToast('Invalid Delivery OTP. Please check the 4-digit code.');
        }
      });
    });
  }
  openModal('listModal');
}

// ============================================================
// Global Modal Close & Header Button Bindings
// ============================================================
document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.close));
});

document.querySelectorAll('.modal-overlay, .drawer-overlay').forEach((overlay) => {
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.classList.add('hidden');
  });
});

document.getElementById('openAdminBtn').addEventListener('click', openAdminDashboard);
document.getElementById('footerAdminLink').addEventListener('click', openAdminDashboard);
document.getElementById('barUploadBtn').addEventListener('click', () => openUploadDressModal());
document.getElementById('barAdminDashBtn').addEventListener('click', openAdminDashboard);
document.getElementById('barClearSamplesBtn').addEventListener('click', () => {
  document.getElementById('adminClearSamplesBtn').click();
});
document.getElementById('openUploadBtn').addEventListener('click', () => openUploadDressModal());
document.getElementById('openAuthBtn').addEventListener('click', () => openAuthModal('login'));
document.getElementById('openOrdersBtn').addEventListener('click', renderOrdersModal);
document.getElementById('openVisualSearchBtn').addEventListener('click', () => openModal('visualSearchModal'));
document.getElementById('heroVisualSearchBtn').addEventListener('click', () => openModal('visualSearchModal'));
document.getElementById('openCartBtn').addEventListener('click', () => {
  renderCart();
  openModal('cartDrawer');
});
document.getElementById('proceedCheckoutBtn').addEventListener('click', openCheckoutModal);
document.getElementById('continueShoppingBtn').addEventListener('click', () => closeModal('checkoutModal'));
document.getElementById('shopNowBtn').addEventListener('click', () => {
  document.getElementById('catalogSection').scrollIntoView({ behavior: 'smooth' });
});

document.getElementById('openWishlistBtn').addEventListener('click', () => {
  document.getElementById('listModalTitle').textContent = 'My Wishlist';
  const body = document.getElementById('listModalBody');
  const wished = state.products.filter((p) => state.wishlist.includes(p.id));
  if (wished.length === 0) {
    body.innerHTML = `<p style="color:var(--muted);">Your wishlist is empty. Tap ♡ on any dress to save it.</p>`;
  } else {
    body.innerHTML = wished
      .map(
        (p) => `<div class="order-card" style="display:flex; align-items:center; gap:0.85rem;">
          <img src="${p.image}" alt="${escapeHtml(p.title)}" style="width:56px; height:64px; object-fit:cover; border-radius:8px;" />
          <div style="flex:1;">
            <strong>${escapeHtml(p.title)}</strong>
            <div style="font-size:0.84rem; color:var(--muted);">${escapeHtml(p.ageGroup)} Yrs · ₹${p.price}</div>
          </div>
          <button class="btn btn-sm btn-primary" data-wish-view="${escapeHtml(p.id)}">View</button>
        </div>`
      )
      .join('');
    body.querySelectorAll('[data-wish-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal('listModal');
        openProductDetail(btn.dataset.wishView);
      });
    });
  }
  openModal('listModal');
});

// ============================================================
// Initial Render
// ============================================================
updateHeaderAuthUI();
updateBadges();
renderProducts();
renderCart();
