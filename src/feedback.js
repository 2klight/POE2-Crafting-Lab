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
  /**
   * 7.9.1: the link stays short. A visitor who is not signed in is sent to /login?return_to=<the link encoded once more>; above ≈ 6000
   * characters there GitHub answers "Whoops, something went wrong!", a bit below it silently forgets the form. Windows itself opens links
   * only up to 2083 characters. Every Cyrillic letter takes six. So the link carries the short version, the full one goes to the clipboard.
   */
  const MAX_URL = 1900;

  function build(o) {
    const an = o.an || {}, item = an.item || {};
    const plan = an.strategies ? an.strategies[an.recommended] : null;
    const describe = o.describe || (s => ({ title: s.kind, action: '' }));
    return {
      format: 'poe2-crafting-lab/feedback', formatVersion: 1, createdAt: new Date().toISOString(),
      app: o.app || {}, data: o.data || {},
      settings: { build: an.build || 'auto', purpose: an.purpose || 'unknown', strategy: an.recommended || null, lang: o.lang || null },
      item: { className: item.itemClass || null, base: item.baseType || null, rarity: item.rarity || null, ilvl: item.itemLevel || null, raw: o.raw || '' },
      plan: plan ? plan.steps.map((s, i) => { const d = describe(s, an); return { n: i + 1, kind: s.kind, optional: !!s.optional, title: d.title || '', use: (s.components || []).map(c => c.name).filter(Boolean).join(' + '), action: d.action || '' }; }) : [],
      verdicts: (Array.isArray(an.quality) ? an.quality : []).map(q => { const m = (item.mods || [])[q.index] || {}; return { mod: m.text || (m.lines || []).join(' / ') || '', rec: q.rec || null, reasons: (q.reasons || []).slice(0, 3) }; }),
      comment: String(o.comment || '').slice(0, 4000),
      chat: (o.chat || []).slice(-20).map(m => ({ who: m.who === 'user' ? 'user' : 'assistant', text: String(m.text || '').slice(0, 600) })) // 7.7.0: what the assistant had answered before
    };
  }

  const enc = t => encodeURIComponent(t).replace(/%20/g, '+');
  /** The longest beginning of the text that takes at most `room` characters in a link; whole lines when `lines` is set. */
  function fit(text, room, lines) {
    const parts = lines ? text.split('\n').map((l, i) => (i ? '\n' : '') + l) : [...text], full = enc(text).length <= room;
    if (full) return { text, cut: false }; let out = '', n = enc('…').length;
    for (const p of parts) { const l = enc(p).length; if (n + l > room) break; n += l; out += p; }
    return { text: out + '…', cut: true };
  }
  const env = r => 'app ' + (r.app.version || '?') + ' · data ' + (r.data.snapshot || '?') + ' · build ' + r.settings.build + ' · purpose ' + r.settings.purpose + ' · strategy ' + (r.settings.strategy || '?');
  const asked = r => (r.chat || []).filter(m => m.who === 'user' && m.text !== r.comment);

  function issueTitle(r, max) {
    const c = r.comment.split('\n')[0], n = max || 70;
    return '[advice] ' + (r.item.base || r.item.className || (r.chat && r.chat.length ? 'question' : 'item')) + ' — ' + (c ? (c.length > n ? c.slice(0, n).replace(/[\ud800-\udbff]$/, '') + '…' : c) : 'wrong advice');
  }

  /** The issue-form link: { url, cut }. cut = something did not fit, so the full text has to be pasted into the last field. */
  function issue(r) {
    const head = REPO + '/issues/new?template=wrong-advice.yml&title=' + enc(issueTitle(r, 36)) + '&environment=' + enc(env(r)), note = '&attachments=' + enc('Ctrl+V');
    let room = MAX_URL - head.length - note.length - '&comment=&item=&plan='.length;
    const raw = (r.item.raw || '').split('\n').filter(l => l.trim() && !/^-+$|^\{/.test(l.trim())).join('\n') || '—', plan = r.plan.map(s => s.n + '. ' + (s.use || s.kind) + (s.optional ? ' (optional)' : '')).join('\n');
    // the last questions of the chat go along, so the author sees what the player had asked before (7.7.0)
    const q = asked(r).slice(-3).map(m => '> ' + m.text.slice(0, 200).replace(/\n/g, ' ')), said = (r.comment || '—') + (q.length ? '\n\nChat:\n' + q.join('\n') : '');
    const least = Math.min(enc(raw).length, Math.floor(room * 0.4)), c = fit(said, room - least); room -= enc(c.text).length; // the player's own words first
    const it = fit(raw, room, true); room -= enc(it.text).length; const p = plan && room > 40 ? fit(plan, room, true) : { text: '', cut: !!plan };
    const cut = c.cut || it.cut || p.cut;
    return { url: head + '&comment=' + enc(c.text) + '&item=' + enc(it.text) + (p.text ? '&plan=' + enc(p.text) : '') + (cut ? note : ''), cut };
  }
  const issueUrl = r => issue(r).url;

  /** The whole report as readable text for the clipboard: it is pasted into the issue as it is. */
  function reportText(r) {
    const out = ['**' + (r.comment || 'wrong advice').replace(/\n+/g, ' ') + '**', env(r)], fence = t => '```text\n' + t.replace(/```/g, "'''") + '\n```';
    if (r.item.raw) out.push('Item', fence(r.item.raw)); if (r.plan.length) out.push('Plan', fence(r.plan.map(s => s.n + '. ' + s.title + (s.use ? ' [' + s.use + ']' : '') + (s.optional ? ' (optional)' : '')).join('\n')));
    if (r.verdicts.length) out.push('Mods', fence(r.verdicts.map(v => (v.rec || '?') + ': ' + v.mod + (v.reasons.length ? ' — ' + v.reasons.join('; ') : '')).join('\n')));
    if (r.chat.length) out.push('Chat', fence(r.chat.map(m => (m.who === 'user' ? '> ' : '< ') + m.text).join('\n')));
    return out.join('\n\n').slice(0, 30000);
  }

  function fileName(r) {
    const base = String(r.item.base || r.item.className || 'item').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'item';
    return 'poe2-advice-' + base + '-' + r.createdAt.slice(0, 19).replace(/[:T]/g, '-') + '.json';
  }

  const Feedback = { REPO, MAX_URL, build, issue, issueUrl, reportText, issueTitle, fileName };
  PCL.Feedback = Feedback;
  if (typeof module !== 'undefined' && module.exports) module.exports = Feedback;
})(typeof globalThis !== 'undefined' ? globalThis : this);
