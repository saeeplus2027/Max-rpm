import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, doc, getDoc, collection, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';
const root = document.getElementById('accessoriesContent');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const params = new URLSearchParams(location.search);
const carId = params.get('car');
if (!carId) root.innerHTML = '<div class="empty-state">لم يتم تحديد السيارة. ارجع إلى صفحة السيارات واختر سيارة.</div>';
else if (!firebaseConfig?.apiKey || firebaseConfig.apiKey === 'YOUR_API_KEY') root.innerHTML = '<div class="empty-state">إعدادات Firebase غير مكتملة.</div>';
else {
  try {
    const app = initializeApp(firebaseConfig);
    const db = getFirestore(app);
    const user = await new Promise(resolve => { const stop = onAuthStateChanged(getAuth(app), u => { stop(); resolve(u); }); });
    if (!user) { location.replace('cars.html'); throw new Error('يجب تسجيل الدخول أولاً.'); }
    const carSnap = await getDoc(doc(db, 'cars', carId));
    if (!carSnap.exists()) throw new Error('السيارة غير موجودة أو تم حذفها.');
    const car = carSnap.data();
    const productsSnap = await getDocs(collection(db, 'cars', carId, 'products'));
    const products = productsSnap.docs.map(d => ({id:d.id, ...d.data()}));
    root.innerHTML = `<section class="accessories-heading">${car.image ? `<img src="${esc(car.image)}" alt="${esc(car.name)}">` : ''}<div><span class="eyebrow">MAX RPM / ACCESSORIES</span><h1>إكسسوارات ${esc(car.name)}</h1><p>${esc(car.description || 'جميع الإكسسوارات المتوفرة لهذه السيارة.')}</p><span class="accessories-count">${products.length} منتج متوفر</span></div></section><h2 class="products-title">الإكسسوارات المتوفرة</h2><div class="product-grid accessories-grid">${products.length ? products.map(p => { const image = p.image || (Array.isArray(p.images) ? p.images[0] : ''); const title = p.imageTitle || p.name || 'صورة المنتج'; return `<article class="product-card">${image ? `<figure class="product-image-figure"><img src="${esc(image)}" alt="${esc(title)}"><figcaption>${esc(title)}</figcaption></figure>` : '<div class="accessory-no-image">MAX RPM</div>'}<h3>${esc(p.name || 'إكسسوار')}</h3><p>${esc(p.description || '')}</p></article>`; }).join('') : '<div class="empty-state">لا توجد إكسسوارات مضافة لهذه السيارة حالياً.</div>'}</div>`;
  } catch (error) { root.innerHTML = `<div class="empty-state">تعذر تحميل البيانات: ${esc(error.message)}</div>`; }
}
