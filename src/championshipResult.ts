const dismissedKey = 'satranc.wcc2026.final.dismissed';

// Keep shared positions and puzzles directly accessible, even on the first visit.
export function showChampionshipResult(language: string) {
  const params = new URLSearchParams(window.location.search);
  if (['parti', 'hamle', 'round'].some(key => params.has(key)) || location.hash) return;
  try {
    if (sessionStorage.getItem(dismissedKey) === '1') return;
  } catch { /* Some embedded browsers block storage. */ }

  const dialog = document.createElement('dialog');
  if (!dialog.showModal || document.querySelector('.wc-result')) return;
  const tr = language !== 'en';
  dialog.className = 'wc-result';
  dialog.lang = tr ? 'tr' : 'en';
  dialog.setAttribute('aria-labelledby', 'wc-result-heading');
  dialog.setAttribute('aria-describedby', 'wc-result-score wc-result-message');
  dialog.innerHTML = `
    <div class="wc-card">
      <button type="button" class="wc-close" aria-label="${tr ? 'Kapat' : 'Close'}">×</button>
      <p class="wc-kicker">${tr ? 'Cenevre 2026' : 'Geneva 2026'}</p>
      <svg viewBox="0 0 128 94" width="116" height="85" aria-hidden="true">
        <path d="M38 23l-7-11m-5 29-13-4m15 24-12 4m74-42 7-11m5 29 13-4m-15 24 12 4" fill="none" stroke="#b9791f" stroke-width="2" stroke-linecap="round"/>
        <ellipse cx="64" cy="87" rx="37" ry="5" fill="#e5d9c6"/>
        <g fill="#fffdf8" stroke="#3b2f26" stroke-width="2.5" stroke-linejoin="round">
          <path d="M61 4h6v7h7v6h-7v9h-6v-9h-7v-6h7z"/>
          <path d="M52 49C30 29 46 17 64 29c18-12 34 0 12 20zM64 29v13M53 52q1 12-8 21h38q-9-9-8-21z"/>
          <rect x="49" y="47" width="30" height="7" rx="3"/>
          <path d="M45 72h38l5 10v4H40v-4z"/>
        </g>
      </svg>
      <h1 id="wc-result-heading">${tr ? 'Tebrikler,' : 'Congratulations,'} <em>Sindarov!</em></h1>
      <p class="wc-score" id="wc-result-score"><span>Sindarov</span><strong>7½ – 5½</strong><span>Gukesh</span></p>
      <p id="wc-result-message">${tr
        ? 'Birlikte maç izleyen herkese teşekkürler. Yakından takip ettiğim bir sonraki turnuvada yine canlı yayında buluşalım.'
        : 'Thanks for watching with me. I’ll be back live for the next tournament I follow closely.'}</p>
      <button type="button" class="wc-continue" autofocus>${tr ? 'Oyunları incele' : 'Explore the games'}</button>
    </div>`;

  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('click', event => {
    if (event.target === dialog || (event.target instanceof Element && event.target.closest('button'))) {
      dialog.close();
    }
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    try { sessionStorage.setItem(dismissedKey, '1'); } catch { /* Dismissal still works. */ }
  }, { once: true });

  document.body.append(dialog);
  try { dialog.showModal(); } catch { dialog.remove(); }
}
