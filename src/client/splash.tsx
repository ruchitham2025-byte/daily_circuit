const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Daily Circuit splash root was not found');

const splash = document.createElement('main');
splash.style.cssText =
  'min-height:100dvh;display:grid;place-content:center;gap:12px;padding:24px;text-align:center;color:#302839;background:#e4d9f2;font-family:system-ui,sans-serif';
const icon = document.createElement('span');
icon.setAttribute('aria-hidden', 'true');
icon.style.fontSize = '40px';
icon.textContent = '⚡';
const title = document.createElement('h1');
title.style.cssText = 'margin:0;font-size:24px;font-weight:900';
title.textContent = 'DAILY CIRCUIT';
const prompt = document.createElement('p');
prompt.style.cssText = 'margin:0;font-size:14px';
prompt.textContent = "Open the post to route today's current.";
splash.append(icon, title, prompt);
rootElement.replaceChildren(splash);
