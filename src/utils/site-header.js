(() => {
  const script = document.currentScript;
  const rootPath = new URL(script.src).pathname.replace(/src\/utils\/site-header\.js$/, '');
  const homeHref = `${rootPath}index.html`;
  const isHome = location.pathname.endsWith('/') || location.pathname.endsWith('/index.html');
  const links = [
    { label: 'Accueil', href: homeHref, icon: '⌂' },
    { label: 'Histoire', href: `${rootPath}src/hist/Frise_Prehistoire_Complete_Wiki.html`, icon: '◷' },
    { label: 'Musique', href: `${rootPath}src/music/major_scales.html`, icon: '♫' },
    { label: 'Révision', href: `${rootPath}src/revi/today_review.html`, icon: '✓' },
    { label: 'EnglishTalking', href: `${rootPath}src/talk/week1.html`, icon: '✦' },
    { label: '汉语', href: `${rootPath}src/zhcn/chinese_charc.html`, icon: '文' }
  ];

  const style = document.createElement('style');
  style.textContent = `
    :root { --daydayup-header-height: 58px; }
    body.daydayup-has-site-header { padding-top: calc(var(--daydayup-header-height) + 14px) !important; }
    .daydayup-site-header {
      position: fixed;
      z-index: 1000;
      top: 0;
      right: 0;
      left: 0;
      min-height: var(--daydayup-header-height);
      color: #fff;
      background: rgba(8, 116, 119, .96);
      border-bottom: 3px solid #ffd166;
      box-shadow: 0 5px 18px rgba(36, 48, 71, .18);
      font-family: "Trebuchet MS", "Segoe UI", sans-serif;
    }
    .daydayup-site-header__inner {
      display: flex;
      width: min(1160px, calc(100% - 28px));
      min-height: var(--daydayup-header-height);
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin: 0 auto;
    }
    .daydayup-site-header__brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: #fff;
      font-size: .86rem;
      font-weight: 900;
      letter-spacing: .08em;
      text-decoration: none;
      text-transform: uppercase;
    }
    .daydayup-site-header__back { display: inline-grid; width: 34px; height: 34px; place-items: center; color: #fff; border: 1px solid rgba(255,255,255,.55); border-radius: 7px; font-size: 1.25rem; font-weight: 800; line-height: 1; text-decoration: none; }
    .daydayup-site-header__back:hover, .daydayup-site-header__back:focus-visible { color: #243047; background: #fff1c9; outline: none; }
    .daydayup-site-header__mark { color: #ffd166; font-size: 1.3rem; line-height: 1; }
    .daydayup-site-header__toggle {
      display: none;
      width: 42px;
      height: 38px;
      padding: 0;
      color: #fff;
      background: transparent;
      border: 1px solid rgba(255,255,255,.65);
      border-radius: 7px;
      cursor: pointer;
    }
    .daydayup-site-header__toggle:hover, .daydayup-site-header__toggle:focus-visible { background: rgba(255,255,255,.14); outline: 2px solid #ffd166; outline-offset: 2px; }
    .daydayup-site-header__bars, .daydayup-site-header__bars::before, .daydayup-site-header__bars::after { display: block; width: 18px; height: 2px; margin: auto; background: currentColor; border-radius: 2px; content: ""; }
    .daydayup-site-header__bars { position: relative; }
    .daydayup-site-header__bars::before { position: absolute; top: -6px; }
    .daydayup-site-header__bars::after { position: absolute; top: 6px; }
    .daydayup-site-header__nav { display: flex; align-items: center; gap: 4px; }
    .daydayup-site-header__link { display: inline-flex; align-items: center; gap: 6px; padding: 8px 9px; color: #eaffff; border-radius: 6px; font-size: .8rem; font-weight: 800; text-decoration: none; white-space: nowrap; }
    .daydayup-site-header__link:hover, .daydayup-site-header__link:focus-visible, .daydayup-site-header__link.is-current { color: #243047; background: #fff1c9; outline: none; }
    .daydayup-site-header__icon { color: #ffd166; font-size: 1rem; }
    .daydayup-home-hero { animation: daydayup-hero-arrival 850ms cubic-bezier(.2,.8,.2,1) both; }
    .daydayup-home-hero::after { animation: daydayup-star-drift 4s ease-in-out 850ms infinite alternate; transform-origin: 50% 75%; }
    @keyframes daydayup-hero-arrival { from { opacity: 0; transform: translateY(18px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
    @keyframes daydayup-star-drift { from { transform: rotate(12deg) translateY(0); } to { transform: rotate(18deg) translateY(-9px); } }
    @media (max-width: 720px) {
      .daydayup-site-header__toggle { display: inline-grid; place-items: center; }
      .daydayup-site-header__nav { position: absolute; top: calc(100% + 3px); right: 14px; left: 14px; display: none; padding: 8px; background: #087477; border: 1px solid rgba(255,255,255,.35); border-radius: 9px; box-shadow: 0 10px 22px rgba(36,48,71,.2); }
      .daydayup-site-header__nav.is-open { display: grid; }
      .daydayup-site-header__link { padding: 11px 12px; }
    }
    @media (prefers-reduced-motion: reduce) { .daydayup-home-hero, .daydayup-home-hero::after { animation: none; } }
  `;
  document.head.appendChild(style);

  if (isHome) {
    const hero = document.querySelector('body > main > header:not(.daydayup-site-header)');
    if (hero) hero.classList.add('daydayup-home-hero');
    return;
  }

  document.body.classList.add('daydayup-has-site-header');

  const header = document.createElement('header');
  header.className = 'daydayup-site-header';
  header.innerHTML = `
    <div class="daydayup-site-header__inner">
      <a class="daydayup-site-header__back" href="${homeHref}" aria-label="Retour à l’accueil" title="Retour à l’accueil">←</a>
      <a class="daydayup-site-header__brand" href="${homeHref}"><span class="daydayup-site-header__mark" aria-hidden="true">✦</span> DayDayUp</a>
      <button class="daydayup-site-header__toggle" type="button" aria-expanded="false" aria-controls="daydayup-navigation" aria-label="Ouvrir le menu"><span class="daydayup-site-header__bars" aria-hidden="true"></span></button>
      <nav class="daydayup-site-header__nav" id="daydayup-navigation" aria-label="Navigation principale">
        ${links.map(link => `<a class="daydayup-site-header__link" href="${link.href}"><span class="daydayup-site-header__icon" aria-hidden="true">${link.icon}</span>${link.label}</a>`).join('')}
      </nav>
    </div>`;
  document.body.prepend(header);

  const current = `${location.pathname}${location.search}`;
  header.querySelectorAll('.daydayup-site-header__link').forEach(link => {
    if (new URL(link.href).pathname === location.pathname) link.classList.add('is-current');
  });

  const toggle = header.querySelector('.daydayup-site-header__toggle');
  const nav = header.querySelector('.daydayup-site-header__nav');
  toggle.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.setAttribute('aria-label', isOpen ? 'Fermer le menu' : 'Ouvrir le menu');
  });
  nav.addEventListener('click', () => {
    nav.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Ouvrir le menu');
  });

})();
