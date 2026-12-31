"use strict";
const WHATSAPP = "966552891486";
const DESC = "منتج بيطري متوفر في صيدليتنا بالهياثم. اسأل الطبيب البيطري عن الاستخدام المناسب لحيوانك.";
// Fallback catalog shown only if products.json cannot be loaded.
const FALLBACK_PRODUCTS = [
  { id: 1,  name: "Di Sodium Phosphate 100%", category: "أملاح ومعادن", animals: ["cattle","sheep","camel"], icon: "🧂" },
  { id: 2,  name: "NUTRI BIYO", category: "فيتامينات ومكملات", animals: ["cattle","sheep","poultry"], icon: "🌿" },
  { id: 3,  name: "BIOZYME", category: "دعم وعناية", animals: ["cattle","sheep","poultry"], icon: "🧬" },
  { id: 4,  name: "NUTRI E VET SEL CON", category: "فيتامينات ومكملات", animals: ["cattle","sheep","camel","poultry"], icon: "💊" },
  { id: 5,  name: "ORTEXIL", category: "دعم وعناية", animals: ["cattle","sheep"], icon: "🩺" },
  { id: 6,  name: "ORTIBIOTIC", category: "دعم وعناية", animals: ["cattle","sheep","poultry"], icon: "🛡️" },
  { id: 7,  name: "LIVERBUST", category: "دعم وعناية", animals: ["cattle","sheep","horse"], icon: "🌱" },
  { id: 8,  name: "BENTO CAL", category: "أملاح ومعادن", animals: ["cattle","sheep"], icon: "🦴" },
  { id: 9,  name: "W-ATP", category: "دعم وعناية", animals: ["cattle","sheep","horse"], icon: "⚡" },
  { id: 10, name: "E-SELO", category: "فيتامينات ومكملات", animals: ["cattle","sheep","horse"], icon: "💊" },
  { id: 11, name: "Aliveria", category: "دعم وعناية", animals: ["cattle","sheep"], icon: "🌿" },
  { id: 12, name: "D-STOP", category: "دعم وعناية", animals: ["cattle","sheep","camel"], icon: "🩺" },
  { id: 13, name: "UNI DIA STAT", category: "دعم وعناية", animals: ["cattle","sheep","camel"], icon: "🧴" },
  { id: 14, name: "Vita M", category: "فيتامينات ومكملات", animals: ["horse","cattle","sheep"], icon: "🍃" },
  { id: 15, name: "CALPHORMIN", category: "أملاح ومعادن", animals: ["horse"], icon: "🦴" },
  { id: 16, name: "STRIDE", category: "منتجات خيول", animals: ["horse"], icon: "🐎" },
  { id: 17, name: "HoofPak", category: "منتجات خيول", animals: ["horse"], icon: "🐴" },
  { id: 18, name: "StrongE", category: "منتجات خيول", animals: ["horse"], icon: "🏇" }
];

function iconFor(p) {
  if (p.icon) return p.icon;
  const a = p.animals || [];
  if (a.includes("horse")) return "🐎";
  if (a.includes("poultry")) return "🐔";
  if (a.includes("cat") || a.includes("dog") || a.includes("pets")) return "🐾";
  if ((p.category || "").includes("فيتامين")) return "💊";
  if ((p.category || "").includes("أدوية")) return "🩺";
  if ((p.category || "").includes("أعلاف")) return "🌾";
  if ((p.category || "").includes("عناية")) return "🧴";
  return "🌿";
}
function normalize(p) {
  return {
    id: Number(p.id),
    name: String(p.name || ""),
    category: String(p.category || p.cat || "منتجات بيطرية"),
    animals: Array.isArray(p.animals) ? p.animals.map(String) : [],
    description: String(p.description || DESC),
    priceHalalas: Math.max(0, Number(p.priceHalalas) || 0),
    unit: String(p.unit || ""),
    featured: !!p.featured,
    inStock: p.inStock !== false,
    requiresRx: !!p.requiresRx,
    imageUrl: p.imageUrl ? String(p.imageUrl) : null,
    icon: iconFor(p)
  };
}
let PRODUCTS = FALLBACK_PRODUCTS.map(normalize);
let CATEGORIES = ["الكل"];

