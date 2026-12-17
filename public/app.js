import { FIREBASE_CONFIG, VAPID_KEY, isFirebaseConfigured } from './firebase-config.js';

const STORAGE_ARCHIVE_KEY = 'haberler_archive_v1';
const STORAGE_BOOKMARKS_KEY = 'haberler_bookmarks_v1';
const STORAGE_READ_KEY = 'haberler_read_v1';
const STORAGE_THEME_KEY = 'haberler_theme_v1';
const STORAGE_LAST_SYNC_KEY = 'haberler_last_sync_v1';
const STORAGE_FCM_TOKEN_KEY = 'haberler_fcm_token_v1';

const DEFAULT_CATEGORIES = [
  { id: 'openai', label: 'OpenAI', color: '#10a37f' },
  { id: 'anthropic', label: 'Anthropic', color: '#d97757' },
  { id: 'gemini', label: 'Google Gemini', color: '#4285f4' },
  { id: 'ev', label: 'Elektrikli Araçlar', color: '#22c55e' },
  { id: 'auto', label: 'Otomotiv', color: '#f59e0b' },
  { id: 'ford-kap', label: 'Ford Otosan (KAP)', color: '#38bdf8' },
];

const ISTANBUL_TZ = 'Europe/Istanbul';

function getTodayIstanbulStr(offsetDays = 0) {
  const target = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ISTANBUL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target);
}

