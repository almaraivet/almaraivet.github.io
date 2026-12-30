"use strict";
const $ = s => document.querySelector(s);
let API = String(window.ALMARAIVET_API_BASE || localStorage.getItem("almaraivet-api") || "").replace(/\/+$/, "");
let token = sessionStorage.getItem("almaraivet-admin-token") || "";
let setupNeeded = false, setupTokenRequired = false;
let cache = { products: [], suppliers: [], orders: [], purchaseOrders: [], dashboard: null };
let activeTab = "dash";

function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function money(halalas) { return halalas ? (halalas / 100).toLocaleString("ar-SA", { maximumFractionDigits: 2 }) + " ر.س" : "عند الطلب"; }
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; setTimeout(() => t.hidden = true, 2600); }
function appError(msg) { $("#appError").textContent = msg || ""; }

async function api(path, opts = {}) {
  const r = await fetch(API + path, {
    method: opts.method || "GET",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && token) { logout(false); }
  if (!r.ok) throw new Error(data.error || ("خطأ " + r.status));
  return data;
}

async function init() {
  if (!API) { $("#apiSetup").hidden = false; return; }
  try {
    const st = await api("/api/admin/status");
    setupNeeded = st.setupNeeded; setupTokenRequired = st.setupTokenRequired;
  } catch (e) {
    $("#apiSetup").hidden = false;
    $("#authError").textContent = "تعذر الاتصال بنظام الإدارة: " + e.message;
    return;
  }
  if (token) {
    try { await loadAll(); showApp(); return; } catch { token = ""; sessionStorage.removeItem("almaraivet-admin-token"); }
  }
  showAuth();
}
function showAuth() {
  $("#app").hidden = true; $("#apiSetup").hidden = true; $("#authCard").hidden = false;
  $("#authTitle").textContent = setupNeeded ? "إنشاء حساب الإدارة" : "دخول الإدارة";
  $("#authHint").textContent = setupNeeded
    ? "أول مرة: اختر اسم مستخدم وكلمة مرور للدكتور. لا تشاركهما مع أحد."
    : "أدخل اسم المستخدم وكلمة المرور.";
  $("#authSubmit").textContent = setupNeeded ? "إنشاء الحساب والدخول" : "دخول";
  $("#setupTokenWrap").hidden = !(setupNeeded && setupTokenRequired);
  $("#authPass").autocomplete = setupNeeded ? "new-password" : "current-password";
}
function showApp() {
  $("#authCard").hidden = true; $("#apiSetup").hidden = true; $("#app").hidden = false;
  renderTab();
}
async function loadAll() {
  const [dash, products, suppliers, orders, pos, me] = await Promise.all([
    api("/api/admin/dashboard"), api("/api/admin/products"), api("/api/admin/suppliers"),
    api("/api/admin/orders"), api("/api/admin/purchase-orders"), api("/api/admin/me")
  ]);
  cache = { dashboard: dash, products: products.products, suppliers: suppliers.suppliers,
            orders: orders.orders, purchaseOrders: pos.purchaseOrders, me };
  $("#who").textContent = "مرحبًا " + me.username + (me.lastLoginAt ? " • آخر دخول سابق: " + me.lastLoginAt : "");
  const expCount = dash.stats.expired + dash.stats.expiring30;
  const badge = $("#expiryBadge"); badge.hidden = !expCount; badge.textContent = expCount;
}
async function reload() { appError(""); try { await loadAll(); renderTab(); } catch (e) { appError(e.message); } }
function logout(callApi = true) {
  if (callApi && token) api("/api/admin/logout", { method: "POST", body: {} }).catch(() => {});
  token = ""; sessionStorage.removeItem("almaraivet-admin-token"); showAuth();
}

$("#apiForm").addEventListener("submit", e => {
  e.preventDefault();
  API = $("#apiInput").value.trim().replace(/\/+$/, "");
  localStorage.setItem("almaraivet-api", API);
  $("#apiSetup").hidden = true; init();
});
$("#togglePw").addEventListener("click", () => {
  const p = $("#authPass"); p.type = p.type === "password" ? "text" : "password";
});
$("#authForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#authError").textContent = "";
  const body = { username: $("#authUser").value.trim(), password: $("#authPass").value };
  if (setupNeeded && setupTokenRequired) body.setupToken = $("#setupToken").value.trim();
  try {
    const r = await api(setupNeeded ? "/api/admin/setup" : "/api/admin/login", { method: "POST", body });
    token = r.token; sessionStorage.setItem("almaraivet-admin-token", token);
    setupNeeded = false;
    await loadAll(); showApp(); toast("تم تسجيل الدخول ✅");
  } catch (err) { $("#authError").textContent = err.message; }
});
$("#logoutBtn").addEventListener("click", () => logout(true));
$("#refreshBtn").addEventListener("click", reload);
$("#tabs").addEventListener("click", e => {
  const btn = e.target.closest("[data-tab]"); if (!btn) return;
  activeTab = btn.dataset.tab;
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("active", b === btn));
  renderTab();
});
function renderTab() {
  ({ dash: renderDash, products: renderProducts, expiry: renderExpiry, orders: renderOrders,
     suppliers: renderSuppliers, reports: renderReports, account: renderAccount }[activeTab] || renderDash)();
}

