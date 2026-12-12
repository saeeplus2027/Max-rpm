// Load Firebase dynamically so a temporary CDN/network failure cannot stop
// the admin navigation and other local UI controls from responding.
let initializeApp, getAuth, initializeAuth, indexedDBLocalPersistence, onAuthStateChanged, createUserWithEmailAndPassword,
    signInWithEmailAndPassword, updateProfile, GoogleAuthProvider, signInWithPopup,
    signInWithRedirect, getRedirectResult, sendPasswordResetEmail, signOut,
    browserPopupRedirectResolver, browserLocalPersistence,
    getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc,
    deleteDoc, onSnapshot, serverTimestamp, getStorage, ref, uploadBytes,
    getDownloadURL, deleteObject;
import { firebaseConfig } from './firebase-config.js';

const configured = firebaseConfig.apiKey !== 'YOUR_API_KEY' && firebaseConfig.projectId !== 'YOUR_PROJECT_ID';
const $ = id => document.getElementById(id);
let auth, db, storage, currentUser = null, isAdmin = false, carsCache = [], settings = {};
const MAX_PRODUCTS = 50;
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const defaults = {
  hours: ['السبت | 9:00 صباحاً - 6:00 مساءً','الأحد | 9:00 صباحاً - 6:00 مساءً','الاثنين | 9:00 صباحاً - 6:00 مساءً','الثلاثاء | 9:00 صباحاً - 6:00 مساءً','الأربعاء | 9:00 صباحاً - 6:00 مساءً','الخميس | 9:00 صباحاً - 6:00 مساءً','الجمعة | مغلق'],
  phone:'', instagram:'', facebook:'', maps:''
};
settings = {...defaults};
const isAdminRoute = document.body.classList.contains('admin-page') || /(?:^|\/)admin\.html$/i.test(location.pathname);
if (isAdminRoute && $('adminShell')) $('adminShell').classList.add('admin-locked');

function toast(message, ms = 3500) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), ms);
}
function show(id) { $(id)?.classList.remove('hidden'); }
function hide(id) { $(id)?.classList.add('hidden'); }
function esc(value='') {
  return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => hide(b.dataset.close)));
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) hide(m.id); }));
if ($('year')) $('year').textContent = new Date().getFullYear();
if ($('menuBtn')) $('menuBtn').onclick = () => document.querySelector('nav')?.classList.toggle('open');
if ($('loginOpen')) $('loginOpen').onclick = () => show('authModal');
if ($('contactToggle')) $('contactToggle').onclick = () => {
  $('contactLinks')?.classList.toggle('hidden');
  const symbol = $('contactToggle').querySelector('span');
  if (symbol) symbol.textContent = $('contactLinks').classList.contains('hidden') ? '＋' : '−';
};
if ($('whatsappAction')) $('whatsappAction').onclick = () => {
  if (!settings.phone) { toast('سيتم إضافة رقم التواصل قريباً'); return; }
  const clean = settings.phone.replace(/\D/g, '');
  const choice = confirm('اضغط موافق لفتح واتساب، أو إلغاء لإجراء اتصال هاتفي.');
  location.href = choice ? `https://wa.me/${clean}` : `tel:+${clean}`;
};

function setContactLinks() {
  [['instagramLink','instagram'],['facebookLink','facebook'],['mapsLink','maps']].forEach(([id,key]) => {
    const el = $(id);
    if (!el) return;
    el.href = settings[key] || '#';
    el.style.opacity = settings[key] ? 1 : .55;
    el.onclick = e => { if (!settings[key]) { e.preventDefault(); toast('سيتم إضافة الرابط قريباً'); } };
  });
}
function renderHours() {
  if (!$('hoursList')) return;
  $('hoursList').innerHTML = (settings.hours || []).map(line => {
    const [day, ...time] = line.split('|');
    return `<div class="hour-card"><b>${esc(day || '')}</b><span>${esc(time.join('|').trim() || '—')}</span></div>`;
  }).join('') || '<div class="loading-card">لم تتم إضافة أوقات الدوام بعد.</div>';
}
function renderCars() {
  if (!$('carsGrid')) return;
  if (!carsCache.length) {
    $('carsGrid').innerHTML = '<div class="empty-state">لا توجد سيارات مضافة حالياً. تابعنا للاطلاع على الإضافات الجديدة.</div>';
    return;
  }
  $('carsGrid').innerHTML = carsCache.map(c => `
    <article class="car-card car-showcase-card">
      <div class="car-photo">${c.image ? `<img src="${esc(c.image)}" alt="${esc(c.name)}">` : '<span>MAX RPM</span>'}</div>
      <div class="car-info"><span class="eyebrow">MAX RPM / CARS</span><h3>${esc(c.name)}</h3>
      <p>${esc(c.description || 'اكتشف الإكسسوارات المتوفرة لهذه السيارة.')}</p>
      <a class="card-link accessories-cta" href="accessories.html?car=${encodeURIComponent(c.id)}">إكسسوارات المتوفرة ←</a></div>
    </article>`).join('');
}