function formatShortDateTr(dateStr) {
  const d = new Date(`${dateStr}T12:00:00+03:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: ISTANBUL_TZ,
    day: 'numeric',
    month: 'short',
  }).format(d);
}

function formatTimeIstanbul(isoStr) {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: ISTANBUL_TZ,
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJsonStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors on mobile browsers
  }
}

const state = {
  archive: loadJsonStorage(STORAGE_ARCHIVE_KEY, null),
  selectedDate: null, // YYYY-MM-DD or 'all'
  selectedCategory: 'all', // category id or 'all' or 'saved'
  searchQuery: '',
  bookmarks: new Set(loadJsonStorage(STORAGE_BOOKMARKS_KEY, [])),
  readIds: new Set(loadJsonStorage(STORAGE_READ_KEY, [])),
  activeArticle: null,
  swRegistration: null,
  firebase: {
    ready: false,
    auth: null,
    db: null,
    messaging: null,
    user: null,
    emailEnabled: false,
    pushEnabled: Boolean(localStorage.getItem(STORAGE_FCM_TOKEN_KEY)),
  },
};

const els = {
  syncStatus: document.getElementById('sync-status'),
  offlineBanner: document.getElementById('offline-banner'),
  dateStrip: document.getElementById('date-strip'),
  nativeDatePicker: document.getElementById('native-date-picker'),
  categoryBar: document.getElementById('category-bar'),
  searchInput: document.getElementById('search-input'),
  btnClearSearch: document.getElementById('btn-clear-search'),
  digestCard: document.getElementById('digest-card'),
  digestBadge: document.getElementById('digest-badge'),
  digestDateLabel: document.getElementById('digest-date-label'),
  digestText: document.getElementById('digest-text'),
  articlesMeta: document.getElementById('articles-meta'),
  articlesList: document.getElementById('articles-list'),
  emptyState: document.getElementById('empty-state'),
  emptyTitle: document.getElementById('empty-title'),
  emptyDesc: document.getElementById('empty-desc'),
  btnRefresh: document.getElementById('btn-refresh'),
  btnTheme: document.getElementById('btn-theme'),
  iconSun: document.getElementById('icon-sun'),
  iconMoon: document.getElementById('icon-moon'),
  btnSettings: document.getElementById('btn-settings'),
  settingsDot: document.getElementById('settings-dot'),
  detailBackdrop: document.getElementById('detail-backdrop'),
  btnCloseDetail: document.getElementById('btn-close-detail'),
  detailCategory: document.getElementById('detail-category'),
  detailWeekendTag: document.getElementById('detail-weekend-tag'),
  detailSourceTime: document.getElementById('detail-source-time'),
  detailTitle: document.getElementById('detail-title'),
  detailOriginalTitle: document.getElementById('detail-original-title'),
  detailSummary: document.getElementById('detail-summary'),
  detailLink: document.getElementById('detail-link'),
  detailBookmark: document.getElementById('detail-bookmark'),
  detailShare: document.getElementById('detail-share'),
  settingsBackdrop: document.getElementById('settings-backdrop'),
  btnCloseSettings: document.getElementById('btn-close-settings'),
  firebaseUnconfiguredBox: document.getElementById('firebase-unconfigured-box'),
  authCard: document.getElementById('auth-card'),
  authStatusText: document.getElementById('auth-status-text'),
  btnGoogleSignin: document.getElementById('btn-google-signin'),
  btnGoogleSignout: document.getElementById('btn-google-signout'),
  togglePush: document.getElementById('toggle-push'),
  pushStatusText: document.getElementById('push-status-text'),
  toggleEmail: document.getElementById('toggle-email'),
  emailStatusText: document.getElementById('email-status-text'),
  cacheInfoText: document.getElementById('cache-info-text'),
  btnClearCache: document.getElementById('btn-clear-cache'),
  settingsFeedback: document.getElementById('settings-feedback'),
};

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(STORAGE_THEME_KEY, theme);
  const meta = document.getElementById('theme-color-meta');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#000000' : '#f4f6fa');
  els.iconSun.classList.toggle('hidden', theme === 'light');
  els.iconMoon.classList.toggle('hidden', theme === 'dark');
}

function getCategoryMeta(id) {
  const list = state.archive?.categories || DEFAULT_CATEGORIES;
  return list.find((c) => c.id === id) || { id, label: id, color: '#38bdf8' };
}

function resolveInitialDate() {
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('date');
  const days = state.archive?.days || [];
  if (requested && (requested === 'all' || days.some((d) => d.date === requested))) {
    return requested;
  }
  const today = getTodayIstanbulStr(0);
  if (days.some((d) => d.date === today)) return today;
  if (days.length > 0) return days[0].date;
  return today;
}

function renderDateStrip() {
  const todayStr = getTodayIstanbulStr(0);
  const yesterdayStr = getTodayIstanbulStr(-1);
  const days = state.archive?.days || [];
  const countsMap = new Map(days.map((d) => [d.date, d.count]));

  const pills = [];
  const seenDates = new Set();

  // Always show Bugun and Dun pills first if present or as primary anchors
  for (const [date, label] of [
    [todayStr, 'Bugün'],
    [yesterdayStr, 'Dün'],
  ]) {
    seenDates.add(date);
    pills.push({ date, label, count: countsMap.get(date) || 0 });
  }

  for (const d of days) {
    if (seenDates.has(d.date)) continue;
    seenDates.add(d.date);
    pills.push({ date: d.date, label: formatShortDateTr(d.date), count: d.count });
  }

  pills.push({
    date: 'all',
    label: 'Tümü (30 Gün)',
    count: state.archive?.articles?.length || 0,
  });

  els.dateStrip.innerHTML = '';
  for (const pill of pills) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `date-pill${state.selectedDate === pill.date ? ' active' : ''}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(state.selectedDate === pill.date));

    const labelSpan = document.createElement('span');
    labelSpan.textContent = pill.label;
    btn.appendChild(labelSpan);

    if (pill.count > 0) {
      const countSpan = document.createElement('span');
      countSpan.className = 'pill-count';
      countSpan.textContent = `${pill.count}`;
      btn.appendChild(countSpan);
    }

    btn.addEventListener('click', () => {
      state.selectedDate = pill.date;
      updateUrlDateParam(pill.date);
      render();
    });
    els.dateStrip.appendChild(btn);
  }

  // Bound native date picker to 30-day archive window
  const minDate = getTodayIstanbulStr(-29);
  els.nativeDatePicker.min = minDate;
  els.nativeDatePicker.max = todayStr;
  if (state.selectedDate && state.selectedDate !== 'all') {
    els.nativeDatePicker.value = state.selectedDate;
  }
}

function updateUrlDateParam(dateVal) {
  const url = new URL(window.location.href);
  if (dateVal && dateVal !== 'all') url.searchParams.set('date', dateVal);
  else url.searchParams.delete('date');
  window.history.replaceState({}, '', url);
}

