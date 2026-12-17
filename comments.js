// Highlight-and-comment for the plan site. Comments are stored in a Google Sheet
// through an Apps Script web app. All user text is rendered with textContent only.
(function () {
  'use strict';

  const COMMENTS_URL = 'https://script.google.com/macros/s/AKfycbyy-MyB7F6Qo9wLUfHfAYGjW7h03TajOX_AGb67DSSHq5wetRzgwTRHkjUHqx4_ZcgAVg/exec';
  const TYPES = ['Correction', 'Idea', 'Opportunity', 'Question'];
  const MAX_QUOTE = 500;
  const MAX_COMMENT = 2000;
  const NAME_KEY = 'plan-comment-name';

  let comments = [];
  let pendingQuote = null;

  const el = (tag, attrs, children) => {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === 'text') node.textContent = v;
      else if (k === 'on') Object.entries(v).forEach(([ev, fn]) => node.addEventListener(ev, fn));
      else node.setAttribute(k, v);
    });
    (children || []).forEach(c => node.appendChild(c));
    return node;
  };

  const tabName = id => {
    const btn = document.querySelector('[role="tab"][aria-controls="' + CSS.escape(id) + '"]');
    return btn ? btn.textContent : 'General';
  };

  // ---------- UI ----------
  const selectBtn = el('button', { type: 'button', class: 'cm-select-btn', text: '💬 Comment', hidden: '' });
  const fab = el('button', { type: 'button', class: 'cm-fab', 'aria-haspopup': 'dialog' });
  const hint = el('div', { class: 'cm-hint', text: 'Tip: select any text to comment on it, or use the Comments button.' });

  const nameInput = el('input', { id: 'cm-name', maxlength: '60', autocomplete: 'name' });
  const typeSelect = el('select', { id: 'cm-type' }, TYPES.map(t => el('option', { value: t, text: t })));
  const textArea = el('textarea', { id: 'cm-text', rows: '5', maxlength: String(MAX_COMMENT), required: '' });
  const honeypot = el('input', { name: 'website', tabindex: '-1', autocomplete: 'off', class: 'cm-hp', 'aria-hidden': 'true' });
  const quoteBox = el('blockquote', { class: 'cm-quote' });
  const formMsg = el('p', { class: 'cm-msg', role: 'status' });
  const postBtn = el('button', { type: 'submit', class: 'cm-primary', text: 'Post comment' });

  const form = el('form', { method: 'dialog', class: 'cm-form' }, [
    el('h2', { text: 'Add a comment' }),
    quoteBox,
    el('label', { for: 'cm-name', text: 'Your name' }), nameInput,
    el('label', { for: 'cm-type', text: 'Type' }), typeSelect,
    el('label', { for: 'cm-text', text: 'Comment' }), textArea,
    honeypot, formMsg,
    el('div', { class: 'cm-actions' }, [
      el('button', { type: 'button', text: 'Cancel', on: { click: () => dialog.close() } }), postBtn
    ])
  ]);
  const dialog = el('dialog', { class: 'cm-dialog', 'aria-label': 'Add a comment' }, [form]);

  const list = el('div', { class: 'cm-list' });
  const panel = el('aside', { class: 'cm-panel', 'aria-label': 'Comments', hidden: '' }, [
    el('div', { class: 'cm-panel-head' }, [
      el('h2', { text: 'Comments' }),
      el('button', { type: 'button', class: 'cm-primary', text: '+ General comment', on: { click: () => openForm(null) } }),
      el('button', { type: 'button', class: 'cm-close', 'aria-label': 'Close comments', text: '×', on: { click: () => togglePanel(false) } })
    ]),
    list
  ]);

  document.querySelector('main').prepend(hint);
  document.body.append(selectBtn, fab, dialog, panel);

  // ---------- selection ----------
  function currentSelection() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const panelEl = (node.nodeType === 1 ? node : node.parentElement).closest('section[role="tabpanel"]');
    const text = sel.toString().trim();
    if (!panelEl || text.length < 3) return null;
    return { tab: panelEl.id, quote: text.slice(0, MAX_QUOTE), rect: range.getBoundingClientRect() };
  }

  function showSelectButton() {
    const s = currentSelection();
    if (!s) { selectBtn.hidden = true; return; }
    pendingQuote = s;
    selectBtn.style.top = (window.scrollY + s.rect.bottom + 8) + 'px';
    selectBtn.style.left = Math.max(8, Math.min(window.scrollX + s.rect.left, window.innerWidth - 140)) + 'px';
    selectBtn.hidden = false;
  }

  document.addEventListener('mouseup', () => setTimeout(showSelectButton, 0));
  document.addEventListener('keyup', e => { if (e.shiftKey) showSelectButton(); });
  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) selectBtn.hidden = true;
    else if (matchMedia('(pointer: coarse)').matches) showSelectButton();
  });
  selectBtn.addEventListener('mousedown', e => e.preventDefault());
  selectBtn.addEventListener('click', () => openForm(pendingQuote));

  // ---------- form ----------
  function openForm(target) {
    selectBtn.hidden = true;
    pendingQuote = target;
    quoteBox.hidden = !target;
    quoteBox.textContent = target ? target.quote : '';
    nameInput.value = localStorage.getItem(NAME_KEY) || '';
    textArea.value = '';
    formMsg.textContent = COMMENTS_URL ? '' : 'Comments are not connected yet.';
    postBtn.disabled = !COMMENTS_URL;
    dialog.showModal();
    (nameInput.value ? textArea : nameInput).focus();
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const comment = textArea.value.trim();
    if (!comment) { formMsg.textContent = 'Write a comment first.'; textArea.focus(); return; }
    const name = nameInput.value.trim();
    localStorage.setItem(NAME_KEY, name);
    const active = document.querySelector('section[role="tabpanel"].active');
    const payload = {
      action: 'add', name, type: typeSelect.value, comment, website: honeypot.value,
      tab: pendingQuote ? pendingQuote.tab : (active ? active.id : 'overview'),
      quote: pendingQuote ? pendingQuote.quote : ''
    };
    postBtn.disabled = true;
    formMsg.textContent = 'Posting…';
    try {
      const res = await api(payload);
      comments = comments.concat(res);
      render();
      dialog.close();
      window.getSelection().removeAllRanges();
      togglePanel(true);
    } catch (err) {
      formMsg.textContent = err.message;
    } finally {
      postBtn.disabled = false;
    }
  });

  // ---------- data ----------
  async function api(payload) {
    let res;
    try {
      res = payload
        ? await fetch(COMMENTS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) })
        : await fetch(COMMENTS_URL);
    } catch (err) {
      console.error('Comments request failed', err);
      throw new Error('Could not reach the comments service. Check your connection and try again.');
    }
    const body = await res.json().catch(() => null);
    if (!body || !body.ok) throw new Error((body && body.error) || 'Something went wrong. Please try again.');
    return body.data;
  }

  async function load() {
    if (!COMMENTS_URL) { render(); return; }
    try {
      const data = await api(null);
      comments = Array.isArray(data) ? data : [];
    } catch (err) {
      console.error('Loading comments failed', err);
      list.replaceChildren(el('p', { class: 'cm-empty', text: err.message }));
    }
    render();
  }

  // ---------- rendering ----------
  function render() {
    const open = comments.filter(c => c.status !== 'Done' && c.status !== "Won't do").length;
    fab.textContent = '💬 Comments (' + comments.length + (open !== comments.length ? ', ' + open + ' open' : '') + ')';
    renderList();
    renderHighlights();
  }

  function renderList() {
    if (!comments.length) {
      list.replaceChildren(el('p', { class: 'cm-empty', text: COMMENTS_URL ? 'No comments yet. Select text on the page to add the first one.' : 'Comments are not connected yet.' }));
      return;
    }
    const items = comments.slice().reverse().map(c => {
      const date = c.created ? new Date(c.created).toLocaleDateString() : '';
      const card = el('article', { class: 'cm-item', id: 'cm-' + c.id }, [
        el('div', { class: 'cm-meta' }, [
          el('span', { class: 'cm-type cm-type-' + String(c.type).toLowerCase(), text: c.type }),
          el('span', { class: 'cm-status', text: c.status || 'Open' }),
          el('span', { text: (c.name || 'Anonymous') + ' · ' + date })
        ]),
        el('a', { href: '#' + c.tab, class: 'cm-tab', text: tabName(c.tab), on: { click: () => setTimeout(() => focusMark(c.id), 50) } })
      ]);
      if (c.quote) card.appendChild(el('blockquote', { class: 'cm-quote', text: c.quote }));
      card.appendChild(el('p', { class: 'cm-body', text: c.comment }));
      if (c.reply) card.appendChild(el('p', { class: 'cm-reply', text: 'Reply: ' + c.reply }));
      return card;
    });
    list.replaceChildren(...items);
  }

  function renderHighlights() {
    document.querySelectorAll('mark.cm-mark').forEach(m => m.replaceWith(...m.childNodes));
    document.querySelectorAll('section[role="tabpanel"]').forEach(p => p.normalize());
    comments.filter(c => c.quote && c.status !== 'Done' && c.status !== "Won't do")
      .forEach(c => highlight(c));
  }

  function highlight(c) {
    const panelEl = document.getElementById(c.tab);
    if (!panelEl) return;
    const walker = document.createTreeWalker(panelEl, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let full = '';
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      nodes.push({ node: n, start: full.length });
      full += n.nodeValue;
    }
    const pattern = c.quote.trim().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*');
    const match = new RegExp(pattern).exec(full);
    if (!match) return;
    const from = match.index;
    const to = from + match[0].length;
    nodes.forEach(({ node, start }) => {
      const end = start + node.nodeValue.length;
      if (end <= from || start >= to || !node.nodeValue.trim()) return;
      const range = document.createRange();
      range.setStart(node, Math.max(0, from - start));
      range.setEnd(node, Math.min(node.nodeValue.length, to - start));
      const mark = el('mark', { class: 'cm-mark', 'data-id': c.id, title: c.type + ': ' + c.comment.slice(0, 120) });
      mark.addEventListener('click', () => { togglePanel(true); focusItem(c.id); });
      range.surroundContents(mark);
    });
  }

  function focusMark(id) {
    const mark = document.querySelector('mark.cm-mark[data-id="' + CSS.escape(id) + '"]');
    if (mark) mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function focusItem(id) {
    const item = document.getElementById('cm-' + id);
    if (!item) return;
    item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    item.classList.add('cm-flash');
    setTimeout(() => item.classList.remove('cm-flash'), 1200);
  }

  function togglePanel(show) {
    panel.hidden = !show;
    fab.setAttribute('aria-expanded', String(show));
  }
  fab.addEventListener('click', () => togglePanel(panel.hidden));

  load();
})();