function productImageMarkup(p) {
  const image = p.image || (Array.isArray(p.images) ? p.images[0] : '');
  const title = p.imageTitle || p.name || 'صورة المنتج';
  return image ? `<figure class="product-image-figure"><img src="${esc(image)}" alt="${esc(title)}"><figcaption>${esc(title)}</figcaption></figure>` : '';
}
async function openCar(id) {
  const car = carsCache.find(x => x.id === id);
  if (!car) return;
  let products = car.products || [];
  if (configured) {
    try {
      const snap = await getDocs(collection(db, 'cars', id, 'products'));
      products = snap.docs.map(d => ({id:d.id, ...d.data()}));
    } catch (e) { console.warn(e); }
  }
  $('carDetails').innerHTML = `
    <div class="detail-head">${car.image ? `<img src="${esc(car.image)}" alt="${esc(car.name)}">` : ''}
      <div><span class="eyebrow">MAX RPM COLLECTION</span><h2>${esc(car.name)}</h2><p>${esc(car.description || '')}</p></div>
    </div>
    <h3 class="products-title">المنتجات والتفاصيل</h3>
    <div class="product-grid">${products.length ? products.map(p => `
      <article class="product-card">
        ${productImageMarkup(p)}
        <h4>${esc(p.name || 'منتج')}</h4><p>${esc(p.description || '')}</p>
      </article>`).join('') : '<p class="empty-state">لا توجد منتجات مضافة لهذه السيارة بعد.</p>'}</div>`;
  show('carModal');
}