function getDateFilteredArticles() {
  const articles = state.archive?.articles || [];
  if (!state.selectedDate || state.selectedDate === 'all') return articles;
  return articles.filter((a) => a.publishDate === state.selectedDate);
}

function renderCategoryBar(dateArticles) {
  const categories = state.archive?.categories || DEFAULT_CATEGORIES;
  const counts = new Map();
  for (const a of dateArticles) {
    counts.set(a.category, (counts.get(a.category) || 0) + 1);
  }

  const savedCount = dateArticles.filter((a) => state.bookmarks.has(a.id)).length;
  const chips = [
    { id: 'all', label: 'Tümü', color: null, count: dateArticles.length },
    ...categories.map((c) => ({ ...c, count: counts.get(c.id) || 0 })),
    { id: 'saved', label: 'Kaydedilenler', color: '#a855f7', count: savedCount },
  ];

  els.categoryBar.innerHTML = '';
  for (const chip of chips) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-chip${state.selectedCategory === chip.id ? ' active' : ''}`;

    if (chip.color) {
      const dot = document.createElement('span');
      dot.className = 'cat-dot';
      dot.style.background = chip.color;
      btn.appendChild(dot);
    }

    const text = document.createElement('span');
    text.textContent = chip.count > 0 ? `${chip.label} (${chip.count})` : chip.label;
    btn.appendChild(text);

    btn.addEventListener('click', () => {
      state.selectedCategory = chip.id;
      render();
    });
    els.categoryBar.appendChild(btn);
  }
}

function renderDigestBanner() {
  if (!state.selectedDate || state.selectedDate === 'all') {
    els.digestCard.classList.add('hidden');
    return;
  }
  const dayInfo = (state.archive?.days || []).find((d) => d.date === state.selectedDate);
  if (!dayInfo?.dailySummaryTr) {
    els.digestCard.classList.add('hidden');
    return;
  }

  els.digestCard.classList.remove('hidden');
  els.digestBadge.textContent = dayInfo.isWeekendRollup
    ? 'Hafta Sonu + Pazartesi Toplu Özeti'
    : 'Sabah Özeti';
  els.digestDateLabel.textContent = formatShortDateTr(dayInfo.date);
  els.digestText.textContent = dayInfo.dailySummaryTr;
}

function renderArticles(dateArticles) {
  let filtered = dateArticles;
  if (state.selectedCategory === 'saved') {
    filtered = filtered.filter((a) => state.bookmarks.has(a.id));
  } else if (state.selectedCategory !== 'all') {
    filtered = filtered.filter((a) => a.category === state.selectedCategory);
  }

  const q = state.searchQuery.trim().toLocaleLowerCase('tr-TR');
  if (q) {
    filtered = filtered.filter((a) =>
      `${a.titleTr || ''} ${a.title || ''} ${a.summaryTr || ''} ${a.source || ''}`
        .toLocaleLowerCase('tr-TR')
        .includes(q)
    );
  }

  els.articlesMeta.textContent = `${filtered.length} haber listeleniyor`;
  els.articlesList.innerHTML = '';

  if (filtered.length === 0) {
    els.emptyState.classList.remove('hidden');
    els.emptyTitle.textContent = state.archive ? 'Haber bulunamadı' : 'Arşiv henüz boş';
    els.emptyDesc.textContent = state.archive
      ? 'Başka bir tarih veya kategori seçmeyi deneyin.'
      : 'GitHub Actions ilk kez çalıştığında haberler burada görünecek.';
    return;
  }

  els.emptyState.classList.add('hidden');
  const fragment = document.createDocumentFragment();

  for (const article of filtered) {
    const meta = getCategoryMeta(article.category);
    const card = document.createElement('article');
    card.className = `article-card${state.readIds.has(article.id) ? ' is-read' : ''}`;

    const top = document.createElement('div');
    top.className = 'article-card-top';

    const catPill = document.createElement('span');
    catPill.className = 'cat-pill';
    const dot = document.createElement('span');
    dot.className = 'cat-dot';
    dot.style.background = meta.color;
    const catText = document.createElement('span');
    catText.textContent = meta.label;
    catPill.append(dot, catText);

    const timeEl = document.createElement('span');
    timeEl.className = 'article-time';
    const clock = formatTimeIstanbul(article.publishedAt);
    timeEl.textContent =
      state.selectedDate === 'all'
        ? `${formatShortDateTr(article.publishDate)} · ${clock}`
        : clock;

    top.append(catPill, timeEl);

    const title = document.createElement('h3');
    title.className = 'article-title';
    title.textContent = article.titleTr || article.title;

    const summary = document.createElement('p');
    summary.className = 'article-summary';
    summary.textContent = article.summaryTr || article.summary || '';

    const footer = document.createElement('div');
    footer.className = 'article-footer';

    const source = document.createElement('span');
    source.textContent = article.isWeekendItem
      ? `${article.source} · Hafta Sonu`
      : article.source;

    const actions = document.createElement('div');
    actions.className = 'article-actions';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    const isSaved = state.bookmarks.has(article.id);
    saveBtn.className = `mini-btn${isSaved ? ' saved' : ''}`;
    saveBtn.textContent = isSaved ? '★ Kayıtlı' : '☆ Kaydet';
    saveBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleBookmark(article.id);
    });

    actions.appendChild(saveBtn);
    footer.append(source, actions);
    card.append(top, title, summary, footer);

    card.addEventListener('click', () => openArticleDetail(article));
    fragment.appendChild(card);
  }

  els.articlesList.appendChild(fragment);
}

function toggleBookmark(id) {
  if (state.bookmarks.has(id)) state.bookmarks.delete(id);
  else state.bookmarks.add(id);
  saveJsonStorage(STORAGE_BOOKMARKS_KEY, [...state.bookmarks]);
  render();
  if (state.activeArticle?.id === id) {
    updateDetailBookmarkBtn();
  }
}

function updateDetailBookmarkBtn() {
  if (!state.activeArticle) return;
  const saved = state.bookmarks.has(state.activeArticle.id);
  els.detailBookmark.textContent = saved ? '★ Kaydedildi' : '☆ Kaydet';
}

function openArticleDetail(article) {
  state.activeArticle = article;
  state.readIds.add(article.id);
  saveJsonStorage(STORAGE_READ_KEY, [...state.readIds].slice(-500));

  const meta = getCategoryMeta(article.category);
  els.detailCategory.innerHTML = '';
  const dot = document.createElement('span');
  dot.className = 'cat-dot';
  dot.style.background = meta.color;
  const txt = document.createElement('span');
  txt.textContent = meta.label;
  els.detailCategory.append(dot, txt);

  els.detailWeekendTag.classList.toggle('hidden', !article.isWeekendItem);
  els.detailSourceTime.textContent = `${article.source} · ${formatShortDateTr(article.publishDate)} ${formatTimeIstanbul(article.publishedAt)}`;
  els.detailTitle.textContent = article.titleTr || article.title;

  if (article.titleTr && article.title && article.titleTr !== article.title) {
    els.detailOriginalTitle.textContent = `Orijinal: ${article.title}`;
    els.detailOriginalTitle.classList.remove('hidden');
  } else {
    els.detailOriginalTitle.classList.add('hidden');
  }

  els.detailSummary.textContent = article.summaryTr || article.summary || 'Özet mevcut değil.';
  els.detailLink.href = article.url;
  updateDetailBookmarkBtn();

  els.detailBackdrop.classList.remove('hidden');
  els.detailBackdrop.setAttribute('aria-hidden', 'false');
  render();
}

function closeDetailModal() {
  state.activeArticle = null;
  els.detailBackdrop.classList.add('hidden');
  els.detailBackdrop.setAttribute('aria-hidden', 'true');
}

function updateCacheInfo() {
  const count = state.archive?.articles?.length || 0;
  const lastSync = localStorage.getItem(STORAGE_LAST_SYNC_KEY);
  const syncLabel = lastSync ? formatTimeIstanbul(lastSync) : 'Yok';
  els.cacheInfoText.textContent = `${count} haber yerel bellekte · Son eşitleme: ${syncLabel}`;
}

function render() {
  if (!state.selectedDate) state.selectedDate = resolveInitialDate();
  renderDateStrip();
  const dateArticles = getDateFilteredArticles();
  renderCategoryBar(dateArticles);
  renderDigestBanner();
  renderArticles(dateArticles);
  updateCacheInfo();
}

async function fetchArchive({ forceNetwork = false } = {}) {
  els.syncStatus.textContent = 'Güncelleniyor...';
  try {
    const query = forceNetwork ? `?t=${Date.now()}` : `?t=${Math.floor(Date.now() / 60000)}`;
    const res = await fetch(`./archive-30d.json${query}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.archive = data;
    saveJsonStorage(STORAGE_ARCHIVE_KEY, data);
    localStorage.setItem(STORAGE_LAST_SYNC_KEY, new Date().toISOString());
    els.offlineBanner.classList.add('hidden');
    els.syncStatus.textContent = `${data.articles?.length || 0} haber · Son ${data.retentionDays || 30} gün`;
    if (!state.selectedDate) state.selectedDate = resolveInitialDate();
    render();
  } catch (err) {
    if (state.archive) {
      els.offlineBanner.classList.remove('hidden');
      els.syncStatus.textContent = `Yerel önbellek (${state.archive.articles?.length || 0} haber)`;
      render();
    } else {
      els.syncStatus.textContent = 'Arşiv bekleniyor';
      render();
    }
  }
}

