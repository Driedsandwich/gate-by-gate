import { DEFAULT_THEME } from './config.mjs';
import { strings } from './strings.mjs';

export const themes = ['neutral', 'marine', 'clay', 'dusk'];
export let language = 'en';
export let t = strings.en;

export function stored(key) {
  try { return localStorage.getItem('gate-school:' + key); }
  catch { return null; }
}

export function store(key, value) {
  try { localStorage.setItem('gate-school:' + key, value); }
  catch { /* Private browsing and disabled storage are supported. */ }
}

export function format(key, values) {
  return t[key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function applyText(root = document) {
  root.querySelectorAll('[data-copy]').forEach(node => { node.textContent = t[node.dataset.copy]; });
  root.querySelectorAll('[data-label]').forEach(node => { node.setAttribute('aria-label', t[node.dataset.label]); });
}

export function inputNames({ nIn, inputLabels }) {
  if (inputLabels) return inputLabels;
  return nIn === 4 ? ['a0', 'a1', 'b0', 'b1'] : ['A', 'B', 'C'].slice(0, nIn);
}

export function outputNames({ nOut, outputLabels }) {
  if (outputLabels) return outputLabels;
  if (nOut === 3) return ['sum0', 'sum1', 'carry'];
  return nOut === 1 ? [t.y] : [t.sum, t.carry];
}

export function explorer(processor) {
  return 'https://web3.okx.com/explorer/x-layer/address/' + processor;
}

export async function getCourse() {
  const response = await fetch(new URL('../lessons/lessons.json', import.meta.url));
  if (!response.ok) throw new Error('Course data unavailable');
  return response.json();
}

export function showPageStatus(host, key, retry) {
  host.replaceChildren(element('span', '', t[key]));
  host.hidden = false;
  if (retry) {
    const button = element('button', 'button secondary', t.retry);
    button.type = 'button';
    button.addEventListener('click', retry);
    host.append(button);
  }
}

export async function copyText(field) {
  try {
    await navigator.clipboard.writeText(field.value);
    return true;
  } catch {
    field.hidden = false;
    field.focus();
    field.select();
    return false;
  }
}

export function initShell(page, onLanguage) {
  const shell = document.querySelector('#shell');
  shell.innerHTML = `
    <a class="skip-link" href="#main" data-copy="skip"></a>
    <div class="notice"><span class="notice-dot" aria-hidden="true"></span>
      <span data-copy="${page}Banner"></span> <span class="notice-read" data-copy="readOnly"></span>
    </div>
    <header class="masthead">
      <div class="frame masthead-inner">
        <a class="brand" href="./" data-label="brand">
          <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
            <path d="M7 15h7m-7 10h7m15-5h5M14 11h6a9 9 0 0 1 0 18h-6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="29" cy="20" r="2.2" fill="currentColor"/>
          </svg>
          <span data-copy="brand"></span>
        </a>
        <nav class="site-nav">
          <a href="./" data-page="course" data-copy="course"></a>
          <a href="./build.html" data-page="build" data-copy="build"></a>
          <a href="./daily.html" data-page="daily" data-copy="daily"></a>
          <a href="./teacher.html" data-page="teacher" data-copy="teacher"></a>
        </nav>
        <div class="site-controls">
          <label class="theme-control">
            <span class="theme-icon" aria-hidden="true"></span>
            <span class="sr-only" data-copy="theme"></span>
            <select id="theme">${themes.map(theme => '<option value="' + theme + '" data-copy="' + theme + '"></option>').join('')}</select>
          </label>
          <div class="languages" role="group" data-label="language">
            <button type="button" data-lang="en" lang="en">EN</button>
            <button type="button" data-lang="zh" lang="zh-Hans">中文</button>
          </div>
        </div>
      </div>
    </header>
    <dialog id="about" aria-labelledby="about-title">
      <div class="dialog-heading">
        <h2 id="about-title" data-copy="about"></h2>
        <form method="dialog"><button class="button secondary" data-copy="close"></button></form>
      </div>
      <dl class="glossary">
        <dt data-copy="xlayer"></dt><dd data-copy="xlayerAbout"></dd>
        <dt data-copy="tapeout"></dt><dd data-copy="tapeoutAbout"></dd>
        <dt data-copy="processor"></dt><dd data-copy="processorAbout"></dd>
      </dl>
    </dialog>`;
  document.querySelector('#footer').innerHTML = `
    <div class="frame footer-inner">
      <span><span class="notice-dot" aria-hidden="true"></span> <span data-copy="liveRead"></span></span>
      <a href="https://github.com/TapeOutProtocol/TAPs/blob/main/TAPs/TAP-02.md" data-copy="protocol"></a>
    </div>`;
  shell.querySelector('[data-page="' + page + '"]').setAttribute('aria-current', 'page');
  const theme = shell.querySelector('#theme');
  const previousTheme = stored('theme');
  const params = new URLSearchParams(location.search);
  const requestedTheme = params.get('theme');
  theme.value = themes.includes(requestedTheme) ? requestedTheme : (themes.includes(previousTheme) ? previousTheme : DEFAULT_THEME);
  const applyTheme = () => { document.documentElement.dataset.theme = theme.value; };
  applyTheme();
  theme.addEventListener('change', () => {
    applyTheme();
    store('theme', theme.value);
  });

  const languageButtons = [...shell.querySelectorAll('[data-lang]')];
  function setLanguage(next) {
    language = next;
    t = strings[language];
    document.documentElement.lang = language === 'zh' ? 'zh-Hans' : 'en';
    document.title = (page === 'teacher' ? t.teacher : t[page + 'Title']) + ' · ' + t.brand;
    languageButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.lang === language)));
    applyText();
  }
  const requestedLanguage = params.get('lang');
  setLanguage(requestedLanguage === 'zh' || requestedLanguage === 'en' ? requestedLanguage :
    (stored('language') === 'zh' ? 'zh' : 'en'));
  languageButtons.forEach(button => button.addEventListener('click', () => {
    setLanguage(button.dataset.lang);
    store('language', language);
    onLanguage();
  }));
  const about = shell.querySelector('#about');
  document.querySelectorAll('[data-help]').forEach(button => button.addEventListener('click', () => about.showModal()));
}