function updateProductCount() {
  const count = document.querySelectorAll('.product-editor-card').length;
  if ($('productCountLabel')) $('productCountLabel').textContent = `${count} / ${MAX_PRODUCTS} منتج`;
  if ($('addProductBtn')) $('addProductBtn').disabled = count >= MAX_PRODUCTS;
}
function productEditorCard(product = {}) {
  const wrap = document.createElement('article');
  wrap.className = 'product-editor-card';
  wrap.dataset.productId = product.id || '';
  wrap.dataset.existingImage = product.image || (Array.isArray(product.images) ? product.images[0] || '' : '');
  const imageTitle = product.imageTitle || product.name || '';
  wrap.innerHTML = `
    <div class="product-editor-top"><span class="product-editor-number"></span><button type="button" class="product-remove-btn">حذف المنتج ×</button></div>
    <div class="product-editor-fields">
      <div class="admin-field"><label>اسم المنتج *</label><input class="pe-name" maxlength="100" required value="${esc(product.name || '')}" placeholder="مثال: فرشات أرضية"></div>
      <div class="admin-field"><label>وصف المنتج</label><textarea class="pe-description" rows="2" maxlength="500" placeholder="تفاصيل ومواصفات المنتج...">${esc(product.description || '')}</textarea></div>
      <div class="admin-field"><label>صورة المنتج</label><input class="pe-image" type="file" accept="image/*"><small>صورة واحدة لكل منتج — 8MB كحد أقصى.</small><button type="button" class="image-remove-btn pe-remove-image ${wrap.dataset.existingImage ? '' : 'hidden'}">حذف الصورة الحالية</button></div>
      <div class="admin-field"><label>عنوان الصورة</label><input class="pe-image-title" maxlength="100" value="${esc(imageTitle)}" placeholder="مثال: فرشات جلدية أصلية"></div>
    </div>
    <div class="product-editor-preview">${wrap.dataset.existingImage ? `<img src="${esc(wrap.dataset.existingImage)}" alt="${esc(imageTitle)}">` : '<span>معاينة صورة المنتج</span>'}</div>`;
  wrap.querySelector('.product-remove-btn').onclick = () => { wrap.remove(); renumberProducts(); };
  const fileInput = wrap.querySelector('.pe-image');
  wrap.dataset.removeImage = 'false';
  wrap.querySelector('.pe-remove-image').onclick = () => {
    wrap.dataset.removeImage = 'true';
    wrap.dataset.existingImage = '';
    fileInput.value = '';
    wrap.querySelector('.product-editor-preview').innerHTML = '<span>تم حذف الصورة — احفظ التعديلات للتأكيد</span>';
    wrap.querySelector('.pe-remove-image').classList.add('hidden');
  };
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    const preview = wrap.querySelector('.product-editor-preview');
    if (!file) return;
    if (!file.type.startsWith('image/')) { fileInput.value = ''; toast('اختر ملف صورة صالحاً.'); return; }
    if (file.size > MAX_IMAGE_SIZE) { fileInput.value = ''; toast('حجم الصورة يجب ألا يتجاوز 8MB.'); return; }
    wrap.dataset.removeImage = 'false';
    wrap.querySelector('.pe-remove-image').classList.toggle('hidden', !wrap.dataset.existingImage);
    const url = URL.createObjectURL(file);
    preview.innerHTML = `<img src="${url}" alt="معاينة الصورة">`;
  });
  return wrap;
}
function renumberProducts() {
  document.querySelectorAll('.product-editor-card').forEach((card, index) => {
    card.querySelector('.product-editor-number').textContent = `المنتج ${index + 1}`;
  });
  updateProductCount();
}
function addProductEditor(product = {}) {
  const editor = $('productsEditor');
  if (!editor) return;
  if (editor.querySelectorAll('.product-editor-card').length >= MAX_PRODUCTS) {
    toast('الحد الأعلى هو 50 منتجاً لكل سيارة.');
    return;
  }
  editor.appendChild(productEditorCard(product));
  renumberProducts();
}
function resetCarEditor() {
  $('carForm')?.reset();
  if ($('carId')) $('carId').value = '';
  if ($('productsEditor')) $('productsEditor').innerHTML = '';
  if ($('carImagePreview')) $('carImagePreview').innerHTML = '';
  $('removeCarImageBtn')?.classList.add('hidden');
  if ($('carImage')) $('carImage').dataset.removeImage = 'false';
  if ($('cancelEditBtn')) $('cancelEditBtn').classList.add('hidden');
  if ($('saveCarBtn')) $('saveCarBtn').textContent = 'حفظ السيارة والمنتجات';
  updateProductCount();
}
async function renderAdminCars() {
  if (!$('adminCarsList')) return;
  const count = carsCache.length;
  if ($('adminCarsCount')) $('adminCarsCount').textContent = count;
  if ($('adminCarsListCount')) $('adminCarsListCount').textContent = `${count} سيارة`;
  if (!count) {
    $('adminCarsList').innerHTML = '<div class="admin-empty">لا توجد سيارات مضافة حتى الآن.</div>';
    return;
  }
  $('adminCarsList').innerHTML = '<div class="admin-empty">جارٍ تحميل السيارات والإكسسوارات...</div>';
  try {
    const expanded = await Promise.all(carsCache.map(async car => {
      const snap = await getDocs(collection(db, 'cars', car.id, 'products'));
      car.products = snap.docs.map(d => ({id:d.id, ...d.data()}));
      return car;
    }));
    // Ignore stale render results if the live cars collection changed meanwhile.
    if (!$('adminCarsList')) return;
    $('adminCarsList').innerHTML = expanded.map(car => `
      <article class="manage-car-card">
        <div class="manage-car-head">
          <div class="admin-car-thumb">${car.image ? `<img src="${esc(car.image)}" alt="">` : '<span>RPM</span>'}</div>
          <div class="admin-car-info"><strong>${esc(car.name)}</strong><small>${esc(car.description || 'بدون وصف')} · ${(car.products || []).length} إكسسوار</small></div>
          <div class="admin-car-actions">
            <button type="button" data-edit="${esc(car.id)}">تعديل السيارة والإكسسوارات</button>
            <button type="button" class="danger" data-delete="${esc(car.id)}">حذف السيارة</button>
          </div>
        </div>
        <div class="manage-products-heading"><b>الإكسسوارات والمنتجات</b><button type="button" class="btn btn-red manage-add-product" data-add-product="${esc(car.id)}">＋ إضافة إكسسوار</button></div>
        <div class="manage-products-list">${car.products?.length ? car.products.map(product => `
          <div class="manage-product-row">
            <div class="manage-product-thumb">${product.image ? `<img src="${esc(product.image)}" alt="">` : '<span>📦</span>'}</div>
            <div class="manage-product-info"><strong>${esc(product.name || 'منتج بدون اسم')}</strong><small>${esc(product.description || 'بدون وصف')}${product.imageTitle ? ` · عنوان الصورة: ${esc(product.imageTitle)}` : ''}</small></div>
            <button type="button" class="danger manage-delete-product" data-car-id="${esc(car.id)}" data-product-id="${esc(product.id)}">حذف الإكسسوار</button>
          </div>`).join('') : '<div class="admin-empty manage-no-products">لا توجد إكسسوارات مضافة لهذه السيارة.</div>'}</div>
      </article>`).join('');

    document.querySelectorAll('[data-edit]').forEach(button => button.onclick = async () => {
      const car = carsCache.find(x => x.id === button.dataset.edit);
      if (!car) return;
      button.disabled = true;
      try {
        if (!car.products) {
          const productSnap = await getDocs(collection(db, 'cars', car.id, 'products'));
          car.products = productSnap.docs.map(p => ({id:p.id, ...p.data()}));
        }
        resetCarEditor();
        $('carId').value = car.id;
        $('carName').value = car.name || '';
        $('carDescription').value = car.description || '';
        if (car.image) { $('carImagePreview').innerHTML = `<img src="${esc(car.image)}" alt="صورة السيارة الحالية">`; $('removeCarImageBtn')?.classList.remove('hidden'); }
        (car.products || []).slice(0, MAX_PRODUCTS).forEach(product => addProductEditor(product));
        if ($('cancelEditBtn')) $('cancelEditBtn').classList.remove('hidden');
        if ($('saveCarBtn')) $('saveCarBtn').textContent = 'حفظ التعديلات';
        activateAdminTab('carsTab');
        $('carForm')?.scrollIntoView({behavior:'smooth', block:'start'});
      } catch (error) { toast('تعذر تحميل منتجات السيارة: ' + (error.message || error.code)); }
      finally { button.disabled = false; }
    });

    document.querySelectorAll('[data-add-product]').forEach(button => button.onclick = async () => {
      const car = carsCache.find(x => x.id === button.dataset.addProduct);
      if (!car) return;
      try {
        const productSnap = await getDocs(collection(db, 'cars', car.id, 'products'));
        car.products = productSnap.docs.map(d => ({id:d.id, ...d.data()}));
        if (car.products.length >= MAX_PRODUCTS) { toast('وصلت هذه السيارة إلى الحد الأعلى: 50 إكسسواراً.'); return; }
        resetCarEditor();
        $('carId').value = car.id;
        $('carName').value = car.name || '';
        $('carDescription').value = car.description || '';
        if (car.image) { $('carImagePreview').innerHTML = `<img src="${esc(car.image)}" alt="صورة السيارة الحالية">`; $('removeCarImageBtn')?.classList.remove('hidden'); }
        car.products.forEach(product => addProductEditor(product));
        addProductEditor();
        if ($('cancelEditBtn')) $('cancelEditBtn').classList.remove('hidden');
        if ($('saveCarBtn')) $('saveCarBtn').textContent = 'حفظ الإكسسوار الجديد';
        activateAdminTab('carsTab');
        $('carForm')?.scrollIntoView({behavior:'smooth', block:'start'});
      } catch (error) { toast('تعذر تحميل الإكسسوارات: ' + (error.message || error.code)); }
    });

    document.querySelectorAll('.manage-delete-product').forEach(button => button.onclick = async () => {
      if (!requireAdmin() || !confirm('هل تريد حذف هذا الإكسسوار نهائياً؟')) return;
      button.disabled = true;
      try {
        const productRef = doc(db, 'cars', button.dataset.carId, 'products', button.dataset.productId);
        const productSnap = await getDoc(productRef);
        if (productSnap.exists()) await removeStoredImage(productSnap.data()?.image || '');
        await deleteDoc(productRef);
        const car = carsCache.find(x => x.id === button.dataset.carId);
        if (car) car.products = (car.products || []).filter(p => p.id !== button.dataset.productId);
        toast('تم حذف الإكسسوار بنجاح.');
        renderAdminCars();
      } catch (error) { toast('تعذر حذف الإكسسوار: ' + (error.message || error.code)); button.disabled = false; }
    });

    document.querySelectorAll('[data-delete]').forEach(button => button.onclick = async () => {
      if (!requireAdmin() || !confirm('هل أنت متأكد من حذف السيارة وجميع إكسسواراتها؟')) return;
      button.disabled = true;
      try {
        const productSnap = await getDocs(collection(db, 'cars', button.dataset.delete, 'products'));
        const carToDelete = carsCache.find(c => c.id === button.dataset.delete);
        await Promise.all(productSnap.docs.map(async productDoc => {
          await removeStoredImage(productDoc.data()?.image || '');
          await deleteDoc(productDoc.ref);
        }));
        if (carToDelete?.image) await removeStoredImage(carToDelete.image);
        await deleteDoc(doc(db, 'cars', button.dataset.delete));
        toast('تم حذف السيارة وجميع إكسسواراتها.');
      } catch (e) { toast('تعذر الحذف: ' + e.message); button.disabled = false; }
    });
  } catch (error) {
    console.error('Admin cars/products load:', error);
    $('adminCarsList').innerHTML = `<div class="admin-empty">تعذر تحميل السيارات والإكسسوارات: ${esc(error.code || error.message || 'خطأ غير معروف')}</div>`;
  }
}