function showSettingsFeedback(message, isError = false) {
  els.settingsFeedback.textContent = message;
  els.settingsFeedback.classList.toggle('is-error', isError);
  els.settingsFeedback.classList.remove('hidden');
}

function updateSettingsUi() {
  const configured = isFirebaseConfigured();
  els.firebaseUnconfiguredBox.classList.toggle('hidden', configured);
  els.authCard.classList.toggle('hidden', !configured);

  const signedIn = Boolean(state.firebase.user);
  els.btnGoogleSignin.classList.toggle('hidden', !configured || signedIn);
  els.btnGoogleSignout.classList.toggle('hidden', !configured || !signedIn);
  els.authStatusText.textContent = signedIn
    ? `Bağlı: ${state.firebase.user.email}`
    : 'Ayarları değiştirmek için Google ile giriş yapın.';

  els.togglePush.disabled = !configured || !signedIn;
  els.toggleEmail.disabled = !configured || !signedIn;
  els.togglePush.checked = state.firebase.pushEnabled;
  els.toggleEmail.checked = state.firebase.emailEnabled;
  els.settingsDot.classList.toggle('hidden', !(configured && signedIn));
}

async function initFirebaseClient() {
  if (!isFirebaseConfigured()) {
    updateSettingsUi();
    return;
  }

  try {
    const [appMod, authMod, fsMod, msgMod] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js'),
      import('https://www.gstatic.com/firebasejs/11.6.0/firebase-messaging.js'),
    ]);

    const app = appMod.initializeApp(FIREBASE_CONFIG);
    const auth = authMod.getAuth(app);
    const db = fsMod.getFirestore(app);
    let messaging = null;
    if (await msgMod.isSupported().catch(() => false)) {
      messaging = msgMod.getMessaging(app);
    }

    state.firebase.ready = true;
    state.firebase.auth = { ...authMod, instance: auth };
    state.firebase.db = { ...fsMod, instance: db };
    state.firebase.messaging = messaging ? { ...msgMod, instance: messaging } : null;

    authMod.onAuthStateChanged(auth, async (user) => {
      state.firebase.user = user || null;
      if (user) {
        await loadFirestoreSettings();
      }
      updateSettingsUi();
    });
  } catch (err) {
    console.warn('[firebase-client] Init error:', err);
    showSettingsFeedback(`Firebase yüklenemedi: ${err.message}`, true);
  }
}

