/**
 * POST /api/signup
 * Takes a reminder+delivery signup and opens a GitHub Issue in
 * GITHUB_REPO (owner/repo) via the GitHub REST API, using a PAT stored
 * in the GITHUB_TOKEN env var. This is the real fulfillment pipeline:
 * every signup becomes a tracked issue the ops team (or an automation)
 * can action to ship the right part.
 */
module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  let body = req.body;
  if (!body || typeof body === 'string') {
    try {
      body = JSON.parse(body || '{}');
    } catch (e) {
      res.status(400).json({ error: 'Invalid JSON body' });
      return;
    }
  }

  const { name, email, address, phone, items, schedule } = body || {};

  if (!name || !email || !address) {
    res.status(400).json({ error: 'name, email, and address are required' });
    return;
  }

  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRe.test(email)) {
    res.status(400).json({ error: 'Please provide a valid email address' });
    return;
  }

  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO; // e.g. "dev-woc/consumables-autopilot"

  if (!token || !repo) {
    res.status(500).json({ error: 'Server misconfigured: missing GITHUB_TOKEN or GITHUB_REPO' });
    return;
  }

  const scheduleLines = Array.isArray(schedule && schedule.events) && schedule.events.length
    ? schedule.events.slice(0, 10).map((e) => `- ${e.date} — ${e.name} (~$${e.cost})`).join('\n')
    : '_No schedule attached._';

  const issueTitle = `New Autopilot signup: ${name} <${email}>`;
  const issueBody = [
    '## New Home Consumables Autopilot signup',
    '',
    `**Name:** ${name}`,
    `**Email:** ${email}`,
    `**Phone:** ${phone || '_not provided_'}`,
    `**Shipping address:** ${address}`,
    `**Items requested:** ${items || '_not specified_'}`,
    '',
    '### Calculated replacement schedule (next 10 events)',
    scheduleLines,
    '',
    `**Estimated annual cost:** $${schedule && schedule.estimatedAnnualCost != null ? schedule.estimatedAnnualCost : 'n/a'}`,
    '',
    '---',
    '_Filed automatically by the Autopilot signup API. Action: enroll in reminder cadence and prep first fulfillment shipment._'
  ].join('\n');

  try {
    const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `token ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'consumables-autopilot-signup'
      },
      body: JSON.stringify({
        title: issueTitle,
        body: issueBody,
        labels: ['signup', 'fulfillment']
      })
    });

    const ghData = await ghRes.json();

    if (!ghRes.ok) {
      res.status(502).json({ error: 'GitHub API error', detail: ghData });
      return;
    }

    res.status(201).json({
      ok: true,
      issueNumber: ghData.number,
      issueUrl: ghData.html_url
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create issue', detail: String(err) });
  }
};