function storageErrorMessage(e) {
  const code = e?.code || '';
  if (code === 'storage/unauthorized') return 'قواعد Storage رفضت الرفع. انشر storage.rules وتأكد أن حساب الأدمن له مستند في admins.';
  if (code === 'storage/retry-limit-exceeded' || e?.message === 'UPLOAD_TIMEOUT') return 'انتهت مهلة الرفع. تأكد أن Firebase Storage مفعّل (قد يتطلب خطة Blaze) وأن الإنترنت يعمل.';
  if (code === 'storage/bucket-not-found' || code === 'storage/project-not-found') return 'خدمة Storage غير مفعّلة أو اسم الـ bucket غير صحيح.';
  if (code === 'storage/unauthenticated') return 'انتهت جلسة الأدمن. سجّل الدخول من جديد.';
  return e?.message || code || 'خطأ غير معروف';
}
// Images are resized/compressed in the browser and stored inside the Firestore document
// itself (data URL). This does not depend on Firebase Storage at all.
const MAX_DATA_URL_CHARS = 780000; // keeps each Firestore document safely under its 1 MiB limit
function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('تعذر قراءة الصورة. استخدم صيغة JPG أو PNG أو WebP.')); };
    img.src = url;
  });
}
async function upload(file) {
  if (!file) return '';
  if (!file.type.startsWith('image/')) throw new Error('الملف المحدد ليس صورة.');
  if (file.size > MAX_IMAGE_SIZE) throw new Error('حجم الصورة يجب ألا يتجاوز 8MB.');
  const img = await loadImageElement(file);
  let maxSide = 1600, quality = 0.88, dataUrl = '';
  for (let attempt = 0; attempt < 10; attempt++) {
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= MAX_DATA_URL_CHARS) return dataUrl;
    if (quality > 0.6) quality -= 0.1; else { maxSide = Math.round(maxSide * 0.8); }
  }
  throw new Error('تعذر تصغير الصورة بما يكفي. جرّب صورة أصغر.');
}
function safeFileName(name = 'image') {
  return String(name).replace(/[^A-Za-z0-9._-]/g, '_').slice(-60) || 'image';
}
async function removeStoredImage(url) {
  if (!url || !storage || String(url).startsWith('data:')) return;
  try { await deleteObject(ref(storage, url)); }
  catch (error) { console.warn('Storage image cleanup skipped:', error); }
}
function requireAdmin() {
  if (!configured) { toast('إعدادات Firebase غير مكتملة.'); return false; }
  if (!currentUser || !isAdmin) { toast('هذه الخاصية مخصصة للأدمن.'); return false; }
  return true;
}
function getAuthEmail() {
  const email = $('authEmail')?.value.trim() || '';
  if (!email) { toast('أدخل البريد الإلكتروني أولاً.'); $('authEmail')?.focus(); return ''; }
  return email;
}
function getAuthName(required = false) {
  const name = $('authName')?.value.trim() || '';
  if (required && !name) { toast('أدخل اسم المستخدم.'); $('authName')?.focus(); return null; }
  return name;
}
function getAuthPassword() {
  const password = $('authPassword')?.value || '';
  if (password.length < 6) { toast('أدخل كلمة مرور من 6 أحرف على الأقل.'); $('authPassword')?.focus(); return ''; }
  return password;
}
function authError(e) {
  return ({
    'auth/invalid-email':'البريد الإلكتروني غير صحيح.',
    'auth/weak-password':'كلمة المرور يجب أن تكون 6 أحرف على الأقل.',
    'auth/email-already-in-use':'هذا البريد مسجل مسبقاً. استخدم تسجيل الدخول.',
    'auth/user-not-found':'لا يوجد حساب بهذا البريد.',
    'auth/invalid-credential':'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    'auth/wrong-password':'كلمة المرور غير صحيحة.',
    'auth/popup-closed-by-user':'أغلقت نافذة تسجيل الدخول قبل إكمال العملية.',
    'auth/popup-blocked':'المتصفح منع نافذة Google؛ سنحاول التحويل لتسجيل الدخول.',
    'auth/unauthorized-domain':`النطاق ${location.hostname} غير مضاف إلى Firebase Authentication > Authorized domains.`,
    'auth/operation-not-allowed':'فعّل مزود Google أو Email/Password من Firebase Authentication.',
    'auth/network-request-failed':'تحقق من اتصال الإنترنت.',
    'auth/too-many-requests':'محاولات كثيرة. انتظر قليلاً ثم حاول.',
    'auth/invalid-action-code':'رابط تغيير كلمة المرور غير صالح أو منتهي.'
  })[e.code] || ('حدث خطأ: ' + (e.message || e.code));
}