async function loadFirestoreSettings() {
  const dbWrap = state.firebase.db;
  if (!dbWrap) return;
  try {
    const ref = dbWrap.doc(dbWrap.instance, 'app_settings', 'global');
    const snap = await dbWrap.getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      state.firebase.emailEnabled = data.emailEnabled === true;
      state.firebase.pushEnabled =
        data.pushEnabled !== false && Boolean(localStorage.getItem(STORAGE_FCM_TOKEN_KEY));
    }
  } catch (err) {
    showSettingsFeedback(`Ayarlar okunamadı (Firestore yetkisi kontrol edin): ${err.message}`, true);
  }
}

async function saveGlobalSettings(partial) {
  const dbWrap = state.firebase.db;
  if (!dbWrap) return;
  const ref = dbWrap.doc(dbWrap.instance, 'app_settings', 'global');
  await dbWrap.setDoc(
    ref,
    {
      emailEnabled: state.firebase.emailEnabled,
      pushEnabled: state.firebase.pushEnabled,
      updatedAt: new Date().toISOString(),
      ...partial,
    },
    { merge: true }
  );
}

async function handlePushToggle(enabled) {
  if (!state.firebase.user || !state.firebase.db) {
    els.togglePush.checked = !enabled;
    return;
  }

  try {
    if (enabled) {
      if (!('Notification' in window)) {
        throw new Error('Bu tarayıcı push bildirimini desteklemiyor.');
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        throw new Error('Bildirim izni verilmedi.');
      }
      if (!state.firebase.messaging) {
        throw new Error('Bu cihazda FCM Web Push desteklenmiyor.');
      }
      if (!VAPID_KEY || VAPID_KEY.startsWith('YOUR_')) {
        throw new Error('public/firebase-config.js içinde VAPID_KEY tanımlanmamış.');
      }

      const swReg = state.swRegistration || (await navigator.serviceWorker.register('./sw.js'));
      const token = await state.firebase.messaging.getToken(state.firebase.messaging.instance, {
        vapidKey: VAPID_KEY,
        serviceWorkerRegistration: swReg,
      });
      if (!token) throw new Error('FCM token alınamadı.');

      const tokenDocId = token.slice(0, 32).replace(/[^a-zA-Z0-9_-]/g, '_');
      const tokenRef = state.firebase.db.doc(
        state.firebase.db.instance,
        'fcm_tokens',
        tokenDocId
      );
      const existingTokenSnap = await state.firebase.db.getDoc(tokenRef);
      const nowIso = new Date().toISOString();
      const tokenPayload = {
        token,
        userAgent: navigator.userAgent.slice(0, 300),
        platform: (navigator.platform || 'web').slice(0, 60),
        subscribed: false,
        updatedAt: nowIso,
      };
      if (!existingTokenSnap.exists()) {
        tokenPayload.createdAt = nowIso;
      }
      await state.firebase.db.setDoc(tokenRef, tokenPayload, { merge: true });
      localStorage.setItem(STORAGE_FCM_TOKEN_KEY, token);
      state.firebase.pushEnabled = true;
      await saveGlobalSettings({ pushEnabled: true });
      showSettingsFeedback('Cihaz kaydedildi! Bir sonraki çalıştırmada daily_news konusuna eklenecek.');
    } else {
      const existingToken = localStorage.getItem(STORAGE_FCM_TOKEN_KEY);
      if (existingToken) {
        const tokenDocId = existingToken.slice(0, 32).replace(/[^a-zA-Z0-9_-]/g, '_');
        const tokenRef = state.firebase.db.doc(
          state.firebase.db.instance,
          'fcm_tokens',
          tokenDocId
        );
        await state.firebase.db.deleteDoc(tokenRef).catch(() => {});
        localStorage.removeItem(STORAGE_FCM_TOKEN_KEY);
      }
      state.firebase.pushEnabled = false;
      await saveGlobalSettings({ pushEnabled: false });
      showSettingsFeedback('Bu cihaz için sabah push bildirimi kapatıldı.');
    }
  } catch (err) {
    els.togglePush.checked = !enabled;
    state.firebase.pushEnabled = !enabled;
    showSettingsFeedback(err.message, true);
  }
  updateSettingsUi();
}