function stockPill(p) {
  const map = { ok: ["متوفر", "ok"], low: ["منخفض", "low"], out: ["نافد", "out"], unknown: ["لم تُدخل الكمية", "unknown"] };
  const [label, cls] = map[p.stockState] || map.unknown;
  return `<span class="pill ${cls}">${label}${p.quantity !== null ? " • " + p.quantity : ""}</span>`;
}
function productRows(list, extra = "") {
  if (!list.length) return `<p class="muted">لا توجد عناصر.</p>`;
  return `<div class="table-wrap"><table><thead><tr><th>المنتج</th><th>المخزون</th><th>سعر البيع</th><th>الانتهاء</th>${extra}</tr></thead><tbody>${
    list.map(p => `<tr><td>${p.imageUrl ? `<img class="thumb" src="${esc(p.imageUrl)}" alt="" loading="lazy">` : ""}<strong>${esc(p.name)}</strong><br><small class="muted">${esc(p.category)}${p.barcode ? " • " + esc(p.barcode) : ""}</small></td>
      <td>${stockPill(p)}<br><small class="muted">حد الطلب: ${p.reorderPoint}</small></td>
      <td>${money(p.priceHalalas)}<br><small class="muted">شراء: ${money(p.costHalalas)}</small></td>
      <td>${p.expiryDate ? esc(p.expiryDate) + `<br><small class="muted">${p.daysToExpiry < 0 ? "منتهٍ منذ " + -p.daysToExpiry + " يوم" : "بعد " + p.daysToExpiry + " يوم"}</small>` : "—"}</td>
      ${extra ? `<td><div class="actions"><button class="btn small ghost" data-edit="${p.id}">تعديل</button>
      <button class="btn small ghost" data-adjust="${p.id}">حركة مخزون</button></div></td>` : ""}</tr>`).join("")
  }</tbody></table></div>`;
}
function renderDash() {
  const d = cache.dashboard, s = d.stats, a = d.alerts;
  $("#tabBody").innerHTML = `
    <div class="stats">
      <div class="stat"><b>${s.products}</b>منتج (${s.active} ظاهر)</div>
      <div class="stat"><b>${money(s.stockValueCostHalalas)}</b>قيمة المخزون بالتكلفة</div>
      <div class="stat"><b>${money(s.stockValueSaleHalalas)}</b>قيمة المخزون بالبيع</div>
      <div class="stat warn"><b>${s.low}</b>مخزون منخفض</div>
      <div class="stat bad"><b>${s.out}</b>نافد</div>
      <div class="stat warn"><b>${s.expiring30}</b>ينتهي خلال 30 يومًا</div>
      <div class="stat bad"><b>${s.expired}</b>منتهي الصلاحية</div>
      <div class="stat"><b>${s.ordersToday}</b>طلبات اليوم (${money(s.revenueTodayHalalas)})</div>
      <div class="stat"><b>${s.unknownQty}</b>كمية لم تُدخل بعد</div>
    </div>
    <section class="card"><h3>⚠️ نواقص ونفاد</h3>${productRows([...a.out, ...a.low])}</section>
    <section class="card"><h3>⏳ قريب الانتهاء (30 يومًا) والمنتهي</h3>${productRows([...a.expired, ...a.expiring30])}</section>`;
}
function renderExpiry() {
  const a = cache.dashboard.alerts;
  const section = (title, list) => `<section class="card"><h3>${title} (${list.length})</h3>${productRows(list)}</section>`;
  $("#tabBody").innerHTML =
    section("🔴 منتهي الصلاحية", a.expired) + section("🟠 خلال 30 يومًا", a.expiring30) +
    section("🟡 31–60 يومًا", a.expiring60) + section("🟢 61–90 يومًا", a.expiring90) +
    `<p class="muted">للتصرف في منتج قريب الانتهاء: عدّله من تبويب المنتجات (تخفيض السعر) أو سجّل حركة «تالف/منتهي» عند إتلافه.</p>`;
}

