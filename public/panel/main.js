// Panel giriş noktası: giriş akışı, sekmeler, genel kısayollar.
import { $, api, session, setStatus, onUnauthorized, registerTab, showTab, activeTab, anyDirty } from './core.js';
import { menuState } from './menu-state.js';
import { menuTab, onInvalid } from './menu-tab.js';
import { adisyonTab } from './adisyon-tab.js';
import { settingsTab } from './settings-tab.js';
import { campaignsTab } from './campaigns-tab.js';
import { eventsTab } from './events-tab.js';
import { requestsTab, startRequestPolling } from './requests-tab.js';
import { ordersTab, startOrderPolling } from './orders-tab.js';

registerTab(adisyonTab);
registerTab(ordersTab);
registerTab(menuTab);
registerTab(campaignsTab);
registerTab(eventsTab);
registerTab(requestsTab);
registerTab(settingsTab);
onInvalid(() => showTab('menu'));

function showLogin(message = '') {
  $('#editorView').hidden = true;
  $('#loginView').hidden = false;
  $('#loginError').textContent = message;
  ($('#username').value ? $('#password') : $('#username')).focus();
}

function showEditor() {
  $('#loginView').hidden = true;
  $('#editorView').hidden = false;
  if (!activeTab()) showTab('adisyon');
}

onUnauthorized(() => {
  showLogin(anyDirty()
    ? 'Oturum süresi doldu, tekrar giriş yapın. Değişiklikleriniz korunuyor.'
    : 'Oturum süresi doldu, tekrar giriş yapın.');
});

let pollingStarted = false;

async function enter() {
  // Oturum düşmeden önce kaydedilmemiş değişiklik varsa onları koru.
  if (menuState.menu && menuState.dirty) {
    showEditor();
    menuState.markDirty();
    return;
  }
  await menuState.load();
  showEditor();
  if (!pollingStarted) {
    pollingStarted = true;
    startRequestPolling();
    startOrderPolling();
  }
}

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#loginBtn');
  btn.disabled = true;
  $('#loginError').textContent = '';
  try {
    const data = await api('POST', '/api/login', {
      username: $('#username').value.trim(),
      password: $('#password').value,
    });
    session.set(data.token);
    $('#password').value = '';
    await enter();
    // Oturum düştüğünde bekleyen işlemler (ör. adisyon) kaldığı yerden devam etsin.
    window.dispatchEvent(new Event('barlas:login'));
  } catch (err) {
    $('#loginError').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

$('#saveBtn').addEventListener('click', () => menuState.save());

$('#logoutBtn').addEventListener('click', () => {
  if (anyDirty() && !confirm('Kaydedilmemiş değişiklikler kaybolacak. Çıkış yapılsın mı?')) return;
  session.clear();
  menuState.menu = null;
  menuState.dirty = false;
  setStatus('');
  showLogin();
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    const tab = activeTab();
    if (tab && tab.save) tab.save();
  }
});

window.addEventListener('beforeunload', (e) => {
  if (anyDirty()) {
    e.preventDefault();
    e.returnValue = '';
  }
});

(async () => {
  if (!session.token) return showLogin();
  try {
    await api('GET', '/api/login');
    await enter();
  } catch (err) {
    if (err.message !== 'unauthorized') showLogin(err.message);
  }
})();
