(() => {
  const dialog = document.getElementById('lightbox-dialog');
  const imgEl = document.getElementById('lightbox-img');
  const vidEl = document.getElementById('lightbox-video');
  const titleEl = document.getElementById('lightbox-title');
  const descEl = document.getElementById('lightbox-desc');
  const closeBtn = document.getElementById('lightbox-close');

  function openLightbox(trigger) {
    const imgSrc = trigger.getAttribute('data-shot-src') || '';
    const videoSrc = trigger.getAttribute('data-video-src') || '';
    const title = trigger.getAttribute('data-shot-title') || 'System View';
    const desc = trigger.getAttribute('data-shot-desc') || '';
    if (!dialog) return;

    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = desc;

    if (videoSrc && vidEl && imgEl) {
      imgEl.classList.add('is-hidden-media');
      imgEl.src = '';
      vidEl.classList.remove('is-hidden-media');
      vidEl.src = videoSrc;
      vidEl.play().catch(() => {});
    } else if (imgEl) {
      if (vidEl) {
        vidEl.pause();
        vidEl.removeAttribute('src');
        vidEl.classList.add('is-hidden-media');
      }
      imgEl.classList.remove('is-hidden-media');
      imgEl.src = imgSrc;
      imgEl.alt = title;
    }

    if (!dialog.open) dialog.showModal();
  }

  function closeLightbox() {
    if (vidEl) {
      vidEl.pause();
    }
    dialog?.close();
  }

  document.querySelectorAll('[data-shot-src], [data-video-src]').forEach((el) => {
    el.addEventListener('click', () => openLightbox(el));
  });

  closeBtn?.addEventListener('click', closeLightbox);
  dialog?.addEventListener('click', (e) => {
    if (e.target === dialog) closeLightbox();
  });
  dialog?.addEventListener('close', () => {
    if (vidEl) vidEl.pause();
  });
})();
