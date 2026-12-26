# MINOX Label — website

Front-end only for now (HTML, CSS and plain JavaScript, no build step). To view it, open `index.html` in a browser, or run any static server:

```bash
npx serve .
```

## Folder layout

```
index.html              the site (lookbook layout with doodles)
css/site.css            styles for index.html
js/site.js              renders index.html and handles buttons, dialogs and forms
concept-a.html          the first design, kept as a backup (uses css/style.css + js/main.js)
assets/img/             logo (SVG + PNG, white and black versions)
assets/team/            put team photos here
js/config.js            email, TikTok/Instagram links, SHOP_OPEN switch, API settings
js/data/team.js         team names, roles, bios and photo paths
js/data/content.js      NGO collaborators, news/vision, mission, products
js/services/api.js      data layer: products, auth, cart, orders (mocked for now)
js/ui/doodles.js        the hand-drawn doodle set (patterns + tee drawings)
```

## Common edits

- **Team panel:** the team isn't on the main page; it opens in a full-screen panel from the "Team" link in the menu and footer and the "Meet the team" buttons. Any element with a `data-team` attribute opens it, and a link to `index.html#team` opens it directly.
- **Team photos:** put the image in `assets/team/` (portrait, about 4:5, e.g. 800×1000), then in `js/data/team.js` set `photo: 'assets/team/aathityan.jpg'`. Photos fill the 4:5 box automatically.
- **Bios:** edit the `bio` text in `js/data/team.js`. The current bios are drafts based on each person's role.
- **Collaborators section:** hidden for now. Once partnerships are confirmed, update the list in `js/data/content.js` (set each `status` to `'confirmed'`, remove any that said no), then set `SHOW_COLLABORATORS: true` in `js/config.js`. The section, its menu link and footer link all appear together.
- **Email or social links:** `js/config.js`.

## Adding the backend later

The UI never fetches data directly; it always calls `MINOX.api` (in `js/services/api.js`). To go live:

1. Build the API, for example Node.js (Express or NestJS) or Laravel, with a PostgreSQL or MySQL database. Main tables: users, products, product_variants (size, stock), carts, orders, order_items, payments.
2. Endpoints expected by `api.js`:
   - `GET /api/products`, `GET /api/products/:id`
   - `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout` (use httpOnly session cookies)
   - `POST /api/orders` → creates the order and payment, returns `{ orderId, paymentUrl }`
3. Payments (FPX, Touch 'n Go eWallet, DuitNow, cards) go through a Malaysian payment gateway such as Billplz, ToyyibPay, iPay88, Razer Merchant Services or Stripe (FPX + GrabPay). The server creates the payment and redirects the shopper. Confirm orders only from the gateway's server-to-server callback, never from the browser.
4. In `js/config.js`, set `api.USE_MOCK = false`, point `api.BASE_URL` to the server, and set `features.SHOP_OPEN = true`. The product cards then get working "Add to cart" buttons, the account dialog logs in for real, and the cart drawer shows its items with a Checkout button.

If the site grows into many pages (product detail, checkout, order history), consider moving it to a framework like Next.js. The `data` and `services` split here carries over directly.