let editingId = null;
function renderProducts() {
  $("#tabBody").innerHTML = `
    <section class="card">
      <h3>بحث بالباركود</h3>
      <form id="barcodeForm" class="actions">
        <input id="barcodeInput" placeholder="امسح أو اكتب الباركود / SKU" style="flex:1;min-width:180px">
        <button class="btn">بحث</button>
        <button type="button" class="btn ghost" id="scanBtn">📷 مسح بالكاميرا</button>
      </form>
      <video id="scanVideo" class="scan" hidden playsinline></video>
      <p id="scanHint" class="muted"></p>
    </section>
    <section class="card"><div class="actions" style="justify-content:space-between">
      <h3 style="margin:0">المنتجات (${cache.products.length})</h3>
      <button class="btn" id="newProductBtn">+ منتج جديد</button></div>
      <input id="productSearch" placeholder="ابحث بالاسم أو التصنيف…" style="margin:12px 0">
      <div id="productList">${productRows(cache.products, "<th>إجراءات</th>")}</div>
    </section>
    <section class="card" id="productFormCard" hidden></section>`;
  $("#newProductBtn").addEventListener("click", () => showProductForm(null));
  $("#productSearch").addEventListener("input", e => {
    const q = e.target.value.trim().toLowerCase();
    $("#productList").innerHTML = productRows(
      cache.products.filter(p => !q || p.name.toLowerCase().includes(q) || p.category.includes(q)), "<th>إجراءات</th>");
    bindProductButtons();
  });
  $("#barcodeForm").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      const r = await api("/api/admin/barcode-lookup?code=" + encodeURIComponent($("#barcodeInput").value.trim()));
      showProductForm(r.product); toast("وُجد المنتج: " + r.product.name);
    } catch (err) { appError(err.message); }
  });
  $("#scanBtn").addEventListener("click", startScan);
  bindProductButtons();
}
function bindProductButtons() {
  document.querySelectorAll("[data-edit]").forEach(b => b.addEventListener("click", () =>
    showProductForm(cache.products.find(p => p.id === Number(b.dataset.edit)))));
  document.querySelectorAll("[data-adjust]").forEach(b => b.addEventListener("click", () =>
    showAdjustForm(cache.products.find(p => p.id === Number(b.dataset.adjust)))));
}
async function startScan() {
  const video = $("#scanVideo"), hint = $("#scanHint");
  if (!("BarcodeDetector" in window) || !navigator.mediaDevices) {
    hint.textContent = "مسح الكاميرا غير مدعوم في هذا المتصفح؛ اكتب الباركود يدويًا.";
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    video.srcObject = stream; video.hidden = false; await video.play();
    hint.textContent = "وجّه الكاميرا إلى الباركود…";
    const detector = new BarcodeDetector();
    const tick = async () => {
      if (video.hidden) return;
      try {
        const codes = await detector.detect(video);
        if (codes.length) {
          $("#barcodeInput").value = codes[0].rawValue;
          stream.getTracks().forEach(t => t.stop()); video.hidden = true;
          $("#barcodeForm").requestSubmit(); return;
        }
      } catch {}
      requestAnimationFrame(tick);
    };
    tick();
  } catch { hint.textContent = "تعذر فتح الكاميرا؛ اسمح بالإذن أو اكتب الباركود يدويًا."; }
}


