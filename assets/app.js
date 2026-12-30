"use strict";
const WHATSAPP = "966552891486";
const CATEGORIES = ["الكل", "فيتامينات ومكملات", "أملاح ومعادن", "دعم وعناية", "منتجات خيول"];
const DESC = "منتج بيطري متوفر في صيدليتنا بالهياثم. اسأل الطبيب البيطري عن الاستخدام المناسب لحيوانك.";
const PRODUCTS = [
  { id: 1,  name: "Di Sodium Phosphate 100%", cat: "أملاح ومعادن", animal: "livestock", icon: "🧂" },
  { id: 2,  name: "NUTRI BIYO", cat: "فيتامينات ومكملات", animal: "livestock", icon: "🌿" },
  { id: 3,  name: "BIOZYME", cat: "دعم وعناية", animal: "livestock", icon: "🧬" },
  { id: 4,  name: "NUTRI E VET SEL CON", cat: "فيتامينات ومكملات", animal: "livestock", icon: "💊" },
  { id: 5,  name: "ORTEXIL", cat: "دعم وعناية", animal: "livestock", icon: "🩺" },
  { id: 6,  name: "ORTIBIOTIC", cat: "دعم وعناية", animal: "livestock", icon: "🛡️" },
  { id: 7,  name: "LIVERBUST", cat: "دعم وعناية", animal: "livestock", icon: "🌱" },
  { id: 8,  name: "BENTO CAL", cat: "أملاح ومعادن", animal: "livestock", icon: "🦴" },
  { id: 9,  name: "W-ATP", cat: "دعم وعناية", animal: "livestock", icon: "⚡" },
  { id: 10, name: "E-SELO", cat: "فيتامينات ومكملات", animal: "livestock", icon: "💊" },
  { id: 11, name: "Aliveria", cat: "دعم وعناية", animal: "livestock", icon: "🌿" },
  { id: 12, name: "D-STOP", cat: "دعم وعناية", animal: "livestock", icon: "🩺" },
  { id: 13, name: "UNI DIA STAT", cat: "دعم وعناية", animal: "livestock", icon: "🧴" },
  { id: 14, name: "Vita M", cat: "فيتامينات ومكملات", animal: "livestock", icon: "🍃" },
  { id: 15, name: "CALPHORMIN", cat: "أملاح ومعادن", animal: "livestock", icon: "🦴" },
  { id: 16, name: "STRIDE", cat: "منتجات خيول", animal: "horses", icon: "🐎" },
  { id: 17, name: "HoofPak", cat: "منتجات خيول", animal: "horses", icon: "🐴" },
  { id: 18, name: "StrongE", cat: "منتجات خيول", animal: "horses", icon: "🏇" }
];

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
    `<button type="button" class="chip${c === activeCategory ? " active" : ""}" data-cat="${c}">${c}</button>`
  ).join("");
  chipsWrap.querySelectorAll(".chip").forEach(btn => {
    btn.addEventListener("click", () => { activeCategory = btn.dataset.cat; renderChips(); renderProducts(); });
  });
}

function filteredProducts() {
  const q = searchInput.value.trim().toLowerCase();
  const animal = animalFilter.value;
  return PRODUCTS.filter(p =>
    (activeCategory === "الكل" || p.cat === activeCategory) &&
    (animal === "all" || p.animal === animal) &&
    (!q || p.name.toLowerCase().includes(q) || p.cat.includes(q))
  );
}

function renderProducts() {
  const list = filteredProducts();
  resultsInfo.textContent = list.length ? `عرض ${list.length} من ${PRODUCTS.length} منتجًا` : "";
  emptyState.hidden = list.length > 0;
  grid.innerHTML = list.map(p => `
    <article class="product">
      <div class="p-icon" aria-hidden="true">${p.icon}</div>
      <span class="p-cat">${p.cat}</span>
      <h3>${p.name}</h3>
      <p>${DESC}</p>
      <div class="p-row"><span class="p-price">السعر عند الطلب</span><span class="p-stock">متوفر</span></div>
      <button type="button" class="add-btn" data-add="${p.id}">أضف إلى السلة 🛒</button>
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
  cart[id] = (cart[id] || 0) + 1;
  saveCart(); renderCart();
  const p = PRODUCTS.find(x => x.id === id);
  showToast(`أُضيف ${p ? p.name : "المنتج"} إلى السلة ✅`);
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
      <div class="p-icon" aria-hidden="true">${p.icon}</div>
      <div>
        <h4>${p.name}</h4>
        <span class="muted">السعر عند الطلب</span><br>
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
    ...entries.map(({ product: p, qty }, i) => `${i + 1}. ${p.name} × ${qty}`),
    "",
    `الاسم: ${data.get("name")}`,
    `الجوال: ${data.get("phone")}`,
    `طريقة الاستلام: ${data.get("method")}`
  ];
  const notes = String(data.get("notes") || "").trim();
  if (notes) lines.push(`العنوان/ملاحظات: ${notes}`);
  lines.push("", "أرجو تأكيد التوفر والسعر. شكرًا لكم.");
  window.open(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener");
  showToast("يُفتح واتساب لإرسال طلبك 💬");
});

renderChips();
renderProducts();
renderCart();
