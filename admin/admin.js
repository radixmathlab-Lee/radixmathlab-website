(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const state = {
    authenticated: false,
    posts: [],
    categories: [],
    filterStatus: 'all',
    searchQuery: '',
    currentTab: 'posts', // 'posts' | 'categories' | 'backup'
    editingPost: null,   // null when in list view, object when editing
    slugManuallyEdited: false,
    dirty: false,
    saving: false,
    autosaveTimer: null,
    historyStack: [],
    historyIndex: -1,
    savedSelectionRange: null
  };

  /* =========================================================================
   * 1. API HELPERS & TOAST / MODAL UI
   * ========================================================================= */
  async function apiFetch(url, options = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers: {
        ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    });
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    const data = isJson ? await res.json() : null;

    if (res.status === 401 && state.authenticated) {
      state.authenticated = false;
      showLoginView();
      showToast('로그인 세션이 만료되었습니다. 다시 로그인해 주세요.', 'error');
    }
    if (!res.ok) {
      const msg = (data && data.error) || `요청에 실패했습니다. (HTTP ${res.status})`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function showToast(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    $('toast-container').appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function openModal({ title, contentHtml, buttons }) {
    $('modal-title').textContent = title;
    $('modal-content').innerHTML = contentHtml;
    const footer = $('modal-footer');
    footer.innerHTML = '';
    for (const cfg of buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn ${cfg.className || 'btn-outline'}`;
      btn.textContent = cfg.label;
      if (cfg.id) btn.id = cfg.id;
      btn.addEventListener('click', () => {
        if (cfg.onClick) {
          const keepOpen = cfg.onClick() === false;
          if (!keepOpen) closeModal();
        } else {
          closeModal();
        }
      });
      footer.appendChild(btn);
    }
    $('modal-backdrop').classList.remove('hidden');
  }

  function closeModal() {
    $('modal-backdrop').classList.add('hidden');
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeSlugClient(raw) {
    return String(raw ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 120);
  }

  function formatDateShort(iso) {
    if (!iso) return '-';
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[1]}.${m[2]}.${m[3]}` : String(iso).slice(0, 10);
  }

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }

  /* =========================================================================
   * 2. AUTHENTICATION FLOW
   * ========================================================================= */
  function showLoginView() {
    $('login-view').classList.remove('hidden');
    $('admin-app').classList.add('hidden');
    $('admin-password').value = '';
    $('admin-password').focus();
  }

  function showAdminApp() {
    $('login-view').classList.add('hidden');
    $('admin-app').classList.remove('hidden');
    requestAnimationFrame(syncStickyTopbarOffset);
  }

  async function initAuth() {
    try {
      const info = await fetch('/api/auth/me', { credentials: 'same-origin' }).then((r) => r.json());
      const warnEl = $('setup-warning');
      const warnings = [];
      if (!info.dbBound) warnings.push('Cloudflare Pages D1 데이터베이스 바인딩(DB)이 설정되지 않았습니다.');
      if (!info.configured) warnings.push('Cloudflare Pages 환경변수(ADMIN_PASSWORD)가 설정되지 않았습니다.');
      if (warnings.length) {
        warnEl.textContent = '⚠️ 초기 설정 필요: ' + warnings.join(' ');
        warnEl.classList.remove('hidden');
      } else {
        warnEl.classList.add('hidden');
      }

      if (info.authenticated) {
        state.authenticated = true;
        showAdminApp();
        await loadAllData();
      } else {
        showLoginView();
      }
    } catch (_) {
      showLoginView();
    }
  }

  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('login-error');
    errEl.classList.add('hidden');
    const pw = $('admin-password').value;
    const btn = $('btn-login-submit');
    btn.disabled = true;
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ password: pw })
      });
      state.authenticated = true;
      showAdminApp();
      await loadAllData();
      showToast('관리자로 로그인했습니다.', 'success');
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  });

  $('btn-toggle-pw').addEventListener('click', () => {
    const inp = $('admin-password');
    const isPw = inp.type === 'password';
    inp.type = isPw ? 'text' : 'password';
    $('btn-toggle-pw').textContent = isPw ? '숨기기' : '보기';
  });

  $('btn-logout').addEventListener('click', async () => {
    clearTimeout(state.autosaveTimer);
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    state.authenticated = false;
    state.editingPost = null;
    showLoginView();
    showToast('안전하게 로그아웃되었습니다.', 'info');
  });

  /* =========================================================================
   * 3. DATA LOADING & NAVIGATION TABS
   * ========================================================================= */
  async function loadAllData() {
    try {
      const [postsData, catsData] = await Promise.all([
        apiFetch('/api/admin/posts'),
        apiFetch('/api/admin/categories')
      ]);
      state.posts = postsData.posts || [];
      state.categories = catsData.categories || [];
      renderPostsList();
      renderCategoriesList();
      populateCategoryDropdown();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function switchTab(tab) {
    if (state.editingPost && state.dirty) {
      saveCurrentPost({ silent: true });
    }
    state.currentTab = tab;
    state.editingPost = null;
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    $('view-posts').classList.toggle('hidden', tab !== 'posts');
    $('view-editor').classList.add('hidden');
    $('view-categories').classList.toggle('hidden', tab !== 'categories');
    $('view-backup').classList.toggle('hidden', tab !== 'backup');
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  /* =========================================================================
   * 4. POSTS LIST RENDERING & QUICK ACTIONS
   * ========================================================================= */
  function renderPostsList() {
    const total = state.posts.length;
    const pubCount = state.posts.filter((p) => p.status === 'published').length;
    const draftCount = total - pubCount;

    $('stat-total').textContent = String(total);
    $('stat-published').textContent = String(pubCount);
    $('stat-draft').textContent = String(draftCount);

    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.posts.filter((p) => {
      if (state.filterStatus !== 'all' && p.status !== state.filterStatus) return false;
      if (q) {
        const hay = `${p.title || ''} ${p.summary || ''} ${p.category_name || ''} ${p.slug || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const listEl = $('post-list');
    if (filtered.length === 0) {
      listEl.innerHTML = `<div style="text-align:center;padding:42px 16px;color:var(--muted);border:1px dashed var(--line);border-radius:16px;">표시할 글이 없습니다. 상단의 [새 글 작성하기] 버튼으로 첫 글을 시작해 보세요.</div>`;
      return;
    }

    listEl.innerHTML = filtered.map((p) => {
      const isPub = p.status === 'published';
      const dateLabel = isPub
        ? `발행일 ${formatDateShort(p.published_at || p.created_at)}`
        : `수정일 ${formatDateShort(p.updated_at || p.created_at)}`;
      return `
      <div class="post-row" data-post-id="${p.id}">
        <div class="post-row-info">
          <div class="post-row-badges">
            <span class="status-badge ${isPub ? 'published' : 'draft'}">${isPub ? '발행됨' : '임시 저장'}</span>
            ${p.category_name ? `<span class="cat-tag">${escapeHtml(p.category_name)}</span>` : ''}
          </div>
          <h3 class="post-row-title" data-action="edit" data-id="${p.id}">${escapeHtml(p.title)}</h3>
          <div class="post-row-meta">
            ${escapeHtml(p.author || '이보람 박사')} · ${escapeHtml(dateLabel)} · /blog/${escapeHtml(p.slug)}
          </div>
        </div>
        <div class="post-row-actions">
          <button type="button" class="btn btn-outline btn-sm" data-action="edit" data-id="${p.id}">✏️ 수정</button>
          <a class="btn btn-outline btn-sm" href="/blog/${encodeURIComponent(p.slug)}${isPub ? '' : '?preview=1'}" target="_blank" rel="noopener">👀 ${isPub ? '보기' : '미리보기'}</a>
          ${isPub
            ? `<button type="button" class="btn btn-outline btn-sm" data-action="copy-url" data-slug="${escapeHtml(p.slug)}">🔗 링크</button>
               <button type="button" class="btn btn-outline btn-sm" data-action="unpublish" data-id="${p.id}">발행 취소</button>`
            : `<button type="button" class="btn btn-teal btn-sm" data-action="publish" data-id="${p.id}">🚀 발행</button>`
          }
          <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${p.id}">삭제</button>
        </div>
      </div>`;
    }).join('');
  }

  document.querySelectorAll('.filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filterStatus = btn.dataset.status;
      document.querySelectorAll('.filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderPostsList();
    });
  });

  $('post-search').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderPostsList();
  });

  $('post-list').addEventListener('click', async (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    const id = Number(target.dataset.id);

    if (action === 'edit') {
      await openEditorForPost(id);
    } else if (action === 'copy-url') {
      const url = `${window.location.origin}/blog/${encodeURIComponent(target.dataset.slug)}`;
      await copyText(url);
      showToast('글 링크가 복사되었습니다!', 'success');
    } else if (action === 'publish') {
      try {
        await apiFetch(`/api/admin/posts/${id}`, {
          method: 'PUT',
          body: JSON.stringify({ status: 'published' })
        });
        await loadAllData();
        showToast('글이 공개 발행되었습니다!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    } else if (action === 'unpublish') {
      try {
        await apiFetch(`/api/admin/posts/${id}`, {
          method: 'PUT',
          body: JSON.stringify({ status: 'draft' })
        });
        await loadAllData();
        showToast('발행이 취소되어 임시 저장 상태로 전환되었습니다.', 'info');
      } catch (err) {
        showToast(err.message, 'error');
      }
    } else if (action === 'delete') {
      const post = state.posts.find((p) => p.id === id);
      confirmDeletePost(post);
    }
  });

  function confirmDeletePost(post) {
    if (!post) return;
    openModal({
      title: '글을 정말 삭제할까요?',
      contentHtml: `<p><strong>"${escapeHtml(post.title)}"</strong> 글이 영구적으로 삭제됩니다. 삭제 후에는 되돌릴 수 없습니다.</p>`,
      buttons: [
        { label: '취소', className: 'btn-outline' },
        {
          label: '영구 삭제',
          className: 'btn-danger-solid',
          id: 'btn-confirm-delete-post',
          onClick: async () => {
            try {
              await apiFetch(`/api/admin/posts/${post.id}`, { method: 'DELETE' });
              if (state.editingPost && state.editingPost.id === post.id) {
                state.editingPost = null;
                state.dirty = false;
                switchTab('posts');
              }
              await loadAllData();
              showToast('글이 삭제되었습니다.', 'info');
            } catch (err) {
              showToast(err.message, 'error');
            }
          }
        }
      ]
    });
  }

  /* =========================================================================
   * 5. POST EDITOR OPEN, SAVE, AUTOSAVE, PUBLISH, PREVIEW
   * ========================================================================= */
  function populateCategoryDropdown(selectedId) {
    const sel = $('ed-category');
    const prevVal = selectedId !== undefined ? selectedId : sel.value;
    sel.innerHTML = `<option value="">카테고리 선택 (선택 사항)</option>` +
      state.categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    if (prevVal) sel.value = String(prevVal);
  }

  async function openEditorForPost(id) {
    try {
      const data = await apiFetch(`/api/admin/posts/${id}`);
      openEditorWithPost(data.post);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function openNewPostEditor() {
    const today = new Date().toISOString().slice(0, 10);
    const defaultCat = state.categories[0] ? state.categories[0].id : '';
    openEditorWithPost({
      id: null,
      title: '',
      slug: '',
      author: '이보람 박사',
      category_id: defaultCat,
      cover_image_url: '',
      summary: '',
      content_html: '',
      seo_title: '',
      seo_description: '',
      status: 'draft',
      published_at: today
    });
  }

  function openEditorWithPost(post) {
    clearTimeout(state.autosaveTimer);
    state.editingPost = { ...post };
    state.slugManuallyEdited = Boolean(post.id && post.slug);
    state.dirty = false;

    $('view-posts').classList.add('hidden');
    $('view-categories').classList.add('hidden');
    $('view-backup').classList.add('hidden');
    $('view-editor').classList.remove('hidden');

    $('ed-title').value = post.title || '';
    $('ed-slug').value = post.slug || '';
    $('ed-author').value = post.author || '이보람 박사';
    populateCategoryDropdown(post.category_id || '');
    $('ed-published-at').value = post.published_at ? String(post.published_at).slice(0, 10) : new Date().toISOString().slice(0, 10);
    $('ed-cover-url').value = post.cover_image_url || '';
    $('ed-summary').value = post.summary || '';
    $('ed-seo-title').value = post.seo_title || '';
    $('ed-seo-desc').value = post.seo_description || '';
    $('ed-body').innerHTML = post.content_html || '';

    // Initialize clean undo/redo history
    state.historyStack = [$('ed-body').innerHTML];
    state.historyIndex = 0;

    updateEditorMetaUI();
    if ($('rte-font-size')) $('rte-font-size').value = '';
    requestAnimationFrame(syncStickyTopbarOffset);
    setSaveIndicator(post.id ? '불러옴' : '새 글 작성 중', '');
  }

  function updateEditorMetaUI() {
    const post = state.editingPost;
    if (!post) return;
    const isPub = post.status === 'published';

    const badge = $('editor-status-badge');
    badge.textContent = isPub ? '발행됨' : '임시 저장';
    badge.className = `status-badge ${isPub ? 'published' : 'draft'}`;

    $('btn-publish-post').textContent = isPub ? '✅ 발행 내용 저장' : '🚀 발행하기';
    $('btn-unpublish-post').classList.toggle('hidden', !isPub);
    $('btn-delete-post').classList.toggle('hidden', !post.id);

    const slugVal = normalizeSlugClient($('ed-slug').value || $('ed-title').value);
    $('slug-preview').textContent = `https://radixmathlab.io/blog/${slugVal || 'slug-auto'}`;

    const summaryVal = $('ed-summary').value;
    $('summary-char-count').textContent = `${summaryVal.length}자`;

    const coverUrl = $('ed-cover-url').value.trim();
    if (coverUrl) {
      $('cover-preview-img').src = coverUrl;
      $('cover-preview-wrap').classList.remove('hidden');
      $('btn-remove-cover').classList.remove('hidden');
      $('og-preview-img').innerHTML = `<img src="${escapeHtml(coverUrl)}" alt="" />`;
    } else {
      $('cover-preview-wrap').classList.add('hidden');
      $('btn-remove-cover').classList.add('hidden');
      $('og-preview-img').innerHTML = `<img src="/rml-logo.png" alt="" style="width:52px;height:52px;object-fit:contain;" />`;
    }

    $('og-preview-title').textContent = $('ed-seo-title').value.trim() || $('ed-title').value.trim() || '글 제목 미리보기';
    $('og-preview-desc').textContent = $('ed-seo-desc').value.trim() || summaryVal.trim() || '글 요약 또는 SEO 설명이 여기에 표시됩니다.';
  }

  function setSaveIndicator(text, tone) {
    const el = $('save-indicator');
    el.textContent = text;
    el.className = 'save-indicator' + (tone ? ' ' + tone : '');
  }

  function collectEditorPayload(overrideStatus) {
    const post = state.editingPost || {};
    return {
      title: $('ed-title').value.trim(),
      slug: $('ed-slug').value.trim() || normalizeSlugClient($('ed-title').value),
      author: $('ed-author').value.trim() || '이보람 박사',
      category_id: $('ed-category').value ? Number($('ed-category').value) : null,
      cover_image_url: $('ed-cover-url').value.trim(),
      summary: $('ed-summary').value.trim(),
      content_html: $('ed-body').innerHTML,
      seo_title: $('ed-seo-title').value.trim(),
      seo_description: $('ed-seo-desc').value.trim(),
      published_at: $('ed-published-at').value || null,
      status: overrideStatus || post.status || 'draft'
    };
  }

  async function saveCurrentPost({ statusOverride = null, silent = false } = {}) {
    if (!state.editingPost || state.saving) return null;
    const payload = collectEditorPayload(statusOverride);
    if (!payload.title) {
      if (!silent) showToast('글 제목을 입력해 주세요.', 'error');
      return null;
    }

    state.saving = true;
    setSaveIndicator('저장 중...', 'saving');
    try {
      let data;
      if (state.editingPost.id) {
        data = await apiFetch(`/api/admin/posts/${state.editingPost.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
      } else {
        data = await apiFetch('/api/admin/posts', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
      }
      state.editingPost = data.post;
      $('ed-slug').value = data.post.slug;
      state.slugManuallyEdited = true;
      state.dirty = false;
      updateEditorMetaUI();

      const nowStr = new Date().toTimeString().slice(0, 8);
      setSaveIndicator(silent ? `자동 저장됨 (${nowStr})` : `저장됨 (${nowStr})`, 'saved');
      await loadAllData();
      if (!silent) {
        if (statusOverride === 'published') showToast('글이 발행되었습니다! 공개 블로그에서 바로 확인할 수 있어요.', 'success');
        else if (statusOverride === 'draft') showToast('임시 저장 상태로 저장되었습니다.', 'success');
        else showToast('저장되었습니다.', 'success');
      }
      return data.post;
    } catch (err) {
      setSaveIndicator('저장 오류', '');
      if (!silent) showToast(err.message, 'error');
      return null;
    } finally {
      state.saving = false;
    }
  }

  function markDirtyAndScheduleAutosave() {
    if (!state.editingPost) return;
    state.dirty = true;
    updateEditorMetaUI();
    setSaveIndicator('변경사항 있음', '');

    clearTimeout(state.autosaveTimer);
    // Automatically autosave drafts (or edits) after 3 seconds of pause when title exists
    if ($('ed-title').value.trim().length > 0 && state.editingPost.status === 'draft') {
      state.autosaveTimer = setTimeout(() => {
        if (state.dirty && state.editingPost && state.editingPost.status === 'draft') {
          saveCurrentPost({ silent: true });
        }
      }, 3000);
    }
  }

  $('btn-new-post').addEventListener('click', openNewPostEditor);
  $('btn-back-list').addEventListener('click', async () => {
    clearTimeout(state.autosaveTimer);
    if (state.dirty && $('ed-title').value.trim()) {
      await saveCurrentPost({ silent: true });
    }
    switchTab('posts');
  });

  $('btn-save-draft').addEventListener('click', () => saveCurrentPost({ statusOverride: 'draft' }));
  $('btn-publish-post').addEventListener('click', () => saveCurrentPost({ statusOverride: 'published' }));
  $('btn-unpublish-post').addEventListener('click', () => saveCurrentPost({ statusOverride: 'draft' }));
  $('btn-delete-post').addEventListener('click', () => confirmDeletePost(state.editingPost));

  $('btn-preview-post').addEventListener('click', async () => {
    const saved = await saveCurrentPost({ silent: true });
    if (!saved) {
      showToast('미리보기를 열려면 먼저 글 제목을 입력해 주세요.', 'error');
      return;
    }
    window.open(`/blog/${encodeURIComponent(saved.slug)}?preview=1`, '_blank', 'noopener');
  });

  $('ed-title').addEventListener('input', () => {
    if (!state.slugManuallyEdited) {
      $('ed-slug').value = normalizeSlugClient($('ed-title').value);
    }
    markDirtyAndScheduleAutosave();
  });
  $('ed-slug').addEventListener('input', () => {
    state.slugManuallyEdited = true;
    markDirtyAndScheduleAutosave();
  });
  ['ed-author', 'ed-category', 'ed-published-at', 'ed-cover-url', 'ed-summary', 'ed-seo-title', 'ed-seo-desc'].forEach((id) => {
    $(id).addEventListener('input', markDirtyAndScheduleAutosave);
    $(id).addEventListener('change', markDirtyAndScheduleAutosave);
  });

  $('btn-copy-summary').addEventListener('click', async () => {
    const txt = $('ed-summary').value.trim();
    if (!txt) {
      showToast('복사할 요약 내용을 먼저 작성해 주세요.', 'error');
      return;
    }
    await copyText(txt);
    showToast('짧은 글 요약이 복사되었습니다! 인스타그램 게시물에 붙여넣어 보세요.', 'success');
  });

  /* =========================================================================
   * 6. RICH TEXT EDITOR: TOOLBAR, UNDO/REDO, CHATGPT/MARKDOWN PASTE
   * ========================================================================= */
  function pushHistorySnapshot() {
    const html = $('ed-body').innerHTML;
    if (state.historyStack[state.historyIndex] === html) return;
    state.historyStack = state.historyStack.slice(0, state.historyIndex + 1);
    state.historyStack.push(html);
    if (state.historyStack.length > 80) {
      state.historyStack.shift();
    }
    state.historyIndex = state.historyStack.length - 1;
  }

  function performUndo() {
    if (state.historyIndex > 0) {
      state.historyIndex -= 1;
      $('ed-body').innerHTML = state.historyStack[state.historyIndex];
      markDirtyAndScheduleAutosave();
    }
  }

  function performRedo() {
    if (state.historyIndex < state.historyStack.length - 1) {
      state.historyIndex += 1;
      $('ed-body').innerHTML = state.historyStack[state.historyIndex];
      markDirtyAndScheduleAutosave();
    }
  }

  function saveCurrentSelection() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && $('ed-body').contains(sel.anchorNode)) {
      state.savedSelectionRange = sel.getRangeAt(0).cloneRange();
    }
  }

  function restoreSelection() {
    $('ed-body').focus();
    const sel = window.getSelection();
    if (state.savedSelectionRange) {
      sel.removeAllRanges();
      sel.addRange(state.savedSelectionRange);
    } else {
      const range = document.createRange();
      range.selectNodeContents($('ed-body'));
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }

  function insertHtmlAtCursor(html) {
    restoreSelection();
    document.execCommand('insertHTML', false, html);
    pushHistorySnapshot();
    markDirtyAndScheduleAutosave();
  }

  const FONT_SIZE_CLASSES = ['fs-xs', 'fs-sm', 'fs-md', 'fs-lg', 'fs-xl', 'fs-2xl'];
  const INDENT_CLASSES = ['indent-1', 'indent-2', 'indent-3', 'indent-4'];
  const BLOCK_TAGS = new Set(['P', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'LI', 'DIV']);

  function syncStickyTopbarOffset() {
    const topbar = document.querySelector('.admin-topbar');
    if (topbar) {
      const h = Math.round(topbar.getBoundingClientRect().height) || 66;
      document.documentElement.style.setProperty('--admin-topbar-h', `${h}px`);
    }
  }
  window.addEventListener('resize', syncStickyTopbarOffset);

  function findClosestEditorBlock(node) {
    const body = $('ed-body');
    let cur = node && node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    while (cur && cur !== body) {
      if (BLOCK_TAGS.has(cur.tagName)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  function ensureBlockAtCursor(range) {
    const body = $('ed-body');
    let block = findClosestEditorBlock(range.startContainer);
    if (block) return block;

    // Bare text or empty editor directly under #ed-body -> wrap in <p>
    if (range.startContainer === body && body.childNodes.length === 0) {
      const p = document.createElement('p');
      p.innerHTML = '<br>';
      body.appendChild(p);
      const r = document.createRange();
      r.selectNodeContents(p);
      r.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      return p;
    }

    if (range.startContainer.nodeType === Node.TEXT_NODE && range.startContainer.parentElement === body) {
      const textNode = range.startContainer;
      const offset = range.startOffset;
      const p = document.createElement('p');
      body.insertBefore(p, textNode);
      p.appendChild(textNode);
      const r = document.createRange();
      r.setStart(textNode, offset);
      r.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      return p;
    }
    return null;
  }

  function getSelectedBlocks(range) {
    const body = $('ed-body');
    const blocks = [];
    const seen = new Set();

    const addBlock = (el) => {
      if (el && !seen.has(el)) {
        seen.add(el);
        blocks.push(el);
      }
    };

    if (range.collapsed) {
      addBlock(ensureBlockAtCursor(range));
      return blocks;
    }

    const candidates = body.querySelectorAll('p, h2, h3, h4, blockquote, li, div');
    candidates.forEach((el) => {
      try {
        if (range.intersectsNode(el)) {
          // Prefer inner <li> over wrapping <div>
          const hasInnerBlock = Array.from(el.children).some((ch) => BLOCK_TAGS.has(ch.tagName));
          if (!hasInnerBlock || el.tagName === 'LI' || el.tagName === 'BLOCKQUOTE') {
            addBlock(el);
          }
        }
      } catch (_) {}
    });

    if (blocks.length === 0) {
      addBlock(ensureBlockAtCursor(range));
    }
    return blocks;
  }

  function syncFontSizeDropdown() {
    const selEl = $('rte-font-size');
    if (!selEl) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !$('ed-body').contains(sel.anchorNode)) return;

    let cur = sel.anchorNode.nodeType === Node.TEXT_NODE ? sel.anchorNode.parentElement : sel.anchorNode;
    let found = '';
    while (cur && cur !== $('ed-body')) {
      const matched = FONT_SIZE_CLASSES.find((c) => cur.classList && cur.classList.contains(c));
      if (matched) {
        found = matched;
        break;
      }
      cur = cur.parentElement;
    }
    selEl.value = found;
  }

  function applyFontSize(sizeClass) {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!$('ed-body').contains(range.commonAncestorContainer)) return;

    const startBlock = findClosestEditorBlock(range.startContainer);
    const endBlock = findClosestEditorBlock(range.endContainer);
    const spansMultipleBlocks = !range.collapsed && startBlock && endBlock && startBlock !== endBlock;

    if (range.collapsed || spansMultipleBlocks) {
      const blocks = getSelectedBlocks(range);
      if (blocks.length === 0) return;
      blocks.forEach((block) => {
        FONT_SIZE_CLASSES.forEach((c) => block.classList.remove(c));
        // Clear inner redundant fs-* spans when styling whole blocks
        block.querySelectorAll('span').forEach((sp) => {
          FONT_SIZE_CLASSES.forEach((c) => sp.classList.remove(c));
          if (sp.classList.length === 0) sp.removeAttribute('class');
        });
        if (sizeClass && FONT_SIZE_CLASSES.includes(sizeClass)) {
          block.classList.add(sizeClass);
        }
      });
    } else {
      // Inline range selection within a single block: wrap cleanly in <span class="fs-...">
      const fragment = range.extractContents();
      fragment.querySelectorAll('span').forEach((sp) => {
        FONT_SIZE_CLASSES.forEach((c) => sp.classList.remove(c));
        if (sp.classList.length === 0) {
          sp.removeAttribute('class');
        }
      });

      if (sizeClass && FONT_SIZE_CLASSES.includes(sizeClass)) {
        const span = document.createElement('span');
        span.className = sizeClass;
        span.appendChild(fragment);
        range.insertNode(span);
        const newRange = document.createRange();
        newRange.selectNodeContents(span);
        sel.removeAllRanges();
        sel.addRange(newRange);
        state.savedSelectionRange = newRange.cloneRange();
      } else {
        range.insertNode(fragment);
      }
    }

    syncFontSizeDropdown();
    pushHistorySnapshot();
    markDirtyAndScheduleAutosave();
  }

  function adjustIndent(delta) {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!$('ed-body').contains(range.commonAncestorContainer)) return;

    const blocks = getSelectedBlocks(range);
    if (blocks.length === 0) return;

    blocks.forEach((block) => {
      let currentLevel = 0;
      for (let i = 0; i < INDENT_CLASSES.length; i++) {
        if (block.classList.contains(INDENT_CLASSES[i])) {
          currentLevel = i + 1;
          block.classList.remove(INDENT_CLASSES[i]);
        }
      }
      const nextLevel = Math.max(0, Math.min(INDENT_CLASSES.length, currentLevel + delta));
      if (nextLevel > 0) {
        block.classList.add(INDENT_CLASSES[nextLevel - 1]);
      }
    });

    pushHistorySnapshot();
    markDirtyAndScheduleAutosave();
  }

  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && $('ed-body') && $('ed-body').contains(sel.anchorNode)) {
      state.savedSelectionRange = sel.getRangeAt(0).cloneRange();
      syncFontSizeDropdown();
    }
  });

  $('ed-body').addEventListener('input', () => {
    pushHistorySnapshot();
    markDirtyAndScheduleAutosave();
  });
  $('ed-body').addEventListener('keyup', () => {
    saveCurrentSelection();
    syncFontSizeDropdown();
  });
  $('ed-body').addEventListener('mouseup', () => {
    saveCurrentSelection();
    syncFontSizeDropdown();
  });

  $('ed-body').addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      saveCurrentSelection();
      adjustIndent(e.shiftKey ? -1 : 1);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) performRedo();
      else performUndo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      performRedo();
    }
  });

  $('rte-toolbar').addEventListener('mousedown', (e) => {
    // Keep editor focus & selection intact when clicking toolbar buttons or opening select
    if (e.target.closest('button')) {
      saveCurrentSelection();
      e.preventDefault();
    } else if (e.target.closest('select')) {
      saveCurrentSelection();
    }
  });

  $('rte-font-size').addEventListener('change', (e) => {
    applyFontSize(e.target.value);
  });

  $('rte-toolbar').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const cmd = btn.dataset.cmd;
    const val = btn.dataset.val;
    const action = btn.dataset.action;

    if (cmd) {
      restoreSelection();
      document.execCommand(cmd, false, val || null);
      syncFontSizeDropdown();
      pushHistorySnapshot();
      markDirtyAndScheduleAutosave();
      return;
    }
    if (action === 'indent') {
      adjustIndent(1);
    } else if (action === 'outdent') {
      adjustIndent(-1);
    } else if (action === 'hr') {
      insertHtmlAtCursor('<hr /><p><br></p>');
    } else if (action === 'undo') {
      performUndo();
    } else if (action === 'redo') {
      performRedo();
    } else if (action === 'link') {
      const selectedText = (window.getSelection() || '').toString().trim();
      openModal({
        title: '외부 하이퍼링크 삽입',
        contentHtml: `
          <div style="display:flex;flex-direction:column;gap:12px;">
            <div>
              <label class="field-label" for="link-modal-text">표시할 텍스트</label>
              <input type="text" id="link-modal-text" class="input" value="${escapeHtml(selectedText)}" placeholder="예: Radix Math Lab" />
            </div>
            <div>
              <label class="field-label" for="link-modal-url">링크 주소 (URL)</label>
              <input type="url" id="link-modal-url" class="input" placeholder="https://example.com" />
            </div>
          </div>`,
        buttons: [
          { label: '취소', className: 'btn-outline' },
          {
            label: '링크 삽입',
            className: 'btn-primary',
            onClick: () => {
              const url = $('link-modal-url').value.trim();
              const text = $('link-modal-text').value.trim() || url;
              if (!/^https?:\/\//i.test(url) && !url.startsWith('/')) {
                showToast('https:// 또는 http://로 시작하는 올바른 주소를 입력해 주세요.', 'error');
                return false;
              }
              insertHtmlAtCursor(`<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a>`);
            }
          }
        ]
      });
      setTimeout(() => $('link-modal-url')?.focus(), 40);
    } else if (action === 'image') {
      $('inline-image-input').click();
    }
  });

  /**
   * Smart ChatGPT / Rich Text / Markdown Paste Handler:
   * - Preserves headings (H1->H2, H2, H3), paragraphs, bold, italic, lists, blockquotes, links.
   * - Strips ChatGPT UI chrome, inline background colors, font-family clutter, and unsafe tags.
   */
  $('ed-body').addEventListener('paste', (e) => {
    const cd = e.clipboardData;
    if (!cd) return;
    e.preventDefault();

    const htmlData = cd.getData('text/html');
    const textData = cd.getData('text/plain') || '';

    let cleanHtml = '';
    if (htmlData && /<(h[1-6]|p|strong|b|em|i|ul|ol|li|blockquote|a|br|hr)\b/i.test(htmlData)) {
      cleanHtml = cleanPastedRichHtml(htmlData);
    } else if (looksLikeMarkdown(textData)) {
      cleanHtml = convertMarkdownToHtml(textData);
    } else {
      cleanHtml = convertPlainTextToParagraphs(textData);
    }

    if (cleanHtml) {
      document.execCommand('insertHTML', false, cleanHtml);
      pushHistorySnapshot();
      markDirtyAndScheduleAutosave();
    }
  });

  function cleanPastedRichHtml(rawHtml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, 'text/html');
    // Remove script/style/button/svg/header/footer noise (e.g., ChatGPT copy-code buttons)
    doc.querySelectorAll('script, style, button, svg, nav, footer, iframe, form, input').forEach((n) => n.remove());

    const allowed = new Set(['P', 'BR', 'H2', 'H3', 'H4', 'STRONG', 'B', 'EM', 'I', 'U', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'HR', 'A', 'FIGURE', 'IMG', 'FIGCAPTION']);

    function serializeNode(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        return escapeHtml(node.nodeValue);
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return '';

      let tag = node.tagName.toUpperCase();
      if (tag === 'H1') tag = 'H2';
      if (tag === 'B') tag = 'STRONG';
      if (tag === 'I') tag = 'EM';

      const children = Array.from(node.childNodes).map(serializeNode).join('');

      if (tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE') {
        const trimmed = children.trim();
        if (!trimmed) return '';
        if (/^<(h[2-4]|p|ul|ol|blockquote|hr|figure)/i.test(trimmed)) return trimmed;
        return `<p>${trimmed}</p>`;
      }
      if (!allowed.has(tag)) {
        return children;
      }
      if (tag === 'BR') return '<br />';
      if (tag === 'HR') return '<hr />';
      if (tag === 'IMG') {
        const src = node.getAttribute('src') || '';
        if (!/^https?:\/\//i.test(src) && !src.startsWith('/')) return '';
        const alt = node.getAttribute('alt') || '';
        return `<figure class="post-figure"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" /><figcaption>${escapeHtml(alt || '이미지 설명')}</figcaption></figure>`;
      }
      if (tag === 'A') {
        const href = node.getAttribute('href') || '';
        if (!/^https?:\/\//i.test(href) && !href.startsWith('/')) return children;
        return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${children}</a>`;
      }
      if (!children.trim() && tag !== 'FIGCAPTION') return '';
      const lower = tag.toLowerCase();
      return `<${lower}>${children}</${lower}>`;
    }

    return Array.from(doc.body.childNodes).map(serializeNode).join('').trim();
  }

  function looksLikeMarkdown(text) {
    return /(^|\n)\s*(#{1,3}\s+|[-*]\s+|\d+\.\s+|>\s+|---+\s*$)/m.test(text) ||
      /\*\*[^*\n]+\*\*/.test(text);
  }

  function formatInlineMarkdown(line) {
    let out = escapeHtml(line);
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    return out;
  }

  function convertMarkdownToHtml(md) {
    const lines = md.replace(/\r\n/g, '\n').split('\n');
    const html = [];
    let listType = null;

    function closeList() {
      if (listType) {
        html.push(`</${listType}>`);
        listType = null;
      }
    }

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        closeList();
        continue;
      }
      if (/^---+$/.test(line) || /^\*\*\*+$/.test(line)) {
        closeList();
        html.push('<hr />');
      } else if (/^###\s+/.test(line)) {
        closeList();
        html.push(`<h3>${formatInlineMarkdown(line.replace(/^###\s+/, ''))}</h3>`);
      } else if (/^#{1,2}\s+/.test(line)) {
        closeList();
        html.push(`<h2>${formatInlineMarkdown(line.replace(/^#{1,2}\s+/, ''))}</h2>`);
      } else if (/^>\s+/.test(line)) {
        closeList();
        html.push(`<blockquote><p>${formatInlineMarkdown(line.replace(/^>\s+/, ''))}</p></blockquote>`);
      } else if (/^[-*]\s+/.test(line)) {
        if (listType !== 'ul') {
          closeList();
          listType = 'ul';
          html.push('<ul>');
        }
        html.push(`<li>${formatInlineMarkdown(line.replace(/^[-*]\s+/, ''))}</li>`);
      } else if (/^\d+\.\s+/.test(line)) {
        if (listType !== 'ol') {
          closeList();
          listType = 'ol';
          html.push('<ol>');
        }
        html.push(`<li>${formatInlineMarkdown(line.replace(/^\d+\.\s+/, ''))}</li>`);
      } else {
        closeList();
        html.push(`<p>${formatInlineMarkdown(line)}</p>`);
      }
    }
    closeList();
    return html.join('');
  }

  function convertPlainTextToParagraphs(text) {
    return text
      .replace(/\r\n/g, '\n')
      .split(/\n{2,}/)
      .map((block) => block.trim())
      .filter(Boolean)
      .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br />')}</p>`)
      .join('');
  }

  /* =========================================================================
   * 7. IMAGE OPTIMIZATION & PERMANENT UPLOAD (/api/admin/media)
   * ========================================================================= */
  async function optimizeImageFile(file) {
    // Keep GIFs untouched to preserve animations; keep small images untouched
    if (file.type === 'image/gif' || file.size <= 450 * 1024) {
      return file;
    }
    return new Promise((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const targetMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
        canvas.toBlob((blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
          } else {
            const ext = targetMime === 'image/webp' ? 'webp' : 'jpg';
            const cleanName = file.name.replace(/\.[^.]+$/, '') + '.' + ext;
            resolve(new File([blob], cleanName, { type: targetMime }));
          }
        }, targetMime, 0.86);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(file);
      };
      img.src = url;
    });
  }

  async function uploadImageToServer(file, alt = '') {
    const optimized = await optimizeImageFile(file);
    const fd = new FormData();
    fd.append('file', optimized);
    fd.append('alt', alt);
    return await apiFetch('/api/admin/media', { method: 'POST', body: fd });
  }

  $('inline-image-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    showToast('이미지를 업로드하는 중입니다...', 'info');
    try {
      const uploaded = await uploadImageToServer(file, file.name);
      const figHtml = `<figure class="post-figure"><img src="${escapeHtml(uploaded.url)}" alt="${escapeHtml(file.name)}" /><figcaption>이미지 설명(캡션)을 입력하세요</figcaption></figure><p><br></p>`;
      insertHtmlAtCursor(figHtml);
      showToast('이미지가 본문에 삽입되었습니다!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('cover-dropzone').addEventListener('click', () => $('cover-image-input').click());
  $('cover-dropzone').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      $('cover-image-input').click();
    }
  });

  $('cover-image-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    showToast('대표 이미지를 업로드하는 중입니다...', 'info');
    try {
      const uploaded = await uploadImageToServer(file, $('ed-title').value || '대표 이미지');
      $('ed-cover-url').value = uploaded.url;
      markDirtyAndScheduleAutosave();
      showToast('대표 이미지가 등록되었습니다!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('btn-remove-cover').addEventListener('click', () => {
    $('ed-cover-url').value = '';
    markDirtyAndScheduleAutosave();
  });

  /* =========================================================================
   * 8. CATEGORIES MANAGEMENT
   * ========================================================================= */
  function renderCategoriesList() {
    const listEl = $('cat-list');
    if (state.categories.length === 0) {
      listEl.innerHTML = '<div style="padding:24px;text-align:center;color:var(--muted);">등록된 카테고리가 없습니다.</div>';
      return;
    }
    listEl.innerHTML = state.categories.map((c) => `
      <div class="cat-item-row" data-cat-id="${c.id}">
        <div>
          <div style="font-weight:800;font-size:0.98rem;">
            ${escapeHtml(c.name)}
            <span class="cat-tag" style="margin-left:6px;">글 ${Number(c.post_count || 0)}개</span>
          </div>
          <div style="font-size:0.81rem;color:var(--muted);margin-top:2px;">
            /${escapeHtml(c.slug)}${c.description ? ` · ${escapeHtml(c.description)}` : ''}
          </div>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn btn-outline btn-sm" data-cat-action="edit" data-id="${c.id}">수정</button>
          <button type="button" class="btn btn-danger btn-sm" data-cat-action="delete" data-id="${c.id}">삭제</button>
        </div>
      </div>
    `).join('');
  }

  $('cat-create-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('cat-new-name').value.trim();
    const slug = $('cat-new-slug').value.trim();
    const description = $('cat-new-desc').value.trim();
    if (!name) return;
    try {
      await apiFetch('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name, slug, description })
      });
      $('cat-new-name').value = '';
      $('cat-new-slug').value = '';
      $('cat-new-desc').value = '';
      await loadAllData();
      showToast(`'${name}' 카테고리가 추가되었습니다.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('cat-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat-action]');
    if (!btn) return;
    const id = Number(btn.dataset.id);
    const cat = state.categories.find((c) => c.id === id);
    if (!cat) return;

    if (btn.dataset.catAction === 'edit') {
      openModal({
        title: '카테고리 수정',
        contentHtml: `
          <div style="display:flex;flex-direction:column;gap:12px;">
            <div>
              <label class="field-label" for="edit-cat-name">카테고리 이름</label>
              <input type="text" id="edit-cat-name" class="input" value="${escapeHtml(cat.name)}" />
            </div>
            <div>
              <label class="field-label" for="edit-cat-slug">URL Slug</label>
              <input type="text" id="edit-cat-slug" class="input" value="${escapeHtml(cat.slug)}" />
            </div>
            <div>
              <label class="field-label" for="edit-cat-desc">설명</label>
              <input type="text" id="edit-cat-desc" class="input" value="${escapeHtml(cat.description || '')}" />
            </div>
          </div>`,
        buttons: [
          { label: '취소', className: 'btn-outline' },
          {
            label: '저장',
            className: 'btn-primary',
            onClick: async () => {
              try {
                await apiFetch(`/api/admin/categories/${cat.id}`, {
                  method: 'PUT',
                  body: JSON.stringify({
                    name: $('edit-cat-name').value.trim(),
                    slug: $('edit-cat-slug').value.trim(),
                    description: $('edit-cat-desc').value.trim()
                  })
                });
                await loadAllData();
                showToast('카테고리가 수정되었습니다.', 'success');
              } catch (err) {
                showToast(err.message, 'error');
              }
            }
          }
        ]
      });
    } else if (btn.dataset.catAction === 'delete') {
      openModal({
        title: '카테고리를 삭제할까요?',
        contentHtml: `<p><strong>"${escapeHtml(cat.name)}"</strong> 카테고리를 삭제합니다. 이 카테고리에 속한 글은 삭제되지 않고 '카테고리 없음' 상태로 유지됩니다.</p>`,
        buttons: [
          { label: '취소', className: 'btn-outline' },
          {
            label: '삭제',
            className: 'btn-danger-solid',
            onClick: async () => {
              try {
                await apiFetch(`/api/admin/categories/${cat.id}`, { method: 'DELETE' });
                await loadAllData();
                showToast('카테고리가 삭제되었습니다.', 'info');
              } catch (err) {
                showToast(err.message, 'error');
              }
            }
          }
        ]
      });
    }
  });

  /* =========================================================================
   * 9. BACKUP DOWNLOAD & JSON RESTORE
   * ========================================================================= */
  $('btn-download-backup').addEventListener('click', () => {
    window.location.href = '/api/admin/backup';
    showToast('전체 블로그 백업 JSON 파일 다운로드를 시작합니다.', 'success');
  });

  $('btn-import-backup').addEventListener('click', () => $('backup-import-input').click());
  $('backup-import-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const jsonText = String(reader.result || '');
      openModal({
        title: '백업 파일에서 복원할까요?',
        contentHtml: '<p>선택한 백업 JSON의 카테고리와 글을 데이터베이스에 반영합니다. 같은 URL Slug의 글은 백업 내용으로 업데이트됩니다.</p>',
        buttons: [
          { label: '취소', className: 'btn-outline' },
          {
            label: '복원 실행',
            className: 'btn-primary',
            onClick: async () => {
              try {
                const res = await apiFetch('/api/admin/backup', {
                  method: 'POST',
                  body: jsonText
                });
                await loadAllData();
                showToast(`백업에서 글 ${res.importedCount}건을 성공적으로 불러왔습니다!`, 'success');
              } catch (err) {
                showToast(err.message, 'error');
              }
            }
          }
        ]
      });
    };
    reader.readAsText(file, 'utf-8');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('modal-backdrop').classList.contains('hidden')) {
      closeModal();
    }
  });

  // Boot
  initAuth();
})();
