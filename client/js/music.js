// Music dock: the built-in adaptive soundtrack (score.js), a Spotify embed (paste a playlist / album /
// track link) or the player's own audio files. Pure UI, no game state. The dock lives outside every screen so music keeps playing
// across the hangar, battles and menus; while flying (pointer locked) it slides out of the way
// but the player stays alive.
const KEY = 'aetherwing-music';
let cfg = { url: '', open: false, vol: .6, score: true };
try { cfg = { ...cfg, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify({ url: cfg.url, vol: cfg.vol, score: cfg.score })); } catch { } };

// The claude.ai artifact viewer refuses iframes of other sites, so the embed can't play there.
const SANDBOX = /claudeusercontent|claude\.ai|claude\.site/.test(location.hostname) || (window.top !== window && /claude\.ai/.test(document.referrer));

// open.spotify.com/(intl-xx/)?(playlist|album|track|artist|episode|show)/ID or spotify:type:id
export function spotifyEmbed(s) {
  s = (s || '').trim();
  let m = s.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(playlist|album|track|artist|episode|show)\/([A-Za-z0-9]{10,32})/);
  if (!m) m = s.match(/^spotify:(playlist|album|track|artist|episode|show):([A-Za-z0-9]{10,32})$/);
  return m ? { type: m[1], id: m[2], embed: `https://open.spotify.com/embed/${m[1]}/${m[2]}?utm_source=generator&theme=0`, open: `https://open.spotify.com/${m[1]}/${m[2]}` } : null;
}

const css = `
#mDock{position:fixed;left:12px;bottom:12px;z-index:60;font:13px/1.4 "Chakra Petch",system-ui,sans-serif;color:#e8f3ff;transition:transform .25s,opacity .25s}
#mDock.away{transform:translateY(calc(100% + 24px));opacity:0;pointer-events:none}
#mBtn{min-width:44px;height:44px;padding:0 12px;border:1px solid rgba(120,200,255,.3);background:rgba(10,20,34,.8);color:#4fd2ff;font:600 14px "Chakra Petch";cursor:pointer;display:flex;align-items:center;gap:8px}
#mBtn:focus-visible,#mPanel button:focus-visible,#mPanel input:focus-visible{outline:2px solid #4fd2ff;outline-offset:2px}
#mBtn .now{color:#cfe3f5;font-weight:500;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mPanel{position:absolute;left:0;bottom:52px;width:min(360px,calc(100vw - 24px));padding:12px;background:rgba(10,20,34,.92);border:1px solid rgba(120,200,255,.25);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
#mPanel.shut{visibility:hidden;pointer-events:none;transform:translateX(-200vw)}
#mPanel h4{margin:0 0 8px;font:800 16px "Saira Condensed",sans-serif;letter-spacing:.02em}
#mPanel .row{display:flex;gap:6px;margin:6px 0}
#mPanel input[type=text]{flex:1;font:16px "Chakra Petch";background:#0c1622;border:1px solid rgba(120,200,255,.22);color:#fff;padding:8px;min-width:0}
#mPanel button{min-height:40px;padding:0 12px;border:1px solid rgba(120,200,255,.3);background:#0f2236;color:#e8f3ff;font:600 13px "Chakra Petch";cursor:pointer}
#mPanel .note{color:#8fa6bf;font-size:12.5px;margin:6px 0}
#mPanel .warn{color:#ffc23d}
#mPanel a{color:#4fd2ff}
#mFrame{width:100%;height:152px;border:0;display:block;margin-top:6px;background:#000}
#mLocal{border-top:1px solid rgba(120,200,255,.18);margin-top:10px;padding-top:8px}
#mTrack{color:#cfe3f5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#mVol{width:100%}
@media (prefers-reduced-motion:reduce){#mDock{transition:none}}
`;

