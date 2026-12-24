/*
 * "The advice is wrong" report (5.6.0).
 * One JSON file with everything needed to turn a complaint into a general rule: app + data versions, build and purpose,
 * the pasted item text, the recommended plan as shown, the modifier verdicts, the user's comment. Optionally the same
 * as a prefilled GitHub issue (issue form .github/ISSUE_TEMPLATE/wrong-advice.yml; fields are filled from the URL).
 * Nothing is sent by the app: the user saves the file or opens the issue page in their own browser.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const REPO = 'https://github.com/2klight/POE2-Crafting-Lab';
  const MAX_URL = 7600; // GitHub rejects very long URLs; the full report is always in the file

  function build(o) {
    const an = o.an || {}, item = an.item || {};
    const plan = an.strategies ? an.strategies[an.recommended] : null;
    const describe = o.describe || (s => ({ title: s.kind, action: '' }));
    return {
      format: 'poe2-crafting-lab/feedback', formatVersion: 1, createdAt: new Date().toISOString(),
      app: o.app || {}, data: o.data || {},
      settings: { build: an.build || 'auto', purpose: an.purpose || 'unknown', strategy: an.recommended || null, lang: o.lang || null },
      item: { className: item.itemClass || null, base: item.baseType || null, rarity: item.rarity || null, ilvl: item.itemLevel || null, raw: o.raw || '' },
      plan: plan ? plan.steps.map((s, i) => { const d = describe(s, an); return { n: i + 1, kind: s.kind, optional: !!s.optional, title: d.title || '', action: d.action || '' }; }) : [],
      verdicts: (Array.isArray(an.quality) ? an.quality : []).map(q => { const m = (item.mods || [])[q.index] || {}; return { mod: m.text || (m.lines || []).join(' / ') || '', rec: q.rec || null, reasons: (q.reasons || []).slice(0, 3) }; }),
      comment: String(o.comment || '').slice(0, 4000),
      chat: (o.chat || []).slice(-20).map(m => ({ who: m.who === 'user' ? 'user' : 'assistant', text: String(m.text || '').slice(0, 600) })) // 7.7.0: what the assistant had answered before
    };
  }

  function issueTitle(r) {
    return '[advice] ' + (r.item.base || r.item.className || (r.chat && r.chat.length ? 'question' : 'item')) + ' — ' + (r.comment ? r.comment.split('\n')[0].slice(0, 70) : 'wrong advice');
  }

  /** Prefilled issue-form URL; long fields are cut so the URL stays valid (the file has everything). */
  function issueUrl(r) {
    const planText = r.plan.map(s => s.n + '. ' + s.title + (s.optional ? ' (optional)' : '')).join('\n');
    const env = 'app ' + (r.app.version || '?') + ' · data ' + (r.data.snapshot || '?') + ' · build ' + r.settings.build + ' · purpose ' + r.settings.purpose + ' · strategy ' + (r.settings.strategy || '?');
    // 7.7.0: the last questions of the chat go along, so the author sees what the player had asked before
    const asked = (r.chat || []).filter(m => m.who === 'user' && m.text !== r.comment).slice(-4).map(m => '> ' + m.text.slice(0, 200).replace(/\n/g, ' ')), said = r.comment.slice(0, 3000) + (asked.length ? '\n\nChat:\n' + asked.join('\n') : '');
    const make = cut => REPO + '/issues/new?template=wrong-advice.yml&labels=advice&title=' + encodeURIComponent(issueTitle(r)) +
      '&item=' + encodeURIComponent((r.item.raw || '—').slice(0, cut)) + '&plan=' + encodeURIComponent(planText.slice(0, cut)) +
      '&comment=' + encodeURIComponent(said.slice(0, cut)) + '&environment=' + encodeURIComponent(env);
    let cut = 3000, u = make(cut);
    while (u.length > MAX_URL && cut > 200) { cut = Math.floor(cut * 0.75); u = make(cut); }
    return u;
  }

  function fileName(r) {
    const base = String(r.item.base || r.item.className || 'item').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'item';
    return 'poe2-advice-' + base + '-' + r.createdAt.slice(0, 19).replace(/[:T]/g, '-') + '.json';
  }

  const Feedback = { REPO, MAX_URL, build, issueUrl, issueTitle, fileName };
  PCL.Feedback = Feedback;
  if (typeof module !== 'undefined' && module.exports) module.exports = Feedback;
})(typeof globalThis !== 'undefined' ? globalThis : this);
