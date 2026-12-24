(() => {
  const doc = document.documentElement;
  doc.classList.add('js');

  // Mobile navigation
  const toggle = document.querySelector('.nav-toggle');
  const links = document.getElementById('nav-links');
  if (toggle && links) {
    const setOpen = (open) => {
      links.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
    };
    toggle.addEventListener('click', () => setOpen(!links.classList.contains('open')));
    links.addEventListener('click', (event) => {
      if (event.target.closest('a')) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') setOpen(false);
    });
  }

  // Hero screenshot theme switch
  const heroShot = document.querySelector('.hero-shot');
  if (heroShot) {
    const inline = document.querySelector('.inline-toggle');
    const setMode = (mode) => {
      heroShot.dataset.mode = mode;
      document.querySelectorAll('.hero .shot-toggle [data-shot-theme]').forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.shotTheme === mode));
      });
      if (inline) inline.textContent = mode === 'dark' ? 'switch to light' : 'switch to dark';
    };
    document.querySelectorAll('.hero [data-shot-theme]').forEach((button) => {
      button.addEventListener('click', () => setMode(button.dataset.shotTheme));
    });
  }

  // Copy code blocks
  document.querySelectorAll('.copy-btn').forEach((button) => {
    button.addEventListener('click', async () => {
      const target = document.querySelector(button.dataset.copy);
      if (!target) return;
      const text = target.textContent || '';
      let ok = false;
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        const range = document.createRange();
        range.selectNodeContents(target);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        ok = false;
      }
      button.textContent = ok ? 'Copied' : 'Press ⌘C';
      window.setTimeout(() => { button.textContent = 'Copy'; }, 1800);
    });
  });
})();
