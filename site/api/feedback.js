// Receives a feedback submission from the modal on the public site and
// emails it to the organizer via Resend — no CMS/GitHub involved, so
// archiving or deleting a submission is just normal Gmail behavior.
//
// Requires RESEND_API_KEY as a Vercel environment variable. The sandbox
// sender (onboarding@resend.dev) only delivers to the email address that
// owns the Resend account, so that account should be signed up as
// ecstaticdancebend@gmail.com itself — otherwise a verified sending
// domain is needed instead.

const TO_EMAIL = 'ecstaticdancebend@gmail.com';
const FROM_EMAIL = 'Bend Ecstatic Dance Feedback <onboarding@resend.dev>';

const MAX_MESSAGE_LENGTH = 2000;
const MAX_FIELD_LENGTH = 200;

function clip(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('RESEND_API_KEY is not set');
    res.status(500).json({ error: 'Feedback is not configured yet' });
    return;
  }

  const body = req.body || {};
  const type = body.type === 'contact' ? 'contact' : 'anonymous';
  const message = clip(body.message, MAX_MESSAGE_LENGTH);
  const name = type === 'contact' ? clip(body.name, MAX_FIELD_LENGTH) : '';
  const email = type === 'contact' ? clip(body.email, MAX_FIELD_LENGTH) : '';
  const phone = type === 'contact' ? clip(body.phone, MAX_FIELD_LENGTH) : '';
  const honeypot = clip(body.website, MAX_FIELD_LENGTH);

  if (!message) {
    res.status(400).json({ error: 'Message is required' });
    return;
  }
  if (type === 'contact' && !email && !phone) {
    res.status(400).json({ error: 'An email or phone number is required to be contacted' });
    return;
  }

  // A bot filled in the honeypot — report success without sending anything,
  // so it doesn't learn to adjust and try again.
  if (honeypot) {
    res.status(200).json({ ok: true });
    return;
  }

  const lines = [
    `Submitted: ${new Date().toISOString()}`,
    `Type: ${type === 'contact' ? 'Wants to be contacted' : 'Anonymous'}`,
    '',
    message,
  ];
  if (type === 'contact') {
    lines.push(
      '',
      '---',
      `Name: ${name || '(not given)'}`,
      `Email: ${email || '(not given)'}`,
      `Phone: ${phone || '(not given)'}`,
    );
  }

  try {
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [TO_EMAIL],
        // Lets the organizer just hit Reply in Gmail to respond directly,
        // when the visitor shared an email to be reached at.
        reply_to: type === 'contact' && email ? email : undefined,
        subject: type === 'contact' ? 'New feedback — wants a reply' : 'New anonymous feedback',
        text: lines.join('\n'),
      }),
    });
    if (!emailRes.ok) {
      throw new Error('Resend request failed: ' + emailRes.status + ' ' + (await emailRes.text()));
    }

    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Feedback email failed:', err);
    res.status(502).json({ error: 'Could not send feedback right now' });
  }
};
