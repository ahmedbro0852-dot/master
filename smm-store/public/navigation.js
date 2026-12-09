(() => {
  const opener = document.getElementById('open-store-menu');
  const drawer = document.getElementById('store-menu');
  const closer = document.getElementById('close-store-menu');
  let destination = null;

  opener.addEventListener('click', () => {
    if (drawer.open) return;
    if (typeof drawer.showModal === 'function') drawer.showModal();
    else drawer.setAttribute('open', '');
    opener.setAttribute('aria-expanded', 'true');
    closer.focus();
  });

  function closeDrawer() {
    if (!drawer.open) return;
    if (typeof drawer.close === 'function') drawer.close();
    else {
      drawer.removeAttribute('open');
      restoreFocus();
    }
  }

  function restoreFocus() {
    opener.setAttribute('aria-expanded', 'false');
    if (!destination) {
      opener.focus({ preventScroll: true });
      return;
    }
    const section = destination;
    destination = null;
    const heading = section.querySelector('h1, h2, h3') || section;
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }

  closer.addEventListener('click', closeDrawer);
  drawer.addEventListener('close', restoreFocus);
  drawer.addEventListener('click', event => {
    if (event.target === drawer) closeDrawer();
  });
  drawer.querySelectorAll('nav a[href^="#"]').forEach(link => {
    link.addEventListener('click', () => {
      destination = document.getElementById(link.hash.slice(1));
      closeDrawer();
    });
  });
})();
