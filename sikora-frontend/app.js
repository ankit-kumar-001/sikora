const legacyToken = localStorage.getItem('skillswap-token');
const state = {
  token: localStorage.getItem('sikora-token') || legacyToken,
  user: null,
  skills: [],
  socket: null,
  stopSocket: null,
};
const filePreview = location.protocol === 'file:';
const apiBase = filePreview ? 'http://localhost:4000/api' : '/api';
if (legacyToken && !localStorage.getItem('sikora-token')) {
  localStorage.setItem('sikora-token', legacyToken);
  localStorage.removeItem('skillswap-token');
}
const app = document.querySelector('#app');
const toast = document.querySelector('#toast');
const routes = ['home', 'discover', 'skills', 'messages', 'profile'];
const escapeHtml = (value = '') => String(value).replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));

function notify(message, type = '') {
  toast.textContent = message;
  toast.className = `toast show ${type}`;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => { toast.className = 'toast'; }, 3200);
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  let response;
  try {
    response = await fetch(`${apiBase}${path}`, { ...options, headers });
  } catch {
    throw new Error('Sikora cannot reach its server. Start it from the backend folder with npm start, then try again.');
  }
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (response.status === 401 && state.token) { logout(false); throw new Error('Please sign in again.'); }
  if (!response.ok) throw new Error(payload.message || 'Something went wrong.');
  return payload;
}

const initials = (name = '?') => name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
function skillPills(skills = [], type) {
  const selected = type ? skills.filter((skill) => skill.type === type) : skills;
  return selected.length ? selected.map((skill) => `<span class="pill">${escapeHtml(skill.name)}</span>`).join('') : '<span class="muted">None added yet</span>';
}

function shell(content, active = 'home') {
  const links = [['home', 'Overview'], ['discover', 'Discover'], ['skills', 'My skills'], ['messages', 'Messages'], ['profile', 'Profile']];
  app.innerHTML = `<div class="app-shell">
    <aside class="sidebar"><a class="brand" href="#home">Sikora</a>
      <nav>${links.map(([route, label]) => `<a href="#${route}" class="nav-link ${active === route ? 'active' : ''}">${label}</a>`).join('')}</nav>
      <div class="sidebar-foot"><div class="mini-user"><span class="avatar small">${initials(state.user?.name)}</span><div><strong>${escapeHtml(state.user?.name)}</strong><small>${escapeHtml(state.user?.email)}</small></div></div><button class="text-button" id="logout">Sign out</button></div>
    </aside><main class="main"><header class="mobile-header"><a class="brand" href="#home">Sikora</a><button id="menu-toggle" class="icon-button" aria-label="Open menu">Menu</button></header>${content}</main>
    <nav class="mobile-nav">${links.map(([route, label]) => `<a href="#${route}" class="${active === route ? 'active' : ''}">${label}</a>`).join('')}</nav></div>`;
  document.querySelector('#logout').addEventListener('click', () => logout());
  document.querySelector('#menu-toggle')?.addEventListener('click', () => document.querySelector('.sidebar').classList.toggle('open'));
}

function authView(mode = 'login') {
  const signup = mode === 'signup';
  app.innerHTML = `<main class="auth-page"><form class="auth-card" id="auth-form"><a class="brand" href="#login">Sikora</a><h1>${signup ? 'Create account' : 'Sign in'}</h1><p class="muted">Share what you know and learn from other people.</p>
      ${signup ? '<label>Full name<input name="name" autocomplete="name" required minlength="2" placeholder="Alex Morgan"></label>' : ''}<label>Email address<input name="email" type="email" autocomplete="email" required placeholder="alex@example.com"></label><label>Password<input name="password" type="password" autocomplete="new-password" required minlength="8" placeholder="At least 8 characters"></label>
      ${signup ? '<label>Short bio <span class="optional">Optional</span><textarea name="bio" rows="3" maxlength="500" placeholder="What are you curious about?"></textarea></label><div class="two-fields"><label>I can teach<input name="teach" placeholder="Guitar, Python"></label><label>I want to learn<input name="learn" placeholder="Spanish, Yoga"></label></div>' : ''}<p class="form-error" id="form-error"></p><button class="primary-button full" type="submit">${signup ? 'Create account' : 'Sign in'}</button><p class="auth-switch">${signup ? 'Already have an account?' : 'Need an account?'} <a href="#${signup ? 'login' : 'signup'}">${signup ? 'Sign in' : 'Create one'}</a></p></form></main>`;
  document.querySelector('#auth-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); const button = event.currentTarget.querySelector('button[type="submit"]'); button.disabled = true;
    try {
      const body = Object.fromEntries(form);
      if (signup) { const toSkills = (text, type) => text.split(',').map((name) => name.trim()).filter(Boolean).map((name) => ({ name, type })); body.skills = [...toSkills(body.teach, 'teach'), ...toSkills(body.learn, 'learn')]; delete body.teach; delete body.learn; }
      const result = await api(`/auth/${signup ? 'signup' : 'login'}`, { method: 'POST', body: JSON.stringify(body) });
      state.token = result.token; localStorage.setItem('sikora-token', result.token); await loadProfile(); location.hash = 'home';
    } catch (error) { document.querySelector('#form-error').textContent = error.message; } finally { button.disabled = false; }
  });
}