function refreshCategories() {
  const seen = [];
  PRODUCTS.forEach(p => { if (p.category && !seen.includes(p.category)) seen.push(p.category); });
  CATEGORIES = ["الكل", ...seen];
  if (!CATEGORIES.includes(activeCategory)) activeCategory = "الكل";
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function priceText(p) {
  if (!p.priceHalalas) return "السعر عند الطلب";
  const riyals = p.priceHalalas / 100;
  const num = Number.isInteger(riyals) ? String(riyals) : riyals.toFixed(2).replace(/0$/, "");
  return `${num} ر.س${p.unit ? " / " + p.unit : ""}`;
}
function animalGroups(p) {
  const groups = new Set();
  (p.animals || []).forEach(a => {
    if (["cattle","sheep","goat","goats","camel","livestock"].includes(a)) groups.add("livestock");
    else if (["horse","horses"].includes(a)) groups.add("horses");
    else if (a === "poultry") groups.add("poultry");
    else if (["cat","dog","pets","pet"].includes(a)) groups.add("pets");
    else groups.add(a);
  });
  return groups;
}

let activeCategory = "الكل";
let cart = {};
try { cart = JSON.parse(localStorage.getItem("almaraivet-cart") || "{}") || {}; } catch (e) { cart = {}; }

const grid = document.getElementById("productsGrid");
const emptyState = document.getElementById("emptyState");
const resultsInfo = document.getElementById("resultsInfo");
const searchInput = document.getElementById("searchInput");
const animalFilter = document.getElementById("animalFilter");
const chipsWrap = document.getElementById("categoryChips");
const drawer = document.getElementById("cartDrawer");
const backdrop = document.getElementById("drawerBackdrop");
const cartItemsEl = document.getElementById("cartItems");
const cartEmpty = document.getElementById("cartEmpty");
const checkoutForm = document.getElementById("checkoutForm");
const cartCount = document.getElementById("cartCount");
const toast = document.getElementById("toast");
document.getElementById("year").textContent = new Date().getFullYear();

function showToast(msg) {
  toast.textContent = msg;
  toast.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { toast.hidden = true; }, 2400);
}

function renderChips() {
  chipsWrap.innerHTML = CATEGORIES.map(c =>
    `<button type="button" class="chip${c === activeCategory ? " active" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`
  ).join("");
  chipsWrap.querySelectorAll(".chip").forEach(btn => {
    btn.addEventListener("click", () => { activeCategory = btn.dataset.cat; renderChips(); renderProducts(); });
  });
}

function filteredProducts() {
  const q = searchInput.value.trim().toLowerCase();
  const animal = animalFilter.value;
  return PRODUCTS.filter(p =>
    (activeCategory === "الكل" || p.category === activeCategory) &&
    (animal === "all" || animalGroups(p).has(animal)) &&
    (!q || p.name.toLowerCase().includes(q) || p.category.includes(q) || p.description.includes(q))
  );
}

function renderProducts() {
  const list = filteredProducts();
  resultsInfo.textContent = list.length ? `عرض ${list.length} من ${PRODUCTS.length} منتجًا` : "";
  emptyState.hidden = list.length > 0;
  grid.innerHTML = list.map(p => `
    <article class="product">
      ${p.imageUrl
        ? `<img class="p-img" src="${esc(p.imageUrl)}" alt="${esc(p.name)}" loading="lazy">`
        : `<div class="p-icon" aria-hidden="true">${esc(p.icon)}</div>`}
      <span class="p-cat">${esc(p.category)}</span>
      <h3>${esc(p.name)}</h3>
      <p>${esc(p.description)}</p>
      ${p.requiresRx ? `<span class="p-rx">يتطلب استشارة/وصفة بيطرية</span>` : ""}
      <div class="p-row"><span class="p-price">${esc(priceText(p))}</span><span class="p-stock${p.inStock ? "" : " out"}">${p.inStock ? "متوفر" : "غير متوفر"}</span></div>
      <button type="button" class="add-btn" data-add="${p.id}"${p.inStock ? "" : " disabled"}>${p.inStock ? "أضف إلى السلة 🛒" : "غير متوفر حاليًا"}</button>
    </article>`).join("");
  grid.querySelectorAll("[data-add]").forEach(btn => {
    btn.addEventListener("click", () => addToCart(Number(btn.dataset.add)));
  });
}

