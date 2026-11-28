// Menü + kafe bilgileri: Menü ve Ayarlar sekmeleri aynı belgeyi düzenler,
// "Kaydet ve Yayınla" ikisini birlikte yayınlar.
import { api, setStatus, $ } from './core.js';

function normalize(data) {
  const m = JSON.parse(JSON.stringify(data && typeof data === 'object' ? data : {}));
  m.cafe = m.cafe || {};
  m.categories = Array.isArray(m.categories) ? m.categories : [];
  m.categories.forEach((c) => { c.items = Array.isArray(c.items) ? c.items : []; });
  return m;
}

const listeners = new Set();
const validators = new Set();
const pending = new Set(); // süren fotoğraf yüklemeleri

function updateSaveButton() {
  const btn = $('#saveBtn');
  if (btn) btn.disabled = !menuState.dirty || menuState.saving;
}

export const menuState = {
  menu: null,
  dirty: false,
  saving: false,

  // fn() — menü baştan yüklendiğinde/kaydedildiğinde çağrılır (sekmeler yeniden çizer)
  onChange(fn) { listeners.add(fn); },
  // fn() → ilk hata mesajı veya null; hatalı alanları kendisi işaretler
  addValidator(fn) { validators.add(fn); },

  // Süren bir işi (fotoğraf yükleme) kaydetmeden önce beklenecekler listesine ekler.
  track(promise) {
    pending.add(promise);
    promise.finally(() => pending.delete(promise)).catch(() => {});
    return promise;
  },

  async load() {
    const data = await api('GET', '/api/menu');
    // Panelden hiç kayıt yapılmadıysa menu.js'teki başlangıç menüsüyle açılır.
    this.menu = normalize(data.menu || window.MENU);
    this.dirty = false;
    listeners.forEach((fn) => fn());
    updateSaveButton();
    setStatus(data.menu ? '' : 'Başlangıç menüsü yüklendi — ilk kaydınızla yayına girer', data.menu ? '' : 'warn');
  },

  markDirty() {
    this.dirty = true;
    updateSaveButton();
    setStatus('Kaydedilmemiş değişiklikler var', 'warn');
  },

  async save() {
    if (!this.menu || this.saving) return;
    if (pending.size) {
      // Yükleme bitmeden kaydedilirse fotoğraf menüye girmez; önce bitmesini bekle.
      this.saving = true;
      updateSaveButton();
      setStatus('Fotoğraf yükleniyor, bitince kaydedilecek…');
      await Promise.allSettled([...pending]);
      this.saving = false;
    }
    let error = null;
    for (const v of validators) {
      const e = v(); // hepsi çalışsın ki tüm hatalı alanlar işaretlensin
      error = error || e;
    }
    if (error) {
      setStatus(error, 'error');
      const bad = document.querySelector('.invalid');
      if (bad) bad.focus();
      return;
    }
    this.saving = true;
    updateSaveButton();
    setStatus('Kaydediliyor…');
    try {
      const data = await api('PUT', '/api/menu', this.menu);
      this.menu = normalize(data.menu);
      this.dirty = false;
      listeners.forEach((fn) => fn());
      setStatus('Kaydedildi ✓ Menü yayında', 'ok');
    } catch (err) {
      if (err.message !== 'unauthorized') setStatus(err.message, 'error');
    } finally {
      this.saving = false;
      updateSaveButton();
    }
  },
};