// Resize/compress a phone photo in-browser: max 1000px, JPEG, target < ~250KB.
async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url;
    });
    let maxDim = 1000;
    for (;;) {
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      for (const q of [0.82, 0.7, 0.58, 0.46]) {
        const data = canvas.toDataURL("image/jpeg", q);
        if (data.length <= 340000) return data;
      }
      if (maxDim <= 400) return canvas.toDataURL("image/jpeg", 0.4);
      maxDim = Math.round(maxDim * 0.75);
    }
  } finally { URL.revokeObjectURL(url); }
}
function showProductForm(p) {
  editingId = p ? p.id : null;
  const v = (k, d = "") => p ? (p[k] ?? d) : d;
  const card = $("#productFormCard"); card.hidden = false;
  card.innerHTML = `<h3>${p ? "تعديل: " + esc(p.name) : "منتج جديد"}</h3>
  <form id="productForm"><div class="grid2">
    <label>الاسم *<input name="name" required value="${esc(v("name"))}"></label>
    <label>التصنيف<input name="category" value="${esc(v("category"))}"></label>
    <label>الحيوانات (مفصولة بفواصل: cattle,sheep,camel,horse,poultry,cat,dog)
      <input name="animals" dir="ltr" value="${esc((v("animals", []) || []).join(","))}"></label>
    <label>الوحدة<input name="unit" value="${esc(v("unit", "عبوة"))}"></label>
    <label>سعر الشراء (ريال)<input name="cost" type="number" step="0.01" min="0" value="${v("costHalalas", 0) / 100}"></label>
    <label>سعر البيع (ريال، 0 = عند الطلب)<input name="price" type="number" step="0.01" min="0" value="${v("priceHalalas", 0) / 100}"></label>
    <label>الكمية (اتركها فارغة إن لم تُدخل)<input name="quantity" type="number" min="0" value="${p && p.quantity !== null ? p.quantity : ""}"></label>
    <label>حد إعادة الطلب<input name="reorderPoint" type="number" min="0" value="${v("reorderPoint", 0)}"></label>
    <label>كمية مقترحة للطلب<input name="reorderQty" type="number" min="0" value="${v("reorderQty", 0)}"></label>
    <label>المورد<select name="supplierId"><option value="">— بدون —</option>${
      cache.suppliers.map(s => `<option value="${s.id}"${p && p.supplierId === s.id ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>
    <label>تاريخ الانتهاء<input name="expiryDate" type="date" value="${esc(v("expiryDate") || "")}"></label>
    <label>رقم التشغيلة<input name="batchNo" value="${esc(v("batchNo"))}"></label>
    <label>مكان الرف<input name="shelf" value="${esc(v("shelf"))}"></label>
    <label>الباركود (اختياري)<input name="barcode" dir="ltr" value="${esc(v("barcode"))}"></label>
    <label>SKU<input name="sku" dir="ltr" value="${esc(v("sku"))}"></label>
    <div class="img-field">
      <span class="img-label">صورة المنتج (اختيارية)</span>
      <img id="imgPreview" class="img-preview" alt="معاينة صورة المنتج" ${v("imageUrl") ? `src="${esc(v("imageUrl"))}"` : "hidden"}>
      <div class="actions">
        <label class="btn ghost img-pick">📷 تصوير أو رفع صورة
          <input type="file" id="imgFile" accept="image/*" hidden></label>
        <button type="button" class="btn ghost" id="imgRemoveBtn" ${v("imageUrl") ? "" : "hidden"}>إزالة الصورة</button>
      </div>
      <p class="muted" id="imgHint">صوّر بالهاتف أو اختر من المعرض، وستُضغط الصورة تلقائيًا قبل الحفظ.</p>
      <label>أو رابط صورة (اختياري)<input name="imageUrl" id="imgUrlInput" dir="ltr" placeholder="https://…" value="${esc(String(v("imageUrl") || "").startsWith("data:") ? "" : (v("imageUrl") || ""))}"></label>
    </div>
  </div>
  <label>الوصف للعميل<textarea name="description" rows="2">${esc(v("description"))}</textarea></label>
  <label>ملاحظات داخلية<textarea name="notes" rows="2">${esc(v("notes"))}</textarea></label>
  <label><input type="checkbox" name="featured" style="width:auto" ${p && p.featured ? "checked" : ""}> منتج مميز</label>
  <label><input type="checkbox" name="requiresRx" style="width:auto" ${p && p.requiresRx ? "checked" : ""}> يتطلب وصفة/استشارة بيطرية</label>
  <label><input type="checkbox" name="active" style="width:auto" ${!p || p.active ? "checked" : ""}> ظاهر في المتجر</label>
  <div class="actions">
    <button class="btn">حفظ</button>
    ${p ? `<button type="button" class="btn ghost" id="genBarcodeBtn">توليد باركود داخلي</button>
           <button type="button" class="btn danger" id="deleteProductBtn">حذف المنتج</button>` : ""}
    <button type="button" class="btn ghost" id="cancelFormBtn">إلغاء</button>
  </div></form>`;
  card.scrollIntoView({ behavior: "smooth" });
  $("#cancelFormBtn").addEventListener("click", () => card.hidden = true);
  // undefined = keep URL field value; string = uploaded data URL; "" = removed
  let pendingImage = String(v("imageUrl") || "").startsWith("data:") ? v("imageUrl") : undefined;
  const preview = $("#imgPreview"), removeBtn = $("#imgRemoveBtn"),
        urlInput = $("#imgUrlInput"), hint = $("#imgHint");
  const showPreview = src => {
    if (src) { preview.src = src; preview.hidden = false; removeBtn.hidden = false; }
    else { preview.removeAttribute("src"); preview.hidden = true; removeBtn.hidden = true; }
  };
  $("#imgFile").addEventListener("change", async e => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { appError("الملف المختار ليس صورة؛ اختر صورة من الكاميرا أو المعرض"); return; }
    hint.textContent = "جاري ضغط الصورة…";
    try {
      pendingImage = await compressImage(file);
      urlInput.value = "";
      showPreview(pendingImage);
      hint.textContent = `الصورة جاهزة (${Math.round(pendingImage.length * 3 / 4096)}KB تقريبًا) وستظهر للعميل بعد الحفظ ✅`;
    } catch { appError("تعذر قراءة الصورة؛ جرّب صورة أخرى"); hint.textContent = ""; }
  });
  removeBtn.addEventListener("click", () => {
    pendingImage = ""; urlInput.value = ""; showPreview(null);
    hint.textContent = "ستُزال الصورة عند الحفظ.";
  });
  urlInput.addEventListener("input", () => {
    pendingImage = undefined;
    showPreview(urlInput.value.trim() || null);
  });
  if (p) {
    $("#genBarcodeBtn").addEventListener("click", async () => {
      try { const r = await api(`/api/admin/products/${p.id}/barcode`, { method: "POST", body: {} });
        toast("الباركود: " + r.barcode); await reload(); } catch (e) { appError(e.message); }
    });
    $("#deleteProductBtn").addEventListener("click", async () => {
      if (!confirm("حذف المنتج نهائيًا؟")) return;
      try { await api(`/api/admin/products/${p.id}`, { method: "DELETE" }); toast("حُذف المنتج"); await reload(); }
      catch (e) { appError(e.message); }
    });
  }
  $("#productForm").addEventListener("submit", async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const body = {
      name: f.get("name"), category: f.get("category"),
      animals: String(f.get("animals") || "").split(",").map(s => s.trim()).filter(Boolean),
      unit: f.get("unit"),
      costHalalas: Math.round(Number(f.get("cost") || 0) * 100),
      priceHalalas: Math.round(Number(f.get("price") || 0) * 100),
      quantity: f.get("quantity") === "" ? null : Number(f.get("quantity")),
      reorderPoint: Number(f.get("reorderPoint") || 0), reorderQty: Number(f.get("reorderQty") || 0),
      supplierId: f.get("supplierId") ? Number(f.get("supplierId")) : null,
      expiryDate: f.get("expiryDate") || null, batchNo: f.get("batchNo"), shelf: f.get("shelf"),
      barcode: f.get("barcode") || null, sku: f.get("sku"),
      imageUrl: pendingImage !== undefined ? (pendingImage || null) : (f.get("imageUrl") || null),
      description: f.get("description"), notes: f.get("notes"),
      featured: !!f.get("featured"), requiresRx: !!f.get("requiresRx"), active: !!f.get("active")
    };
    try {
      if (editingId) await api(`/api/admin/products/${editingId}`, { method: "PUT", body });
      else await api("/api/admin/products", { method: "POST", body });
      toast("حُفظ المنتج ويظهر للعميل فورًا ✅"); await reload();
    } catch (err) { appError(err.message); }
  });
}
function showAdjustForm(p) {
  if (!p) return;
  const card = $("#productFormCard"); card.hidden = false;
  card.innerHTML = `<h3>حركة مخزون: ${esc(p.name)}</h3>
  <p>${stockPill(p)}</p>
  <form id="adjustForm"><div class="grid2">
    <label>النوع<select name="type">
      <option value="in">وارد (شراء)</option><option value="out">صادر (بيع)</option>
      <option value="set">جرد (ضبط الكمية)</option><option value="damaged">تالف</option>
      <option value="expired">منتهي الصلاحية</option></select></label>
    <label>الكمية<input name="qty" type="number" min="0" required></label>
  </div>
  <label>السبب<input name="reason" placeholder="مثال: فاتورة شراء رقم…"></label>
  <div class="actions"><button class="btn">تسجيل الحركة</button>
  <button type="button" class="btn ghost" id="cancelAdjustBtn">إلغاء</button></div></form>`;
  card.scrollIntoView({ behavior: "smooth" });
  $("#cancelAdjustBtn").addEventListener("click", () => card.hidden = true);
  $("#adjustForm").addEventListener("submit", async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const r = await api(`/api/admin/products/${p.id}/adjust`, { method: "POST",
        body: { type: f.get("type"), qty: Number(f.get("qty")), reason: f.get("reason") } });
      toast("الكمية الآن: " + r.quantity); await reload();
    } catch (err) { appError(err.message); }
  });
}

function renderOrders() {
  const statusAr = { new: "جديد", confirmed: "مؤكد", delivered: "تم التوصيل/الاستلام", cancelled: "ملغي" };
  $("#tabBody").innerHTML = `<section class="card"><h3>طلبات العملاء (${cache.orders.length})</h3>${
    cache.orders.length ? `<div class="table-wrap"><table><thead><tr><th>#</th><th>العميل</th><th>المنتجات</th><th>الإجمالي</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>${
      cache.orders.map(o => `<tr><td>${o.id}<br><small class="muted">${esc(o.createdAt)}</small></td>
        <td><strong>${esc(o.customerName)}</strong><br><a href="https://wa.me/${esc(o.phone.replace(/\D/g, ""))}" target="_blank" rel="noopener" dir="ltr">${esc(o.phone)}</a><br><small class="muted">${esc(o.method)}${o.notes ? " • " + esc(o.notes) : ""}</small></td>
        <td>${o.items.map(i => esc(i.name) + " × " + i.qty).join("<br>")}</td>
        <td>${money(o.totalHalalas)}</td><td>${statusAr[o.status] || o.status}${o.stockDeducted ? "<br><small class='muted'>خُصم من المخزون</small>" : ""}</td>
        <td><div class="actions">
          ${o.status === "new" ? `<button class="btn small" data-order="${o.id}" data-status="confirmed">تأكيد وخصم</button>` : ""}
          ${o.status === "confirmed" ? `<button class="btn small" data-order="${o.id}" data-status="delivered">تم التسليم</button>` : ""}
          ${o.status !== "cancelled" ? `<button class="btn small danger" data-order="${o.id}" data-status="cancelled">إلغاء</button>` : ""}
        </div></td></tr>`).join("")}</tbody></table></div>`
    : `<p class="muted">لا توجد طلبات بعد. طلبات المتجر تصل هنا وتُرسل واتساب أيضًا.</p>`}</section>`;
  document.querySelectorAll("[data-order]").forEach(b => b.addEventListener("click", async () => {
    try { await api(`/api/admin/orders/${b.dataset.order}/status`, { method: "POST", body: { status: b.dataset.status } });
      toast("حُدّثت حالة الطلب"); await reload(); } catch (e) { appError(e.message); }
  }));
}

function renderSuppliers() {
  const shortages = cache.products.filter(p => ["low", "out"].includes(p.stockState));
  $("#tabBody").innerHTML = `
  <section class="card"><h3>الموردون</h3>
    ${cache.suppliers.length ? `<div class="table-wrap"><table><thead><tr><th>الاسم</th><th>الهاتف</th><th>ملاحظات</th><th></th></tr></thead><tbody>${
      cache.suppliers.map(s => `<tr><td>${esc(s.name)}</td><td dir="ltr">${esc(s.phone)}</td><td>${esc(s.notes)}</td>
      <td><button class="btn small danger" data-del-supplier="${s.id}">حذف</button></td></tr>`).join("")}</tbody></table></div>`
      : `<p class="muted">لا يوجد موردون بعد.</p>`}
    <form id="supplierForm"><div class="grid2">
      <label>اسم المورد *<input name="name" required></label>
      <label>الهاتف / واتساب<input name="phone" dir="ltr"></label></div>
      <label>ملاحظات<input name="notes"></label>
      <button class="btn">إضافة مورد</button></form>
  </section>
  <section class="card"><h3>قائمة إعادة الطلب (النواقص)</h3>${productRows(shortages)}
    <form id="poForm" style="margin-top:14px"><div class="grid2">
      <label>المورد<select name="supplierId"><option value="">— بدون —</option>${
        cache.suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></label>
      <label>ملاحظات<input name="notes"></label></div>
      <p class="muted">سيُنشأ طلب شراء بكل النواقص بالكمية المقترحة (أو حد إعادة الطلب). عند الاستلام تُضاف الكميات للمخزون.</p>
      <button class="btn" ${shortages.length ? "" : "disabled"}>إنشاء طلب شراء من النواقص</button></form>
  </section>
  <section class="card"><h3>طلبات الشراء</h3>${
    cache.purchaseOrders.length ? `<div class="table-wrap"><table><thead><tr><th>#</th><th>المورد</th><th>المنتجات</th><th>الإجمالي</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>${
      cache.purchaseOrders.map(po => `<tr><td>${po.id}</td><td>${esc(po.supplierName || "—")}</td>
        <td>${po.items.map(i => esc(i.name) + " × " + i.qty).join("<br>")}</td><td>${money(po.totalHalalas)}</td>
        <td>${{ draft: "مسودة", ordered: "مطلوب", received: "تم الاستلام", cancelled: "ملغي" }[po.status] || po.status}</td>
        <td><div class="actions">
          ${po.status === "ordered" ? `<button class="btn small" data-po="${po.id}" data-status="received">استلام في المخزون</button>` : ""}
          ${po.status !== "cancelled" ? `<button class="btn small danger" data-po="${po.id}" data-status="cancelled">إلغاء</button>` : ""}
        </div></td></tr>`).join("")}</tbody></table></div>`
    : `<p class="muted">لا توجد طلبات شراء بعد.</p>`}</section>`;
  $("#supplierForm").addEventListener("submit", async e => {
    e.preventDefault(); const f = new FormData(e.target);
    try { await api("/api/admin/suppliers", { method: "POST",
      body: { name: f.get("name"), phone: f.get("phone"), notes: f.get("notes") } });
      toast("أُضيف المورد"); await reload(); } catch (err) { appError(err.message); }
  });
  document.querySelectorAll("[data-del-supplier]").forEach(b => b.addEventListener("click", async () => {
    if (!confirm("حذف المورد؟")) return;
    try { await api(`/api/admin/suppliers/${b.dataset.delSupplier}`, { method: "DELETE" }); await reload(); }
    catch (e) { appError(e.message); }
  }));
  $("#poForm").addEventListener("submit", async e => {
    e.preventDefault(); const f = new FormData(e.target);
    try { await api("/api/admin/purchase-orders", { method: "POST", body: {
      supplierId: f.get("supplierId") ? Number(f.get("supplierId")) : null, notes: f.get("notes"),
      items: shortages.map(p => ({ productId: p.id, qty: p.reorderQty || p.reorderPoint || 1, costHalalas: p.costHalalas }))
    } }); toast("أُنشئ طلب الشراء"); await reload(); } catch (err) { appError(err.message); }
  });
  document.querySelectorAll("[data-po]").forEach(b => b.addEventListener("click", async () => {
    try { await api(`/api/admin/purchase-orders/${b.dataset.po}/status`, { method: "POST", body: { status: b.dataset.status } });
      toast("حُدّث طلب الشراء"); await reload(); } catch (e) { appError(e.message); }
  }));
}

// XLSX-BEGIN — توليد ملف Excel ‏(.xlsx) محليًا دون مكتبات خارجية
function parseCsv(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const rows = []; let row = [], field = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false; }
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = ""; rows.push(row); row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.length > 1 || (r[0] !== "" && r[0] != null));
}
const CRC_TABLE = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xFFFFFFFF;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files) { // files: [{name, data:Uint8Array}] — ZIP بلا ضغط
  const enc = new TextEncoder(), chunks = [], central = []; let offset = 0;
  const u16 = v => [v & 255, (v >>> 8) & 255];
  const u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
    const local = new Uint8Array([0x50,0x4B,3,4, 20,0, 0x00,0x08, 0,0, 0,0,0x21,0,
      ...u32(crc), ...u32(size), ...u32(size), ...u16(name.length), 0,0]);
    chunks.push(local, name, f.data);
    central.push(new Uint8Array([0x50,0x4B,1,2, 20,0, 20,0, 0x00,0x08, 0,0, 0,0,0x21,0,
      ...u32(crc), ...u32(size), ...u32(size), ...u16(name.length), 0,0, 0,0, 0,0, 0,0,
      ...u32(0), ...u32(offset)]), name);
    offset += local.length + name.length + size;
  }
  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array([0x50,0x4B,5,6, 0,0, 0,0, ...u16(files.length), ...u16(files.length),
    ...u32(centralSize), ...u32(offset), 0,0]);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let p = 0; for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}
function xmlEsc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ""); }
function colName(i) { let s = ""; i++; while (i > 0) { const m = (i - 1) % 26;
  s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function csvToXlsx(csvText, sheetName) {
  const rows = parseCsv(csvText);
  const cols = Math.max(1, ...rows.map(r => r.length));
  const widths = Array.from({ length: cols }, (_, i) => Math.min(42, Math.max(11,
    ...rows.map(r => [...String(r[i] ?? "")].length + 2))));
  const isNum = v => /^-?(0|[1-9]\d*)(\.\d+)?$/.test(v.trim());
  const body = rows.map((r, ri) => `<row r="${ri + 1}">` + Array.from({ length: cols }, (_, ci) => {
    const v = String(r[ci] ?? ""), ref = colName(ci) + (ri + 1);
    if (v === "") return `<c r="${ref}"${ri === 0 ? ' s="1"' : ""}/>`;
    if (ri > 0 && isNum(v)) return `<c r="${ref}"><v>${v.trim()}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${ri === 0 ? ' s="1"' : ""}><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
  }).join("") + "</row>").join("");
  const lastRef = colName(cols - 1) + Math.max(1, rows.length);
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>
<sheetData>${body}</sheetData><autoFilter ref="A1:${lastRef}"/></worksheet>`;
  const enc = new TextEncoder();
  const part = (name, xml) => ({ name, data: enc.encode(xml) });
  return zipStore([
    part("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    part("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    part("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEsc(String(sheetName).slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    part("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    part("xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1B7A43"/><bgColor rgb="FF1B7A43"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`),
    part("xl/worksheets/sheet1.xml", sheet)
  ]);
}
// XLSX-END