if ($('emailLoginBtn')) $('emailLoginBtn').onclick = async () => {
  if (!configured) { toast('تحقق من إعدادات Firebase أولاً.'); return; }
  const email = getAuthEmail(), password = getAuthPassword(), name = getAuthName(false);
  if (!email || !password) return;
  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    if (name) await updateProfile(credential.user, {displayName:name});
    toast('تم تسجيل الدخول بنجاح.');
    hide('authModal');
  } catch (e) { toast(authError(e)); }
};
if ($('emailCreateBtn')) $('emailCreateBtn').onclick = async () => {
  if (!configured) { toast('تحقق من إعدادات Firebase أولاً.'); return; }
  const name = getAuthName(true), email = getAuthEmail(), password = getAuthPassword();
  if (!name || !email || !password) return;
  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(credential.user, {displayName:name});
    toast('تم إنشاء حساب الإدارة المنفصل. أضف UID هذا الحساب إلى مجموعة admins في Firestore لمنحه الصلاحية.');
    hide('authModal');
  } catch (e) { toast(authError(e)); }
};
if ($('resetPasswordBtn')) $('resetPasswordBtn').onclick = async () => {
  if (!configured) { toast('تحقق من إعدادات Firebase أولاً.'); return; }
  const email = getAuthEmail();
  if (!email) return;
  try { await sendPasswordResetEmail(auth, email); toast('تم إرسال رابط تغيير كلمة المرور إلى بريدك.'); }
  catch (e) { toast(authError(e)); }
};
if ($('googleLogin')) $('googleLogin').onclick = async () => {
  if (!configured) { toast('تحقق من إعدادات Firebase أولاً.'); return; }
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({prompt:'select_account'});
    await signInWithPopup(auth, provider);
    hide('authModal');
    toast('تم تسجيل الدخول باستخدام Google.');
  } catch (e) {
    if (['auth/popup-blocked','auth/operation-not-supported-in-this-environment'].includes(e.code)) {
      try { await signInWithRedirect(auth, new GoogleAuthProvider()); }
      catch (redirectError) { toast(authError(redirectError)); }
    } else toast(authError(e));
  }
};
if ($('logoutBtn')) $('logoutBtn').onclick = () => signOut(auth);

