/* ==========================================================================
   MINOX — site configuration
   One place for links, contact details and feature switches.
   Database: fill in backend below (see README → Database).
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

  // Business details shown on the Terms and Privacy pages. Malaysian online-shop
  // rules (Electronic Trade Transactions Regulations 2012) ask for the registered
  // name, SSM registration number and an address. Leave '' to hide a line.
  company: {
    legalName: '',        // e.g. 'MINOX Enterprise' as registered with SSM
    regNo: '',            // e.g. '202603012345 (003456789-X)'
    address: '',          // business address
    phone: '',            // optional
  },

  socials: {
    tiktok: 'https://www.tiktok.com/@minox.label',
    instagram: 'https://www.instagram.com/minox.label/',
  },

  // Who becomes the admin account. Sign up with this email to use admin.html.
  // (The database has the same email in supabase/schema.sql → admin_emails.)
  adminEmail: 'minox.co.contact@gmail.com',

  features: {
    // false = the Collaborators section (NGO list, causes, contact form) stays hidden.
    // Switch to true once partnerships are confirmed; update the list in js/data/content.js.
    SHOW_COLLABORATORS: false,
    // Opening the shop is a switch in the admin page (Settings → Shop open), not here.
  },

  // Pop-up on the main page inviting visitors who are not logged in to sign up.
  // Keep `percent` in step with the WELCOME20 coupon in Admin → Coupons.
  signupOffer: {
    SHOW: true,          // false = never show the pop-up
    percent: 20,
    delaySeconds: 4,     // wait this long after the page opens
    snoozeMinutes: 3,    // after "Maybe later" or ×, stay hidden this many minutes
  },

  backend: {
    // Supabase project → Project Settings → API. Both values are safe to publish:
    // the database rules in supabase/schema.sql decide what each visitor may do.
    SUPABASE_URL: 'https://fzunlkdqymjcszgfpnyg.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_dPq4A1-dlMu0VQoIQ4H2CA_XnKMngnL',
    // 'auto' → uses Supabase once the two values above are filled in; until then
    //          accounts and the shop show "coming soon".
    // 'demo' → everything works, but is saved only in this browser. For trying things out.
    //          (Adding ?demo to the address does the same while Supabase is not set up.)
    MODE: 'auto',
    // Name of the Edge Function that emails announcements (Supabase → Edge Functions).
    BLAST_FUNCTION: 'clever-endpoint',
  },

  currency: { code: 'MYR', symbol: 'RM' },

  sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],

  // Payment methods offered at checkout. ids must match place_order() in supabase/schema.sql.
  paymentMethods: [
    { id: 'fpx', label: 'FPX online banking' },
    { id: 'tng', label: "Touch 'n Go eWallet" },
    { id: 'duitnow', label: 'DuitNow QR' },
    { id: 'card', label: 'Debit / credit card' },
  ],

  // Shown on unpaid orders until an online payment gateway is connected (see README → Payments).
  paymentNote: 'We will email you a secure payment link for this order within 24 hours. Your items are reserved until then.',

  states: ['Johor', 'Kedah', 'Kelantan', 'Kuala Lumpur', 'Labuan', 'Melaka', 'Negeri Sembilan', 'Pahang', 'Penang',
    'Perak', 'Perlis', 'Putrajaya', 'Sabah', 'Sarawak', 'Selangor', 'Terengganu'],
};