function renderReports() {
  const reports = [["inventory", "الجرد الكامل"], ["low", "النواقص والنفاد"], ["expiry", "قرب الانتهاء"],
                   ["orders", "الطلبات والمبيعات"], ["movements", "حركات المخزون"]];
  $("#tabBody").innerHTML = `<section class="card"><h3>تقارير Excel</h3>
    <div class="actions">${reports.map(([k, label]) =>
      `<button class="btn ghost" data-report="${k}">⬇ ${label} (Excel)</button>`).join("")}</div>
    <p class="muted">التقارير خاصة بالإدارة ولا تظهر للعملاء.</p></section>`;
  document.querySelectorAll("[data-report]").forEach(b => b.addEventListener("click", async () => {
    try {
      const r = await fetch(`${API}/api/admin/reports/${b.dataset.report}.csv`,
        { headers: { Authorization: "Bearer " + token } });
      if (!r.ok) throw new Error("تعذر تنزيل التقرير");
      const label = reports.find(([k]) => k === b.dataset.report)[1];
      const xlsx = csvToXlsx(await r.text(), label);
      const blob = new Blob([xlsx], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const a = document.createElement("a");
      const today = new Date().toISOString().slice(0, 10);
      a.href = URL.createObjectURL(blob);
      a.download = `تقرير-${label.replace(/\s+/g, "-")}-${today}.xlsx`; a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) { appError(e.message); }
  }));
}

function renderAccount() {
  const me = cache.me || {};
  $("#tabBody").innerHTML = `<section class="card"><h3>حساب الإدارة</h3>
    <p>اسم المستخدم: <strong dir="ltr">${esc(me.username || "")}</strong><br>
    <span class="muted">آخر دخول: ${esc(me.lastLoginAt || "—")}</span></p>
    <form id="credForm"><div class="grid2">
      <label>اسم مستخدم جديد<input name="username" dir="ltr" value="${esc(me.username || "")}"></label>
      <label>كلمة مرور جديدة (اتركها فارغة للإبقاء)<input name="newPassword" type="password" autocomplete="new-password"></label>
    </div>
    <label>كلمة المرور الحالية *<input name="currentPassword" type="password" required autocomplete="current-password"></label>
    <button class="btn">حفظ التغييرات</button></form>
    <p class="muted">عند تغيير البيانات تنتهي كل الجلسات الأخرى وتستمر جلستك الحالية.</p></section>`;
  $("#credForm").addEventListener("submit", async e => {
    e.preventDefault(); const f = new FormData(e.target);
    try {
      const r = await api("/api/admin/credentials", { method: "POST", body: {
        username: f.get("username"), newPassword: f.get("newPassword"),
        currentPassword: f.get("currentPassword") } });
      token = r.token; sessionStorage.setItem("almaraivet-admin-token", token);
      toast("حُدّث حساب الإدارة ✅"); await reload();
    } catch (err) { appError(err.message); }
  });
}

init();