if ($('carImage')) $('carImage').addEventListener('change', () => {
  const file = $('carImage').files?.[0];
  const preview = $('carImagePreview');
  if (!file) { preview.innerHTML = ''; return; }
  if (!file.type.startsWith('image/') || file.size > MAX_IMAGE_SIZE) {
    $('carImage').value = '';
    toast('اختر صورة صالحة لا يتجاوز حجمها 8MB.');
    return;
  }
  $('carImage').dataset.removeImage = 'false';
  $('removeCarImageBtn')?.classList.add('hidden');
  preview.innerHTML = `<img src="${URL.createObjectURL(file)}" alt="معاينة صورة السيارة">`;
});
if ($('removeCarImageBtn')) $('removeCarImageBtn').onclick = () => {
  if ($('carImage')) { $('carImage').value = ''; $('carImage').dataset.removeImage = 'true'; }
  $('carImagePreview').innerHTML = '<span>تم تحديد حذف صورة السيارة — احفظ التعديلات للتأكيد</span>';
  $('removeCarImageBtn').classList.add('hidden');
};
if ($('addProductBtn')) $('addProductBtn').onclick = () => addProductEditor();
if ($('cancelEditBtn')) $('cancelEditBtn').onclick = resetCarEditor;
if ($('carForm')) $('carForm').onsubmit = async event => {
  event.preventDefault();
  if (!requireAdmin()) return;
  const cards = [...document.querySelectorAll('.product-editor-card')];
  if (cards.length > MAX_PRODUCTS) { toast('الحد الأعلى 50 منتجاً لكل سيارة.'); return; }
  for (const card of cards) {
    if (!card.querySelector('.pe-name').value.trim()) {
      toast('أدخل اسم كل منتج أو احذف بطاقة المنتج الفارغة.');
      card.querySelector('.pe-name').focus();
      return;
    }
  }
  const saveButton = $('saveCarBtn');
  saveButton.disabled = true;
  saveButton.textContent = 'جارٍ الحفظ والرفع...';
  const problems = [];
  try {
    // 1) Save all TEXT first so it is never lost if an image upload fails.
    let carId = $('carId').value;
    const coverFile = $('carImage').files?.[0];
    const removeCover = $('carImage')?.dataset.removeImage === 'true';
    const oldCarImage = carId ? (carsCache.find(c => c.id === carId)?.image || '') : '';
    const carData = {
      name:$('carName').value.trim(),
      description:$('carDescription').value.trim(),
      updatedAt:serverTimestamp()
    };
    if (removeCover && !coverFile) carData.image = '';
    if (carId) {
      await updateDoc(doc(db, 'cars', carId), carData);
    } else {
      carData.createdAt = serverTimestamp();
      if (!carData.image) carData.image = '';
      const carRef = await addDoc(collection(db, 'cars'), carData);
      carId = carRef.id;
      $('carId').value = carId; // a retry after a failed image will update, not duplicate
    }

    // 2) Cover image
    if (coverFile) {
      try {
        const url = await upload(coverFile, `cars/${carId}/cover-${Date.now()}-${safeFileName(coverFile.name)}`);
        await updateDoc(doc(db, 'cars', carId), {image:url});
        if (oldCarImage) await removeStoredImage(oldCarImage);
        $('carImage').value = '';
      } catch (e) { console.error('Cover upload:', e); problems.push('صورة السيارة: ' + storageErrorMessage(e)); }
    } else if (removeCover && oldCarImage) await removeStoredImage(oldCarImage);

    // 3) Products: text first, then image, one by one (a failure in one does not stop the others)
    const retainedIds = new Set(cards.map(c => c.dataset.productId).filter(Boolean));
    for (let index = 0; index < cards.length; index++) {
      const card = cards[index];
      const name = card.querySelector('.pe-name').value.trim();
      try {
        const productData = {
          name,
          description:card.querySelector('.pe-description').value.trim(),
          imageTitle:card.querySelector('.pe-image-title').value.trim(),
          updatedAt:serverTimestamp()
        };
        const imageFile = card.querySelector('.pe-image').files?.[0];
        const oldProductImage = card.dataset.existingImage || '';
        const removeImage = card.dataset.removeImage === 'true';
        if (removeImage && !imageFile) { productData.image = ''; productData.images = []; }
        let productId = card.dataset.productId;
        if (productId) {
          await updateDoc(doc(db, 'cars', carId, 'products', productId), productData);
        } else {
          const created = await addDoc(collection(db, 'cars', carId, 'products'), {image:'', images:[], ...productData, createdAt:serverTimestamp()});
          productId = created.id;
          card.dataset.productId = productId;
          retainedIds.add(productId);
        }
        if (imageFile) {
          try {
            const url = await upload(imageFile, `cars/${carId}/products/${crypto.randomUUID()}-${safeFileName(imageFile.name)}`);
            await updateDoc(doc(db, 'cars', carId, 'products', productId), {image:url, images:[]});
            card.dataset.existingImage = url;
            card.querySelector('.pe-image').value = '';
            if (oldProductImage) await removeStoredImage(oldProductImage);
          } catch (e) { console.error('Product image upload:', e); problems.push(`صورة «${name}»: ` + storageErrorMessage(e)); }
        } else if (removeImage && oldProductImage) await removeStoredImage(oldProductImage);
      } catch (e) { console.error('Product save:', e); problems.push(`المنتج «${name}»: ` + (e.code || e.message)); }
    }

    // 4) Remove products that the admin deleted from the editor
    try {
      const existingSnap = await getDocs(collection(db, 'cars', carId, 'products'));
      const removed = existingSnap.docs.filter(d => !retainedIds.has(d.id));
      await Promise.all(removed.map(async productDoc => {
        await removeStoredImage(productDoc.data()?.image || '');
        await deleteDoc(productDoc.ref);
      }));
    } catch (e) { console.warn('Cleanup of removed products skipped:', e); }

    if (problems.length) {
      toast('تم حفظ النصوص، لكن حدثت مشكلة:\n' + problems.join('\n'), 12000);
    } else {
      resetCarEditor();
      toast('تم حفظ السيارة والمنتجات بنجاح.');
    }
  } catch (error) {
    console.error(error);
    toast('تعذر الحفظ: ' + (error.code === 'permission-denied' ? 'قواعد Firestore ترفض الكتابة. تأكد أن حساب الأدمن له مستند في admins ثم انشر firestore.rules.' : (error.message || error.code)), 10000);
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = $('carId').value ? 'حفظ التعديلات' : 'حفظ السيارة والمنتجات';
  }
};

if ($('hoursForm')) $('hoursForm').onsubmit = async event => {
  event.preventDefault();
  if (!requireAdmin()) return;
  try {
    settings.hours = $('hoursText').value.split('\n').map(x => x.trim()).filter(Boolean);
    await setDoc(doc(db,'settings','public'), {hours:settings.hours}, {merge:true});
    renderHours();
    toast('تم حفظ أوقات الدوام.');
  } catch (e) { toast(e.message); }
};
if ($('contactForm')) $('contactForm').onsubmit = async event => {
  event.preventDefault();
  if (!requireAdmin()) return;
  try {
    settings = {...settings, phone:$('phoneInput').value.trim(), instagram:$('instagramInput').value.trim(), facebook:$('facebookInput').value.trim(), maps:$('mapsInput').value.trim()};
    await setDoc(doc(db,'settings','public'), {phone:settings.phone,instagram:settings.instagram,facebook:settings.facebook,maps:settings.maps}, {merge:true});
    setContactLinks();
    toast('تم حفظ بيانات التواصل.');
  } catch (e) { toast(e.message); }
};