async function loadProfile() { const result = await api('/profile'); state.user = result.user; state.skills = result.skills; }
function emptyCard(title, text) { return `<div class="empty-card"><h3>${title}</h3><p>${text}</p></div>`; }
function personCard(person) {
  return `<article class="person-card"><div class="person-top"><span class="avatar">${initials(person.name)}</span><span class="match-score">${person.score}% match</span></div><h3>${escapeHtml(person.name)}</h3><p>${escapeHtml(person.bio || 'Ready to share skills and learn something new.')}</p><div class="skill-line"><small>TEACHES</small><div>${skillPills(person.skills, 'teach')}</div></div><div class="skill-line"><small>WANTS TO LEARN</small><div>${skillPills(person.skills, 'learn')}</div></div><button class="outline-button full connect" data-user="${person.userId}">Start an exchange <span>→</span></button></article>`;
}
function bindConnectButtons() {
  document.querySelectorAll('.connect').forEach((button) => button.addEventListener('click', async () => {
    button.disabled = true;
    try { const result = await api('/matches', { method: 'POST', body: JSON.stringify({ userId: button.dataset.user }) }); location.hash = `messages/${result.matchId}`; }
    catch (error) { notify(error.message, 'error'); button.disabled = false; }
  }));
}

async function homeView() {
  const [matches, suggestions] = await Promise.all([api('/matches'), api('/best-matches?limit=3')]); const firstName = state.user.name.split(' ')[0];
  shell(`<div class="page-head"><div><h1>Hello, ${escapeHtml(firstName)}</h1><p>Find someone to teach or learn a skill with.</p></div><a href="#discover" class="primary-button">Find people</a></div>
    <section class="hero-card"><h2>Teach what you know. Learn what you need.</h2><p>Add your skills so Sikora can find useful matches.</p><a href="#skills" class="outline-button">Edit my skills</a></section>
    <section class="stats-row"><article><span>${state.skills.filter((skill) => skill.type === 'teach').length}</span><p>skills you can share</p></article><article><span>${state.skills.filter((skill) => skill.type === 'learn').length}</span><p>skills on your list</p></article><article><span>${matches.length}</span><p>active exchanges</p></article></section>
    <div class="section-title"><div><p class="eyebrow">People to meet</p><h2>Fresh matches</h2></div><a href="#discover">View all →</a></div><div class="card-grid">${suggestions.matches.length ? suggestions.matches.map(personCard).join('') : emptyCard('No matches yet', 'Add skills you can teach and want to learn. New members will appear here.')}</div>`, 'home'); bindConnectButtons();
}

async function discoverView() {
  const result = await api('/best-matches?limit=20');
  shell(`<div class="page-head"><div><h1>Discover</h1><p>People whose skills match yours.</p></div></div><div class="filter-bar"><input id="people-search" type="search" placeholder="Search people or skills"><span>${result.matches.length} people</span></div><div class="card-grid">${result.matches.length ? result.matches.map(personCard).join('') : emptyCard('No people yet', 'Create another account to try an exchange.')}</div>`, 'discover'); bindConnectButtons();
  document.querySelector('#people-search').addEventListener('input', (event) => { const term = event.target.value.toLowerCase(); document.querySelectorAll('.person-card').forEach((card) => { card.hidden = !card.textContent.toLowerCase().includes(term); }); });
}