async function handleEmailToggle(enabled) {
  if (!state.firebase.user || !state.firebase.db) {
    els.toggleEmail.checked = !enabled;
    return;
  }
  try {
    state.firebase.emailEnabled = enabled;
    await saveGlobalSettings({ emailEnabled: enabled });
    showSettingsFeedback(
      enabled
        ? 'Günlük Gmail özeti açıldı. Sabah 08:00 bülteni e-posta olarak da gelecek.'
        : 'Günlük Gmail özeti kapatıldı.'
    );
  } catch (err) {
    state.firebase.emailEnabled = !enabled;
    els.toggleEmail.checked = !enabled;
    showSettingsFeedback(`Kaydedilemedi: ${err.message}`, true);
  }
  updateSettingsUi();
}

function bindEvents() {
  els.btnTheme.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  els.btnRefresh.addEventListener('click', () => fetchArchive({ forceNetwork: true }));

  els.nativeDatePicker.addEventListener('change', (e) => {
    if (!e.target.value) return;
    state.selectedDate = e.target.value;
    updateUrlDateParam(e.target.value);
    render();
  });

  els.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    els.btnClearSearch.classList.toggle('hidden', !state.searchQuery);
    render();
  });

  els.btnClearSearch.addEventListener('click', () => {
    state.searchQuery = '';
    els.searchInput.value = '';
    els.btnClearSearch.classList.add('hidden');
    render();
  });

  // Detail modal
  els.btnCloseDetail.addEventListener('click', closeDetailModal);
  els.detailBackdrop.addEventListener('click', (e) => {
    if (e.target === els.detailBackdrop) closeDetailModal();
  });
  els.detailBookmark.addEventListener('click', () => {
    if (state.activeArticle) toggleBookmark(state.activeArticle.id);
  });
  els.detailShare.addEventListener('click', async () => {
    if (!state.activeArticle) return;
    const shareData = {
      title: state.activeArticle.titleTr || state.activeArticle.title,
      text: state.activeArticle.summaryTr || '',
      url: state.activeArticle.url,
    };
    if (navigator.share) {
      await navigator.share(shareData).catch(() => {});
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(shareData.url).catch(() => {});
      els.detailShare.textContent = 'Kopyalandı';
      setTimeout(() => {
        els.detailShare.textContent = 'Paylaş';
      }, 1500);
    }
  });

  // Settings modal
  els.btnSettings.addEventListener('click', () => {
    els.settingsFeedback.classList.add('hidden');
    updateSettingsUi();
    els.settingsBackdrop.classList.remove('hidden');
    els.settingsBackdrop.setAttribute('aria-hidden', 'false');
  });
  els.btnCloseSettings.addEventListener('click', () => {
    els.settingsBackdrop.classList.add('hidden');
    els.settingsBackdrop.setAttribute('aria-hidden', 'true');
  });
  els.settingsBackdrop.addEventListener('click', (e) => {
    if (e.target === els.settingsBackdrop) {
      els.settingsBackdrop.classList.add('hidden');
      els.settingsBackdrop.setAttribute('aria-hidden', 'true');
    }
  });

  els.btnGoogleSignin.addEventListener('click', async () => {
    if (!state.firebase.auth) return;
    try {
      const provider = new state.firebase.auth.GoogleAuthProvider();
      await state.firebase.auth.signInWithPopup(state.firebase.auth.instance, provider);
      showSettingsFeedback('Google hesabı bağlandı.');
    } catch (err) {
      showSettingsFeedback(`Giriş başarısız: ${err.message}`, true);
    }
  });

  els.btnGoogleSignout.addEventListener('click', async () => {
    if (!state.firebase.auth) return;
    await state.firebase.auth.signOut(state.firebase.auth.instance);
    showSettingsFeedback('Oturum kapatıldı.');
  });

  els.togglePush.addEventListener('change', (e) => handlePushToggle(e.target.checked));
  els.toggleEmail.addEventListener('change', (e) => handleEmailToggle(e.target.checked));

  els.btnClearCache.addEventListener('click', async () => {
    localStorage.removeItem(STORAGE_ARCHIVE_KEY);
    await fetchArchive({ forceNetwork: true });
    showSettingsFeedback('Arşiv yeniden indirildi.');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDetailModal();
      els.settingsBackdrop.classList.add('hidden');
    }
  });
}

async function bootstrap() {
  applyTheme(localStorage.getItem(STORAGE_THEME_KEY) || 'dark');
  bindEvents();

  if (state.archive) {
    state.selectedDate = resolveInitialDate();
    render();
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        state.swRegistration = reg;
      })
      .catch((err) => console.warn('[sw] Register failed:', err));
  }

  await Promise.all([fetchArchive(), initFirebaseClient()]);
}

bootstrap();