function activateAdminTab(tabId) {
  document.querySelectorAll('.tab-panel').forEach(panel => panel.classList.toggle('hidden', panel.id !== tabId));
  document.querySelectorAll('[data-admin-tab]').forEach(button => button.classList.toggle('active', button.dataset.adminTab === tabId));
  const labels = {
    carsTab:['السيارات والمنتجات','أضف سيارة جديدة أو عدّل المنتجات والصور.'],
    hoursTab:['أوقات الدوام','حدّث ساعات استقبال العملاء.'],
    contactTab:['بيانات التواصل','حدّث قنوات التواصل الخاصة بالمتجر.'],
    manageCarsTab:['التعديل على السيارات المضافة','عدّل السيارات والإكسسوارات أو أضف واحذف المنتجات.']
  };
  if (labels[tabId]) {
    if ($('adminPanelTitle')) $('adminPanelTitle').textContent = labels[tabId][0];
    if ($('adminPanelSubtitle')) $('adminPanelSubtitle').textContent = labels[tabId][1];
  }
}
document.querySelectorAll('[data-admin-tab]').forEach(button => button.onclick = () => activateAdminTab(button.dataset.adminTab));
if ($('manageAddCarBtn')) $('manageAddCarBtn').onclick = () => { resetCarEditor(); activateAdminTab('carsTab'); $('carName')?.focus(); $('carForm')?.scrollIntoView({behavior:'smooth', block:'start'}); };

// ---- Login gate (public site only): "Cars" and "Contact" need a signed-in user ----
let authResolved = false, resolveAuth = () => {}, gateBypass = false, carsUnsub = null;
const authReady = new Promise(resolve => { resolveAuth = resolve; });
const GATED_SELECTOR = 'a[href="cars.html"], a[href^="accessories.html"], a[href="#contact"], a[href="index.html#contact"], #contactToggle, #whatsappAction, .contact-item';
if (!isAdminRoute) {
  document.addEventListener('click', async event => {
    if (gateBypass) return;
    const el = event.target.closest?.(GATED_SELECTOR);
    if (!el) return;
    if (authResolved && currentUser) return;        // signed in: proceed normally
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!authResolved) await authReady;              // wait until Firebase tells us the session state
    if (currentUser) {
      if (el.tagName === 'A') location.href = el.href;
      else { gateBypass = true; el.click(); gateBypass = false; }
      return;
    }
    toast('سجّل الدخول أو أنشئ حساباً جديداً أولاً للمتابعة.');
    show('authModal');
  }, true);
}

function loadSettings() {
  let receivedFirstSnapshot = false;
  const timeout = setTimeout(() => {
    if (!receivedFirstSnapshot && $('hoursList')) {
      $('hoursList').innerHTML = '<div class="loading-card">تأخر تحميل أوقات الدوام. تحقق من اتصال الإنترنت ثم أعد تحميل الصفحة.</div>';
    }
  }, 12000);
  return onSnapshot(doc(db,'settings','public'), snapshot => {
    receivedFirstSnapshot = true;
    clearTimeout(timeout);
    settings = {...defaults, ...(snapshot.exists() ? snapshot.data() : {})};
    renderHours();
    setContactLinks();
    if ($('hoursText')) $('hoursText').value = (settings.hours || []).join('\n');
    if ($('phoneInput')) $('phoneInput').value = settings.phone || '';
    if ($('instagramInput')) $('instagramInput').value = settings.instagram || '';
    if ($('facebookInput')) $('facebookInput').value = settings.facebook || '';
    if ($('mapsInput')) $('mapsInput').value = settings.maps || '';
  }, error => {
    receivedFirstSnapshot = true;
    clearTimeout(timeout);
    console.error('Settings listener:', error);
    if ($('hoursList')) $('hoursList').innerHTML = `<div class="loading-card">تعذر تحميل أوقات الدوام: ${esc(error.code || error.message || 'خطأ غير معروف')}. تحقق من صلاحيات Firestore واتصال Firebase.</div>`;
    if ($('hoursText') && isAdmin) toast('تعذر تحميل إعدادات الدوام. تحقق من قواعد Firestore.');
  });
}
function loadCars() {
  let receivedFirstSnapshot = false;
  const timeout = setTimeout(() => {
    if (!receivedFirstSnapshot && $('carsGrid')) {
      $('carsGrid').innerHTML = '<div class="loading-card">تأخر تحميل السيارات. تحقق من اتصال الإنترنت ثم أعد المحاولة.</div>';
    }
    if (!receivedFirstSnapshot && $('adminCarsList')) {
      $('adminCarsList').innerHTML = '<div class="admin-empty">تأخر تحميل السيارات. أعد تحميل الصفحة.</div>';
    }
  }, 12000);
  // Do not orderBy(createdAt): older car documents may not contain this field.
  return onSnapshot(collection(db,'cars'), snapshot => {
    receivedFirstSnapshot = true;
    clearTimeout(timeout);
    const docs = [...snapshot.docs].sort((a,b) => {
      const av = a.data()?.createdAt?.toMillis?.() || 0;
      const bv = b.data()?.createdAt?.toMillis?.() || 0;
      return bv - av;
    });
    // Render the car collection immediately. Product subcollections are loaded
    // only when a visitor opens a car or an admin chooses Edit; this prevents
    // one slow product query from holding the entire cars screen hostage.
    carsCache = docs.map(d => ({id:d.id, ...d.data(), products:[]}));
    renderCars();
    if (isAdmin) renderAdminCars();
  }, error => {
    receivedFirstSnapshot = true;
    clearTimeout(timeout);
    console.error('Cars listener:', error);
    const message = `تعذر تحميل السيارات (${esc(error.code || 'Firebase error')}). تحقق من قواعد Firestore واتصال Firebase.`;
    if ($('carsGrid')) $('carsGrid').innerHTML = `<div class="empty-state">${message}</div>`;
    if ($('adminCarsList')) $('adminCarsList').innerHTML = `<div class="admin-empty">${message}</div>`;
  });
}

if ($('productsEditor')) addProductEditor();

