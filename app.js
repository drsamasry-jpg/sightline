/* Sightline — point your camera, learn what you see. */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const state = {
    apiKey: '',
    stream: null,
    facing: 'environment',
    image: '',
    thumb: '',
    answer: '',
    busy: false,
    history: [],
  };
  const HISTORY_KEY = 'sightline_history_v1';
  const MODEL = 'openai/gpt-5.4-nano';
  const API = 'https://gen.pollinations.ai/v1/chat/completions';

  const video = $('video');
  const canvas = $('canvas');
  const hint = $('cameraHint');
  const connectEl = document.querySelector('polli-connect');

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  function setNote(text, kind = '') {
    const el = $('connectNote');
    if (!el) return;
    el.textContent = text;
    el.style.color = kind === 'ok' ? '#86efac' : kind === 'error' ? '#fca5a5' : '';
  }

  function bindConnect() {
    if (!connectEl) {
      setNote('Connect widget unavailable. Reload the page.', 'error');
      return;
    }
    const update = () => {
      state.apiKey = connectEl.apiKey || '';
      if (state.apiKey) setNote('Connected. Your requests use your own Pollinations balance.', 'ok');
      else setNote('Connect Pollinations to start. Your requests use your own balance.');
    };
    connectEl.addEventListener('change', update);
    // The element may finish initialising after this script runs.
    setTimeout(update, 200);
    setTimeout(update, 1200);
  }

  function needKey() {
    if (state.apiKey) return true;
    setNote('Connect Pollinations first — tap the Connect button above.', 'error');
    connectEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return false;
  }

  async function startCamera() {
    if (state.stream) {
      stopCamera();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      hint.innerHTML = '<strong>Camera not available</strong><span>Upload a photo instead.</span>';
      hint.classList.remove('hidden');
      return;
    }
    try {
      state.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: state.facing }, width: { ideal: 1600 }, height: { ideal: 1200 } },
      });
      video.srcObject = state.stream;
      await video.play().catch(() => {});
      hint.classList.add('hidden');
      $('startCamera').textContent = 'Stop camera';
      $('shutter').disabled = false;
    } catch (err) {
      hint.innerHTML = '<strong>Camera permission needed</strong><span>Allow camera access, or upload a photo below.</span>';
      hint.classList.remove('hidden');
      setNote('Camera error: ' + (err.message || 'permission denied'), 'error');
    }
  }

  function stopCamera() {
    if (state.stream) state.stream.getTracks().forEach(t => t.stop());
    state.stream = null;
    video.srcObject = null;
    hint.classList.remove('hidden');
    $('startCamera').textContent = 'Start camera';
    $('shutter').disabled = true;
  }

  function switchCamera() {
    state.facing = state.facing === 'environment' ? 'user' : 'environment';
    if (state.stream) {
      stopCamera();
      startCamera();
    }
  }

  async function capture() {
    if (!state.stream || video.videoWidth === 0) {
      setNote('Start the camera first, or upload a photo.', 'error');
      return;
    }
    const max = 1280;
    const scale = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.84);
    state.image = data;
    state.thumb = await makeThumb(data);
    showResult(data);
    analyze();
  }

  function makeThumb(data) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        const s = Math.min(1, 220 / Math.max(img.width, img.height));
        c.width = Math.max(1, Math.round(img.width * s));
        c.height = Math.max(1, Math.round(img.height * s));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => resolve('');
      img.src = data;
    });
  }

  async function filePicked(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setNote('Please choose an image file.', 'error'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const max = 1400;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        state.image = c.toDataURL('image/jpeg', 0.84);
        state.thumb = await makeThumb(state.image);
        showResult(state.image);
        analyze();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function showResult(image) {
    $('shot').src = image;
    $('resultCard').hidden = false;
    $('answer').innerHTML = '';
    $('resultCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function promptFor(question) {
    const language = $('language').value || 'English';
    return `You are Sightline, a warm and precise field guide. Look carefully at the image.

What to do:
- Identify the main subject and the smaller details that a curious person would miss.
- Explain natural features (species, geology, weather), human-made features (materials, architecture, tools), and visual qualities (colour, light, texture, composition).
- Give one surprising or useful fact.
- If something is uncertain, say so; never invent a species or a fact.

Answer in ${language}. Write for a curious non-expert. Use 2–4 short paragraphs. Do not use markdown headings. End with one short question that invites a closer look.
${question ? `The user also asks: ${question}` : ''}`;
  }

  function cleanAnswer(text) {
    return String(text || '')
      .replace(/<think(?:ing)?\b[^>]*>[\s\S]*?<\/think(?:ing)?>/gi, '')
      .replace(/^\s+|\s+$/g, '');
  }

  async function analyze(question = '') {
    if (!needKey()) return;
    if (!state.image) { setNote('Take or upload a photo first.', 'error'); return; }
    if (state.busy) return;
    state.busy = true;
    $('explain').disabled = true;
    $('answer').innerHTML = '<div class="loading"><span class="spinner"></span> Looking closely…</div>';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);

    try {
      const res = await fetch(API, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Authorization': `Bearer ${state.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: MODEL,
          temperature: 0.35,
          max_tokens: 850,
          messages: [
            { role: 'system', content: 'You are a careful field guide. Be accurate, specific and concise. Never invent facts.' },
            { role: 'user', content: [
              { type: 'text', text: promptFor(question) },
              { type: 'image_url', image_url: { url: state.image } },
            ]},
          ],
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error?.message || data?.error || `HTTP ${res.status}`;
        throw new Error(typeof msg === 'string' ? msg : 'The vision model could not answer.');
      }
      const raw = data?.choices?.[0]?.message?.content;
      const text = cleanAnswer(Array.isArray(raw) ? raw.map(x => x.text || '').join(' ') : raw);
      if (!text) throw new Error('The model returned an empty answer.');
      state.answer = text;
      renderAnswer(text);
      addHistory(text);
    } catch (err) {
      const message = err.name === 'AbortError' ? 'The model took too long. Try again.' : (err.message || 'Request failed.');
      $('answer').innerHTML = `<p style="color:#fca5a5">${esc(message)}</p>`;
      setNote(message, 'error');
    } finally {
      clearTimeout(timer);
      state.busy = false;
      $('explain').disabled = false;
    }
  }

  function renderAnswer(text) {
    const html = text.split(/\n{2,}/).map(block => {
      const lines = block.split('\n').filter(Boolean);
      if (lines.length && lines.every(l => /^\s*[-*•]\s+/.test(l))) {
        return '<ul>' + lines.map(l => '<li>' + inline(l.replace(/^\s*[-*•]\s+/, '')) + '</li>').join('') + '</ul>';
      }
      return '<p>' + inline(lines.join(' ')) + '</p>';
    }).join('');
    $('answer').innerHTML = html;
  }

  function inline(s) {
    return esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  function speak() {
    if (!state.answer || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(state.answer.replace(/[*_`#]/g, ''));
    const map = { Arabic: 'ar', Spanish: 'es', French: 'fr', German: 'de', Italian: 'it', Portuguese: 'pt', Hindi: 'hi', Chinese: 'zh', Japanese: 'ja', Korean: 'ko', Turkish: 'tr', Russian: 'ru', English: 'en' };
    u.lang = map[$('language').value] || 'en';
    u.rate = 0.96;
    speechSynthesis.speak(u);
  }

  function addHistory(text) {
    if (!text || !state.thumb) return;
    const item = { id: Date.now(), thumb: state.thumb, text, title: text.replace(/\s+/g, ' ').slice(0, 90), ts: Date.now() };
    state.history.unshift(item);
    state.history = state.history.slice(0, 12);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history)); } catch (e) {}
    renderHistory();
  }

  function renderHistory() {
    const grid = $('historyGrid');
    if (!state.history.length) {
      grid.innerHTML = '<div class="empty-state">Your scans will appear here.</div>';
      return;
    }
    grid.innerHTML = state.history.map(h => `<button class="history-item" type="button" data-history="${h.id}"><img src="${esc(h.thumb)}" alt="" loading="lazy"><span>${esc(h.title || 'Field note')}</span></button>`).join('');
    grid.querySelectorAll('[data-history]').forEach(btn => btn.addEventListener('click', () => {
      const item = state.history.find(h => String(h.id) === btn.dataset.history);
      if (!item) return;
      state.answer = item.text;
      state.image = '';
      $('shot').src = item.thumb;
      $('resultCard').hidden = false;
      renderAnswer(item.text);
      $('resultCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
  }

  function loadHistory() {
    try { state.history = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]') || []; } catch (e) { state.history = []; }
    renderHistory();
  }

  function clearHistory() {
    if (!confirm('Clear your saved sightings on this device?')) return;
    state.history = [];
    try { localStorage.removeItem(HISTORY_KEY); } catch (e) {}
    renderHistory();
  }

  // Events
  $('startCamera')?.addEventListener('click', startCamera);
  $('shutter')?.addEventListener('click', capture);
  $('switchCamera')?.addEventListener('click', switchCamera);
  $('fileInput')?.addEventListener('change', e => { filePicked(e.target.files?.[0]); e.target.value = ''; });
  $('explain')?.addEventListener('click', () => analyze());
  $('listen')?.addEventListener('click', speak);
  $('newScan')?.addEventListener('click', () => {
    $('resultCard').hidden = true;
    state.image = '';
    state.answer = '';
    if (!state.stream) startCamera();
  });
  $('clearHistory')?.addEventListener('click', clearHistory);
  $('followForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const q = $('followInput').value.trim();
    if (!q) return;
    $('followInput').value = '';
    analyze(q);
  });

  bindConnect();
  loadHistory();
})();