async function skillsView() {
  const catalog = await api('/all-skills');
  const grouped = catalog.reduce((all, skill) => { (all[skill.category] ||= []).push(skill); return all; }, {});
  shell(`<div class="page-head"><div><h1>My skills</h1><p>Update what you can teach and what you want to learn.</p></div></div><div class="split-layout"><section class="panel"><h2>I can teach</h2><div class="editable-skills">${editableSkills('teach')}</div><button class="outline-button add-skill" data-type="teach">Add skill</button></section><section class="panel"><h2>I want to learn</h2><div class="editable-skills">${editableSkills('learn')}</div><button class="outline-button add-skill" data-type="learn">Add skill</button></section></div>
    <section class="catalog"><div class="section-title"><h2>Skill list</h2></div>${Object.entries(grouped).map(([category, skills]) => `<div class="catalog-row"><h3>${escapeHtml(category)}</h3><div>${skills.map((skill) => `<button class="catalog-pill" data-name="${escapeHtml(skill.name)}">${escapeHtml(skill.name)}</button>`).join('')}</div></div>`).join('')}</section>
    <dialog id="skill-dialog"><form method="dialog" id="skill-form"><button class="dialog-close" type="button" aria-label="Close">×</button><h2>Add skill</h2><input type="hidden" name="type"><label>Skill name<input name="name" required list="skill-list" placeholder="Start typing"><datalist id="skill-list">${catalog.map((skill) => `<option value="${escapeHtml(skill.name)}">`).join('')}</datalist></label><label>Comfort level<select name="level"><option value="beginner">Beginner</option><option value="intermediate" selected>Intermediate</option><option value="advanced">Advanced</option></select></label><button class="primary-button full" value="default">Add</button></form></dialog>`, 'skills'); bindSkillActions();
}

function editableSkills(type) {
  const items = state.skills.filter((skill) => skill.type === type);
  return items.length ? items.map((skill) => `<div class="editable-skill"><span><strong>${escapeHtml(skill.name)}</strong><small>${escapeHtml(skill.level)}</small></span><button class="remove-skill" data-id="${skill.skillId}" data-type="${type}" aria-label="Remove ${escapeHtml(skill.name)}">×</button></div>`).join('') : '<p class="empty-copy">Nothing here yet. Add your first skill.</p>';
}

function bindSkillActions() {
  const dialog = document.querySelector('#skill-dialog');
  dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close());
  document.querySelectorAll('.add-skill').forEach((button) => button.addEventListener('click', () => { dialog.querySelector('[name="type"]').value = button.dataset.type; dialog.showModal(); }));
  document.querySelectorAll('.catalog-pill').forEach((button) => button.addEventListener('click', () => { dialog.querySelector('[name="name"]').value = button.dataset.name; dialog.showModal(); }));
  document.querySelector('#skill-form').addEventListener('submit', async (event) => { event.preventDefault(); const body = Object.fromEntries(new FormData(event.currentTarget)); if (!body.type) body.type = 'learn'; try { await api('/skills', { method: 'POST', body: JSON.stringify(body) }); await loadProfile(); dialog.close(); skillsView(); notify('Skill added.'); } catch (error) { notify(error.message, 'error'); } });
  document.querySelectorAll('.remove-skill').forEach((button) => button.addEventListener('click', async () => { try { await api(`/skills/${button.dataset.id}?type=${button.dataset.type}`, { method: 'DELETE' }); await loadProfile(); skillsView(); notify('Skill removed.'); } catch (error) { notify(error.message, 'error'); } }));
}

async function messagesView(matchId) {
  const matches = await api('/matches'); const selected = matches.find((match) => match.id === matchId) || matches[0]; const messages = selected ? await api(`/messages/${selected.id}`) : [];
  shell(`<div class="messages-layout"><aside class="chat-list"><div><h1>Messages</h1></div>${matches.length ? matches.map((match) => `<a href="#messages/${match.id}" class="chat-link ${selected?.id === match.id ? 'active' : ''}"><span class="avatar small">${initials(match.name)}</span><span><strong>${escapeHtml(match.name)}</strong><small>Open exchange</small></span></a>`).join('') : '<p class="empty-copy">No conversations yet. Discover someone to start one.</p>'}</aside><section class="conversation">${selected ? `<header><span class="avatar">${initials(selected.name)}</span><div><h2>${escapeHtml(selected.name)}</h2><p>Skill exchange</p></div></header><div class="message-stream" id="message-stream">${messages.length ? messages.map(messageBubble).join('') : '<div class="conversation-empty"><h3>No messages</h3><p>Say hello and plan what to learn.</p></div>'}</div><form class="message-form" id="message-form"><input name="message" maxlength="2000" required autocomplete="off" placeholder="Write a message"><button class="primary-button" type="submit">Send</button></form>` : emptyCard('No active exchanges', 'Visit Discover and connect with someone.')}</section></div>`, 'messages'); if (selected) connectSocket(selected.id);
}
function messageBubble(message) { const mine = message.senderId === state.user.id; return `<div class="message ${mine ? 'mine' : ''}"><p>${escapeHtml(message.content)}</p><time>${new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div>`; }
function connectSocket(matchId) {
  closeSocket();

  const socketUrl = getSocketUrl();
  let reconnectAttempts = 0;
  let stopped = false;

  function openSocket() {
    if (stopped) {
      return;
    }

    const socket = new WebSocket(socketUrl);
    state.socket = socket;

    socket.addEventListener('open', () => {
      reconnectAttempts = 0;
      socket.send(JSON.stringify({
        type: 'authenticate',
        token: state.token,
      }));
    });

    socket.addEventListener('message', (event) => {
      handleSocketMessage(event, matchId);
    });

    socket.addEventListener('close', () => {
      if (stopped) {
        return;
      }

      reconnectAttempts += 1;
      const delay = Math.min(1000 * (2 ** reconnectAttempts), 30000);
      setTimeout(openSocket, delay);
    });
  }

  state.stopSocket = () => {
    stopped = true;
    state.socket?.close();
    state.socket = null;
  };

  bindMessageForm(matchId);
  openSocket();
}