async function startFirebase() {
  if (!configured) {
    if ($('hoursList')) $('hoursList').innerHTML = '<div class="loading-card">إعدادات Firebase غير مكتملة.</div>';
    if ($('carsGrid')) $('carsGrid').innerHTML = '<div class="empty-state">إعدادات Firebase غير مكتملة؛ لا يمكن جلب السيارات حالياً.</div>';
    renderHours(); setContactLinks();
    if (isAdminRoute) show('authModal');
    return;
  }
  try {
    const [appMod, authMod, firestoreMod, storageMod] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js'),
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js')
    ]);
    ({initializeApp} = appMod);
    ({getAuth,initializeAuth,indexedDBLocalPersistence,onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,updateProfile,GoogleAuthProvider,signInWithPopup,signInWithRedirect,getRedirectResult,sendPasswordResetEmail,signOut,browserPopupRedirectResolver,browserLocalPersistence} = authMod);
    ({getFirestore,collection,doc,getDoc,getDocs,setDoc,addDoc,updateDoc,deleteDoc,onSnapshot,serverTimestamp} = firestoreMod);
    ({getStorage,ref,uploadBytes,getDownloadURL,deleteObject} = storageMod);
    // Keep customer and administrator authentication sessions completely separate.
    // Firebase stores auth state per app name, so signing in on one app does not
    // sign the user into the other app. Firestore/Storage on admin.html use the
    // admin app instance and therefore send the administrator's own auth token.
    const app = isAdminRoute
      ? initializeApp(firebaseConfig, 'MAXRPM_ADMIN_AUTH')
      : initializeApp(firebaseConfig);
    // Admin: its own Firebase app => its own stored session (key includes the app name).
    // Public site: the default app => a different stored session. Logging in/out on
    // one never touches the other.
    auth = isAdminRoute
      ? initializeAuth(app, {
          persistence: [indexedDBLocalPersistence, browserLocalPersistence],
          popupRedirectResolver: browserPopupRedirectResolver
        })
      : getAuth(app);
    db = getFirestore(app); storage = getStorage(app);
    storage.maxUploadRetryTime = 30000;
    storage.maxOperationRetryTime = 30000;
    getRedirectResult(auth).then(result => { if (result?.user) toast('تم تسجيل الدخول باستخدام Google.'); }).catch(e => toast(authError(e)));
    loadSettings();
    onAuthStateChanged(auth, async user => {
      currentUser = user; isAdmin = false;
      if (user && isAdminRoute) {
        try {
          // Same rule as firestore.rules: an admins/{uid} document means admin.
          const adminSnap = await getDoc(doc(db,'admins',user.uid));
          isAdmin = adminSnap.exists();
        } catch (e) { console.error('Admin check failed:', e); toast('تعذر التحقق من صلاحيات الحساب: ' + (e.code || e.message)); }
      }
      authResolved = true; resolveAuth();
      // Cars (and products) are readable only by signed-in users; admin page needs an admin.
      if (carsUnsub) { carsUnsub(); carsUnsub = null; }
      carsCache = [];
      if (user && (!isAdminRoute || isAdmin)) carsUnsub = loadCars();
      if (!isAdminRoute && !user) {
        if ($('carsGrid')) $('carsGrid').innerHTML = '<div class="empty-state">يجب تسجيل الدخول أو إنشاء حساب لعرض السيارات.</div>';
        if (document.body.classList.contains('cars-page')) show('authModal');
      }
      if ($('loginOpen')) $('loginOpen').classList.toggle('hidden', !!user);
      const display = user ? (user.displayName || user.email?.split('@')[0] || 'مستخدم') : '';
      if ($('logoutBtn')) {
        $('logoutBtn').classList.toggle('hidden', !user);
        $('logoutBtn').textContent = user ? `تسجيل الخروج (${display})` : 'تسجيل الخروج';
        $('logoutBtn').setAttribute('aria-label', user ? `تسجيل الخروج من حساب ${display}` : 'تسجيل الخروج');
      }
      if ($('userGreeting')) {
        $('userGreeting').textContent = user ? `مرحباً، ${display}` : '';
        $('userGreeting').classList.toggle('hidden', !user);
      }
      if (isAdmin) {
        hide('authModal');
        if (isAdminRoute && $('adminShell')) { $('adminShell').classList.remove('admin-locked'); $('adminShell').classList.add('admin-authorized'); }
        renderAdminCars();
        if (isAdminRoute) toast('مرحباً بك في لوحة إدارة Max RPM.');
      } else if (isAdminRoute) {
        if ($('adminShell')) { $('adminShell').classList.remove('admin-authorized'); $('adminShell').classList.add('admin-locked'); }
        show('authModal');
        if (user) toast('هذا الحساب لا يملك صلاحية الأدمن.');
      }
    });
  } catch (error) {
    console.error('Firebase SDK could not be loaded:', error);
    authResolved = true; resolveAuth();
    const reason = error?.message || 'تعذر تحميل مكتبات Firebase';
    if ($('hoursList')) $('hoursList').innerHTML = `<div class="loading-card">تعذر الاتصال بخدمات Firebase. تحقق من الإنترنت أو حجب gstatic.com. (${esc(reason)})</div>`;
    if ($('carsGrid')) $('carsGrid').innerHTML = `<div class="empty-state">تعذر تحميل السيارات بسبب عدم الاتصال بخدمات Firebase. (${esc(reason)})</div>`;
    if ($('adminCarsList')) $('adminCarsList').innerHTML = `<div class="admin-empty">تعذر الاتصال بقاعدة البيانات: ${esc(reason)}</div>`;
    toast('تعذر تحميل Firebase. أزرار التنقل في لوحة الإدارة ما زالت تعمل، لكن الحفظ والتحميل غير متاحين.');
  }
}
startFirebase();
