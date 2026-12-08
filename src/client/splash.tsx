import { requestExpandedMode } from '@devvit/web/client';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Daily Circuit splash root was not found');

const splash = document.createElement('main');
splash.style.cssText =
  'height:100dvh;overflow:hidden;display:grid;place-items:center;padding:16px;background-color:#e4d9f2;background-image:radial-gradient(#b7a9c9 0.9px,transparent 1px);background-size:9px 9px;font-family:system-ui,-apple-system,sans-serif;color:#302839;box-sizing:border-box;';

const card = document.createElement('div');
card.style.cssText =
  'width:min(360px,100%);background:#fff9e9;border:2.5px solid #302839;border-radius:10px;box-shadow:4px 5px 0 #302839;padding:20px 18px;display:grid;gap:12px;justify-items:center;text-align:center;cursor:pointer;';

const bot = document.createElement('img');
bot.src = '/bench-bot.png';
bot.alt = 'Spark the workbench robot';
bot.style.cssText =
  'width:84px;height:84px;object-fit:cover;object-position:center 45%;border:2.5px solid #302839;border-radius:8px;background:#d9c8ef;box-shadow:2px 3px 0 #302839;';

const title = document.createElement('h1');
title.style.cssText = 'margin:0;font-size:28px;font-weight:900;letter-spacing:-0.5px;line-height:1;';
title.textContent = 'DAILY CIRCUIT';

const subtitle = document.createElement('p');
subtitle.style.cssText = 'margin:0;font-size:13px;font-weight:600;line-height:1.35;color:#4a3f57;';
subtitle.textContent = "Wire the grid, dodge hazards, and chase S-rank with Spark.";

const playBtn = document.createElement('button');
playBtn.type = 'button';
playBtn.style.cssText =
  'width:100%;min-height:46px;background:#ffda57;color:#302839;border:2.5px solid #302839;border-radius:7px;box-shadow:3px 4px 0 #302839;font:800 14px ui-monospace,monospace;letter-spacing:0.5px;cursor:pointer;';
playBtn.textContent = '⚡ PLAY DAILY CIRCUIT';

const launch = (event: MouseEvent) => {
  requestExpandedMode(event, 'game');
};

playBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  launch(event);
});
card.addEventListener('click', launch);

card.append(bot, title, subtitle, playBtn);
splash.append(card);
rootElement.replaceChildren(splash);
