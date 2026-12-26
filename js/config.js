/* ==========================================================================
   MINOX — site configuration
   One place for links, contact details and feature switches.
   When the backend is ready, change API settings and flip SHOP_OPEN.
   ========================================================================== */
window.MINOX = window.MINOX || {};

MINOX.config = {
  brand: {
    name: 'MINOX',
    handle: 'minox.label',
    founded: 2026,
    country: 'Malaysia',
    tagline: 'Fashion beyond clothing. Creativity beyond boundaries. Impact beyond business.',
  },

  contactEmail: 'minox.co.contact@gmail.com',

  socials: {
    tiktok: 'https://www.tiktok.com/@minox.label',
    instagram: 'https://www.instagram.com/minox.label/',
  },

  features: {
    // false = shop, cart and accounts show "coming soon" states.
    // true  = product grid, add-to-cart, login/sign-up and checkout go live.
    SHOP_OPEN: false,
    // false = the Collaborators section (NGO list, causes, contact form) stays hidden.
    // Switch to true once partnerships are confirmed; update the list in js/data/content.js.
    SHOW_COLLABORATORS: false,
  },

  api: {
    // While USE_MOCK is true every service answers from local data / localStorage.
    // Point BASE_URL at the real backend and set USE_MOCK to false later.
    USE_MOCK: true,
    BASE_URL: '/api',
  },

  currency: { code: 'MYR', symbol: 'RM' },

  // Payment methods planned for checkout (shown in the UI, wired up later).
  paymentMethods: ['FPX online banking', "Touch 'n Go eWallet", 'DuitNow QR', 'Debit / credit card'],
};
