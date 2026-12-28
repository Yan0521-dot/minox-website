# MINOX Label — website

Plain HTML, CSS and JavaScript with no build step, hosted on GitHub Pages. The database, accounts and photo storage use **Supabase** (free tier), so there is no server to run.

| Page | What it does |
|---|---|
| `index.html` | The brand site and the shop: product window with sizes, bag |
| `account.html` | Log in, sign up, reset password, **my orders with tracking**, my details |
| `checkout.html` | Delivery address, payment method, order summary, place order |
| `admin.html` | For the MINOX team: shirts, sizes, stock, photos, collections, orders, settings |

## Try it before setting anything up

Add `?demo` to the address, for example `https://yan0521-dot.github.io/minox-website/?demo`, or open `admin.html?demo`. In demo mode everything works, but it is saved **only in that browser**. Sign up with `minox.co.contact@gmail.com` to use the admin page, or with any other email to shop as a customer. To start over, go to Admin → Settings → Reset demo.

Without `?demo` and before the database is connected, the site shows "coming soon", as before.

## Database: one-time setup (about 10 minutes)

1. Create a free account at [supabase.com](https://supabase.com) and click **New project**. Pick the Singapore region (closest to Malaysia) and save the database password somewhere safe.
2. In the project, open **SQL Editor → New query**. Paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. This creates the tables, the security rules, the photo storage and the checkout function.
   Then do the same with [`supabase/coupons.sql`](supabase/coupons.sql) (coupons and the WELCOME20 coupon for new sign-ups) , [`supabase/announcements.sql`](supabase/announcements.sql) (announcement emails) [`supabase/addresses.sql`](supabase/addresses.sql) (home address in My details, copied onto each order) and [`supabase/finance.sql`](supabase/finance.sql) (cost prices, collaborators, collaborator statements). All of them are safe to run again.
3. Open **Authentication → URL Configuration**:
   - **Site URL:** `https://yan0521-dot.github.io/minox-website/`
   - **Redirect URLs:** add `https://yan0521-dot.github.io/minox-website/**`
4. Open **Project Settings → API**. Copy the **Project URL** and the **anon public** key into `js/config.js`:
   ```js
   backend: {
     SUPABASE_URL: 'https://xxxx.supabase.co',
     SUPABASE_ANON_KEY: 'eyJ…',
     MODE: 'auto',
   },
   ```
   Both values are meant to be public. The database rules decide what each visitor may do. **Never** put the `service_role` key in the website.
5. Push to GitHub. Then, **straight away**, open `account.html` on the live site and sign up with **minox.co.contact@gmail.com**. Confirm the email from your inbox. That account is the admin. Leave "Confirm email" switched on in Supabase (Authentication → Providers → Email): it stops anyone else from claiming the admin email.
6. Open `admin.html`, add your shirts and set them to **Live**. Then turn on **Settings → Shop is open**.

To add more admins, use **Admin → Settings → Admin accounts**. The person signs up with that email and gets admin access.

## How the shop works

- **Shirts:** each colour is its own shirt, with its own photos, price and stock per size. Status **Draft** hides it, **Live** shows it, **Archived** hides it but keeps it for old orders.
- **Checkout:** the browser only sends which sizes and how many. The database looks up the real price, checks stock, takes the stock and creates the order in one step (`place_order` in `schema.sql`). Someone can't change a price in their browser and pay less.
- **Delivery price:** set in Admin → Settings. There's one price for Peninsular Malaysia, one for Sabah, Sarawak and Labuan, and an optional "free from RM…".
- **Order statuses:** Waiting for payment → Paid → Packing → Shipped (add courier and tracking number) → Delivered. The customer sees each step, with a link to the courier's tracking page. Cancelling puts the stock back. A customer can cancel only while an order is unpaid.
- **Security:** Row Level Security is on for every table. Customers can only read their own profile and orders, and only admins can change shirts, orders or settings. The rules are tested against a local Postgres database.

- **Coupons:** set up in Admin → Coupons. A coupon goes to every new sign-up (WELCOME20, one-time), only to customers you pick by email, or to anyone who knows the code. It can be limited to certain shirts (also ticked in each shirt's editor), uses per customer, total uses, dates, a minimum spend and a maximum discount. The database works out the discount at checkout, and cancelling an order gives the coupon back.

## Announcements ("Blast")

Customers join the announcement list by ticking **Email me announcements** at sign-up, by pressing **Notify me**, or in **My details**. In **Admin → Blast** you write a subject, a message and an optional button, preview it, and send. Each subscriber gets their own email from minox.co.contact@gmail.com with a one-click unsubscribe link. **Copy all emails** gives the list for pasting into Bcc, as a fallback.

Sending runs in a small Supabase Edge Function, because a website must never hold the Gmail password. One-time setup in the Supabase dashboard:

1. **Edge Functions → Secrets** (or *Manage secrets*): add `GMAIL_USER` = `minox.co.contact@gmail.com` and `GMAIL_APP_PASSWORD` = the 16-letter Gmail app password (the same one used for SMTP). Optional: `SITE_URL` = `https://yan0521-dot.github.io/minox-website/`.
2. **Edge Functions → Deploy a new function → Via editor**. Replace the sample code with all of [`supabase/functions/send-blast/index.ts`](supabase/functions/send-blast/index.ts) and click **Deploy**. Then put the function's name (shown in Edge Functions, for example `clever-endpoint`) in `BLAST_FUNCTION` in `js/config.js`.

Gmail sends about 500 emails a day, so one blast is capped at 450 subscribers. Past that, move to an email service such as Resend.

## Reports, invoices and collaborators

- **Admin → Reports**: choose a period (this month, last month, this year, all time, or pick dates). It shows what customers paid, profit by collection, coupon discounts and who used each coupon, best sellers, people who signed up, and every sale with an **Invoice PDF** button. **Download PDF report** saves the whole report.
- A sale counts once the order's payment is marked **paid** (and it isn't cancelled). Coupon discounts are spread over each order's shirts by price.
- **Profit** = net shirt sales - cost price - collaborator shares (delivery is left out). Add a **Cost price** to each shirt in Shirts → edit; it's private and stored only for admins.
- **Invoices**: open any order and press **Download invoice (PDF)**. Customers can also download theirs in Account → My orders (it says *receipt* once paid).
- **Admin → Collaborators**: add a partner with their login email, their collections and the **split per sale**: *Collaborator gets %* and *MINOX keeps %* (always 100 together), of either **profit** (sale price after coupons − production cost) or the whole **sales**. Example, 90/10 on profit: a shirt sells for RM150 and costs RM120 to make → profit RM30 → RM27 to the collaborator, RM3 to MINOX. If a sale makes a loss, nothing is due to the collaborator for it. Each sold shirt keeps the cost price it had when it sold, so changing a cost later doesn't change past statements. They sign up on MINOX with that same email (and confirm it), then Account shows **Collaborator sales →**. They see only their collections' sales (order numbers, dates, shirts, sizes), never customer names, emails or addresses, and can download a PDF statement. You can download the same statement from the Collaborators list.

## Terms and Privacy

`terms.html` and `privacy.html` (with the PDPA notice in English and Bahasa Malaysia) are linked from the footer, sign-up and checkout. Fill in `company` in `js/config.js` (registered name, SSM number, address): Malaysian online-shop rules ask for them. Have the returns policy and both pages checked before launch.

## Confirmation emails landing in Spam

New senders often land in Spam at first. To help: paste [`supabase/email-templates/confirm-signup.html`](supabase/email-templates/confirm-signup.html) into **Authentication → Emails → Templates → Confirm signup** (subject *Confirm your MINOX account*), keep the sender name **MINOX**, and ask your first sign-ups to press **Not spam**. The sign-up form already tells people to check Spam. The lasting fix is your own domain (for example minox.my) with an email service such as Resend, with SPF, DKIM and DMARC set up.

## Payments (next step)

FPX, Touch 'n Go eWallet, DuitNow QR and cards need a Malaysian payment gateway, such as **Billplz**, **ToyyibPay**, **iPay88**, **Razer** or **Stripe** (FPX and GrabPay). Opening a gateway account needs a registered business (SSM) and a bank account.

**Until then:** orders come in as "Waiting for payment" and the customer is told you'll email a payment link (wording is `paymentNote` in `js/config.js`). Send it, and once paid click **Mark as paid** in the admin page.

**Later:** add a Supabase Edge Function that creates the payment with the gateway and returns its payment page. The gateway's server-to-server callback then marks the order paid. Never trust the browser to say an order is paid. The gateway's secret key goes in Supabase secrets, never in this website.

## Folder layout

```
index.html  account.html  checkout.html  admin.html
css/site.css            main styles (shared by every page)
css/app.css             extra styles for account, checkout and admin
js/config.js            email, social links, Supabase keys, sizes, payment methods, states
js/data/team.js         team names, roles, bios and photos
js/data/content.js      NGO collaborators, news/vision, mission, sample products
js/services/api.js      data layer: Supabase, demo or offline (every page goes through it)
js/services/demo.js     the demo backend (saved in the browser)
js/vendor/supabase.js   Supabase client library (v2.121.0)
js/ui/common.js         shared helpers (money, dates, order statuses, product pictures)
js/ui/doodles.js        the hand-drawn doodle set
js/site.js              index.html: sections, shop, bag
js/pages/*.js           account, checkout and admin pages
supabase/schema.sql     the database: tables, security rules, checkout function
supabase/coupons.sql    coupons: who gets them, which shirts, one-time use (run after schema.sql)
supabase/announcements.sql   announcement opt-in, unsubscribe, blasts (run after schema.sql)
supabase/addresses.sql       home address in My details, copied onto each order
supabase/finance.sql         cost prices, collaborators and their sales statements
partner.html                 collaborator sales page (their collections only)
js/services/report.js        sales and profit maths for Reports and statements
js/ui/pdf.js                 PDF invoice, sales report and collaborator statement
js/vendor/jspdf*.js          PDF library (jsPDF + AutoTable, MIT licence)
supabase/email-templates/    branded confirmation email to paste into Supabase
supabase/functions/send-blast/index.ts   Edge Function that emails a blast through Gmail
terms.html, privacy.html     Terms & Conditions and Privacy Policy (PDPA)
assets/img/             logo · assets/team/ team photos
concept-a.html          first design, kept as a backup (uses js/legacy/ and js/main.js)
```

## Common edits

- **Team panel:** opens from any element with `data-team`, or a link to `index.html#team`.
- **Team photos:** put the image in `assets/team/` (portrait 4:5, e.g. 800×1000), then set `photo:` in `js/data/team.js`.
- **Collaborators section:** hidden for now. Once partnerships are confirmed, update `js/data/content.js`, then set `SHOW_COLLABORATORS: true` in `js/config.js`.
- **Email, social links, sizes, payment methods:** all in `js/config.js`.
