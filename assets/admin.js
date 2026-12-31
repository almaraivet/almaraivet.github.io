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
  // حقل رمز الإعداد لا يوجد في الصفحة أصلًا؛ يُنشأ فقط عند إنشاء أول حساب إن طُلب.
  const oldWrap = $("#setupTokenWrap"); if (oldWrap) oldWrap.remove();
  if (setupNeeded && setupTokenRequired) {
    const wrap = document.createElement("label");
    wrap.id = "setupTokenWrap";
    wrap.textContent = "رمز الإعداد ";
    const inp = document.createElement("input");
    inp.id = "setupToken"; inp.autocomplete = "off"; inp.required = true;
    wrap.appendChild(inp);
    $("#authError").before(wrap);
  }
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
  if (setupNeeded && setupTokenRequired) body.setupToken = ($("#setupToken")?.value || "").trim();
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
    <section class="card">
      <h3>استيراد المنتجات من Excel</h3>
      <p class="muted">نزّل القالب، املأه، ثم ارفعه هنا. ستظهر معاينة بالأخطاء قبل تطبيق أي شيء، والخانات الفارغة لا تمسح بيانات موجودة.</p>
      <div class="actions">
        <button class="btn ghost" id="templateBtn">⬇ تنزيل قالب Excel</button>
        <label class="btn img-pick">⬆ رفع ملف Excel
          <input type="file" id="importFile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label>
        <select id="importMode" style="width:auto">
          <option value="upsert">تحديث الموجود وإضافة الجديد</option>
          <option value="newOnly">إضافة الجديد فقط</option>
        </select>
      </div>
      <div id="importPreview"></div>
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
  bindImport();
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
function rowsToXlsx(sheets) {
  const enc = new TextEncoder();
  const part = (name, xml) => ({ name, data: enc.encode(xml) });
  const isNum = v => /^-?(0|[1-9]\d*)(\.\d+)?$/.test(String(v).trim());
  const sheetXml = rows => {
    const cols = Math.max(1, ...rows.map(r => r.length));
    const widths = Array.from({ length: cols }, (_, i) => Math.min(42, Math.max(11,
      ...rows.map(r => [...String(r[i] ?? "")].length + 2))));
    const body = rows.map((r, ri) => `<row r="${ri + 1}">` + Array.from({ length: cols }, (_, ci) => {
      const v = r[ci] ?? "", ref = colName(ci) + (ri + 1);
      if (v === "") return `<c r="${ref}"${ri === 0 ? ' s="1"' : ""}/>`;
      if (ri > 0 && typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
      if (ri > 0 && isNum(v)) return `<c r="${ref}"><v>${String(v).trim()}</v></c>`;
      return `<c r="${ref}" t="inlineStr"${ri === 0 ? ' s="1"' : ""}><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
    }).join("") + "</row>").join("");
    const lastRef = colName(cols - 1) + Math.max(1, rows.length);
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>
<sheetData>${body}</sheetData><autoFilter ref="A1:${lastRef}"/></worksheet>`;
  };
  const overrides = sheets.map((_, i) =>
    `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("");
  const sheetTags = sheets.map((sh, i) =>
    `<sheet name="${xmlEsc(String(sh.name).slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("");
  const relTags = sheets.map((_, i) =>
    `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
    `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`;
  return zipStore([
    part("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${overrides}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    part("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    part("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetTags}</sheets></workbook>`),
    part("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relTags}</Relationships>`),
    part("xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1B7A43"/><bgColor rgb="FF1B7A43"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`),
    ...sheets.map((sh, i) => part(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sh.rows)))
  ]);
}
function csvToXlsx(csvText, sheetName) {
  return rowsToXlsx([{ name: sheetName, rows: parseCsv(csvText) }]);
}
// XLSX-END

// IMPORT-BEGIN — استيراد منتجات من Excel ‏(.xlsx) محليًا دون مكتبات خارجية
const IMPORT_COLUMNS = [
  ["اسم المنتج", "name"], ["التصنيف", "category"], ["الحيوانات", "animals"],
  ["الوصف", "description"], ["سعر الشراء", "costHalalas"], ["سعر البيع", "priceHalalas"],
  ["الكمية", "quantity"], ["حد إعادة الطلب", "reorderPoint"], ["الوحدة", "unit"],
  ["المورد", "supplierName"], ["تاريخ الانتهاء", "expiryDate"], ["رقم التشغيلة", "batchNo"],
  ["مكان الرف", "shelf"], ["الباركود", "barcode"], ["SKU", "sku"],
  ["مميز", "featured"], ["يتطلب وصفة", "requiresRx"], ["ظاهر في المتجر", "active"]
];
const IMPORT_EXAMPLE = ["منتج مثال — احذف هذا الصف", "مكملات غذائية", "أبقار، أغنام",
  "وصف قصير يظهر للعميل", 10.5, 15, 20, 5, "عبوة", "اسم المورد", "2027-12-31",
  "BATCH-1", "رف 1", "", "EXAMPLE-001", "لا", "لا", "نعم"];
function importTemplateXlsx() {
  return rowsToXlsx([
    { name: "المنتجات", rows: [IMPORT_COLUMNS.map(c => c[0]), IMPORT_EXAMPLE] },
    { name: "شرح", rows: [
      ["الشرح", "التفاصيل"],
      ["طريقة الاستخدام", "املأ ورقة «المنتجات» صفًا لكل منتج، واحذف صف المثال، ثم ارفع الملف من صفحة الإدارة."],
      ["اسم المنتج", "مطلوب في كل صف."],
      ["التحديث أو الإضافة", "يُطابَق المنتج الموجود بـ SKU أو الباركود أو الاسم؛ إن لم يوجد يُضاف كمنتج جديد."],
      ["الخانات الفارغة", "اترك الخانة فارغة إن لم ترد تغييرها؛ الفراغ لا يمسح بيانات موجودة."],
      ["الأسعار", "بالريال السعودي، مثال 15.50. سعر البيع 0 يعني «السعر عند الطلب»."],
      ["الكمية", "الكمية الحالية المضبوطة في المخزون، وتُسجل حركة مخزون عند تغيّرها."],
      ["الحيوانات", "اكتبها مفصولة بفواصل: أبقار، أغنام، إبل، خيول، دواجن، قطط، كلاب."],
      ["تاريخ الانتهاء", "بصيغة YYYY-MM-DD مثال 2027-12-31، أو تاريخ Excel عادي."],
      ["الباركود وSKU", "اختياريان، لكنهما الأفضل للمطابقة الدقيقة عند التحديث."],
      ["مميز / يتطلب وصفة / ظاهر في المتجر", "اكتب نعم أو لا."],
      ["الحد الأقصى", "500 منتج في الملف الواحد."]
    ] }
  ]);
}
function xmlDecode(s) {
  return String(s).replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
async function unzipEntries(buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 22 - 65536; i--)
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("الملف ليس ملف Excel ‏(.xlsx) صالحًا");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOff = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.slice(p + 46, p + 46 + nameLen));
    const lNameLen = view.getUint16(localOff + 26, true);
    const lExtraLen = view.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const comp = bytes.slice(dataStart, dataStart + compSize);
    let data;
    if (method === 0) data = comp;
    else if (method === 8) {
      const stream = new Blob([comp]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      data = new Uint8Array(await new Response(stream).arrayBuffer());
    } else throw new Error("طريقة ضغط غير مدعومة داخل ملف Excel");
    entries.set(name, data);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}
async function parseXlsx(buffer) {
  const entries = await unzipEntries(buffer);
  const text = name => entries.has(name) ? new TextDecoder().decode(entries.get(name)) : "";
  const shared = [];
  const ssXml = text("xl/sharedStrings.xml");
  if (ssXml) for (const si of ssXml.match(/<si>[\s\S]*?<\/si>/g) || [])
    shared.push([...si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => xmlDecode(m[1])).join(""));
  // pick sheet named «المنتجات» if present, else first sheet
  let sheetPath = "xl/worksheets/sheet1.xml";
  const wb = text("xl/workbook.xml"), rels = text("xl/_rels/workbook.xml.rels");
  const relMap = {};
  for (const m of rels.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) relMap[m[1]] = m[2];
  const sheets = [...wb.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)]
    .map(m => ({ name: xmlDecode(m[1]), target: relMap[m[2]] || "" }));
  const chosen = sheets.find(x => x.name === "المنتجات") || sheets[0];
  if (chosen && chosen.target)
    sheetPath = chosen.target.startsWith("/") ? chosen.target.slice(1)
      : chosen.target.startsWith("xl/") ? chosen.target : "xl/" + chosen.target.replace(/^\.\//, "");
  const sheetXml = text(sheetPath) || text("xl/worksheets/sheet1.xml");
  if (!sheetXml) throw new Error("لم يُعثر على ورقة بيانات داخل ملف Excel");
  const colIndex = ref => { let n = 0; for (const ch of ref.match(/^[A-Z]+/)[0])
    n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  const rows = [];
  for (const rowMatch of sheetXml.matchAll(/<row[^>]*?(?:\sr="(\d+)")?[^>]*>([\s\S]*?)<\/row>/g)) {
    const rowNo = Number(rowMatch[1]) || rows.length + 1;
    const cells = [];
    for (const c of rowMatch[2].matchAll(/<c\s+([^>]*?)\/>|<c\s+([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = c[1] || c[2] || "", inner = c[3] || "";
      const ref = (attrs.match(/(?:^|\s)r="([A-Z]+\d+)"/) || [])[1];
      if (!ref) continue;
      const type = (attrs.match(/(?:^|\s)t="([^"]+)"/) || [])[1] || "";
      let value = "";
      if (type === "inlineStr")
        value = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => xmlDecode(m[1])).join("");
      else {
        const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        if (v !== undefined) {
          if (type === "s") value = shared[Number(v)] ?? "";
          else if (type === "b") value = v === "1";
          else if (type === "str" || type === "e") value = xmlDecode(v);
          else value = Number(v);
        }
      }
      cells[colIndex(ref)] = value;
    }
    rows.push({ rowNumber: rowNo, cells });
  }
  return rows;
}
function normDigits(v) {
  return String(v ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/٫/g, ".").replace(/٬/g, ",");
}
const ANIMAL_MAP = { "أبقار": "cattle", "ابقار": "cattle", "cattle": "cattle", "أغنام": "sheep",
  "اغنام": "sheep", "sheep": "sheep", "إبل": "camel", "ابل": "camel", "جمال": "camel", "camel": "camel",
  "خيول": "horse", "horse": "horse", "دواجن": "poultry", "poultry": "poultry",
  "قطط": "cat", "cat": "cat", "كلاب": "dog", "dog": "dog" };
function excelSerialToDate(serial) {
  const ms = Math.round((serial - 25569) * 86400e3);
  const d = new Date(ms);
  return isNaN(d) ? null : d.toISOString().slice(0, 10);
}
function sheetToImport(parsedRows) {
  const nonEmpty = parsedRows.filter(r => r.cells.some(c => String(c ?? "").trim() !== ""));
  if (!nonEmpty.length) return { headerError: "الملف فارغ؛ املأ ورقة «المنتجات» ثم ارفعها", rows: [], exampleSkipped: 0 };
  const header = nonEmpty[0].cells.map(c => String(c ?? "").trim());
  const colFor = {};
  IMPORT_COLUMNS.forEach(([label, key]) => { const i = header.indexOf(label); if (i >= 0) colFor[key] = i; });
  if (colFor.name === undefined)
    return { headerError: "لم يُعثر على عمود «اسم المنتج»؛ استخدم قالب Excel الجاهز دون تغيير أسماء الأعمدة", rows: [], exampleSkipped: 0 };
  const rows = []; let exampleSkipped = 0;
  for (const r of nonEmpty.slice(1)) {
    const get = key => colFor[key] === undefined ? "" : (r.cells[colFor[key]] ?? "");
    if (String(get("sku")).trim() === "EXAMPLE-001") { exampleSkipped++; continue; }
    const fields = {}, errors = [];
    const putText = (key, label, max) => {
      const v = String(get(key) ?? "").trim();
      if (!v) return;
      if (v.length > max) errors.push(`${label}: النص طويل جدًا`);
      else fields[key] = v;
    };
    putText("name", "اسم المنتج", 200);
    if (!fields.name) errors.push("اسم المنتج مطلوب");
    putText("category", "التصنيف", 120); putText("description", "الوصف", 1000);
    putText("unit", "الوحدة", 40); putText("supplierName", "المورد", 160);
    putText("batchNo", "رقم التشغيلة", 80); putText("shelf", "مكان الرف", 80);
    // barcode/SKU may arrive as numbers; keep them as plain text without exponent
    for (const [key, label] of [["barcode", "الباركود"], ["sku", "SKU"]]) {
      const raw = get(key);
      const v = typeof raw === "number" ? String(Math.trunc(raw)) : String(raw ?? "").trim();
      if (v) { if (v.length > 64) errors.push(`${label}: طويل جدًا`); else fields[key] = v; }
    }
    const animalsRaw = String(get("animals") ?? "").trim();
    if (animalsRaw) {
      const list = animalsRaw.split(/[,،\/]/).map(x => x.trim()).filter(Boolean);
      const mapped = list.map(x => ANIMAL_MAP[x.toLowerCase()] || ANIMAL_MAP[x]);
      if (mapped.some(x => !x)) errors.push("الحيوانات: اكتب أبقار، أغنام، إبل، خيول، دواجن، قطط، كلاب");
      else fields.animals = [...new Set(mapped)];
    }
    const putMoney = (key, label) => {
      const raw = get(key); if (raw === "" || raw === null) return;
      const n = typeof raw === "number" ? raw : Number(normDigits(raw).replace(/[,\s]/g, "").replace(/ر\.?س/g, ""));
      if (!Number.isFinite(n) || n < 0 || n > 1000000) errors.push(`${label}: رقم غير صالح بالريال`);
      else fields[key] = Math.round(n * 100);
    };
    putMoney("costHalalas", "سعر الشراء"); putMoney("priceHalalas", "سعر البيع");
    const putInt = (key, label) => {
      const raw = get(key); if (raw === "" || raw === null) return;
      const n = typeof raw === "number" ? raw : Number(normDigits(raw).replace(/[,\s]/g, ""));
      if (!Number.isInteger(n) || n < 0 || n > 1000000) errors.push(`${label}: يجب أن يكون عددًا صحيحًا غير سالب`);
      else fields[key] = n;
    };
    putInt("quantity", "الكمية"); putInt("reorderPoint", "حد إعادة الطلب");
    const expRaw = get("expiryDate");
    if (expRaw !== "" && expRaw !== null) {
      let date = null;
      if (typeof expRaw === "number") date = excelSerialToDate(expRaw);
      else {
        const t = normDigits(expRaw).trim().replace(/\//g, "-");
        const m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (m) date = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
      }
      const d = date ? new Date(date + "T00:00:00Z") : null;
      if (!d || isNaN(d) || d.toISOString().slice(0, 10) !== date)
        errors.push("تاريخ الانتهاء: استخدم صيغة YYYY-MM-DD");
      else fields.expiryDate = date;
    }
    const putBool = (key, label) => {
      const raw = get(key); if (raw === "" || raw === null) return;
      if (typeof raw === "boolean") { fields[key] = raw; return; }
      const t = normDigits(raw).trim().toLowerCase();
      if (["نعم", "yes", "true", "1", "✓"].includes(t)) fields[key] = true;
      else if (["لا", "no", "false", "0"].includes(t)) fields[key] = false;
      else errors.push(`${label}: اكتب نعم أو لا`);
    };
    putBool("featured", "مميز"); putBool("requiresRx", "يتطلب وصفة"); putBool("active", "ظاهر في المتجر");
    rows.push({ rowNumber: r.rowNumber, fields, errors });
  }
  if (rows.length > 500)
    return { headerError: "الحد الأقصى 500 منتج في الملف الواحد؛ قسّم الملف وحاول مجددًا", rows: [], exampleSkipped };
  return { headerError: null, rows, exampleSkipped };
}
function previewImport(rows, products, mode) {
  const norm = v => String(v ?? "").trim().toLowerCase();
  const bySku = new Map(), byBarcode = new Map(), byName = new Map();
  for (const p of products) {
    if (p.sku) bySku.set(norm(p.sku), p);
    if (p.barcode) byBarcode.set(norm(p.barcode), p);
    byName.set(norm(p.name), p);
  }
  const seen = new Map();
  return rows.map(row => {
    const errors = [...row.errors], f = row.fields;
    for (const [kind, val, label] of [["sku", f.sku, "SKU"], ["barcode", f.barcode, "الباركود"], ["name", f.name, "الاسم"]]) {
      const key = kind + ":" + norm(val);
      if (val && seen.has(key)) errors.push(`${label} مكرر داخل الملف مع الصف ${seen.get(key)}`);
      else if (val) seen.set(key, row.rowNumber);
    }
    const matches = new Map();
    if (f.sku && bySku.has(norm(f.sku))) matches.set(bySku.get(norm(f.sku)).id, bySku.get(norm(f.sku)));
    if (f.barcode && byBarcode.has(norm(f.barcode))) matches.set(byBarcode.get(norm(f.barcode)).id, byBarcode.get(norm(f.barcode)));
    if (f.name && byName.has(norm(f.name))) matches.set(byName.get(norm(f.name)).id, byName.get(norm(f.name)));
    if (matches.size > 1) errors.push("الاسم وSKU والباركود يشيرون إلى منتجات مختلفة");
    const existing = matches.size === 1 ? [...matches.values()][0] : null;
    if (f.barcode) {
      const owner = byBarcode.get(norm(f.barcode));
      if (owner && (!existing || owner.id !== existing.id)) errors.push("هذا الباركود مستخدم لمنتج آخر");
    }
    const action = errors.length ? "error" : existing ? (mode === "newOnly" ? "skip" : "update") : "create";
    return { ...row, errors, action, existingName: existing ? existing.name : null };
  });
}
// IMPORT-END

let importState = null;
function bindImport() {
  $("#templateBtn").addEventListener("click", () => {
    const blob = new Blob([importTemplateXlsx()],
      { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "قالب-منتجات-الصيدلية.xlsx"; a.click();
    URL.revokeObjectURL(a.href);
  });
  $("#importMode").addEventListener("change", () => { if (importState) renderImportPreview(); });
  $("#importFile").addEventListener("change", async e => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    appError("");
    if (!/\.xlsx$/i.test(file.name)) { appError("اختر ملف Excel بصيغة .xlsx"); return; }
    if (file.size > 5 * 1024 * 1024) { appError("الملف كبير جدًا؛ الحد الأقصى 5MB"); return; }
    $("#importPreview").innerHTML = `<p class="muted">جاري قراءة الملف…</p>`;
    try {
      const parsed = sheetToImport(await parseXlsx(await file.arrayBuffer()));
      importState = { ...parsed, fileName: file.name };
      renderImportPreview();
    } catch (err) {
      importState = null;
      $("#importPreview").innerHTML = "";
      appError("تعذر قراءة ملف Excel: " + err.message);
    }
  });
}
function renderImportPreview() {
  const box = $("#importPreview");
  if (!importState) { box.innerHTML = ""; return; }
  if (importState.headerError) {
    box.innerHTML = `<p class="error">${esc(importState.headerError)}</p>`; return;
  }
  const mode = $("#importMode").value;
  const items = previewImport(importState.rows, cache.products, mode);
  importState.items = items;
  const count = a => items.filter(x => x.action === a).length;
  const actionAr = { create: "منتج جديد", update: "تحديث موجود", skip: "تخطي (موجود)", error: "خطأ" };
  const applicable = count("create") + count("update");
  box.innerHTML = `
    <p><strong>معاينة «${esc(importState.fileName)}»:</strong>
    ${items.length} صف — جديد: ${count("create")}، تحديث: ${count("update")}،
    تخطي: ${count("skip")}، أخطاء: ${count("error")}
    ${importState.exampleSkipped ? `، وتُخطي صف المثال (${importState.exampleSkipped})` : ""}.
    لن يُطبق شيء حتى تضغط تأكيد الاستيراد، والصفوف الخاطئة لن تُطبق.</p>
    <div class="table-wrap"><table><thead><tr><th>الصف</th><th>المنتج</th><th>الإجراء</th><th>ملاحظات</th></tr></thead>
    <tbody>${items.map(x => `<tr><td>${x.rowNumber}</td><td>${esc(x.fields.name || "—")}</td>
      <td>${actionAr[x.action]}${x.existingName && x.action !== "create" ? `<br><small class="muted">${esc(x.existingName)}</small>` : ""}</td>
      <td>${x.errors.length ? `<span class="error">${x.errors.map(esc).join("<br>")}</span>` : "—"}</td></tr>`).join("")}
    </tbody></table></div>
    <div class="actions" style="margin-top:12px">
      <button class="btn" id="confirmImportBtn" ${applicable ? "" : "disabled"}>تأكيد الاستيراد (${applicable} منتج)</button>
      <button class="btn ghost" id="cancelImportBtn">إلغاء</button>
    </div>`;
  $("#cancelImportBtn").addEventListener("click", () => { importState = null; box.innerHTML = ""; });
  $("#confirmImportBtn").addEventListener("click", async () => {
    const rows = items.filter(x => ["create", "update"].includes(x.action))
      .map(x => ({ rowNumber: x.rowNumber, fields: x.fields }));
    if (!rows.length) return;
    const btn = $("#confirmImportBtn"); btn.disabled = true; btn.textContent = "جاري الاستيراد…";
    try {
      const r = await api("/api/admin/products/import", { method: "POST", body: { mode, rows } });
      importState = null;
      toast(`تم الاستيراد ✅ جديد: ${r.created}، تحديث: ${r.updated}، تخطي: ${r.skipped}`);
      await reload();
    } catch (err) {
      btn.disabled = false; btn.textContent = "تأكيد الاستيراد";
      appError(err.message);
    }
  });
}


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