function saveCart() {
  try { localStorage.setItem("almaraivet-cart", JSON.stringify(cart)); } catch (e) {}
}
function cartEntries() {
  return Object.entries(cart)
    .map(([id, qty]) => ({ product: PRODUCTS.find(p => p.id === Number(id)), qty }))
    .filter(e => e.product && e.qty > 0);
}
function addToCart(id) {
  const p = PRODUCTS.find(x => x.id === id);
  if (!p || !p.inStock) return;
  cart[id] = (cart[id] || 0) + 1;
  saveCart(); renderCart();
  showToast(`أُضيف ${p.name} إلى السلة ✅`);
}
function setQty(id, qty) {
  if (qty <= 0) delete cart[id]; else cart[id] = qty;
  saveCart(); renderCart();
}
function renderCart() {
  const entries = cartEntries();
  cartCount.textContent = entries.reduce((s, e) => s + e.qty, 0);
  cartEmpty.hidden = entries.length > 0;
  checkoutForm.hidden = entries.length === 0;
  cartItemsEl.innerHTML = entries.map(({ product: p, qty }) => `
    <div class="cart-item">
      ${p.imageUrl
        ? `<img class="p-img" src="${esc(p.imageUrl)}" alt="${esc(p.name)}">`
        : `<div class="p-icon" aria-hidden="true">${esc(p.icon)}</div>`}
      <div>
        <h4>${esc(p.name)}</h4>
        <span class="muted">${esc(priceText(p))}${p.inStock ? "" : " — غير متوفر حاليًا"}</span><br>
        <button type="button" class="remove-btn" data-remove="${p.id}">حذف</button>
      </div>
      <div class="qty">
        <button type="button" data-dec="${p.id}" aria-label="إنقاص الكمية">−</button>
        <strong>${qty}</strong>
        <button type="button" data-inc="${p.id}" aria-label="زيادة الكمية">+</button>
      </div>
    </div>`).join("");
  cartItemsEl.querySelectorAll("[data-inc]").forEach(b => b.addEventListener("click", () => setQty(b.dataset.inc, (cart[b.dataset.inc] || 0) + 1)));
  cartItemsEl.querySelectorAll("[data-dec]").forEach(b => b.addEventListener("click", () => setQty(b.dataset.dec, (cart[b.dataset.dec] || 0) - 1)));
  cartItemsEl.querySelectorAll("[data-remove]").forEach(b => b.addEventListener("click", () => setQty(b.dataset.remove, 0)));
}

function openCart() {
  drawer.classList.add("open");
  drawer.setAttribute("aria-hidden", "false");
  backdrop.hidden = false;
  document.body.style.overflow = "hidden";
}
function closeCart() {
  drawer.classList.remove("open");
  drawer.setAttribute("aria-hidden", "true");
  backdrop.hidden = true;
  document.body.style.overflow = "";
}
document.querySelectorAll(".cart-open").forEach(b => b.addEventListener("click", openCart));
document.getElementById("cartClose").addEventListener("click", closeCart);
backdrop.addEventListener("click", closeCart);
document.addEventListener("keydown", e => { if (e.key === "Escape") closeCart(); });

searchInput.addEventListener("input", renderProducts);
animalFilter.addEventListener("change", renderProducts);

checkoutForm.addEventListener("submit", e => {
  e.preventDefault();
  const entries = cartEntries();
  if (!entries.length) return;
  const data = new FormData(checkoutForm);
  const lines = [
    "السلام عليكم، أرغب في طلب من صيدلية المراعي الخضراء البيطرية – فرع الهياثم:",
    "",
    ...entries.map(({ product: p, qty }, i) =>
      `${i + 1}. ${p.name} × ${qty}${p.priceHalalas ? " — " + priceText(p) : ""}`),
    "",
    `الاسم: ${data.get("name")}`,
    `الجوال: ${data.get("phone")}`,
    `طريقة الاستلام: ${data.get("method")}`
  ];
  const notes = String(data.get("notes") || "").trim();
  if (notes) lines.push(`العنوان/ملاحظات: ${notes}`);
  lines.push("", "أرجو تأكيد التوفر والسعر. شكرًا لكم.");
  // Save the order in the pharmacy system too (best effort; WhatsApp still opens).
  const apiBase = String(window.ALMARAIVET_API_BASE || "").replace(/\/+$/, "");
  if (apiBase) {
    fetch(`${apiBase}/api/orders`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: data.get("name"), phone: data.get("phone"),
        method: data.get("method"), notes,
        items: entries.map(({ product: p, qty }) => ({ productId: p.id, qty }))
      })
    }).catch(() => {});
  }
  window.open(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener");
  showToast("يُفتح واتساب لإرسال طلبك 💬");
});

refreshCategories();
renderChips();
renderProducts();
renderCart();

