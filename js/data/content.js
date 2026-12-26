/* ==========================================================================
   Editable content: collaborators, news / vision, products.
   ========================================================================== */
window.MINOX = window.MINOX || {};

/* --- NGO collaborators -------------------------------------------------- */
// status: 'invited' | 'in-talks' | 'confirmed'
MINOX.collaborators = [
  { name: 'Yayasan Chow Kit', focus: 'Vulnerable children & youth', why: 'A strong focus on children who need it most.', status: 'invited' },
  { name: 'Rumah HOPE', focus: 'Children\u2019s home, Petaling Jaya', why: 'A local home caring for children in our own community.', status: 'invited' },
  { name: 'National Cancer Society of Malaysia', focus: 'Cancer care & awareness', why: 'A national voice for people and families affected by cancer.', status: 'invited' },
  { name: 'ANGSANA Care', focus: 'Community care', why: 'A caring organisation we\u2019d love to create a collection with.', status: 'invited' },
  { name: 'Children Cancer Association Malaysia', focus: 'Childhood cancer support', why: 'Closest to the original idea behind our first impact collection.', status: 'invited' },
];

MINOX.statusLabels = {
  invited: 'Invitation sent',
  'in-talks': 'In conversation',
  confirmed: 'Confirmed partner',
};

MINOX.impactAreas = [
  { title: 'Children’s creativity', text: 'Artwork by children becomes part of a clothing collection.' },
  { title: 'Wildlife', text: 'Collections with wildlife conservation organisations.' },
  { title: 'Environment', text: 'Pieces inspired by ocean and environmental protection.' },
  { title: 'Culture', text: 'Work with Malaysian artists and cultural communities.' },
];

/* --- News: the next vision ---------------------------------------------- */
MINOX.journey = [
  { when: 'April 2026', what: 'MINOX is registered as a Malaysian clothing brand.' },
  { when: 'Drop 000', what: 'The Airmesh Tee — our very first piece of merchandise.' },
  { when: 'First month', what: 'TikTok livestreams and our first content posts.' },
  { when: 'The lesson', what: 'Posting and going live alone doesn’t create demand. A brand needs a story.' },
  { when: 'Rebuilding', what: 'A new product direction and a sharper marketing plan.' },
  { when: 'Team recruitment', what: 'Done \u2014 every department now has someone leading it.' },
  { when: 'Now', what: 'Reaching out to NGOs to collaborate on our first impact collection.' },
];

MINOX.roadmap = [
  {
    phase: 'Next 6–12 months',
    title: 'Foundation',
    points: [
      'Launch this website and the official online store',
      'Release our first proper collection — the Doodle drop',
      'Test fabrics, fits and sizes, with samples before bulk production',
      'Pilot our first NGO collaboration',
    ],
  },
  {
    phase: '1–3 years',
    title: 'Growth',
    points: [
      'More categories, seasonal and limited-edition releases',
      'A loyalty programme for the MINOX community',
      'Collaborations with local artists, creators and organisations',
      'Pop-up stores, university markets and fashion events',
    ],
  },
  {
    phase: '3–5 years',
    title: 'Recognition',
    points: [
      'A recognised Malaysian clothing brand, known nationwide',
      'Independent boutiques and selected retail partners',
      'Regional reach: Singapore, Indonesia and Southeast Asia',
      'Established impact collections across different causes',
    ],
  },
];

MINOX.channels = [
  { step: 'Phase 1', title: 'Official online store', text: 'Browse, pick your size, pay and track your order — right here.' },
  { step: 'Phase 2', title: 'Pop-up stores', text: 'University markets and fashion events where you can try MINOX on.' },
  { step: 'Phase 3', title: 'Independent boutiques', text: 'Selected boutiques carrying MINOX pieces.' },
  { step: 'Phase 4', title: 'Retail partners', text: 'Larger retailers, once demand and production are proven.' },
];

/* --- Products ----------------------------------------------------------- */
// Shape matches what the backend will return later.
// price is in sen (RM 1.00 = 100) to avoid floating point issues at checkout.
MINOX.products = [
  { id: 'doodle-tee-white', name: 'Doodle Tee', line: 'Signature', colour: 'White', price: null, sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], status: 'coming-soon' },
  { id: 'essential-oversized-black', name: 'Essential Oversized Tee', line: 'Essentials', colour: 'Black', price: null, sizes: ['S', 'M', 'L', 'XL', 'XXL'], status: 'coming-soon' },
  { id: 'doodle-tee-black', name: 'Doodle Tee', line: 'Signature', colour: 'Black', price: null, sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], status: 'coming-soon' },
  { id: 'doodle-tee-stone', name: 'Doodle Tee', line: 'Signature', colour: 'Stone', price: null, sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], status: 'coming-soon' },
  { id: 'essential-longsleeve', name: 'Essential Long-sleeve', line: 'Essentials', colour: 'Off-white', price: null, sizes: ['S', 'M', 'L', 'XL'], status: 'coming-soon' },
];

/* --- About -------------------------------------------------------------- */
MINOX.mission = [
  { title: 'Design with purpose', text: 'Original apparel and collections inspired by minimalism and 20th-century aesthetics.' },
  { title: 'Maintain quality', text: 'Comfortable, durable and well-crafted clothing.' },
  { title: 'Keep it accessible', text: 'Reasonable prices without compromising quality.' },
  { title: 'Build a community', text: 'Meaningful relationships with customers, creators and communities.' },
  { title: 'Give back', text: 'Support communities in need through charitable initiatives and collaborations.' },
];

MINOX.philosophy = [
  { letter: 'M', word: 'Minimal', text: 'Less unnecessary complexity. More purposeful design.' },
  { letter: 'O', word: 'Originality', text: 'Every collection should have its own identity.' },
  { letter: 'Q', word: 'Quality', text: 'Good clothing should feel as good as it looks.' },
  { letter: 'A', word: 'Accessibility', text: 'Fashion should not require customers to overspend.' },
  { letter: 'P', word: 'Purpose', text: 'Business growth should create opportunities to give back.' },
];
