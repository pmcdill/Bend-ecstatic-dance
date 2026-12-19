// Receives a feedback submission from the modal on the public site and
// commits it as a new entry in content/feedback.json, via the GitHub
// Contents API — so it shows up in the Decap CMS "Feedback" collection the
// same way schedule/details/announcement edits do, without needing the
// visitor to authenticate with GitHub themselves.
//
// Requires FEEDBACK_GITHUB_TOKEN (a GitHub token scoped to this repo's
// contents, read+write) as a Vercel environment variable.

const OWNER = 'pmcdill';
const REPO = 'Bend-ecstatic-dance';
const FILE_PATH = 'site/content/feedback.json';
const BRANCH = 'main';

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

  const token = process.env.FEEDBACK_GITHUB_TOKEN;
  if (!token) {
    console.error('FEEDBACK_GITHUB_TOKEN is not set');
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

  // A bot filled in the honeypot — report success without writing anything,
  // so it doesn't learn to adjust and try again.
  if (honeypot) {
    res.status(200).json({ ok: true });
    return;
  }

  const apiUrl = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${FILE_PATH}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  try {
    const getRes = await fetch(`${apiUrl}?ref=${BRANCH}`, { headers });
    if (!getRes.ok) {
      throw new Error('Failed to read feedback.json: ' + getRes.status);
    }
    const file = await getRes.json();
    const current = JSON.parse(Buffer.from(file.content, 'base64').toString('utf-8'));
    const entries = Array.isArray(current.entries) ? current.entries : [];

    const entry = {
      id: require('crypto').randomUUID(),
      status: 'New',
      submittedAt: new Date().toISOString(),
      type,
      message,
      name,
      email,
      phone,
    };
    // Newest first, so new submissions are immediately visible at the top
    // of the Decap CMS list without the organizer needing to scroll.
    entries.unshift(entry);

    const updated = JSON.stringify({ entries }, null, 2) + '\n';
    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: 'New feedback submission',
        content: Buffer.from(updated, 'utf-8').toString('base64'),
        sha: file.sha,
        branch: BRANCH,
      }),
    });
    if (!putRes.ok) {
      throw new Error('Failed to write feedback.json: ' + putRes.status);
    }

    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Feedback submission failed:', err);
    res.status(502).json({ error: 'Could not save feedback right now' });
  }
};
