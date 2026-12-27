/* Terms and Privacy pages: fill in the business details from js/config.js. */
(function () {
  const { config: cfg, ui } = MINOX;
  ui.doodleBg();
  const c = cfg.company || {};
  const lines = [
    ['Business name', c.legalName || cfg.brand.name],
    ['SSM registration no.', c.regNo],
    ['Address', c.address],
    ['Email', `<a href="mailto:${ui.esc(cfg.contactEmail)}">${ui.esc(cfg.contactEmail)}</a>`, true],
    ['Phone', c.phone],
  ].filter(([, v]) => v);
  document.querySelectorAll('[data-company]').forEach((el) => {
    el.innerHTML = lines.map(([k, v, html]) => `<dt>${k}</dt><dd>${html ? v : ui.esc(v)}</dd>`).join('');
  });
  document.querySelectorAll('[data-email]').forEach((el) => { el.href = 'mailto:' + cfg.contactEmail; el.textContent = cfg.contactEmail; });
  document.querySelectorAll('[data-brand]').forEach((el) => (el.textContent = c.legalName || cfg.brand.name));
})();