// Live catalog from the pharmacy Cloudflare API (instant updates from admin).
// Falls back to products.json, then to the embedded catalog, if the API is unreachable.
(function loadLiveProducts() {
  if (typeof fetch !== "function") return;
  const apiBase = String(window.ALMARAIVET_API_BASE || "").replace(/\/+$/, "");
  const sources = [];
  if (apiBase) sources.push(`${apiBase}/api/products`);
  sources.push(`/products.json?t=${Math.floor(Date.now() / 900000)}`);
  const tryNext = i => {
    if (i >= sources.length) return Promise.reject(new Error("no catalog source"));
    return fetch(sources[i], { cache: "no-cache" })
      .then(r => { if (!r.ok) throw new Error(sources[i] + " " + r.status); return r.json(); })
      .catch(() => tryNext(i + 1));
  };
  tryNext(0)
    .then(data => {
      const list = Array.isArray(data) ? data : data.products;
      if (!Array.isArray(list) || !list.length) return;
      PRODUCTS = list.map(normalize).filter(p => p.id && p.name);
      if (!PRODUCTS.length) { PRODUCTS = FALLBACK_PRODUCTS.map(normalize); return; }
      refreshCategories();
      renderChips();
      renderProducts();
      renderCart();
    })
    .catch(() => { /* keep fallback catalog */ });
})();

/* ===== لمسة 3D خفيفة: ميلان بطاقة الواجهة + ظهور تدريجي ===== */
(function initFx() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return;
  document.documentElement.classList.add("fx-on");

  // ظهور تدريجي للبطاقات والأقسام عند التمرير
  const io = ("IntersectionObserver" in window) ? new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -4% 0px" }) : null;
  function watchReveal(scope) {
    (scope || document).querySelectorAll(
      ".product,.card,.trust div,.gallery figure,.contact-card,.faq details,.section-head,.medical-note"
    ).forEach((el, i) => {
      if (el.classList.contains("reveal")) return;
      el.classList.add("reveal");
      el.style.transitionDelay = Math.min(i % 8, 7) * 55 + "ms";
      if (io) io.observe(el); else el.classList.add("in");
    });
  }
  watchReveal(document);
  // منتجات جديدة بعد البحث/التصفية/التحميل الحي
  if (grid && "MutationObserver" in window) {
    new MutationObserver(() => watchReveal(grid)).observe(grid, { childList: true });
  }

  // بارالاكس واضح مع التمرير: الصورة أبطأ، والبطاقة تميل وترتفع (خصوصًا على الموبايل)
  const hero = document.querySelector(".hero");
  const heroCard = document.querySelector(".hero-card");
  let scrollRaf = 0;
  function onScrollFx() {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      const y = Math.min(window.scrollY, 700);
      if (hero) hero.style.setProperty("--hero-shift", (y * 0.22).toFixed(1) + "px");
      if (heroCard && window.innerWidth < 760) {
        const p = Math.min(y / 420, 1);
        heroCard.style.setProperty("--scroll-rx", (p * 7).toFixed(2) + "deg");
        heroCard.style.setProperty("--scroll-lift", (-p * 16).toFixed(1) + "px");
      }
    });
  }
  window.addEventListener("scroll", onScrollFx, { passive: true });
  onScrollFx();

  // ميلان 3D أوضح لبطاقة الواجهة مع المؤشر (كمبيوتر)
  const fine = window.matchMedia("(hover:hover) and (pointer:fine)").matches;
  if (!heroCard || !fine || window.innerWidth < 760) return;
  let raf = 0;
  heroCard.addEventListener("pointermove", e => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const r = heroCard.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      heroCard.classList.add("tilting");
      heroCard.style.transform =
        `perspective(1000px) rotateY(${((x - .5) * 13).toFixed(2)}deg) rotateX(${((.5 - y) * 11).toFixed(2)}deg) translateY(-8px) scale(1.01)`;
      heroCard.style.setProperty("--mx", (x * 100).toFixed(1) + "%");
      heroCard.style.setProperty("--my", (y * 100).toFixed(1) + "%");
    });
  });
  heroCard.addEventListener("pointerleave", () => {
    heroCard.classList.remove("tilting");
    heroCard.style.transform = "";
  });

  // ميلان بطاقات المنتجات والخدمات مع المؤشر (كمبيوتر)
  document.addEventListener("pointermove", e => {
    const card = e.target.closest && e.target.closest(".product,.card");
    document.querySelectorAll(".product.tilting,.card.tilting").forEach(el => {
      if (el !== card) { el.classList.remove("tilting"); el.style.transform = ""; }
    });
    if (!card) return;
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    card.classList.add("tilting");
    card.style.transform =
      `perspective(800px) rotateY(${((x - .5) * 11).toFixed(2)}deg) rotateX(${((.5 - y) * 10).toFixed(2)}deg) translateY(-9px) scale(1.02)`;
  }, { passive: true });
})();
