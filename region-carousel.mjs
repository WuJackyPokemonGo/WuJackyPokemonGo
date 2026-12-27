
// Nine-region artwork: a light thumbnail entry, expanded on demand into the full original images.
// The shop banner runs as a carousel at every width.
const gallery = document.querySelector('.region-showcase');
if (gallery) {
  const viewer = gallery.querySelector('.region-viewer');
  const slides = [...gallery.querySelectorAll('.region-slide')];
  const dots = [...gallery.querySelectorAll('.region-dot')];
  const thumbs = [...gallery.querySelectorAll('.region-thumb')];
  const stage = gallery.querySelector('.region-stage');
  const toggle = gallery.querySelector('.region-toggle');
  const expand = gallery.querySelector('.region-expand');
  const announcement = gallery.querySelector('.region-announcement');
  const compact = matchMedia('(max-width: 900px)');
  const banner = gallery.dataset?.layout === 'banner';
  const isCarousel = () => banner || compact.matches;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const store = {
    get(key) { try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; } },
    set(key, value) { try { globalThis.localStorage?.setItem(key, value); } catch {} },
  };
  // 這個檔案不載字典：只有兩個按鈕名稱，九種語言直接寫在這裡。
  const TOGGLE = {
    en: ['Play slideshow', 'Pause slideshow'], ja: ['スライドショーを再生', 'スライドショーを一時停止'], ko: ['슬라이드쇼 재생', '슬라이드쇼 일시정지'],
    vi: ['Phát trình chiếu', 'Tạm dừng trình chiếu'], th: ['เล่นสไลด์โชว์', 'หยุดสไลด์โชว์ชั่วคราว'], id: ['Putar slideshow', 'Jeda slideshow'],
    es: ['Reproducir presentación', 'Pausar presentación'], pt: ['Reproduzir apresentação', 'Pausar apresentação'],
  };
  const INTERVAL = 2750;
  const HOLD_AFTER_INPUT = 8000;
  let current = 0;
  // A stored choice wins; otherwise honour the reduced-motion preference.
  const savedPause = store.get('wj_region_paused');
  let paused = savedPause === null ? reducedMotion.matches : savedPause === '1';
  let expanded = banner || store.get('wj_region_open') === '1';
  let hovering = false;
  let focused = false;
  let touching = false;
  let timer;
  let start;
  const count = slides.length;
  // 商品頁：第一張商品圖顯示後才載桌布，不和程式、商品圖搶網路。最多等 8 秒。
  let waiting = gallery.dataset?.wait === 'photo';
  // 輪播還沒進畫面時也不載、不換圖；捲開就停（不支援 IntersectionObserver 時照舊）。
  let near = !globalThis.IntersectionObserver;
  let photoReady = !waiting;
  const begin = () => { if (waiting && photoReady && near) { waiting = false; show(current); } };
  if (waiting) { const go = () => { photoReady = true; begin(); }; globalThis.addEventListener?.('wj-first-photo', go); setTimeout(go, 8000); }
  if (!near) new IntersectionObserver(entries => { near = entries.at(-1).isIntersecting; if (near) begin(); schedule(); }).observe(gallery);
  // 商品詳情等視窗開著時，後面的輪播不換圖。
  const covered = () => [...(document.querySelectorAll?.('dialog') ?? [])].some(dialog => dialog.open);
  function load(slide) { if (waiting) return; const img = slide?.querySelector?.('img[data-src]'); if (img?.dataset?.src && !img.src) img.src = img.dataset.src; }
  function loadAll() { slides.forEach(load); }
  function stop() { clearTimeout(timer); timer = undefined; }
  function schedule(delay = INTERVAL) {
    stop();
    if (expanded && isCarousel() && !paused && !hovering && !focused && !touching && near && !document.hidden) {
      timer = setTimeout(() => { if (!covered()) show(current + 1); schedule(); }, delay);
    }
  }
  function show(index, manual = false) {
    current = (index + count) % count;
    slides.forEach((slide, i) => {
      slide.classList.toggle('is-active', i === current);
      slide.setAttribute('aria-hidden', String(isCarousel() && i !== current));
      if (expanded && (i === current || i === (current + 1) % count)) load(slide);
    });
    dots.forEach((dot, i) => {
      dot.classList.toggle('is-active', i === current);
      dot.setAttribute('aria-pressed', String(i === current));
    });
    thumbs.forEach((thumb, i) => thumb.setAttribute('aria-current', i === current ? 'true' : 'false'));
    viewer?.setAttribute('aria-roledescription', isCarousel() ? 'carousel' : 'gallery');
    if (manual) {
      if (announcement) announcement.textContent = slides[current].getAttribute('aria-label');
      // Give the visitor time to look before autoplay continues.
      schedule(HOLD_AFTER_INPUT);
    }
  }
  function updateToggle() {
    toggle.setAttribute('aria-pressed', String(paused));
    toggle.setAttribute('aria-label', (TOGGLE[document.documentElement?.lang] ?? ['播放輪播', '暫停輪播'])[paused ? 0 : 1]);
    toggle.textContent = paused ? '▶' : 'Ⅱ';
  }
  // 換語言後按鈕名稱跟著換。
  if (globalThis.MutationObserver && document.documentElement) new MutationObserver(updateToggle).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
  function setExpanded(open, {remember = true} = {}) {
    expanded = open;
    if (viewer) viewer.hidden = !open;
    gallery.classList.toggle('is-expanded', open);
    if (expand) {
      expand.setAttribute('aria-expanded', String(open));
      const zh = (document.documentElement?.lang ?? 'zh-Hant') === 'zh-Hant';
      expand.textContent = open ? (zh ? '收起原圖 ▴' : 'Hide artwork ▴') : (zh ? '完整瀏覽 ▾' : 'View full artwork ▾');
    }
    if (remember) store.set('wj_region_open', open ? '1' : '0');
    if (open && !isCarousel()) loadAll();
    show(current);
    schedule();
  }
  gallery.querySelector('.region-prev').addEventListener('click', () => show(current - 1, true));
  gallery.querySelector('.region-next').addEventListener('click', () => show(current + 1, true));
  dots.forEach((dot, i) => dot.addEventListener('click', () => show(i, true)));
  thumbs.forEach((thumb, i) => thumb.addEventListener('click', () => {
    if (!expanded) setExpanded(true);
    show(i, true);
    if (!isCarousel()) slides[i]?.scrollIntoView?.({block: 'nearest', inline: 'nearest'});
    viewer?.scrollIntoView?.({block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth'});
  }));
  expand?.addEventListener('click', () => setExpanded(!expanded));
  toggle.addEventListener('click', () => {
    paused = !paused;
    store.set('wj_region_paused', paused ? '1' : '0');
    updateToggle();
    schedule();
  });
  (viewer ?? gallery).addEventListener('keydown', event => {
    if (!isCarousel()) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      show(current + (event.key === 'ArrowLeft' ? -1 : 1), true);
    }
  });
  gallery.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { hovering = true; stop(); } });
  gallery.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') { hovering = false; schedule(); } });
  gallery.addEventListener('pointerdown', () => { focused = false; });
  gallery.addEventListener('focusin', event => {
    focused = Boolean(event.target?.matches?.(':focus-visible'));
    schedule();
  });
  gallery.addEventListener('focusout', event => { focused = gallery.contains(event.relatedTarget) && Boolean(event.relatedTarget?.matches?.(':focus-visible')); schedule(); });
  stage.addEventListener('pointerdown', event => {
    if (!isCarousel() || !event.isPrimary) return;
    start = {x: event.clientX, y: event.clientY, id: event.pointerId};
    touching = true;
    stop();
    stage.setPointerCapture?.(event.pointerId);
  });
  stage.addEventListener('pointerup', event => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    touching = false;
    start = undefined;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) show(current + (dx < 0 ? 1 : -1), true);
    else schedule(HOLD_AFTER_INPUT);
  });
  stage.addEventListener('pointercancel', () => { start = undefined; touching = false; schedule(HOLD_AFTER_INPUT); });
  // Hidden tab: stop. Visible again: resume only if the visitor has not paused.
  document.addEventListener('visibilitychange', () => schedule());
  compact.addEventListener('change', () => { if (!isCarousel() && expanded) loadAll(); show(current); schedule(); });
  reducedMotion.addEventListener?.('change', () => {
    if (store.get('wj_region_paused') !== null) return;
    paused = reducedMotion.matches;
    updateToggle();
    schedule();
  });
  globalThis.addEventListener?.('wj-language-change', () => setExpanded(expanded, {remember: false}));
  updateToggle();
  setExpanded(expanded, {remember: false});
}
