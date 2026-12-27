// MINOX — send an announcement ("blast") to every customer who opted in.
//
// Runs on Supabase Edge Functions. The admin page calls it with
// { announcement_id }. It checks that the caller is an admin, then emails each
// subscriber one by one (nobody sees anyone else's address) through Gmail,
// with a one-click unsubscribe link.
//
// Setup (one time), in the Supabase dashboard:
//   1. Edge Functions → Secrets: add
//        GMAIL_USER          minox.co.contact@gmail.com
//        GMAIL_APP_PASSWORD  the 16-letter Gmail app password (same one used for SMTP)
//        SITE_URL            https://yan0521-dot.github.io/minox-website/   (optional)
//   2. Edge Functions → Deploy a new function → Via editor. Name it exactly
//      send-blast, paste this whole file, and deploy.
// SUPABASE_URL and SUPABASE_ANON_KEY are provided by Supabase automatically.
// The function acts as the logged-in admin, so the database rules
// (only admins read subscribers and announcements) still apply. It needs no
// service-role or secret key.

import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

// Gmail allows about 500 emails a day from a normal account.
const MAX_PER_BLAST = 450;

function emailHtml(a: { subject: string; body: string; link_url: string | null; link_label: string | null }, site: string, unsub: string) {
  const paras = esc(a.body.trim()).split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#222">${p.replace(/\n/g, '<br>')}</p>`).join('');
  const button = a.link_url
    ? `<p style="margin:28px 0 8px"><a href="${esc(a.link_url)}" style="display:inline-block;background:#0a0a0a;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:12px">${esc(a.link_label || 'Take a look')}</a></p>`
    : '';
  return `<!doctype html><html><body style="margin:0;background:#f2f1ed;font-family:Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f1ed;padding:32px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e1da">
      <tr><td style="background:#0a0a0a;padding:22px 28px;color:#ffffff;font-weight:900;font-size:22px;letter-spacing:.04em">MINOX</td></tr>
      <tr><td style="padding:32px 28px 12px">
        <h1 style="margin:0 0 20px;font-size:26px;line-height:1.15;color:#0a0a0a">${esc(a.subject)}</h1>
        ${paras}${button}
      </td></tr>
      <tr><td style="padding:20px 28px 28px;border-top:1px solid #eeece6;font-size:12px;line-height:1.6;color:#777">
        You're getting this because you asked MINOX to email you announcements.<br>
        <a href="${esc(unsub)}" style="color:#555">Unsubscribe</a> · <a href="${esc(site)}" style="color:#555">minox.label</a> · <a href="${esc(site)}privacy.html" style="color:#555">Privacy</a>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}

function emailText(a: { subject: string; body: string; link_url: string | null; link_label: string | null }, unsub: string) {
  return `${a.subject}\n\n${a.body.trim()}\n\n${a.link_url ? `${a.link_label || 'Take a look'}: ${a.link_url}\n\n` : ''}—\nMINOX\nUnsubscribe: ${unsub}\n`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const gmailUser = Deno.env.get('GMAIL_USER');
  const gmailPass = Deno.env.get('GMAIL_APP_PASSWORD');
  let site = Deno.env.get('SITE_URL') || 'https://yan0521-dot.github.io/minox-website/';
  if (!site.endsWith('/')) site += '/';
  if (!gmailUser || !gmailPass) return reply(500, { error: 'Email is not set up: add GMAIL_USER and GMAIL_APP_PASSWORD in Edge Functions → Secrets.' });

  // Act as the logged-in caller; only admins may send.
  const db = createClient(url, anon, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: isAdmin, error: adminErr } = await db.rpc('is_admin');
  if (adminErr || !isAdmin) return reply(403, { error: 'Only the MINOX admin can send announcements.' });

  let id = '';
  try { id = (await req.json()).announcement_id; } catch { /* handled below */ }
  if (!id) return reply(400, { error: 'Missing announcement_id' });

  const { data: a, error: aErr } = await db.from('announcements').select('*').eq('id', id).maybeSingle();
  if (aErr) return reply(500, { error: `Couldn't read the announcement: ${aErr.message}` });
  if (!a) return reply(404, { error: 'Announcement not found' });
  if (a.status === 'sending' || a.status === 'sent') return reply(409, { error: 'This announcement was already sent.' });

  const { data: people, error: pErr } = await db.from('profiles').select('email, unsub_token').eq('news_opt_in', true).order('created_at');
  if (pErr) return reply(500, { error: `Couldn't read the subscriber list: ${pErr.message}` });
  if (!people.length) return reply(400, { error: 'Nobody has signed up for announcements yet.' });
  if (people.length > MAX_PER_BLAST) {
    return reply(400, { error: `There are ${people.length} subscribers, more than Gmail allows in a day (${MAX_PER_BLAST}). Switch to an email service such as Resend before sending.` });
  }

  await db.from('announcements').update({ status: 'sending', recipients: people.length, sent: 0, error: null }).eq('id', id);

  const mail = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true, pool: true, maxConnections: 3,
    auth: { user: gmailUser, pass: gmailPass },
  });

  let sent = 0;
  const failed: string[] = [];
  for (const p of people) {
    const unsub = `${site}account.html?unsubscribe=${p.unsub_token}`;
    try {
      await mail.sendMail({
        from: { name: 'MINOX', address: gmailUser },
        to: p.email,
        subject: a.subject,
        text: emailText(a, unsub),
        html: emailHtml(a, site, unsub),
        headers: { 'List-Unsubscribe': `<${unsub}>` },
      });
      sent++;
    } catch (e) {
      failed.push(`${p.email}: ${(e as Error).message}`);
      // Gmail refuses everything once the daily limit is hit: stop early.
      if (/limit|quota|550 5\.4\.5|421/i.test((e as Error).message)) break;
    }
    if (sent % 10 === 0) await db.from('announcements').update({ sent }).eq('id', id);
  }
  mail.close();

  const status = sent === 0 ? 'failed' : 'sent';
  await db.from('announcements').update({
    status, sent, sent_at: new Date().toISOString(),
    error: failed.length ? `${failed.length} not sent. ${failed.slice(0, 5).join(' | ')}` : null,
  }).eq('id', id);

  return reply(200, { sent, failed: failed.length, recipients: people.length, status });
});
