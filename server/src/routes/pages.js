import {Hono} from 'hono';

// LEGAL REVIEW NEEDED: the privacy policy and support page below are a starting draft written
// for a UK business under UK GDPR. The owner must have them checked (company details, ICO
// registration number, retention periods, processor list and lawful bases) before relying on them.
// Update PRIVACY_UPDATED whenever the policy text changes.
export const PRIVACY_UPDATED = '18 November 2026';

const escapeHtml = s => String(s).replace(/[<>&'"]/g, ch => ({'<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&#39;', '"': '&quot;'})[ch]);

const STYLE = `
:root{color-scheme:light;--ink:#1a1d21;--muted:#5b6470;--line:#e3e6ea;--accent:#0b5cad;--bg:#ffffff;--soft:#f5f7f9}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:720px;margin:0 auto;padding:32px 16px 64px}
header{border-bottom:1px solid var(--line);margin-bottom:24px;padding-bottom:16px}
.brand{font-size:14px;font-weight:600;letter-spacing:.02em;color:var(--muted);text-transform:uppercase;margin:0 0 4px}
h1{font-size:28px;line-height:1.25;margin:0}
h2{font-size:20px;margin:32px 0 8px}
h3{font-size:17px;margin:20px 0 4px}
p,ul,ol{margin:0 0 12px}
ul,ol{padding-left:22px}
li{margin-bottom:6px}
a{color:var(--accent)}
.meta{color:var(--muted);font-size:14px;margin-top:6px}
.box{background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin:16px 0}
table{width:100%;border-collapse:collapse;margin:8px 0 16px;font-size:15px}
th,td{text-align:left;vertical-align:top;padding:8px;border-bottom:1px solid var(--line)}
th{background:var(--soft)}
.scroll{overflow-x:auto}
footer{margin-top:48px;padding-top:16px;border-top:1px solid var(--line);color:var(--muted);font-size:14px}
`;

function page({title, company, body}) {
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · ${escapeHtml(company)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${body}
<footer>&copy; ${new Date().getFullYear()} ${escapeHtml(company)} · <a href="/privacy">Privacy policy</a> · <a href="/support">Support</a></footer>
</main>
</body>
</html>`;
}

function privacyHtml({companyName, supportEmail}) {
  const company = escapeHtml(companyName);
  const email = escapeHtml(supportEmail);
  const mail = `<a href="mailto:${email}">${email}</a>`;
  return page({title: 'Privacy policy', company: companyName, body: `
<header>
<p class="brand">${company}</p>
<h1>Privacy policy</h1>
<p class="meta">Last updated: ${PRIVACY_UPDATED}</p>
</header>

<p>This policy explains how ${company} ("we", "us") collects and uses personal data when you use the Censo Fleet app and our services. We are the data controller for this data under the UK General Data Protection Regulation (UK GDPR) and the Data Protection Act 2018.</p>
<p>Contact us about anything in this policy at ${mail}.</p>

<h2>What we do</h2>
<p>Censo Fleet helps you keep track of your vehicles' deadlines (MOT, road tax, insurance and penalty notices), sends you reminders, lets you pay parking and traffic fines through us for a service fee, and books services, MOTs and tyre changes on your behalf.</p>

<h2>The data we collect</h2>
<ul>
<li><strong>Account details:</strong> your mobile number (used to sign in with a one-time code), your name and, if you choose to give it, your email address.</li>
<li><strong>Vehicle details:</strong> registration numbers and the vehicle information you add.</li>
<li><strong>Reminders:</strong> due dates for MOT, tax, insurance, tickets and other reminders, and your reminder preferences (text, email, call, how many days before).</li>
<li><strong>Documents and photos:</strong> documents and photos you add (for example insurance certificates, V5C, penalty notices and tyre photos). <em>These files are stored on your device only.</em> We sync only their details (such as title, type and dates) to our servers so your account can be restored. If you send us a document or photo as part of a booking or payment request, we use it only for that request.</li>
<li><strong>Bookings:</strong> the vehicle, the services requested, your preferred dates, whether you want collection or drop-off, the address you give us, notes, and the booking's status, garage and price.</li>
<li><strong>Payments:</strong> the reference, amount and service fee of each fine you pay through us, and its status. Your card is handled by Stripe. We never see or store your full card number; we keep only the card brand and last four digits shown by Stripe.</li>
<li><strong>Technical data:</strong> server logs including IP address, time and request details, kept for security and troubleshooting.</li>
</ul>

<h2>Why we use it and our lawful bases</h2>
<div class="scroll"><table>
<tr><th>Purpose</th><th>Lawful basis</th></tr>
<tr><td>Creating your account, signing you in and syncing your data between devices</td><td>Contract</td></tr>
<tr><td>Sending the reminders you switch on</td><td>Contract</td></tr>
<tr><td>Paying fines on your behalf and charging our service fee</td><td>Contract</td></tr>
<tr><td>Arranging bookings with garages and tyre fitters</td><td>Contract</td></tr>
<tr><td>Keeping payment and accounting records</td><td>Legal obligation</td></tr>
<tr><td>Preventing fraud and abuse, securing our systems, rate limiting sign-in</td><td>Legitimate interests</td></tr>
<tr><td>Answering your support requests</td><td>Contract / legitimate interests</td></tr>
</table></div>
<p>We do not sell your data, use it for advertising, or track you across other apps and websites.</p>

<h2>Who we share it with</h2>
<p>We use these service providers (processors), who handle data only on our instructions:</p>
<ul>
<li><strong>Railway</strong>: hosts our servers and database.</li>
<li><strong>Stripe</strong>: card payments and storing your saved card.</li>
<li><strong>Twilio</strong>: sign-in codes by text message, and text and voice reminders.</li>
<li><strong>Resend</strong>: email reminders.</li>
</ul>
<p>When you pay a fine or make a booking, we pass the details needed to the relevant council, parking operator, garage or tyre fitter. We may also disclose data where the law requires it.</p>
<p>Some providers process data outside the UK (for example in the United States). Where they do, transfers are protected by UK adequacy regulations or the UK International Data Transfer Agreement / Addendum to the EU Standard Contractual Clauses.</p>

<h2>How long we keep it</h2>
<ul>
<li>Account, vehicle, reminder, booking and notification data: until you delete your account. It is then deleted from our live systems straight away and from backups within 30 days.</li>
<li>Payment records: kept for 6 years for tax and accounting. When you delete your account they are anonymised (unlinked from your account and phone number).</li>
<li>Server logs: up to 30 days.</li>
</ul>

<h2>Your rights</h2>
<p>Under UK GDPR you have the right to access your data, correct it, delete it, restrict or object to how we use it, and receive a copy in a portable format. To use these rights, email ${mail}. We will reply within one month.</p>
<div class="box"><strong>Deleting your account.</strong> In the app, go to the <strong>Account</strong> tab → <strong>Delete account</strong>. This immediately deletes your account and the data we hold on our servers (payment records are kept anonymised, as above). You can also ask by emailing ${mail} from or quoting your registered mobile number.</div>
<p>If you are unhappy with how we handle your data, please contact us first. You can also complain to the Information Commissioner's Office (ICO) at <a href="https://ico.org.uk/make-a-complaint/">ico.org.uk</a> or on 0303 123 1113.</p>

<h2>Security</h2>
<p>Data is sent over encrypted connections (HTTPS). Access to our systems is restricted to staff who need it. Sign-in uses one-time codes and is rate limited.</p>

<h2>Children</h2>
<p>Our service is for drivers and vehicle keepers and is not intended for anyone under 17.</p>

<h2>Changes</h2>
<p>We will update this page if this policy changes and show the new date at the top. For significant changes we will let you know in the app.</p>
`});
}

function supportHtml({companyName, supportEmail}) {
  const company = escapeHtml(companyName);
  const email = escapeHtml(supportEmail);
  const mail = `<a href="mailto:${email}">${email}</a>`;
  return page({title: 'Support', company: companyName, body: `
<header>
<p class="brand">${company}</p>
<h1>Censo Fleet support</h1>
<p class="meta">We're here to help with the app, payments and bookings.</p>
</header>

<h2>Contact us</h2>
<p>Email ${mail}. Please include the mobile number you sign in with and, if it's about a payment or booking, its reference. We aim to reply within one working day.</p>

<h2>Delete your account</h2>
<ol>
<li>Open the Censo Fleet app and open the <strong>Account</strong> tab.</li>
<li>Tap <strong>Delete account</strong> and confirm.</li>
</ol>
<p>Your account, vehicles, reminders, bookings and notification settings are deleted from our servers straight away. Payment records are kept anonymised for accounting, as explained in our <a href="/privacy">privacy policy</a>. Documents and photos stored only on your phone are removed when you delete the app. If you can't sign in, email ${mail} from or quoting your registered mobile number and we'll delete it for you.</p>

<h2>Frequently asked questions</h2>

<h3>My sign-in code hasn't arrived</h3>
<ul>
<li>Check the number is a UK mobile starting 07 or +44 7.</li>
<li>Codes usually arrive within a minute. Check your signal and that texts from unknown senders aren't being filtered.</li>
<li>Wait a minute, then tap to resend. After several attempts you may need to wait 15 minutes before trying again.</li>
<li>Still nothing? Email us and we'll look into it.</li>
</ul>

<h3>How does paying a ticket through Censo Fleet work?</h3>
<p>Add the penalty notice, check the reference and amount, and pay with your saved card. We charge the fine amount plus our service fee, which is shown before you confirm. Our team then pays the council or parking operator for you and marks the ticket as paid in the app. Pay before the discount deadline on the notice so the reduced rate still applies.</p>

<h3>Can I get the service fee back?</h3>
<p>If we haven't yet paid the council or operator, contact us and we can cancel and refund the full amount. Once we have paid the fine, the service fee isn't refundable. Challenges and appeals must be made directly with the issuer.</p>

<h3>How do I change or cancel a booking?</h3>
<p>Email us with the booking details and what you'd like to change. We'll confirm a new slot with the garage or tyre fitter. If you cancel before the booking is confirmed there's no charge; after that, the garage's own cancellation terms may apply and we'll tell you before anything is charged.</p>

<h3>Where are my documents stored?</h3>
<p>Documents and photos stay on your phone. Only their details (such as type and expiry date) are synced so your reminders work on a new device.</p>
`});
}

export function pageRoutes({config}) {
  const app = new Hono();
  const send = (c, html) => {
    c.header('Cache-Control', 'public, max-age=300');
    c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    c.header('X-Content-Type-Options', 'nosniff');
    return c.html(html);
  };
  app.get('/privacy', c => send(c, privacyHtml(config)));
  app.get('/support', c => send(c, supportHtml(config)));
  return app;
}