function getSocketUrl() {
  if (filePreview) {
    return 'ws://localhost:4000/ws';
  }

  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${protocol}://${location.host}/ws`;
}

function handleSocketMessage(event, matchId) {
  const data = JSON.parse(event.data);

  if (data.type !== 'message' || data.message.matchId !== matchId) {
    return;
  }

  document.querySelector('.conversation-empty')?.remove();

  const stream = document.querySelector('#message-stream');
  stream.insertAdjacentHTML('beforeend', messageBubble(data.message));
  stream.scrollTop = stream.scrollHeight;
}

function bindMessageForm(matchId) {
  const form = document.querySelector('#message-form');

  form.addEventListener('submit', (event) => {
    event.preventDefault();

    if (state.socket?.readyState !== WebSocket.OPEN) {
      notify('Chat is reconnecting. Try again.', 'error');
      return;
    }

    const input = event.currentTarget.message;
    state.socket.send(JSON.stringify({
      type: 'message',
      matchId,
      content: input.value,
    }));
    input.value = '';
  });
}

function closeSocket() {
  state.stopSocket?.();
  state.stopSocket = null;
}

function profileView() {
  shell(`<div class="page-head"><div><p class="eyebrow">Profile</p><h1>Your corner of Sikora.</h1><p>Help people understand what makes a great exchange with you.</p></div></div><div class="profile-grid"><section class="profile-summary"><span class="avatar huge">${initials(state.user.name)}</span><h2>${escapeHtml(state.user.name)}</h2><p>${escapeHtml(state.user.email)}</p><div class="profile-skill-group"><small>I CAN TEACH</small><div>${skillPills(state.skills, 'teach')}</div></div><div class="profile-skill-group"><small>I WANT TO LEARN</small><div>${skillPills(state.skills, 'learn')}</div></div></section><section class="panel"><p class="eyebrow">About you</p><h2>Edit profile</h2><form id="profile-form"><label>Display name<input name="name" minlength="2" required value="${escapeHtml(state.user.name)}"></label><label>Bio<textarea name="bio" maxlength="500" rows="7">${escapeHtml(state.user.bio || '')}</textarea></label><button class="primary-button" type="submit">Save profile</button></form><hr><p class="eyebrow">Security</p><h2>Change password</h2><form id="password-form" class="two-fields"><label>Current password<input name="oldPassword" type="password" required></label><label>New password<input name="newPassword" type="password" minlength="8" required></label><button class="outline-button" type="submit">Update password</button></form></section></div>`, 'profile');
  document.querySelector('#profile-form').addEventListener('submit', async (event) => { event.preventDefault(); try { await api('/profile', { method: 'PATCH', body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) }); await loadProfile(); profileView(); notify('Profile saved.'); } catch (error) { notify(error.message, 'error'); } });
  document.querySelector('#password-form').addEventListener('submit', async (event) => { event.preventDefault(); try { const result = await api('/profile/change-password', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) }); event.currentTarget.reset(); notify(result.message); } catch (error) { notify(error.message, 'error'); } });
}

function logout(showMessage = true) {
  state.token = null;
  state.user = null;
  state.skills = [];
  closeSocket();
  localStorage.removeItem('sikora-token');
  localStorage.removeItem('skillswap-token');
  location.hash = 'login';

  if (showMessage) {
    notify('Signed out.');
  }
}
async function router() {
  const [route = state.token ? 'home' : 'login', parameter] = location.hash.slice(1).split('/'); if (!state.token) return authView(route === 'signup' ? 'signup' : 'login');
  try { if (!state.user) await loadProfile(); closeSocket(); if (!routes.includes(route)) { location.hash = 'home'; return; } if (route === 'home') await homeView(); if (route === 'discover') await discoverView(); if (route === 'skills') await skillsView(); if (route === 'messages') await messagesView(parameter); if (route === 'profile') profileView(); }
  catch (error) { app.innerHTML = `<div class="fatal"><span>!</span><h1>We hit a snag.</h1><p>${escapeHtml(error.message)}</p><button class="primary-button" onclick="location.reload()">Try again</button></div>`; }
}
window.addEventListener('hashchange', router); router();