export function initMusic(score) {
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const d = document.createElement('div'); d.id = 'mDock';
  d.innerHTML = `
  <div id="mPanel" class="shut" role="dialog" aria-label="Music">
    <h4>Music</h4>
    <div class="row" style="align-items:center"><button id="mScore" aria-pressed="true">Soundtrack: on</button><span class="note" style="margin:0">Built in. It follows the fight: calm in the hangar, louder as enemies close in, tense when you're locked up.</span></div>
    <div class="note">Or paste a Spotify playlist, album or track link.</div>
    <div class="row"><input type="text" id="mUrl" placeholder="https://open.spotify.com/playlist/…" spellcheck="false" autocomplete="off"><button id="mLoad">Load</button></div>
    <div id="mMsg" class="note"></div>
    <div id="mEmbedWrap"></div>
    <div id="mLocal">
      <div class="note">Or play your own music files (MP3, WAV, OGG).</div>
      <div class="row"><button id="mPick">Choose files</button><button id="mPrev" aria-label="Previous track">⏮</button><button id="mPlay" aria-label="Play or pause">▶</button><button id="mNext" aria-label="Next track">⏭</button></div>
      <div id="mTrack" class="note"></div>
      <label class="note" style="display:block">Volume <input type="range" id="mVol" min="0" max="1" step="0.05"></label>
      <input type="file" id="mFiles" accept="audio/*" multiple hidden>
    </div>
  </div>
  <button id="mBtn" aria-expanded="false" title="Music">♪ <span class="now" id="mNow">Music</span></button>`;
  document.body.appendChild(d);
  const $ = id => d.querySelector('#' + id);
  // typing here must not fly the jet or trigger menu hotkeys
  d.addEventListener('keydown', e => { if (e.key === 'Escape') { setOpen(false); $('mBtn').focus(); } e.stopPropagation(); });
  d.addEventListener('keyup', e => e.stopPropagation());
  d.addEventListener('mousedown', e => e.stopPropagation());
  d.addEventListener('pointerdown', e => e.stopPropagation());

  const setOpen = o => { cfg.open = o; $('mPanel').classList.toggle('shut', !o); $('mBtn').setAttribute('aria-expanded', o); };
  $('mBtn').addEventListener('click', () => setOpen(!cfg.open));

  // ---- built-in soundtrack ----
  const showScore = () => { $('mScore').textContent = `Soundtrack: ${cfg.score ? 'on' : 'off'}`; $('mScore').setAttribute('aria-pressed', cfg.score); };
  const setScore = on => { cfg.score = on; persist(); score?.setOn(on); showScore(); };
  $('mScore').addEventListener('click', () => setScore(!cfg.score));
  score?.setOn(cfg.score); score?.setVolume(cfg.vol * .7); showScore();

  // ---- Spotify embed ----
  const msg = (t, warn) => { $('mMsg').textContent = t; $('mMsg').classList.toggle('warn', !!warn); };
  function loadSpotify(url, quiet) {
    const s = spotifyEmbed(url);
    const wrap = $('mEmbedWrap');
    if (!s) { if (!quiet) msg(url ? 'That does not look like a Spotify link. Use Share, then Copy link, in Spotify.' : '', !!url); return; }
    cfg.url = url; persist();
    wrap.textContent = '';
    if (SANDBOX) {
      msg('The Spotify player cannot run inside the Claude page. Open the game from GitHub Pages or locally to use it here, or play it in Spotify alongside the game:', true);
      const a = document.createElement('a'); a.href = s.open; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open in Spotify'; wrap.appendChild(a);
      return;
    }
    const f = document.createElement('iframe'); f.id = 'mFrame'; f.src = s.embed; f.loading = 'lazy';
    f.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture'; f.title = 'Spotify player';
    wrap.appendChild(f);
    if (!quiet && cfg.score) setScore(false); // one soundtrack at a time; switch it back on above
    msg('Press play in the player. Sign in to Spotify in this browser for full tracks, otherwise Spotify plays 30-second previews.');
    $('mNow').textContent = 'Spotify';
  }
  $('mUrl').value = cfg.url;
  $('mLoad').addEventListener('click', () => loadSpotify($('mUrl').value));
  $('mUrl').addEventListener('keydown', e => { if (e.key === 'Enter') loadSpotify($('mUrl').value); });
  if (cfg.url) loadSpotify(cfg.url, true);

  // ---- local files ----
  const au = new Audio(); au.volume = cfg.vol; let list = [], at = 0;
  $('mVol').value = cfg.vol;
  $('mVol').addEventListener('input', () => { cfg.vol = au.volume = +$('mVol').value; score?.setVolume(cfg.vol * .7); persist(); });
  const show = () => { const t = list[at]; $('mTrack').textContent = t ? `${at + 1}/${list.length} · ${t.name}` : ''; $('mPlay').textContent = au.paused ? '▶' : '⏸'; if (t) $('mNow').textContent = t.name; };
  const play = i => { if (!list.length) return; at = (i + list.length) % list.length; au.src = list[at].url; au.play().catch(() => { }); show(); };
  $('mPick').addEventListener('click', () => $('mFiles').click());
  $('mFiles').addEventListener('change', () => {
    list.forEach(t => URL.revokeObjectURL(t.url));
    list = [...$('mFiles').files].filter(f => /^audio\//.test(f.type) || /\.(mp3|wav|ogg|m4a|flac)$/i.test(f.name)).map(f => ({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) }));
    if (list.length) play(0); else show();
  });
  $('mPlay').addEventListener('click', () => { if (!list.length) return $('mFiles').click(); au.paused ? au.play().catch(() => { }) : au.pause(); });
  $('mNext').addEventListener('click', () => play(at + 1));
  $('mPrev').addEventListener('click', () => play(au.currentTime > 3 ? at : at - 1));
  au.addEventListener('ended', () => play(at + 1));
  au.addEventListener('play', () => { score?.setYield(true); show(); }); au.addEventListener('pause', () => { score?.setYield(false); show(); });

  // out of the way while flying; the player and audio keep running
  const away = () => { const fly = !!document.pointerLockElement; d.classList.toggle('away', fly); if (fly) setOpen(false); };
  document.addEventListener('pointerlockchange', away);
  return { setAway: a => { d.classList.toggle('away', a); if (a) setOpen(false); } };
}
