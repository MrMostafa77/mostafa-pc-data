
(function(){
  'use strict';

  /* ================= BASE DATA + STORAGE ================= */
  const BASE_GAMES = window.GameVaultData.games;
  const BASE_SIZE0 = new Map(BASE_GAMES.map(g=>[Number(g.id),Number(g.sizeGB)||0]));   // الأحجام الأصلية قبل أي مسح
  const SIZE_SRC_KEY = 'gameVault_sizeSources_v1';                                      // {gameId:{drive,path,bytes}} الفولدر اللي الحجم اتاخد منه
  const USERGAMES_KEY = 'gameVault_userGames_v1';
  const OVERRIDES_KEY = 'gameVault_fieldOverrides_v1'; // per-id: {screenType, gpu, resolution}
  // ملحوظة: صور الأغلفة بقت متخزنة في IndexedDB (js/cover-store.js) بدل localStorage
  // القديم المحدود المساحة — شوف persistCoverOverride/removeCoverOverride تحت.
  const ONLINE_COVER_CACHE_KEY = 'gameVault_onlineCoverCache_v1'; // كاش لصور الأغلفة المجلوبة أونلاين للألعاب التي لا تملك صورة محلية
  const DATE_RECORDS_KEY = 'gameVault_dateRecords_v4';
  const SIZE_OVERRIDES_KEY = 'gameVault_sizeOverrides_v1';
  const SIZE_DELETED_KEY = 'gameVault_sizeDeleted_v1';
  const SIZE_SCAN_STATUS_KEY = 'gameVault_sizeScanStatus_v1'; // {gameId:'found'|'missing'} نتيجة آخر فحص هاردات
  const CAP_KEY = 'gameVault_driveCapacities_v1';
  const HIDDEN_DRIVES_KEY = 'gameVault_hiddenDrives_v1'; // هاردات اتشالت من تبويب Drives (الألعاب نفسها ما بتتمسحش)
  const OTHER_KEY = 'gameVault_driveOtherSpace_v1'; // {drive: GB} مساحات أخرى مستخدمة على الهارد (خارج الألعاب) وبتتضاف على المستخدمة
  const FAVORITES_KEY = 'gameVault_favorites_v1';
  const TAGS_KEY = 'gameVault_gameTags_v1';
  const GOTY_KEY = 'gameVault_goty_v1';
  // Multi-criteria game scores: { "<gameId>": { Gameplay: 4.5, Story: 4, ... } } (each 0-5, step 0.5).
  // The average of the rated criteria x2 becomes the game's "Game Rating (1-10)" automatically.
  const SCORES_KEY = 'gameVault_scores_v1';
  const SCORE_CRITERIA = ['Gameplay','Soundtracks','Graphic','Missions','Story','Performance','Characters','Inspire'];
  const UPCOMING_GAMES_KEY = 'gameVault_upcomingGames_v1'; // manual Home list (unlimited, same behaviour as Playing Now)

  function loadJSON(key, fallback){
    try{ const v = JSON.parse(localStorage.getItem(key) || 'null'); return v===null ? fallback : v; }
    catch(e){ return fallback; }
  }
  function saveJSON(key, val){ try{ localStorage.setItem(key, JSON.stringify(val)); }catch(e){} }

  // حفظ/حذف صورة غلاف: بيتخزن في IndexedDB محليًا (مساحة كبيرة)، وبيترفع
  // لـ Firebase Storage لو المزامنة السحابية شغالة. أي فشل بيظهر تنبيه واضح
  // للمستخدم بدل ما يختفي بصمت زي ما كان بيحصل مع localStorage القديم.
  function persistCoverOverride(id, dataUrl){
    coverOverrides[id] = dataUrl;
    const updatedAt = Date.now();
    if(window.CoverStore){
      window.CoverStore.set(id, dataUrl, updatedAt).then(()=>{

      }).catch(err=>{
        console.error('Cover save failed', err);
        window.CoverStore.showToast('فشل حفظ الصورة على جهازك: ' + (err && err.message ? err.message : 'خطأ غير معروف'), true);

      });
    }
    if(window.GameVaultCloudSync && window.GameVaultCloudSync.isReady()){
      window.GameVaultCloudSync.uploadCover(id, dataUrl, updatedAt);
    }
  }
  function removeCoverOverride(id){
    delete coverOverrides[id];
    if(window.CoverStore){
      window.CoverStore.remove(id).then(()=>{

      }).catch(err=>{
        console.error('Cover remove failed', err);

      });
    }
    if(window.GameVaultCloudSync && window.GameVaultCloudSync.isReady()){
      window.GameVaultCloudSync.removeCover(id);
    }
  }

  let userGames = loadJSON(USERGAMES_KEY, []);
  // إصلاح تلقائي لمرة واحدة: أي لعبة مضافة قديمًا وقع رقمها بالغلط على رقم لعبة محذوفة
  (function repairCollidedUserGameIds(){
    try{
      const deletedIds = new Set(loadJSON('mostafa_pc_deleted_games_v1', []).map(Number));
      if(!deletedIds.size) return;
      let nextId = BASE_GAMES.map(g=>g.id||0).concat(userGames.map(g=>g.id||0)).concat([...deletedIds]).reduce((m,id)=>Math.max(m,id),0);
      let changed = false;
      userGames.forEach(g=>{
        if(deletedIds.has(Number(g.id))){
          nextId += 1;
          g.id = nextId;
          changed = true;
        }
      });
      if(changed) saveJSON(USERGAMES_KEY, userGames);
    }catch(e){}
  })();
  let overrides = loadJSON(OVERRIDES_KEY, {});
  let coverOverrides = Object.assign({}, window.GameVaultCoverOverrides || {});
  let onlineCoverCache = loadJSON(ONLINE_COVER_CACHE_KEY, {}); // id(string) -> url مكتشف | false غير موجود
  let dateRecords = loadJSON(DATE_RECORDS_KEY, null);
  let sizeOverrides = loadJSON(SIZE_OVERRIDES_KEY, {});
  let sizeDeleted = new Set(loadJSON(SIZE_DELETED_KEY, []).map(Number));
  let capacities = loadJSON(CAP_KEY, {});
  let hiddenDrives = new Set(loadJSON(HIDDEN_DRIVES_KEY, []).map(String));
  let otherSpace = loadJSON(OTHER_KEY, {});
  let drivesEditing = false, drivesDraft = {};
  let favorites = new Set(loadJSON(FAVORITES_KEY, []).map(Number));
  const favStarSvg=(on)=>`<svg class="fav-star-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" style="vertical-align:-3px"><path d="M12 2.5l2.95 6.1 6.7.9-4.9 4.65 1.2 6.65L12 17.6 6.05 20.8l1.2-6.65-4.9-4.65 6.7-.9z" fill="${on?'#facc15':'none'}" stroke="${on?'#facc15':'currentColor'}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
  let gameTags = loadJSON(TAGS_KEY, {});

  let GAMES = [];
  function rebuildGamesArray(){
    const deleted=new Set(loadJSON('mostafa_pc_deleted_games_v1',[]).map(Number));
    GAMES = BASE_GAMES.filter(g=>!deleted.has(Number(g.id))).concat(userGames.filter(g=>!deleted.has(Number(g.id))));
    GAMES.forEach(g=>{
      if(coverOverrides[g.id]) g.cover = coverOverrides[g.id];
      const ov = overrides[g.id];
      if(ov){ Object.assign(g, ov); }
      // legacy "Epic" (was shown as Legendary before the 1-10 scale) is cleared until the game is re-rated
      if(g.verdict==='Epic') g.verdict=null;
      // the name always follows the current score scale (Nostalgic stays a manual choice)
      if(g.verdict!=='NOSTALGIC' && g.rating!=null && g.rating!=='' && Number.isFinite(Number(g.rating))) g.verdict=verdictFromRating(g.rating);
    });
  }
  rebuildGamesArray();

  /* ================= HELPERS ================= */
  const fmt = (n, d=0) => (n===null||n===undefined||isNaN(n)) ? '—' : Number(n).toLocaleString('en-US',{minimumFractionDigits:d, maximumFractionDigits:d});
  const norm = (s) => (s||'').toString().trim().toUpperCase();
  const esc = (s) => (s===null||s===undefined) ? '' : String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function localTodayISO(){
    const now=new Date();
    const y=now.getFullYear();
    const m=String(now.getMonth()+1).padStart(2,'0');
    const d=String(now.getDate()).padStart(2,'0');
    return `${y}-${m}-${d}`;
  }
  function computeDays(start, end){
    if(!start || !end) return null;
    const a = new Date(`${start}T00:00:00`), b = new Date(`${end}T00:00:00`);
    if(isNaN(a.getTime()) || isNaN(b.getTime())) return null;
    // Duration is the calendar-date difference: 15 Aug -> 19 Aug = 4 days.
    return Math.max(0, Math.round((b.getTime()-a.getTime())/86400000));
  }
  function recordDays(r){
    if(!r || !r.start) return null;
    const rawEnd=String(r.end||'').trim();
    if(rawEnd.toLowerCase()==='postponed') return null;
    const effectiveEnd=(!rawEnd || rawEnd.toLowerCase()==='now') ? localTodayISO() : rawEnd;
    return computeDays(r.start,effectiveEnd);
  }
  function computeAge(releaseDate){
    if(!releaseDate) return null;
    const rel = new Date(releaseDate+'T00:00:00');
    if(isNaN(rel)) return null;
    const now = new Date();
    let years = now.getFullYear() - rel.getFullYear();
    let months = now.getMonth() - rel.getMonth();
    let days = now.getDate() - rel.getDate();
    if(days < 0){ months -= 1; const pm = new Date(now.getFullYear(), now.getMonth(), 0); days += pm.getDate(); }
    if(months < 0){ years -= 1; months += 12; }
    return `${years}Y ${months}M ${days}D`;
  }

  const STATE_LABEL = {'Done':'مكتملة','Brand-New':'لم تُلعب بعد','Not-Completed':'غير مكتملة','Not-Rankable':'غير قابلة للتقييم','Installed':'مثبّتة','Playing Now':'قيد اللعب حاليًا'};
  // Final Rating: stored value -> display name (stored values stay as-is so existing data/sync is untouched)
  // New scale (Total out of 10, rounded DOWN): 1-4 Bad | 5 Not Bad | 6 Good | 7 Very Good | 8 Great | 9 Epic | 10 Legendary.
  // 'NOSTALGIC' stays a manual choice. The stored value for 9 is 'Epic-9' on purpose: the OLD stored value 'Epic'
  // used to be displayed as "Legendary" and is now treated as "no rating" (see rebuildGamesArray) until the game is re-rated.
  const VERDICT_LABEL = {'Legendary':'Legendary','Epic-9':'Epic','NOSTALGIC':'Nostalgic','Great':'Great','Very-Good':'Very Good','Good':'Good','Not-Bad':'Not Bad','Bad':'Bad'};
  const VERDICT_ORDER = ['Legendary','Epic-9','NOSTALGIC','Great','Very-Good','Good','Not-Bad','Bad'];
  function verdictFromRating(n){
    n=Number(n); if(!Number.isFinite(n)) return null;
    n=Math.round(n*10)/10;
    if(n>=9.8) return 'Legendary';
    if(n>=9) return 'Epic-9';
    if(n>=8.5) return 'Great';
    if(n>=7.5) return 'Very-Good';
    if(n>=6.5) return 'Good';
    if(n>=5.1) return 'Not-Bad';
    return 'Bad';
  }
  const PERSP_LABEL = {'FIRST PERSON':'منظور أول','THIRD PERSON':'منظور ثالث','FIRST&THIRD':'أول وثالث','2D PLATFORMER':'منصات ثنائية الأبعاد','2.5D PLATEFORMER':'منصات 2.5D','3D TOP-DOWN':'علوي ثلاثي الأبعاد'};
  const ARABIC_LABEL = {'Ar':'مدعوم من الشركة','No':'مدعوم كامل معربين','S':'مدعوم جزئي معربين'};
  const SERIES_LABEL = {'SOLO':'بدون سلسلة (مستقلة)'};

  /* ================= GENRE / SERIES NORMALIZATION ================= */
  let genreDisplay = {}, seriesDisplay = {};
  function rebuildNormalizedMaps(){
    genreDisplay = {}; seriesDisplay = {};
    GAMES.forEach(g=>{
      if(g.genre){
        const key = norm(g.genre);
        if(!genreDisplay[key]) genreDisplay[key] = {label:g.genre.trim(), count:0};
        genreDisplay[key].count++;
      }
      if(g.series){
        const key = norm(g.series);
        if(!seriesDisplay[key]) seriesDisplay[key] = {label:g.series.trim(), count:0};
        seriesDisplay[key].count++;
      }
    });
    GAMES.forEach(g=>{
      g._genreKey = g.genre ? norm(g.genre) : null;
      g._seriesKey = g.series ? norm(g.series) : null;
    });
  }
  rebuildNormalizedMaps();

  /* ================= COVER ART (generated placeholder, no scraped images) ================= */
  const COVER_PALETTES = [
    ['#5C8C77','#7BAF97'], ['#C9963F','#E3B15C'], ['#B5502F','#D9764F'],
    ['#4C6B8A','#7C9CBF'], ['#7A5C8C','#A785BF'], ['#8C7A5C','#BFA785'],
    ['#5C7A8C','#85AABF'], ['#8C5C6B','#BF859A']
  ];
  function hashStr(s){
    s = s || '';
    let h = 0;
    for(let i=0;i<s.length;i++){ h = (h*31 + s.charCodeAt(i)) >>> 0; }
    return h;
  }
  function initials(name){
    const words = (name||'?').trim().split(/\s+/).filter(Boolean);
    if(!words.length) return '?';
    if(words.length===1) return words[0].slice(0,2).toUpperCase();
    return (words[0][0]+words[1][0]).toUpperCase();
  }
  const coverCache = {};
  function coverSvgDataUri(g){
    if(g.cover) return g.cover;
    if(coverCache[g.id]) return coverCache[g.id];
    const seed = g._genreKey || g._seriesKey || g.name || String(g.id);
    const pal = COVER_PALETTES[hashStr(seed) % COVER_PALETTES.length];
    const label = esc(initials(g.name));
    const yearLabel = g.year ? esc(g.year) : '';
    const seriesLabel = (g.series && g.series !== 'SOLO') ? esc(g.series.slice(0,18)) : '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 260">
      <defs>
        <linearGradient id="g${g.id}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${pal[0]}"/>
          <stop offset="1" stop-color="${pal[1]}"/>
        </linearGradient>
      </defs>
      <rect width="200" height="260" fill="${pal[0]}"/>
      <rect width="200" height="260" fill="url(#g${g.id})"/>
      <rect x="0" y="0" width="200" height="260" fill="none" stroke="#1B1F16" stroke-opacity="0.35" stroke-width="6"/>
      <line x1="0" y1="0" x2="200" y2="260" stroke="#1B1F16" stroke-opacity="0.08" stroke-width="14"/>
      <line x1="200" y1="0" x2="0" y2="260" stroke="#1B1F16" stroke-opacity="0.08" stroke-width="14"/>
      <rect x="10" y="10" width="180" height="240" fill="none" stroke="#E8E0C7" stroke-opacity="0.55" stroke-width="1.5"/>
      <text x="100" y="140" font-family="Tahoma, Arial, sans-serif" font-size="64" font-weight="700" fill="#E8E0C7" fill-opacity="0.92" text-anchor="middle" dominant-baseline="middle">${label}</text>
      ${yearLabel ? `<text x="14" y="28" font-family="Consolas, monospace" font-size="14" fill="#E8E0C7" fill-opacity="0.85">${yearLabel}</text>` : ''}
      ${seriesLabel ? `<text x="100" y="236" font-family="Tahoma, Arial, sans-serif" font-size="12" fill="#1B1F16" fill-opacity="0.75" text-anchor="middle">${seriesLabel}</text>` : ''}
    </svg>`;
    const uri = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    coverCache[g.id] = uri;
    return uri;
  }

  /* ================= أغلفة أونلاين تلقائية (فقط للألعاب بلا صورة محلية) ================= */
  // مهم: هذه الدالة لا تلمس إطلاقًا أي لعبة لديها g.cover موجود أصلاً (صورة محلية/مرفوعة).
  // تُستخدم فقط لعرض غلاف من الإنترنت مؤقتًا في الواجهة للألعاب الناقصة، مع كاش في localStorage.
  function updateCoverImgEls(id, src){
    document.querySelectorAll('img[data-cover-id="'+id+'"]').forEach(img=>{ img.src = src; });
  }
  function fetchOnlineCover(g){
    if(g.cover) return; // لا تحديث أبدًا للألعاب التي لديها صورة بالفعل
    const key = String(g.id);
    const cached = onlineCoverCache[key];
    if(cached === false) return;      // بحثنا سابقًا ولم نجد صورة
    if(cached){ updateCoverImgEls(g.id, cached); return; } // موجودة بالكاش
    if(cached === null) return;       // طلب قيد التنفيذ حاليًا
    onlineCoverCache[key] = null;
    const titles = [g.name + ' (video game)', g.name];
    const attempt = (i) => {
      if(i >= titles.length){ onlineCoverCache[key] = false; saveJSON(ONLINE_COVER_CACHE_KEY, onlineCoverCache); return; }
      fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(titles[i]))
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          const src = data && data.thumbnail && data.thumbnail.source;
          if(src){
            onlineCoverCache[key] = src;
            saveJSON(ONLINE_COVER_CACHE_KEY, onlineCoverCache);
            updateCoverImgEls(g.id, src);
          } else { attempt(i+1); }
        })
        .catch(() => attempt(i+1));
    };
    attempt(0);
  }
  function scheduleOnlineCovers(games){
    let delay = 0;
    (games||[]).forEach(g=>{
      if(!g || g.cover) return;
      setTimeout(()=>fetchOnlineCover(g), delay);
      delay += 200; // تفريق الطلبات لتجنّب إغراق الشبكة
    });
  }

  function compressCover(dataUrl, cb){const img=new Image();img.onload=()=>{const maxW=500,maxH=700,scale=Math.min(1,maxW/img.naturalWidth,maxH/img.naturalHeight),c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);cb(c.toDataURL('image/jpeg',0.78));};img.onerror=()=>cb(null);img.src=dataUrl;}

  /* ================= HOME CURRENTLY PLAYING ================= */
  function renderHeroStats(){
    // Keep the legacy header strip hidden; Playing Now is rendered in the Home dashboard cards.
    ensureDateRecords();
    const activeMap = new Map();
    (Array.isArray(dateRecords) ? dateRecords : []).forEach(r=>{
      if(!r || !r.start || r.end) return;
      const g = GAMES.find(x =>
        (r.gameId != null && Number(x.id)===Number(r.gameId)) ||
        normDateSearch(x.name)===normDateSearch(r.name)
      );
      if(!g) return;
      const key=String(g.id);
      const prev=activeMap.get(key);
      if(!prev || String(r.start).localeCompare(String(prev.r.start||''))>0){
        activeMap.set(key,{g,r});
      }
    });

    const activeGames=[...activeMap.values()].sort((a,b)=>
      String(b.r.start||'').localeCompare(String(a.r.start||''))
    );

    const parsePlayDate = value => {
      const raw=String(value||'').trim();
      if(!raw) return null;
      if(/^\d{4}-\d{2}-\d{2}$/.test(raw)) return new Date(raw+'T00:00:00');
      const m=raw.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/);
      if(m) return new Date(Number(m[3]),Number(m[2])-1,Number(m[1]));
      const d=new Date(raw+'T00:00:00');
      return isNaN(d.getTime()) ? null : d;
    };
    const today=new Date(); today.setHours(0,0,0,0);
    const elapsedDays=start=>{
      const d=parsePlayDate(start);
      if(!d || isNaN(d.getTime())) return '—';
      return Math.max(0,Math.floor((today.getTime()-d.getTime())/86400000)+1);
    };

    const playingMarkup=activeGames.map(({g,r})=>{
      const days=elapsedDays(r.start);
      return `<div class="home-playing-card" title="${esc(g.name)}">
        <img class="home-playing-cover" data-cover-id="${g.id}" loading="lazy" decoding="async" src="${esc(gameImage(g))}" alt="">
        <div class="home-playing-info">
          <div class="home-playing-title">${gameNameLink(g.name)}</div>
          <div class="home-playing-label">🎮 Playing Now</div>
          <div class="home-playing-date">Started: ${esc(r.start)}</div>
        </div>
        <div class="home-playing-days" aria-label="${days} days playing"><strong>${days}</strong><span>DAYS</span></div>
      </div>`;
    }).join('');

    // Show the same Currently Playing strip on Home, Library and Reports.
    ['home-playing-now','library-playing-now','reports-playing-now'].forEach(id=>{
      const playingWrap=document.getElementById(id);
      if(!playingWrap) return;
      playingWrap.innerHTML=playingMarkup;
      playingWrap.classList.toggle('has-games',activeGames.length>0);
      playingWrap.setAttribute('aria-hidden',activeGames.length?'false':'true');
    });
    if(activeGames.length) scheduleOnlineCovers(activeGames.map(x=>x.g));

    // Keep the legacy hero container empty/hidden so no duplicate cards appear above the tabs.
    const heroStats=document.getElementById('hero-stats');
    if(heroStats){ heroStats.innerHTML=''; heroStats.style.display='none'; }

    const fc = document.getElementById('footer-count');
    if(fc) fc.textContent = fmt(GAMES.length);
  }


  /* ================= HOME UPCOMING GAMES ================= */
  // Upcoming list has no fixed size anymore: a compact array of game ids.
  // Old saved data (5 slots with nulls) is cleaned automatically on read.
  function loadUpcomingIds(){
    const raw=loadJSON(UPCOMING_GAMES_KEY,[]);
    const out=[];
    (Array.isArray(raw)?raw:[]).forEach(v=>{const n=Number(v); if(n && !out.includes(n)) out.push(n);});
    return out;
  }
  function openUpcomingGamePicker(slot){
    const modal=document.getElementById('upcoming-game-modal');
    const search=document.getElementById('upcoming-game-search');
    const results=document.getElementById('upcoming-game-results');
    const preview=document.getElementById('upcoming-game-preview');
    const saveBtn=document.getElementById('upcoming-game-save');
    if(!modal || !search || !results) return;

    const ids=loadUpcomingIds();
    const used=new Set(ids.filter((id,i)=>i!==slot));
    let selectedId=Number(ids[slot])||null;
    const libraryGames=GAMES.slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),undefined,{sensitivity:'base'}));

    const updatePreview=()=>{
      const g=GAMES.find(x=>Number(x.id)===selectedId);
      preview.innerHTML=g
        ? `<img src="${esc(gameImage(g))}" alt=""><div><strong>${esc(g.name)}</strong><span>${esc(g.series||'Standalone')}</span></div>`
        : `<div class="upcoming-picker-placeholder">+</div><div><strong>No game selected</strong><span>Type a game name to search your Library</span></div>`;
      saveBtn.disabled=!g;
      if(g) scheduleOnlineCovers([g]);
    };

    const renderResults=query=>{
      const q=String(query||'').trim().toLocaleLowerCase();
      if(!q){
        results.innerHTML='<div class="upcoming-search-hint">Type a game name to search your Library.</div>';
        return;
      }
      const matches=libraryGames.filter(g=>{
        const id=Number(g.id);
        if(used.has(id) && id!==selectedId) return false;
        return String(g.name||'').toLocaleLowerCase().includes(q);
      }).slice(0,30);
      if(!matches.length){
        results.innerHTML='<div class="upcoming-no-results">No matching games found in Library.</div>';
        return;
      }
      results.innerHTML=matches.map(g=>`<button type="button" class="upcoming-result ${Number(g.id)===selectedId?'selected':''}" data-upcoming-result="${Number(g.id)}">
        <img src="${esc(gameImage(g))}" loading="lazy" decoding="async" alt=""><span>${esc(g.name)}</span><small>${esc(g.series||'Standalone')}</small>
      </button>`).join('');
      results.querySelectorAll('[data-upcoming-result]').forEach(btn=>btn.addEventListener('click',()=>{
        selectedId=Number(btn.dataset.upcomingResult)||null;
        renderResults(search.value);
        updatePreview();
      }));
      scheduleOnlineCovers(matches);
    };

    search.value='';
    selectedId=Number(ids[slot])||null;
    updatePreview();
    renderResults('');
    search.oninput=()=>renderResults(search.value);
    saveBtn.onclick=()=>{
      if(!selectedId) return;
      const fresh=loadUpcomingIds();
      const duplicate=fresh.some((v,i)=>i!==slot && v===selectedId);
      if(duplicate){ alert('This game is already in the upcoming list.'); return; }
      if(slot>=0 && slot<fresh.length) fresh[slot]=selectedId; else fresh.push(selectedId);
      saveJSON(UPCOMING_GAMES_KEY,fresh);
      modal.hidden=true;
      renderDashboard();
    };
    document.getElementById('upcoming-game-cancel')?.addEventListener('click',()=>{modal.hidden=true;},{once:true});
    document.getElementById('upcoming-game-close')?.addEventListener('click',()=>{modal.hidden=true;},{once:true});
    modal.hidden=false;
    modal.onclick=ev=>{if(ev.target===modal) modal.hidden=true;};
    if(!window.__upcomingPickerEsc){
      window.__upcomingPickerEsc=true;
      document.addEventListener('keydown',ev=>{
        if(ev.key==='Escape'){
          const m=document.getElementById('upcoming-game-modal');
          if(m && !m.hidden) m.hidden=true;
        }
      });
    }
    setTimeout(()=>search.focus(),0);
  }

  /* ================= DASHBOARD CHARTS ================= */
  function barChart(container, rows, opts){
    if(!rows.length){ container.innerHTML = `<div style="color:var(--muted); font-size:12.5px;">لا توجد بيانات بعد</div>`; return; }
    const max = Math.max(...rows.map(r=>r.value), 1);
    container.innerHTML = rows.map(r=>`
      <div class="bar-row ${opts && opts.brass ? 'brass':''}">
        <div class="b-label" title="${esc(r.label)}">${esc(r.label)}</div>
        <div class="b-track"><div class="b-fill" style="width:${(r.value/max*100).toFixed(1)}%"></div></div>
        <div class="b-val">${fmt(r.value)}</div>
      </div>`).join('');
  }

  function gameImage(g){
    if(g.image || g.imageUrl || g.cover) return g.image || g.imageUrl || g.cover;
    return coverSvgDataUri(g);
  }
  function renderGameStrip(items){
    if(!items.length) return '<div class="empty-state">لا توجد ألعاب مسجلة.</div>';
    setTimeout(()=>scheduleOnlineCovers(items),0);
    return `<div class="recent-games">${items.map(g=>`<div class="recent-game">
      <img data-cover-id="${g.id}" loading="lazy" decoding="async" src="${gameImage(g)}" alt="">
      <div class="rg-name" title="${esc(g.name)}">${gameNameLink(g.name)}</div>
      <div class="rg-date">${esc(g._playDate||g.endDate||g.startDate||'—')}</div>
    </div>`).join('')}</div>`;
  }
  function renderDashboard(){
    const topGenres = Object.entries(genreDisplay).sort((a,b)=>b[1].count-a[1].count).slice(0,8).map(([k,v])=>({label:v.label,value:v.count}));
    barChart(document.getElementById('chart-genre'),topGenres);
    const stateCounts={}; GAMES.forEach(g=>{if(g.playingState) stateCounts[g.playingState]=(stateCounts[g.playingState]||0)+1;});
    barChart(document.getElementById('chart-state'),Object.entries(stateCounts).sort((a,b)=>b[1]-a[1]).map(([k,v])=>({label:STATE_LABEL[k]||k,value:v})));
    const verdictCounts={}; GAMES.forEach(g=>{if(g.verdict) verdictCounts[g.verdict]=(verdictCounts[g.verdict]||0)+1;});
    const verdictOrder=VERDICT_ORDER;
    barChart(document.getElementById('chart-verdict'),verdictOrder.filter(v=>verdictCounts[v]).map(v=>({label:VERDICT_LABEL[v]||v,value:verdictCounts[v]})),{brass:true});
    // Home dashboard: Playing Now is driven only by Game Dates rows with a Start Date and no End Date.
    // Upcoming Games are a manually selected list (no limit) stored in browser local data.
    const liveDateRecords=ensureDateRecords();
    const activeMap=new Map();
    liveDateRecords.forEach(r=>{
      if(!r || !r.start || r.end) return;
      const g=GAMES.find(x =>
        (r.gameId!=null && Number(x.id)===Number(r.gameId)) ||
        normDateSearch(x.name)===normDateSearch(r.name)
      );
      if(!g) return;
      const key=String(g.id);
      const prev=activeMap.get(key);
      if(!prev || String(r.start).localeCompare(String(prev.r.start||''))>0) activeMap.set(key,{g,r});
    });
    const activeGames=[...activeMap.values()].sort((a,b)=>String(b.r.start||'').localeCompare(String(a.r.start||'')));

    // Upcoming Games: unlimited manual list (ids whose game was deleted are skipped).
    const upcomingGames=loadUpcomingIds().map(id=>GAMES.find(g=>Number(g.id)===id)||null);

    // Home history strips: only games that have been played (completed play
    // records), never games that are currently Playing Now.  Last 5 is based
    // on the latest completed play; Farest 5 is based on the number of days
    // since that latest completed play, descending.
    // Home history must contain ONLY records whose final state is Done.
    // In particular, Postponed / Not-Completed / Playing Now records are never
    // eligible for Last 5 or Farest 5.
    const homeCompletedKey=r=>{
      const raw=String(r?.end||'').trim();
      return raw.toLowerCase()==='now' ? localTodayISO() : raw;
    };
    const homeIsDoneRecord=r=>{
      if(!r || !r.start || !r.end) return false;
      return derivePlayingState(r.start,r.end,r.playingState||r.status||'')==='Done';
    };
    const activeGameIds=new Set(activeGames.map(x=>String(x.g.id)));
    const homeHistoryMap=new Map();
    liveDateRecords.filter(r=>homeIsDoneRecord(r) && homeCompletedKey(r)).forEach(r=>{
      const g=GAMES.find(x =>
        (r.gameId!=null && Number(x.id)===Number(r.gameId)) ||
        normDateSearch(x.name)===normDateSearch(r.name)
      );
      if(!g || activeGameIds.has(String(g.id))) return;
      const key=String(g.id);
      const date=homeCompletedKey(r);
      const prev=homeHistoryMap.get(key);
      if(!prev || date.localeCompare(homeCompletedKey(prev.r))>0) homeHistoryMap.set(key,{g,r});
    });
    const homeHistory=[...homeHistoryMap.values()].map(x=>{
      const d=new Date(`${homeCompletedKey(x.r)}T00:00:00`);
      const days=isNaN(d.getTime()) ? null : Math.max(0,Math.floor((new Date(new Date().setHours(0,0,0,0)).getTime()-d.getTime())/86400000));
      return {...x,daysSince:days};
    });
    const lastFive=homeHistory.slice().sort((a,b)=>homeCompletedKey(b.r).localeCompare(homeCompletedKey(a.r))).slice(0,5);
    const farestFive=homeHistory.slice().sort((a,b)=>{
      const ad=a.daysSince==null?-1:a.daysSince, bd=b.daysSince==null?-1:b.daysSince;
      return bd-ad || homeCompletedKey(a.r).localeCompare(homeCompletedKey(b.r));
    }).slice(0,5);

    const parseHomePlayDate=value=>{
      const raw=String(value||'').trim();
      if(!raw) return null;
      if(/^\d{4}-\d{2}-\d{2}$/.test(raw)) return new Date(raw+'T00:00:00');
      const m=raw.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/);
      if(m) return new Date(Number(m[3]),Number(m[2])-1,Number(m[1]));
      const d=new Date(raw+'T00:00:00');
      return isNaN(d.getTime()) ? null : d;
    };
    const playingDays=start=>{
      const d=parseHomePlayDate(start);
      if(!d || isNaN(d.getTime())) return '—';
      return Math.max(0,Math.floor((today.getTime()-d.getTime())/86400000)+1);
    };
    const installedGames=GAMES
      .filter(g=>String(g.playingState||'').trim().toLowerCase()==='installed')
      .sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
    const playingEntries=new Map(activeGames.map(x=>[String(x.g.id),x]));
    const homePlayingItems=[
      ...activeGames.map(x=>({g:x.g,r:x.r,isPlaying:true,isInstalled:false})),
      ...installedGames.filter(g=>!playingEntries.has(String(g.id))).map(g=>({g,r:null,isPlaying:false,isInstalled:true}))
    ];

    const renderPlayingStrip=items=>{
      if(!items.length) return '<div class="upcoming-empty">No games are currently being played or installed.</div>';
      setTimeout(()=>scheduleOnlineCovers(items.map(x=>x.g)),0);
      return `<div class="recent-games home-planning-games">${items.map(({g,r,isPlaying,isInstalled})=>{
        const days=isPlaying ? playingDays(r.start) : null;
        const latest=getLatestPlayRecord(g.id,g.name);
        const latestDate=latest ? (latest.end || latest.start || '—') : null;
        const status=isPlaying ? `<div class="home-status-circle playing-days-circle" title="${days} days playing"><strong>${days}</strong><span>DAYS</span></div>` : '';
        return `<div class="recent-game ${isPlaying?'playing-now-game':''} ${isInstalled?'installed-game':''}">
          <div class="home-playing-image-wrap"><img data-cover-id="${g.id}" loading="lazy" decoding="async" src="${esc(gameImage(g))}" alt="">${status}</div>
          <div class="rg-name" title="${esc(g.name)}">${gameNameLink(g.name)}</div>
          <div class="rg-date">${isPlaying ? `Last Play: ${esc(latestDate || r.start || '—')}` : 'Installed'}</div>
        </div>`;
      }).join('')}</div>`;
    };

    const renderUpcomingSlots=()=>{
      const addTile=`<button type="button" class="recent-game upcoming-slot upcoming-add-slot" data-upcoming-slot="${upcomingGames.length}" aria-label="Add upcoming game">
            <span class="upcoming-plus">+</span><span class="upcoming-add-label">Add Game</span>
          </button>`;
      return `<div class="recent-games home-planning-games upcoming-games-grid">${upcomingGames.map((g,i)=>{
        if(!g){
          // game was deleted from the Library: keep the slot out of the way
          return '';
        }
        return `<div class="recent-game upcoming-slot" data-upcoming-slot="${i}" title="${esc(g.name)}">
          <button type="button" class="upcoming-change" data-upcoming-slot="${i}" title="Change game" aria-label="Change game">+</button>
          <img data-cover-id="${g.id}" loading="lazy" decoding="async" src="${esc(gameImage(g))}" alt="">
          <div class="rg-name" title="${esc(g.name)}">${gameNameLink(g.name)}</div>
          <div class="rg-date">Upcoming</div>
          <button type="button" class="upcoming-remove" data-upcoming-remove="${i}" title="Remove" aria-label="Remove">×</button>
        </div>`;
      }).join('')}${addTile}</div>`;
    };

    const dash=document.getElementById('dashboard-section');
    let extra=document.getElementById('dashboard-extra');
    if(!extra){ extra=document.createElement('div'); extra.id='dashboard-extra'; dash.appendChild(extra); }
    const seriesRows=Object.entries(seriesDisplay).filter(([k,v])=>k!=='SOLO').map(([k,v])=>{
      const games=GAMES.filter(g=>g.series===k); const done=games.filter(g=>g.playingState==='Done').length;
      return {label:v.label,total:games.length,done,pct:games.length?done/games.length*100:0};
    }).sort((a,b)=>b.total-a.total).slice(0,12);
    const topPlayed=[...seriesRows].sort((a,b)=>b.total-a.total).slice(0,8);
    const nostalgicGames=GAMES.filter(g=>String(g.verdict||'').trim().toLowerCase()==='nostalgic');
    const byVerdict=v=>GAMES.filter(g=>String(g.verdict||'').trim().toLowerCase()===v);
    const legendaryGames=byVerdict('legendary');
    const epicGames=byVerdict('epic-9');
    const today=new Date(); today.setHours(0,0,0,0);
    const renderEpicCard=g=>{
      const rs=getGamePlayRecords(g.id,g.name).filter(r=>r && (r.start||r.end));
      const completedPlays=rs.filter(r=>r.end && r.end !== 'Postponed' && !isNaN(new Date(r.end+'T00:00:00'))).sort((a,b)=>String(b.end).localeCompare(String(a.end)));
      const lastDate=completedPlays.length ? completedPlays[0].end : '—';
      let days='—';
      if(lastDate){const d=new Date(lastDate+'T00:00:00'); if(!isNaN(d))days=Math.max(0,Math.floor((today-d)/86400000));}
      const ageClass=(typeof days==='number'?(days>=730?' days-circle-red':(days>=365?' days-circle-yellow':'')):''); return `<div class="epic-game-card"><img loading="lazy" decoding="async" src="${gameImage(g)}" alt=""><div class="epic-game-name" title="${esc(g.name)}">${gameNameLink(g.name)}</div><div class="epic-game-stats"><span class="days-circle${ageClass}">${days}</span><span class="last-date-box">${esc(lastDate)}<small>${rs.length} مرات لعب</small></span></div></div>`;
    };
    const renderHistoryStrip=(items, emptyText)=>{
      if(!items.length) return `<div class="upcoming-empty">${emptyText}</div>`;
      setTimeout(()=>scheduleOnlineCovers(items.map(x=>x.g)),0);
      return `<div class="recent-games home-planning-games">${items.map(({g,r,daysSince})=>`
        <div class="recent-game" title="${esc(g.name)}">
          <img data-cover-id="${g.id}" loading="lazy" decoding="async" src="${esc(gameImage(g))}" alt="">
          <div class="rg-name" title="${esc(g.name)}">${gameNameLink(g.name)}</div>
          <div class="rg-date">${esc(homeCompletedKey(r)||'—')}${daysSince!=null?` · ${fmt(daysSince)} days ago`:''}</div>
        </div>`).join('')}</div>`;
    };

    extra.innerHTML=`
      <div class="dash-grid home-planning-row" style="margin-top:18px;grid-template-columns:1fr 1fr;">
        <div class="panel home-planning-panel"><h3>Playing Now</h3><div id="home-playing-dashboard">${renderPlayingStrip(homePlayingItems)}</div></div>
        <div class="panel home-planning-panel"><h3>Up-coming Games</h3><div id="home-upcoming-dashboard">${renderUpcomingSlots()}</div></div>
      </div>
      <div class="dash-grid home-planning-row" style="margin-top:18px;grid-template-columns:1fr 1fr;">
        <div class="panel home-planning-panel"><h3>Last 5 Games Played</h3>${renderHistoryStrip(lastFive,'No games have been played yet.')}</div>
        <div class="panel home-planning-panel"><h3>Farest 5 Games</h3>${renderHistoryStrip(farestFive,'No play history is available yet.')}</div>
      </div>
      <div class="dash-grid epic-nostalgic-sections" style="margin-top:18px;grid-template-columns:1fr 1fr;">
        <div class="panel epic-nostalgic-panel"><h3>Nostalgic Games</h3>${nostalgicGames.length?`<div class="epic-game-grid">${nostalgicGames.map(renderEpicCard).join('')}</div>`:'<div class="empty-state">No nostalgic games found.</div>'}</div>
        <div style="display:flex;flex-direction:column;gap:18px;min-width:0">
          <div class="panel epic-nostalgic-panel home-legendary-panel"><h3>Legendary Games</h3>${legendaryGames.length?`<div class="epic-game-grid">${legendaryGames.map(renderEpicCard).join('')}</div>`:'<div class="empty-state">No legendary games found.</div>'}</div>
          <div class="panel epic-nostalgic-panel home-epic-panel"><h3>Epic Games</h3>${epicGames.length?`<div class="epic-game-grid">${epicGames.map(renderEpicCard).join('')}</div>`:'<div class="empty-state">No epic games found.</div>'}</div>
        </div>
      </div>`;

    extra.querySelectorAll('[data-upcoming-slot]').forEach(el=>{
      el.addEventListener('click',e=>{
        if(e.target.closest('[data-upcoming-remove]')) return;
        const slot=Number(el.dataset.upcomingSlot);
        openUpcomingGamePicker(slot);
      });
    });
    extra.querySelectorAll('[data-upcoming-remove]').forEach(btn=>{
      btn.addEventListener('click',e=>{
        e.preventDefault(); e.stopPropagation();
        const slot=Number(btn.dataset.upcomingRemove);
        const ids=loadUpcomingIds();
        if(slot>=0 && slot<ids.length) ids.splice(slot,1);
        saveJSON(UPCOMING_GAMES_KEY,ids);
        renderDashboard();
      });
    });
    const upcomingCovers=upcomingGames.filter(Boolean);
    if(upcomingCovers.length) scheduleOnlineCovers(upcomingCovers);


    const perspCounts={}; GAMES.forEach(g=>{if(g.perspective) perspCounts[g.perspective]=(perspCounts[g.perspective]||0)+1;});
    barChart(document.getElementById('chart-persp'),Object.entries(perspCounts).sort((a,b)=>b[1]-a[1]).map(([k,v])=>({label:PERSP_LABEL[k]||k,value:v})));
    const decades={}; GAMES.forEach(g=>{if(g.year){const d=Math.floor(g.year/10)*10;decades[d]=(decades[d]||0)+1;}});
    const decadeKeys=Object.keys(decades).map(Number).sort((a,b)=>a-b), maxDecade=Math.max(...decadeKeys.map(d=>decades[d]),1);
    document.getElementById('chart-decade').innerHTML=decadeKeys.map(d=>`<div class="decade-bar"><div class="dval">${decades[d]}</div><div class="col" style="height:${(decades[d]/maxDecade*90).toFixed(0)}px"></div><div class="dlabel">${d}s</div></div>`).join('');
    const topSeries=Object.entries(seriesDisplay).filter(([k,v])=>k!=='SOLO').sort((a,b)=>b[1].count-a[1].count).slice(0,8).map(([k,v])=>({label:v.label,value:v.count}));
    barChart(document.getElementById('chart-series'),topSeries,{brass:true});
    const seriesNote=document.getElementById('series-note'); if(seriesNote) seriesNote.textContent=`${fmt(Object.keys(seriesDisplay).filter(k=>k!=='SOLO').length)} سلسلة موثّقة`;
  }

  /* ================= DRIVES ================= */
  // تحديث قوايم الهارد المفتوحة (فورم إضافة لعبة + تعديل اللعبة في Library) فورًا بدون ريفرش
  function refreshDriveSelects(){
    try{
      const names=uniqueValues('hdd');
      document.querySelectorAll('#ag-hdd, select[data-edit-field="hdd"]').forEach(sel=>{
        const cur=sel.value;
        const isAdd=sel.id==='ag-hdd';
        const first=isAdd?'<option value="">— None —</option>':'<option value="">—</option>';
        const list=names.slice(); if(cur && !list.includes(cur)) list.push(cur);
        sel.innerHTML=first+list.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
        sel.value=cur;
      });
    }catch(e){ console.warn('refreshDriveSelects failed',e); }
  }
  function renderDrives(){
    const grid=document.getElementById('drives-grid'); if(!grid)return;
    // لو فيه تعديل شغال وحصل إعادة رسم (مزامنة مثلاً) نحافظ على اللي اتكتب
    if(drivesEditing){
      grid.querySelectorAll('.cap-input').forEach(i=>{drivesDraft[i.dataset.drive]=i.value;});
      grid.querySelectorAll('.other-input').forEach(i=>{drivesDraft['other:'+i.dataset.drive]=i.value;});
    }
    const gbTxt=v=>(Number(v)||0).toFixed(2)+'GB';
    // الحسابات من تبويب Sizes: نفس القيمة اللي بتظهر هناك لكل لعبة (بدون السجلات المحذوفة)
    const stats={};
    GAMES.forEach(g=>{
      const h=g.hdd||'غير محدد';
      const st=stats[h]||(stats[h]={count:0,size:0});
      st.count++;
      if(!sizeDeleted.has(Number(g.id))) st.size+=sizeValueGB(g);
    });
    Object.keys(capacities).forEach(k=>{ if(!stats[k]) stats[k]={count:0,size:0}; });
    const otherOf=n=>Math.max(0,Number(otherSpace[n])||0);
    // الترتيب: صف 1 = A2, AC, The 7th, Mester — صف 2 = PC_KSA, LAPTOP, COMPANY — بعد كده الباقي (Deleted آخر حاجة)
    const normName=s=>String(s).toLowerCase().replace(/[\s_\-]+/g,'');
    const visible=Object.keys(stats).filter(n=>!hiddenDrives.has(n));
    const pickRow=list=>list.map(k=>visible.find(n=>normName(n)===k)).filter(Boolean);
    const row1=pickRow(['a2','ac','the7th','mester']), row2=pickRow(['pcksa','laptop','company']);
    const placed=new Set([...row1,...row2]);
    const restNames=visible.filter(n=>!placed.has(n))
      .sort((a,b)=>(a==='Deleted')-(b==='Deleted') || String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:'base'}));
    const names=[...row1,...row2,...restNames];

    // ملخص كل الهاردات اللي ليها سعة
    let sumCap=0,sumUsed=0;
    names.forEach(n=>{const c=Number(capacities[n]); if(c>0&&n!=='Deleted'){sumCap+=c;sumUsed+=stats[n].size+otherOf(n);}});
    const summary=sumCap>0?`<div class="drv-summary" style="grid-column:1/-1">
        <div><span>إجمالي السعة</span><b>${gbTxt(sumCap)}</b></div>
        <div><span>إجمالي المستخدم</span><b>${gbTxt(sumUsed)}</b></div>
        <div><span>إجمالي الفارغ</span><b>${gbTxt(Math.max(0,sumCap-sumUsed))}</b></div></div>`:'';

    const toolbar=`<div class="drv-toolbar" style="grid-column:1/-1">
        <div class="drv-add">
          <input id="new-drive-name" class="mini-input" placeholder="اسم الهارد (مثال: SSD-01)">
          <input id="new-drive-cap" type="number" min="1" step="1" class="mini-input" placeholder="السعة GB">
          <button type="button" class="plus-btn" id="add-drive-btn">＋ إضافة هارد</button>
        </div>
        <div class="drv-actions">
          ${drivesEditing?'<button type="button" class="drv-btn" id="drives-cancel-all" title="إلغاء التعديلات">✖ إلغاء</button>':''}
          <button type="button" class="drv-btn ${drivesEditing?'is-on':''}" id="drives-edit-all" title="تعديل سعة كل الهاردات" ${drivesEditing?'disabled':''}>✏️ تعديل</button>
          <button type="button" class="drv-btn save" id="drives-save-all" title="حفظ كل التعديلات" ${drivesEditing?'':'disabled'}>💾 حفظ</button>
        </div></div>`;

    const cardsArr=names.map(name=>{
      const st=stats[name], isDel=name==='Deleted';
      const capSaved=Number(capacities[name])>0?Number(capacities[name]):0;
      const capVal=drivesEditing&&drivesDraft[name]!==undefined?drivesDraft[name]:(capSaved||'');
      const used=st.size, other=isDel?0:otherOf(name), usedAll=used+other;
      const otherVal=drivesEditing&&drivesDraft['other:'+name]!==undefined?drivesDraft['other:'+name]:(other||'');
      // الفارغ = المساحة الكلية - (المستخدمة + الأخرى)
      const free=capSaved?Math.max(0,capSaved-usedAll):0;
      const usedPct=capSaved?Math.min(100,usedAll/capSaved*100):0, freePct=capSaved?100-usedPct:0;
      const over=capSaved&&usedAll>capSaved, warn=!over&&usedPct>88;
      const ring=`<div class="drv-ring" title="عدد الألعاب"><b>${fmt(st.count)}</b><small>🎮</small></div>`;
      const totalCell=isDel?'':`<div class="drv-stat total"><span>المساحة الكلية</span>${drivesEditing
        ?`<div class="drv-cap-edit"><input type="number" min="1" step="1" inputmode="decimal" data-drive="${esc(name)}" class="cap-input is-editing" value="${esc(capVal)}" placeholder="0"><em>GB</em></div>`
        :`<b>${capSaved?gbTxt(capSaved):'—'}</b>`}</div>`;
      const bar=(capSaved&&!isDel)?`<div class="drv-bar" title="المستخدم ${usedPct.toFixed(1)}%">
          <div class="drv-bar-used ${over?'over':warn?'warn':''}" style="width:${usedPct.toFixed(2)}%"></div>
          <div class="drv-bar-free" style="width:${freePct.toFixed(2)}%"></div></div>
        <div class="drv-legend"><span><i class="u ${over?'over':warn?'warn':''}"></i>مستخدمة <bdi dir="ltr">${usedPct.toFixed(1)}%</bdi></span><span><i class="f"></i>فارغة <bdi dir="ltr">${freePct.toFixed(1)}%</bdi></span>${over?'<span class="drv-over">⚠ تجاوز السعة</span>':''}</div>`
        :(isDel?'':`<div class="drv-nocap">${drivesEditing?'اكتب السعة الكلية فوق':'لسه ما اتحددتش سعة الهارد — دوس «تعديل» واكتبها'}</div>`);
      return `<div class="drive-card drv-card ${isDel?'is-deleted':''}" data-drive-card="${esc(name)}">
        <div class="drv-head"><div class="drv-title">${esc(name)}</div>${ring}</div>
        <div class="drv-stats">
          ${totalCell}
          <div class="drv-stat used"><span>المساحة المستخدمة</span><b>${gbTxt(used)}</b></div>
          ${isDel?'':`<div class="drv-stat other"><span>مساحات أخرى</span>${drivesEditing
            ?`<div class="drv-cap-edit"><input type="number" min="0" step="any" inputmode="decimal" data-drive="${esc(name)}" class="other-input is-editing" value="${esc(otherVal)}" placeholder="0"><em>GB</em></div>`
            :`<b>${gbTxt(other)}</b>`}</div>`}
          ${isDel?'':`<div class="drv-stat free"><span>المساحة الفارغة</span><b>${capSaved?gbTxt(free):'—'}</b></div>`}
        </div>
        ${bar}
        ${(!isDel&&over)?`<div class="drv-audit-warn">⚠ المستخدم + الأخرى (${gbTxt(usedAll)}) أكبر من سعة الهارد (${gbTxt(capSaved)}) بـ ${gbTxt(usedAll-capSaved)} — ده مستحيل، في أحجام متحسبة مرتين أو غلط.</div>`:''}
        <div class="drv-foot">${isDel?'':`<button type="button" class="drv-btn drive-audit ${over?'is-on':''}" data-drive="${esc(name)}" title="اعرف إيه اللي زوّد الحجم">🔍 فحص الأحجام</button>`}<button type="button" class="icon-action danger drive-remove" data-drive="${esc(name)}" title="إزالة الهارد من القائمة" aria-label="إزالة الهارد">🗑️</button></div>
      </div>`;
    });
    const wrapRow=(arr,cls)=>arr.length?`<div class="drv-row ${cls}" style="grid-column:1/-1">${arr.join('')}</div>`:'';
    const n1=row1.length, n2=row2.length;
    const cards=wrapRow(cardsArr.slice(0,n1),'r1')+wrapRow(cardsArr.slice(n1,n1+n2),'r2')+wrapRow(cardsArr.slice(n1+n2),'r3');

    grid.innerHTML=summary+toolbar+cards;

    document.getElementById('add-drive-btn').addEventListener('click',()=>{
      const n=document.getElementById('new-drive-name').value.trim(), c=parseFloat(document.getElementById('new-drive-cap').value);
      if(!n||!(c>0)){alert('اكتب اسم الهارد والسعة أولاً.');return;}
      capacities[n]=c; saveJSON(CAP_KEY,capacities);
      if(hiddenDrives.delete(n)) saveJSON(HIDDEN_DRIVES_KEY,[...hiddenDrives]);
      renderDrives(); refreshDriveSelects();
    });
    document.getElementById('drives-edit-all').addEventListener('click',()=>{ drivesEditing=true; drivesDraft={}; renderDrives(); grid.querySelector('.cap-input')?.focus(); });
    const stopEdit=()=>{ drivesEditing=false; drivesDraft={}; renderDrives(); };
    document.getElementById('drives-cancel-all')?.addEventListener('click',stopEdit);
    document.getElementById('drives-save-all').addEventListener('click',()=>{
      if(!drivesEditing)return;
      grid.querySelectorAll('.cap-input').forEach(inp=>{
        const d=inp.dataset.drive, v=parseFloat(inp.value);
        if(v>0) capacities[d]=v; else delete capacities[d];
      });
      grid.querySelectorAll('.other-input').forEach(inp=>{
        const d=inp.dataset.drive, v=parseFloat(inp.value);
        if(v>0) otherSpace[d]=v; else delete otherSpace[d];
      });
      saveJSON(CAP_KEY,capacities); saveJSON(OTHER_KEY,otherSpace); stopEdit();
    });
    grid.querySelectorAll('.cap-input,.other-input').forEach(inp=>inp.addEventListener('keydown',e=>{
      if(e.key==='Enter'){e.preventDefault();document.getElementById('drives-save-all')?.click();}
      else if(e.key==='Escape'){e.preventDefault();stopEdit();}
    }));
    grid.querySelectorAll('.drive-audit').forEach(btn=>btn.addEventListener('click',()=>openDriveAudit(btn.dataset.drive)));
    grid.querySelectorAll('.drive-remove').forEach(btn=>btn.addEventListener('click',()=>{
      const d=btn.dataset.drive, n=stats[d]?.count||0;
      const msg=n>0?`إزالة الهارد «${d}» من تبويب Drives؟\n\nفيه ${n} لعبة مسجلة عليه — الألعاب نفسها مش هتتمسح، بس الهارد هيختفي من القائمة وسعته هتتشال.`:`إزالة الهارد «${d}»؟`;
      if(!confirm(msg))return;
      delete capacities[d]; saveJSON(CAP_KEY,capacities);
      delete otherSpace[d]; saveJSON(OTHER_KEY,otherSpace);
      hiddenDrives.add(d); saveJSON(HIDDEN_DRIVES_KEY,[...hiddenDrives]);
      renderDrives(); refreshDriveSelects();
    }));
  }

  /* ================= DRIVE AUDIT: ليه مجموع الألعاب أكبر من الهارد؟ ================= */
  function openDriveAudit(drive){
    const GiB=1073741824, cap=Number(capacities[drive])||0, srcs=loadJSON(SIZE_SRC_KEY,{})||{};
    if(!document.getElementById('aud-css')){
      const st=document.createElement('style'); st.id='aud-css';
      st.textContent=`.aud-ov{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl}
      .aud-box{background:#10182a;color:#e8eef6;border:1px solid rgba(255,255,255,.15);border-radius:14px;width:min(1150px,100%);max-height:92vh;display:flex;flex-direction:column}
      .aud-box header{padding:14px 18px;border-bottom:1px solid rgba(255,255,255,.1)} .aud-box h3{margin:0 0 8px}
      .aud-sum{display:flex;gap:8px;flex-wrap:wrap;font-size:13px}.aud-sum span{padding:4px 10px;border-radius:8px;background:rgba(255,255,255,.07)}
      .aud-sum .bad{background:rgba(248,81,73,.25);color:#ffb3ae}.aud-sum .good{background:rgba(46,160,67,.25);color:#7ee787}
      .aud-body{overflow:auto;padding:0 18px}.aud-body table{width:100%;border-collapse:collapse;font-size:13px}
      .aud-body th{position:sticky;top:0;background:#10182a;text-align:right;padding:8px 6px;border-bottom:1px solid rgba(255,255,255,.15)}
      .aud-body td{padding:6px;border-bottom:1px solid rgba(255,255,255,.06);vertical-align:middle}
      .aud-n{direction:ltr;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
      .aud-up{background:rgba(227,160,8,.15)}.aud-dup{background:rgba(248,81,73,.18)}.aud-new{background:rgba(46,160,67,.12)}
      .aud-flag{font-size:11px;padding:2px 7px;border-radius:999px;background:rgba(255,255,255,.1);margin-inline-start:4px;white-space:nowrap}
      .aud-flag.r{background:rgba(248,81,73,.35)}.aud-src{font-size:11px;opacity:.65;direction:ltr;text-align:left;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .aud-box footer{padding:12px 18px;border-top:1px solid rgba(255,255,255,.1);display:flex;gap:8px;flex-wrap:wrap;align-items:center}.aud-box footer .g{flex:1}
      .drv-audit-warn{margin:8px 0;padding:8px 10px;border-radius:8px;background:rgba(248,81,73,.18);color:#ffb3ae;font-size:12.5px;line-height:1.5}`;
      document.head.appendChild(st);
    }
    const norm=p=>String(p||'').toLowerCase().replace(/\\/g,'/').replace(/\/+$/,'');
    const rows=GAMES.filter(g=>g.hdd===drive&&!sizeDeleted.has(Number(g.id))).map(g=>{
      const now=sizeValueGB(g), orig=BASE_SIZE0.has(Number(g.id))?BASE_SIZE0.get(Number(g.id)):now, src=srcs[g.id]||null;
      return {g,now,orig,delta:now-orig,src};
    });
    // نفس الفولدر (أو فولدر جوه التاني) متسجل لأكتر من لعبة = نفس الملفات اتحسبت مرتين
    rows.forEach(r=>{ r.flags=[]; if(!r.src||!r.src.path)return; const p=norm(r.src.drive+'|'+r.src.path);
      rows.forEach(o=>{ if(o===r||!o.src||!o.src.path)return; const q=norm(o.src.drive+'|'+o.src.path);
        if(p===q)r.flags.push({t:'نفس فولدر «'+o.g.name+'»',red:1}); else if(q.startsWith(p+'/')||p.startsWith(q+'/'))r.flags.push({t:'متداخل مع «'+o.g.name+'»',red:1}); }); });
    // أحجام متطابقة تماماً لأكتر من لعبة (بالبايت) = غالباً نفس الفولدر
    const bySize={}; rows.forEach(r=>{ if(r.now>0.5){const k=r.now.toFixed(2); (bySize[k]=bySize[k]||[]).push(r);} });
    Object.values(bySize).forEach(l=>{ if(l.length>1)l.forEach(r=>r.flags.push({t:'نفس الحجم بالظبط مع '+(l.length-1)+' لعبة تانية'})); });
    const grew=r=>r.delta>0.05; rows.forEach(r=>{ if(r.orig<=0&&r.now>0)r.flags.push({t:'كان بدون حجم'}); else if(r.orig>0&&r.now>r.orig*1.25&&r.delta>3)r.flags.push({t:'زاد '+Math.round((r.now/r.orig-1)*100)+'%',red:1}); });
    rows.sort((a,b)=>(b.flags.some(f=>f.red)-a.flags.some(f=>f.red))||(b.delta-a.delta)||(b.now-a.now));
    const ov=document.createElement('div'); ov.className='aud-ov';
    const fmtD=x=>(x>0?'+':x<0?'−':'')+Math.abs(x).toFixed(2);
    const render=()=>{
      const sumNow=rows.reduce((a,r)=>a+r.now,0), sumOrig=rows.reduce((a,r)=>a+r.orig,0), gap=cap?sumNow-cap:0;
      ov.innerHTML=`<div class="aud-box" role="dialog" aria-modal="true"><header><h3>فحص أحجام ${esc(drive)}</h3><div class="aud-sum">
        <span>السعة: <b>${cap?cap.toFixed(2)+' GB':'غير محددة'}</b></span><span>مجموع الألعاب دلوقتي: <b>${sumNow.toFixed(2)} GB</b></span><span>مجموعها الأصلي (قبل المسح): <b>${sumOrig.toFixed(2)} GB</b></span>
        <span>الفرق بسبب المسح: <b>${fmtD(sumNow-sumOrig)} GB</b></span>${cap?`<span class="${gap>0?'bad':'good'}">${gap>0?'زيادة عن السعة: '+gap.toFixed(2)+' GB':'فاضل: '+(-gap).toFixed(2)+' GB'}</span>`:''}</div>
        <div style="font-size:12px;opacity:.75;margin-top:8px">الصفوف الحمرا هي الأولى بالمراجعة. «رجّع الأصلي» بيرجع الحجم اللي كان في الشيت قبل المسح، و«صفّر» مناسب للعبة نصبتها جوه فولدر لعبة تانية (زي Halo جوه MCC).</div></header>
        <div class="aud-body"><table><thead><tr><th>اللعبة</th><th>الأصلي</th><th>الحالي</th><th>الفرق</th><th>ملاحظات</th><th>الفولدر اللي اتاخد منه</th><th></th></tr></thead><tbody>${rows.map((r,i)=>`<tr class="${r.flags.some(f=>f.red)?'aud-dup':grew(r)?(r.orig>0?'aud-up':'aud-new'):''}"><td>${esc(r.g.name)}</td><td class="aud-n">${r.orig.toFixed(2)}</td><td class="aud-n">${r.now.toFixed(2)}</td><td class="aud-n">${fmtD(r.delta)}</td><td>${r.flags.map(f=>`<span class="aud-flag ${f.red?'r':''}">${esc(f.t)}</span>`).join('')}</td><td class="aud-src" title="${esc(r.src?r.src.path:'')}">${r.src?esc(r.src.path):'—'}</td><td style="white-space:nowrap">${Math.abs(r.delta)>0.005?`<button type="button" class="btn" data-a="orig" data-i="${i}">رجّع الأصلي</button> `:''}${r.now>0?`<button type="button" class="btn" data-a="zero" data-i="${i}">صفّر</button>`:''}</td></tr>`).join('')}</tbody></table></div>
        <footer><button type="button" class="btn" data-a="allorig">رجّع كل الألعاب اللي زادت لأصلها</button><span class="g"></span><button type="button" class="btn" data-a="close">إغلاق</button></footer></div>`;
    };
    const commit=()=>{ saveJSON(SIZE_OVERRIDES_KEY,sizeOverrides); try{renderDrives();renderSizesTab();renderHeroStats();renderDashboard();renderResults();}catch(e){} };
    const setSize=(r,v)=>{ sizeOverrides[r.g.id]=v; r.g.sizeGB=v; r.now=v; r.delta=v-r.orig; };
    ov.addEventListener('click',e=>{
      const b=e.target.closest('button'); if(!b){ if(e.target===ov)ov.remove(); return; }
      const a=b.dataset.a, r=rows[Number(b.dataset.i)];
      if(a==='close'){ov.remove();return;}
      if(a==='orig'&&r){ setSize(r,r.orig); }
      else if(a==='zero'&&r){ setSize(r,0); }
      else if(a==='allorig'){ if(!confirm('هرجّع حجم كل لعبة زادت بعد المسح لقيمتها الأصلية في الشيت. متأكد؟'))return; rows.forEach(x=>{ if(x.delta>0.005)setSize(x,x.orig); }); }
      commit(); render();
    });
    render(); document.body.appendChild(ov);
  }

  /* ================= FILTER STATE ================= */
  const state = {
    search:'',
    genres:new Set(), hdds:new Set(), states:new Set(), verdicts:new Set(), persp:new Set(), arabic:new Set(), series:new Set(),
    gotyOnly:false, favOnly:false,
    yearMin:null, yearMax:null,
    sizeMin:null, sizeMax:null,
    sort:'name-asc',
    page:1, pageSize:20,
    datePage:1, datePageSize:20,
    expandedId:null
  };

  function valueCounts(key){
    const m = {};
    GAMES.forEach(g=>{ const v=g[key]; if(v) m[v]=(m[v]||0)+1; });
    return m;
  }
  function genreValueCounts(){ const m={}; Object.entries(genreDisplay).forEach(([k,v])=>{ m[k]=v.count; }); return m; }
  function seriesValueCounts(){ const m={}; Object.entries(seriesDisplay).forEach(([k,v])=>{ m[k]=v.count; }); return m; }

  function filterGroupIcon(title){
    const icons={
      'النوع':'🎮','السلسلة':'◈','الهارد':'▣','Playing State':'▶','التقييم':'★','المنظور':'◉','الدعم العربي':'文','سنة الإصدار':'⌁','الحجم (GB)':'▰'
    };
    return `<span class="filter-group-icon" aria-hidden="true">${icons[title]||'◆'}</span>`;
  }

  function buildChipGroup(title, valueCounts, activeSet, labelMap){
    const ratingOrder = VERDICT_ORDER;
    const isRating = title === 'التقييم';
    const rows = isRating
      ? ratingOrder.filter(v => Object.prototype.hasOwnProperty.call(valueCounts, v)).map(v => [v, valueCounts[v]])
      : Object.entries(valueCounts).sort((a,b)=>b[1]-a[1]);
    const groupClass = 'filter-group-' + String(title).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
    return `<details class="f-group ${groupClass} ${isRating?'rating-filter-group':''}"><summary><span class="filter-group-title">${filterGroupIcon(title)}<span>${title}</span></span><span class="filter-group-count">(${rows.length})</span></summary>
      <div class="chip-list ${isRating?'rating-chip-list':''}">
        ${rows.map(([val,count],idx)=>{
          const label = labelMap && labelMap[val] ? labelMap[val] : val;
          const stars = isRating ? '★'.repeat(Math.max(1,ratingOrder.length-ratingOrder.indexOf(val))) : '';
          return `<button type="button" class="chip ${activeSet.has(val)?'active':''} ${isRating?'rating-chip rating-'+String(val).toLowerCase().replace(/\s+/g,'-'):''}" data-group="${title}" data-val="${esc(val)}"><span class="chip-main">${isRating?`<span class="rating-stars" aria-hidden="true">${stars}</span>`:`<span class="chip-mark" aria-hidden="true">◆</span>`}<span class="chip-label">${esc(label)}</span></span><span class="n">${count}</span></button>`;
        }).join('')}
      </div>
    </details>`;
  }


  let YEAR_MIN=0, YEAR_MAX=0;
  function recomputeYearRange(){
    const allYears = GAMES.filter(g=>g.year).map(g=>g.year);
    YEAR_MIN = allYears.length ? Math.min(...allYears) : 0;
    YEAR_MAX = allYears.length ? Math.max(...allYears) : 0;
  }

  const genreLabelMap = () => { const m={}; Object.entries(genreDisplay).forEach(([k,v])=>{ m[k]=v.label; }); return m; };
  const seriesLabelMapFn = () => { const m={}; Object.entries(seriesDisplay).forEach(([k,v])=>{ m[k]= SERIES_LABEL[v.label] || v.label; }); return m; };

  function renderFilters(){
    recomputeYearRange();
    const html = `
      <div class="filter-panel-tools" role="toolbar" aria-label="التحكم في الفلاتر">
        <button type="button" class="filter-panel-action" id="collapse-all-filters" title="طي الكل">⌃ <span>طي الكل</span></button>
        <button type="button" class="filter-panel-action" id="expand-all-filters" title="فرد الكل">⌄ <span>فرد الكل</span></button>
      </div>
      ${buildChipGroup('السلسلة', seriesValueCounts(), state.series, seriesLabelMapFn())}
      ${buildChipGroup('Playing State', valueCounts('playingState'), state.states, STATE_LABEL)}
      <details class="f-group"><summary><span class="filter-group-title"><span class="filter-group-icon" aria-hidden="true">⌁</span><span>سنة الإصدار</span></span><span class="filter-group-count"></span></summary>
        <div class="range-row">
          <input type="number" id="year-min" placeholder="${YEAR_MIN}" value="${state.yearMin??''}">
          <span style="color:var(--muted)">—</span>
          <input type="number" id="year-max" placeholder="${YEAR_MAX}" value="${state.yearMax??''}">
        </div>
      </details>
      ${buildChipGroup('الهارد', valueCounts('hdd'), state.hdds)}
      ${buildChipGroup('التقييم', valueCounts('verdict'), state.verdicts, VERDICT_LABEL)}
      ${buildChipGroup('الدعم العربي', valueCounts('arabic'), state.arabic, ARABIC_LABEL)}
      ${buildChipGroup('النوع', genreValueCounts(), state.genres, genreLabelMap())}
      ${buildChipGroup('المنظور', valueCounts('perspective'), state.persp, PERSP_LABEL)}
      <details class="f-group"><summary><span class="filter-group-title"><span class="filter-group-icon" aria-hidden="true">▰</span><span>الحجم (GB)</span></span><span class="filter-group-count"></span></summary>
        <div class="range-row">
          <input type="number" id="size-min" placeholder="0" value="${state.sizeMin??''}">
          <span style="color:var(--muted)">—</span>
          <input type="number" id="size-max" placeholder="max" value="${state.sizeMax??''}">
        </div>
      </details>
      <div class="f-group filter-fav-group" style="border-bottom:none;">
        <label class="toggle-row"><input type="checkbox" id="fav-toggle" ${state.favOnly?'checked':''}> ${favStarSvg(true)} عرض الألعاب المفضّلة فقط</label>
      </div>
      <div class="f-group filter-goty-group" style="border-bottom:none;">
        <label class="toggle-row"><input type="checkbox" id="goty-toggle" ${state.gotyOnly?'checked':''}> عرض اختياراتي المفضّلة فقط (GOTY)</label>
      </div>
      <button type="button" class="clear-btn" id="clear-filters">مسح كل الفلاتر</button>
    `;
    document.getElementById('filters').innerHTML = html;

    document.querySelectorAll('.chip').forEach(chip=>{
      chip.addEventListener('click', ()=>{
        const group = chip.getAttribute('data-group');
        const val = chip.getAttribute('data-val');
        const setMap = {'النوع':state.genres,'السلسلة':state.series,'الهارد':state.hdds,'Playing State':state.states,'التقييم':state.verdicts,'المنظور':state.persp,'الدعم العربي':state.arabic};
        const set = setMap[group];
        if(!set) return;
        if(set.has(val)) set.delete(val); else set.add(val);
        state.page = 1;
        renderFilters(); renderResults();
      });
    });
    const filterGroups = () => Array.from(document.querySelectorAll('#library-section aside#filters.filters details.f-group'));
    document.getElementById('collapse-all-filters').addEventListener('click', ()=>filterGroups().forEach(el=>el.open=false));
    document.getElementById('expand-all-filters').addEventListener('click', ()=>filterGroups().forEach(el=>el.open=true));
    document.getElementById('year-min').addEventListener('input', e=>{ state.yearMin = e.target.value?parseInt(e.target.value):null; state.page=1; renderResults(); });
    document.getElementById('year-max').addEventListener('input', e=>{ state.yearMax = e.target.value?parseInt(e.target.value):null; state.page=1; renderResults(); });
    document.getElementById('size-min').addEventListener('input', e=>{ state.sizeMin = e.target.value?parseFloat(e.target.value):null; state.page=1; renderResults(); });
    document.getElementById('size-max').addEventListener('input', e=>{ state.sizeMax = e.target.value?parseFloat(e.target.value):null; state.page=1; renderResults(); });
    document.getElementById('goty-toggle').addEventListener('change', e=>{ state.gotyOnly = e.target.checked; state.page=1; renderResults(); });
    document.getElementById('fav-toggle').addEventListener('change', e=>{ state.favOnly = e.target.checked; state.page=1; renderResults(); });
    document.getElementById('clear-filters').addEventListener('click', ()=>{
      state.genres.clear(); state.hdds.clear(); state.states.clear(); state.verdicts.clear(); state.persp.clear(); state.arabic.clear(); state.series.clear();
      state.gotyOnly=false; state.favOnly=false; state.yearMin=null; state.yearMax=null; state.sizeMin=null; state.sizeMax=null; state.search=''; state.searchName=''; state.searchSeries='';
      const sn=document.getElementById('search-name-input'); if(sn) sn.value=''; const ss=document.getElementById('search-series-input'); if(ss) ss.value='';
      state.page=1;
      renderFilters(); renderResults();
    });
  }

  /* ================= SEARCH CLEAR BUTTONS ================= */
  function enhanceSearchClearButtons(root=document){
    const inputs=root.querySelectorAll ? root.querySelectorAll('input.search-input[type="text"], input.search-input[type="search"], input.dt-game-search[type="text"], input.dt-game-search[type="search"]') : [];
    inputs.forEach(input=>{
      if(!input || input.dataset.clearButtonBound==='1') return;
      input.dataset.clearButtonBound='1';
      const wrap=document.createElement('div');
      wrap.className='search-clear-wrap';
      input.parentNode.insertBefore(wrap,input);
      wrap.appendChild(input);
      const btn=document.createElement('button');
      btn.type='button';
      btn.className='search-clear-btn';
      btn.setAttribute('aria-label','Clear search');
      btn.title='Clear search';
      btn.textContent='×';
      wrap.appendChild(btn);
      const sync=()=>{btn.classList.toggle('is-visible',String(input.value||'').length>0);};
      btn.addEventListener('click',e=>{
        e.preventDefault();
        e.stopPropagation();
        input.value='';
        input.focus();
        input.dispatchEvent(new Event('input',{bubbles:true}));
        input.dispatchEvent(new Event('search',{bubbles:true}));
        sync();
      });
      input.addEventListener('input',sync);
      input.addEventListener('change',sync);
      input.addEventListener('search',sync);
      sync();
    });
  }

  function initSearchClearButtons(){
    enhanceSearchClearButtons(document);
    if(typeof MutationObserver!=='undefined' && !window.__searchClearObserver){
      const observer=new MutationObserver(mutations=>{
        mutations.forEach(m=>m.addedNodes.forEach(node=>{
          if(node.nodeType===1) enhanceSearchClearButtons(node);
        }));
      });
      observer.observe(document.body,{childList:true,subtree:true});
      window.__searchClearObserver=observer;
    }
  }

  /* ================= SEARCH ================= */
  // Name search prefers "starts with" matches (typing the first letter shows
  // every game whose name begins with it). Only when that yields nothing do
  // we fall back to a "contains anywhere" match, so a query never comes up
  // empty as long as the letter appears somewhere in a name.
  function searchMatch(g, nameQ, seriesQ, nameMode){
    nameQ=(nameQ||'').toLowerCase().trim();
    seriesQ=(seriesQ||'').toLowerCase().trim();
    const name=(g.name||'').toLowerCase();
    const nameOk = !nameQ || (nameMode==='contains' ? name.includes(nameQ) : name.startsWith(nameQ));
    return nameOk && (!seriesQ || (g.series||'').toLowerCase().startsWith(seriesQ));
  }

  function updateSuggestions(activeInput){
    const searchInput = document.getElementById(activeInput || 'search-name-input');
    const suggBox = document.getElementById('search-sugg');
    let suggActive = -1;
    const isSeries = searchInput.id === 'search-series-input';
    const rawQ = ((isSeries ? state.searchSeries : state.searchName)||'');
    const lastSep = isSeries ? -1 : Math.max(rawQ.lastIndexOf(','), rawQ.lastIndexOf('،'));
    const prefixQ = lastSep>=0 ? rawQ.slice(0,lastSep+1)+' ' : '';
    const q = (lastSep>=0 ? rawQ.slice(lastSep+1) : rawQ).replace(/^\s+/,'').toLowerCase();
    if(!q){ suggBox.classList.remove('open'); return; }
    const field=g=>(isSeries ? (g.series||'') : (g.name||'')).toLowerCase();
    let matches = GAMES.filter(g=>field(g).startsWith(q));
    if(!matches.length) matches = GAMES.filter(g=>field(g).includes(q));
    const seen = new Set();
    if(!matches.length){ suggBox.classList.remove('open'); return; }
    suggBox.innerHTML = matches.map(g=>{
      const label = isSeries ? (g.series||'') : g.name;
      if(seen.has(label)) return ''; seen.add(label);
      const idx = label.toLowerCase().indexOf(q);
      const highlighted = idx>=0 ? esc(label.slice(0,idx)) + '<b>' + esc(label.slice(idx,idx+q.length)) + '</b>' + esc(label.slice(idx+q.length)) : esc(label);
      return `<div class="sugg-item" data-name="${esc(label)}"><img class="sugg-thumb" data-cover-id="${g.id}" loading="lazy" decoding="async" src="${coverSvgDataUri(g)}" onerror="this.onerror=null;this.src='assets/new-badge.png'" alt=""><span>${highlighted}</span><span class="s-meta">${esc(g.year||'')} · ${esc(g.hdd||'')}</span></div>`;
    }).join('');
    suggBox.classList.add('open');
    scheduleOnlineCovers(matches);
    suggBox.querySelectorAll('.sugg-item').forEach(item=>{
      item.addEventListener('click', ()=>{
        searchInput.value = (isSeries ? '' : prefixQ) + item.getAttribute('data-name');
        if(isSeries) state.searchSeries = searchInput.value; else state.searchName = searchInput.value;
        suggBox.classList.remove('open');
        state.page=1;
        renderResults();
      });
    });
  }

  /* ================= LIBRARY SEARCH ================= */
  function initLibrarySearch(){
    const nameInput=document.getElementById('search-name-input');
    const filterToggle=document.getElementById('library-filter-toggle');
    const filterPanel=document.getElementById('filters');
    const closeLibraryFilters=()=>{
      if(!filterPanel) return;
      filterPanel.classList.remove('library-filters-open');
      if(filterToggle){ filterToggle.classList.remove('active'); filterToggle.setAttribute('aria-expanded','false'); filterToggle.setAttribute('aria-label','فتح الفلاتر'); }
    };
    if(filterToggle && filterPanel && filterToggle.dataset.bound!=='1'){
      filterToggle.dataset.bound='1';
      filterToggle.addEventListener('click', (e)=>{
        e.stopPropagation();
        const open=!filterPanel.classList.contains('library-filters-open');
        filterPanel.classList.toggle('library-filters-open',open);
        filterToggle.classList.toggle('active',open);
        filterToggle.setAttribute('aria-expanded',String(open));
        filterToggle.setAttribute('aria-label',open?'إغلاق الفلاتر':'فتح الفلاتر');
      });
      document.addEventListener('click',(e)=>{
        if(!filterPanel.classList.contains('library-filters-open')) return;
        if(filterPanel.contains(e.target) || filterToggle.contains(e.target)) return;
        closeLibraryFilters();
      });
      document.addEventListener('keydown',(e)=>{ if(e.key==='Escape') closeLibraryFilters(); });
    }
    const seriesInput=document.getElementById('search-series-input');
    if(!nameInput || !seriesInput || nameInput.dataset.bound==='1') return;
    nameInput.dataset.bound='1';
    let activeInput='search-name-input';
    const run=(input)=>{activeInput=input||activeInput;state.searchName=nameInput.value;state.searchSeries=seriesInput.value;state.page=1;updateSuggestions(activeInput);renderResults();};
    [nameInput,seriesInput].forEach(input=>{input.addEventListener('focus',()=>{activeInput=input.id; updateSuggestions(activeInput);});input.addEventListener('input',()=>run(input.id));input.addEventListener('search',()=>run(input.id));input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();run(input.id);}});});
  }

  /* ================= FILTERING + RENDER RESULTS ================= */
  function getFiltered(nameMode){
    // Name search accepts several terms separated by a comma (, or Arabic ،), e.g. "odyssey, origins".
    // Each term: starts-with first, then contains-anywhere if nothing starts with it. Results are combined.
    const nameTerms=String(state.searchName||'').split(/[,،]/).map(t=>t.toLowerCase().trim()).filter(Boolean);
    const passBase=g=>{
      if(!searchMatch(g, '', state.searchSeries)) return false;
      if(state.genres.size && !state.genres.has(g._genreKey)) return false;
      if(state.series.size && !state.series.has(g._seriesKey)) return false;
      if(state.hdds.size && !state.hdds.has(g.hdd)) return false;
      if(state.states.size && !state.states.has(g.playingState)) return false;
      if(state.verdicts.size && !state.verdicts.has(g.verdict)) return false;
      if(state.persp.size && !state.persp.has(g.perspective)) return false;
      if(state.arabic.size && !state.arabic.has(g.arabic)) return false;
      if(state.gotyOnly && g.goty!=='Y') return false;
      if(state.favOnly && !favorites.has(Number(g.id))) return false;
      if(state.yearMin && (!g.year || g.year < state.yearMin)) return false;
      if(state.yearMax && (!g.year || g.year > state.yearMax)) return false;
      if(state.sizeMin!=null && g.sizeGB < state.sizeMin) return false;
      if(state.sizeMax!=null && g.sizeGB > state.sizeMax) return false;
      return true;
    };
    const base=GAMES.filter(passBase);
    if(!nameTerms.length) return base;
    const matched=new Set();
    nameTerms.forEach(term=>{
      let m=base.filter(g=>(g.name||'').toLowerCase().startsWith(term));
      if(!m.length) m=base.filter(g=>(g.name||'').toLowerCase().includes(term));
      m.forEach(g=>matched.add(g));
    });
    return base.filter(g=>matched.has(g));
  }

  function sortList(list){
    const [key, dir] = state.sort.split('-');
    const mult = dir==='asc' ? 1 : -1;
    return list.slice().sort((a,b)=>{
      if(key==='name') return a.name.localeCompare(b.name) * mult;
      if(key==='year') return ((a.year||0)-(b.year||0)) * mult;
      if(key==='size') return ((a.sizeGB||0)-(b.sizeGB||0)) * mult;
      if(key==='added') {
        const rawA=a.createdAt||a.addedAt||a.dateAdded||null;
        const rawB=b.createdAt||b.addedAt||b.dateAdded||null;
        const ta=rawA ? new Date(rawA).getTime() : 0;
        const tb=rawB ? new Date(rawB).getTime() : 0;
        return ((isNaN(ta)?0:ta)-(isNaN(tb)?0:tb)) * mult;
      }
      return 0;
    });
  }

  function stateBadgeClass(s){
    if(s==='Done') return 'state-done';
    if(s==='Brand-New') return 'state-brandnew';
    if(s==='Not-Completed') return 'state-notcompleted';
    return '';
  }
  function verdictBadgeClass(v){
    const key=String(v||'').trim().toLowerCase().replace(/\s+/g,'-');
    return {'epic-9':'verdict-epic','legendary':'verdict-legendary','nostalgic':'verdict-nostalgic','great':'verdict-great','very-good':'verdict-very-good','good':'verdict-good','not-bad':'verdict-not-bad','bad':'verdict-bad'}[key] || '';
  }

  function latestPlayDate(gid,name){
    // "Days since last played" is ALWAYS calculated from the END DATE of
    // the latest completed play.  Never fall back to START DATE here: START
    // DATE is the beginning of a play session, not the date it was finished.
    // Use both editable date records and the complete imported play log so
    // historical records are included even when localStorage is incomplete.
    const key=normDateSearch(name);
    const rows=[];
    (Array.isArray(dateRecords)?dateRecords:[]).forEach(r=>{
      if(Number(r.gameId)===Number(gid) || normDateSearch(r.name)===key) rows.push(r);
    });
    if(Array.isArray(PLAY_LOGS)){
      PLAY_LOGS.forEach(r=>{
        if(Number(r.gameId)===Number(gid) || normDateSearch(r.name)===key) rows.push(r);
      });
    }
    const game=GAMES.find(g=>Number(g.id)===Number(gid));
    if(game && game.endDate) rows.push({end:game.endDate});
    if(!rows.length)return null;

    return rows.reduce((max,r)=>{
      // IMPORTANT: use END only.  Records without an End Date (Playing Now,
      // Postponed, etc.) must not be treated as the last completed play.
      const raw=String(r?.end||'').trim();
      if(!raw || raw.toLowerCase()==='postponed' || raw.toLowerCase()==='now') return max;
      const parsed=new Date(raw+'T00:00:00');
      if(isNaN(parsed.getTime())) return max;
      return raw>max?raw:max;
    },'')||null;
  }
  function daysSinceLastPlayed(dateValue){
    if(!dateValue) return null;
    let d = new Date(dateValue);
    if(isNaN(d.getTime())){
      const m = String(dateValue).trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
      if(m) d = new Date(Number(m[3]), Number(m[2])-1, Number(m[1]));
    }
    if(isNaN(d.getTime())) return null;
    const played = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = Math.floor((today - played) / 86400000);
    return diff >= 0 ? diff : 0;
  }
  // ---- Library dates: added to library / game last update / last edit ----
  function parseVersionDate(v){
    if(v==null) return null;
    const re=/(\d{1,2})[.\-\/](\d{1,2})[.\-\/](\d{4})/g; let m,last=null;
    while((m=re.exec(String(v)))){ last=m; }
    if(!last) return null;
    const dd=Number(last[1]), mm=Number(last[2]), yy=Number(last[3]);
    if(mm<1||mm>12||dd<1||dd>31||yy<1990||yy>2100) return null;
    return `${yy}-${String(mm).padStart(2,'0')}-${String(dd).padStart(2,'0')}`;
  }
  function gameUpdatedISO(g){ return (g&&g.gameUpdatedDate?String(g.gameUpdatedDate).slice(0,10):null) || parseVersionDate(g&&g.gameVersion); }
  function libDateRow(label,raw,emptyKey){
    const iso=raw?String(raw).slice(0,10):'';
    const days=iso?daysSinceLastPlayed(iso):null;
    const ago=days!=null?`<span class="last-played-days">${fmt(days)} ${esc(tr('يوم'))}</span>`:'';
    return `<div class="last-played-detail lib-date-row"><span class="dk">${tr(label)}</span><span class="dv last-played-value">${esc(iso||'—')}${ago}</span></div>`;
  }
  const SYSTEM_OPTIONS=['Low','Low-Up','Medium','Medium-Up','High','High-Up','Very-High','VeryHigh-Up','Maxed'];

  const EDIT_GAME_FIELDS=[
    ['name','اسم اللعبة','text'],['system','System','select'],['series','السلسلة','select'],['genre','النوع','select'],['hdd','الهارد','select'],
    ['developer','الشركة المطوّرة','select'],['mainChar','الشخصية Home','select'],['playingState','Playing State','select'],
    ['perspective','المنظور','select'],['versionType','نوع النسخة','select'],['rem','نوع الإصدار','select'],
    ['arabic','الدعم العربي','select'],['ledTv','LED TV','select'],['gameVersion','إصدار اللعبة','text'],['createdAt','تاريخ الإضافة للمكتبة','date'],
    ['installTime','وقت التثبيت','text'],['releaseDate','تاريخ الإصدار','date'],['sizeGB','الحجم (GB)','number']
  ];
  function editFieldOptions(key,g){
    const vals=key==='system' ? SYSTEM_OPTIONS : uniqueValues(key);
    const map=key==='playingState'?STATE_LABEL:key==='verdict'?VERDICT_LABEL:key==='perspective'?PERSP_LABEL:key==='arabic'?ARABIC_LABEL:key==='goty'?{Y:'نعم',N:'لا'}:{};
    return [''].concat(vals).map(v=>`<option value="${esc(v)}" ${String(v)===String(g[key]??'')?'selected':''}>${esc(map[v]||v||'—')}</option>`).join('');
  }
  function editGameHtml(g){
    const fields=EDIT_GAME_FIELDS.map(([key,label,type],idx)=>{
      if(key==='mainChar') return `<div class="game-edit-field"><label>${esc(label)}</label><div class="side-select"><select data-edit-field="${key}" disabled>${editFieldOptions(key,g)}</select><button type="button" class="add-field-value-btn" data-add-field="${key}" disabled title="${tr('إضافة شخصية جديدة')}" aria-label="${tr('إضافة شخصية جديدة')}">＋</button></div></div>`;
      if(type==='select') return `<div class="game-edit-field"><label>${esc(label)}</label><select data-edit-field="${key}" disabled>${editFieldOptions(key,g)}</select></div>`;
      return `<div class="game-edit-field"><label>${esc(label)}</label><input data-edit-field="${key}" type="${type}" value="${esc(key==='gameUpdatedDate'?(gameUpdatedISO(g)||''):type==='date'?String(g[key]??'').slice(0,10):(g[key]??''))}" readonly ${key==='rating'?'step="0.1" min="1" max="10" inputmode="decimal"':type==='number'?'step="0.01" min="0"':''}></div>`;
    }).join('');
    return `<div class="game-edit-panel"><div class="game-edit-grid">${fields}</div><div class="game-edit-actions"><button type="button" class="cancel-edit">↩️</button><button type="button" class="save-edit">💾</button></div></div>`;
  }
  function setGameEditMode(row,editing){
    row.classList.toggle('editing',editing);
    row.querySelectorAll('[data-edit-field]').forEach(el=>{
      if(el.tagName==='SELECT') el.disabled=!editing;
      else el.readOnly=!editing;
    });
    row.querySelectorAll('.add-field-value-btn').forEach(b=>b.disabled=!editing);
    const save=row.querySelector('.save-edit');
    const cancel=row.querySelector('.cancel-edit');
    if(save) save.disabled=!editing;
    if(cancel) cancel.disabled=!editing;
  }
  function snapshotGameEditRow(row){
    const snapshot={};
    row.querySelectorAll('[data-edit-field]').forEach(el=>{ snapshot[el.dataset.editField]=el.value; });
    row.dataset.editSnapshot=JSON.stringify(snapshot);
  }
  function restoreGameEditRow(row){
    try{
      const snapshot=JSON.parse(row.dataset.editSnapshot||'{}');
      row.querySelectorAll('[data-edit-field]').forEach(el=>{
        const key=el.dataset.editField;
        if(Object.prototype.hasOwnProperty.call(snapshot,key)) el.value=snapshot[key];
      });
    }catch(e){}
  }
  function showLibrarySaveSuccess(){
    document.querySelectorAll('.library-save-success').forEach(x=>x.remove());
    const ok=document.createElement('div');
    ok.className='library-save-success';
    ok.textContent=tr('تم حفظ التغيرات بنجاح');
    document.body.appendChild(ok);   // رسالة عائمة في منتصف الشاشة: لا تزق القائمة ولا تغيّر السكرول
    setTimeout(()=>ok.classList.add('hide'),1200);
    setTimeout(()=>ok.remove(),1500);

  }
  // ===== تثبيت مكان اللعبة على الشاشة عند أي إعادة رسم (حفظ تعديل / مزامنة سحابة) =====
  function gvCaptureAnchor(preferId){
    const rows=[...document.querySelectorAll('#results-list .g-row')];
    let el=null;
    if(preferId!=null) el=rows.find(r=>Number(r.dataset.id)===Number(preferId));
    if(!el) el=rows.find(r=>r.getBoundingClientRect().bottom>0);
    return {id:el?Number(el.dataset.id):null, top:el?el.getBoundingClientRect().top:null, y:window.scrollY, cancelled:false};
  }
  function gvRestoreAnchor(a){
    if(!a) return;
    const apply=()=>{
      let y=a.y;
      if(a.id!=null && a.top!=null){
        const row=document.querySelector(`#results-list .g-row[data-id="${a.id}"]`);
        if(row) y=window.scrollY+(row.getBoundingClientRect().top-a.top);
      }
      try{window.scrollTo({top:Math.max(0,y),left:0,behavior:'instant'});}catch(e){window.scrollTo(0,Math.max(0,y));}
    };
    apply();
    // الصور والفلاتر بتتغير بعد الرسم بلحظات، فنعيد التثبيت لحد ما المستخدم يتحرك بنفسه
    const cancel=()=>{a.cancelled=true;};
    ['wheel','touchstart','keydown','mousedown'].forEach(ev=>window.addEventListener(ev,cancel,{once:true,passive:true,capture:true}));
    requestAnimationFrame(()=>{if(!a.cancelled)apply();});
    [150,500,1200].forEach(ms=>setTimeout(()=>{if(!a.cancelled)apply();},ms));
  }
  // يعيد رسم القائمة ويفضّل اللعبة مفتوحة في نفس مكانها (anchor = مكانها قبل أي إعادة رسم)
  function renderResultsKeepGame(id,anchor){
    id=Number(id);
    const a=anchor||gvCaptureAnchor(id);
    state.expandedId=id;
    try{
      let list=getFiltered();
      if(!list.length && (state.searchName||'').trim()) list=getFiltered('contains');
      list=sortList(list);
      const idx=list.findIndex(x=>Number(x.id)===id);
      if(idx>=0) state.page=Math.floor(idx/state.pageSize)+1;
    }catch(e){}
    renderResults();
    if(a.id!==id){ // لو المرساة كانت لعبة تانية نثبّت اللعبة نفسها
      const row=document.querySelector(`#results-list .g-row[data-id="${id}"]`);
      if(row){a.id=id;a.top=Math.min(Math.max(a.top??120,0),window.innerHeight-160);}
    }
    gvRestoreAnchor(a);
  }
  function saveGameEdits(id,row){
    const g=GAMES.find(x=>Number(x.id)===Number(id)); if(!g)return;
    const __anchor=gvCaptureAnchor(id);   // قبل أي إعادة رسم
    const changed={};
    row.querySelectorAll('[data-edit-field]').forEach(el=>{let v=el.value;if(el.type==='number')v=v===''?null:Number(v);else v=v||null;changed[el.dataset.editField]=v;});
    (function(){
      const k='createdAt'; if(k in changed){ if(!changed[k] || String(g[k]||'').slice(0,10)===changed[k]) delete changed[k]; }
      const diff=Object.keys(changed).some(key=>{
        const before=key==='gameUpdatedDate'?(gameUpdatedISO(g)||''):(key==='createdAt'?String(g[key]||'').slice(0,10):String(g[key]??''));
        return String(changed[key]??'')!==before;
      });
      if(diff) changed.editedAt=new Date().toISOString();
    })();
    if(changed.rating!=null){ const n=Number(changed.rating); changed.rating=Number.isFinite(n)?Math.min(10,Math.max(1,Math.round(n*10)/10)):null; }
    if(changed.rating!=null && Number(g.rating)!==changed.rating && String(g.verdict??'')===String(changed.verdict??'') && g.verdict!=='NOSTALGIC'){
      const av=verdictFromRating(changed.rating); if(av) changed.verdict=av;
    }
    if(changed.releaseDate) changed.year=parseInt(String(changed.releaseDate).slice(0,4))||null;
    changed.age=computeAge(changed.releaseDate);
    if(userGames.some(x=>Number(x.id)===Number(id))){
      const ug=userGames.find(x=>Number(x.id)===Number(id)); Object.assign(ug,changed); saveJSON(USERGAMES_KEY,userGames);
    }else{
      if(!overrides[id])overrides[id]={}; Object.assign(overrides[id],changed); saveJSON(OVERRIDES_KEY,overrides);
    }
    rebuildGamesArray(); rebuildNormalizedMaps(); renderHeroStats(); renderDashboard(); renderFilters(); renderResultsKeepGame(id,__anchor);
    showLibrarySaveSuccess();
  }
  /* ===== نافذة تأكيد حذف اللعبة (بنفس تصميم المشروع) — بتنبّه لو للعبة سجلات في تواريخ الألعاب ===== */
  function gvEscHtml(v){return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function deleteDialogHTML(g,records,ar){
    const n=records.length;
    const shown=records.slice().sort((a,b)=>String(playDateKey(b)).localeCompare(String(playDateKey(a)))).slice(0,5);
    const T=ar?{
      title:'حذف لعبة',
      q:'هتحذف اللعبة <b>('+gvEscHtml(g.name)+')</b> بالكامل؟',
      warnT:'⚠️ اللعبة دي ليها '+n+(n===1?' سجل':' سجلات')+' في تواريخ الألعاب',
      warnB:'لو كمّلت، السجلات دي هتتحذف معاها ومش هينفع ترجعها. راجعها الأول لو محتاج تحتفظ بأي حاجة منها.',
      more:'… وكمان '+(n-5)+' تانيين',
      ok:'✅ مفيش أي سجلات لعب للعبة دي في تواريخ الألعاب.',
      cancel:'إلغاء', view:'📅 شوف السجلات الأول', del:n?'🗑️ احذف اللعبة والسجلات':'🗑️ احذف اللعبة'
    }:{
      title:'Delete game',
      q:'Delete the game <b>('+gvEscHtml(g.name)+')</b> completely?',
      warnT:'⚠️ This game has '+n+(n===1?' record':' records')+' in Game Dates',
      warnB:'If you continue, these records will be deleted too and cannot be restored. Review them first if you need to keep anything.',
      more:'… and '+(n-5)+' more',
      ok:'✅ This game has no play records in Game Dates.',
      cancel:'Cancel', view:'📅 View records first', del:n?'🗑️ Delete game & records':'🗑️ Delete game'
    };
    const list=shown.map(r=>'<li>'+gvEscHtml(r.start||'—')+' → '+gvEscHtml(r.end||'—')+'</li>').join('')+(n>5?'<li>'+gvEscHtml(T.more)+'</li>':'');
    const note=n
      ? '<div class="gv-confirm-note warn"><strong>'+T.warnT+'</strong><div>'+T.warnB+'</div><ul>'+list+'</ul></div>'
      : '<div class="gv-confirm-note ok">'+T.ok+'</div>';
    return '<div class="gv-confirm-card" role="dialog" aria-modal="true">'
      +'<div class="gv-confirm-head"><span class="gv-confirm-icon">🗑️</span><h3>'+T.title+'</h3></div>'
      +'<p class="gv-confirm-q">'+T.q+'</p>'+note
      +'<div class="gv-confirm-actions">'
      +'<button type="button" class="gv-cancel">'+T.cancel+'</button>'
      +(n?'<button type="button" class="gv-view">'+T.view+'</button>':'')
      +'<button type="button" class="gv-danger">'+T.del+'</button></div></div>';
  }
  function showDeleteGameDialog(g,records,onConfirm){
    const ar=(localStorage.getItem('gameVault_lang_v1')==='ar');
    document.querySelectorAll('.gv-confirm-modal').forEach(x=>x.remove());
    const modal=document.createElement('div'); modal.className='gv-confirm-modal';
    modal.innerHTML=deleteDialogHTML(g,records,ar);
    document.body.appendChild(modal);
    const close=()=>{ document.removeEventListener('keydown',onKey,true); modal.remove(); };
    function onKey(e){ if(e.key==='Escape'){ e.stopPropagation(); close(); } }
    document.addEventListener('keydown',onKey,true);
    modal.addEventListener('click',e=>{ if(e.target===modal) close(); });
    modal.querySelector('.gv-cancel').addEventListener('click',close);
    const viewBtn=modal.querySelector('.gv-view');
    if(viewBtn) viewBtn.addEventListener('click',()=>{
      close();
      const tab=document.querySelector('.tabnav-btn[data-tab="dates-section"]'); if(tab) tab.click();
      setTimeout(()=>{ const inp=document.getElementById('dates-search-input'); if(inp){ inp.value=g.name; inp.dispatchEvent(new Event('input',{bubbles:true})); } },250);
    });
    modal.querySelector('.gv-danger').addEventListener('click',()=>{ close(); onConfirm(); });
    setTimeout(()=>{ const c=modal.querySelector('.gv-cancel'); if(c) c.focus(); },0); // التركيز على "إلغاء" عشان Enter ميحذفش بالغلط
  }
  function deleteGameCompletely(id){
    const g=GAMES.find(x=>Number(x.id)===Number(id)); if(!g)return;
    const nn=normDateSearch(g.name);
    const records=ensureDateRecords().filter(r=>Number(r.gameId)===Number(id) || normDateSearch(r.name)===nn);
    showDeleteGameDialog(g,records,()=>performDeleteGame(id,g));
  }
  function performDeleteGame(id,g){

    userGames=userGames.filter(x=>Number(x.id)!==Number(id));
    const del=loadJSON('mostafa_pc_deleted_games_v1',[]); if(!del.includes(Number(id)))del.push(Number(id));
    saveJSON('mostafa_pc_deleted_games_v1',del);
    delete overrides[id]; if(coverOverrides[id]) removeCoverOverride(id);
    saveJSON(USERGAMES_KEY,userGames);saveJSON(OVERRIDES_KEY,overrides);
    dateRecords=ensureDateRecords().filter(r=>Number(r.gameId)!==Number(id) && normDateSearch(r.name)!==normDateSearch(g.name)); saveDateRecords();
    rebuildGamesArray(); rebuildNormalizedMaps(); state.expandedId=null; renderHeroStats(); renderDashboard(); renderDrives(); renderFilters(); renderResults(); renderDatesTab();
  }
  function playDateKey(r){return String(r?.start||r?.end||'9999-12-31');}
  function getGamePlayRecords(gid,name){
    const id=Number(gid); const nn=normDateSearch(name);
    return (Array.isArray(dateRecords)?dateRecords:[]).filter(r=>
      (r.gameId!=null && Number(r.gameId)===id) || (nn && normDateSearch(r.name)===nn)
    );
  }
  function getGamePlayCount(gid,name){return getGamePlayRecords(gid,name).length;}
  // عدد مرات اللعب من تواريخ الألعاب بس اللي حالتها Done (بداية ونهاية، ومش Postponed)
  function getGameDonePlayCount(gid,name){return getGamePlayRecords(gid,name).filter(r=>r&&derivePlayingState(r.start||null,r.end||null,r.playingState||r.status||'')==='Done').length;}
  // ترتيب اللعبة وسط كل الألعاب من تبويب Insights > Ranking (بدون أي فلتر)
  function gvGlobalRanks(){try{const f=window.GameVaultRank&&window.GameVaultRank.all;return f?(f()||{}):{};}catch(e){return {};}}
  function getLatestPlayRecord(gid,name){
    const rows=getGamePlayRecords(gid,name).filter(r=>r && (r.start||r.end));
    if(!rows.length) return null;
    return rows.slice().sort((a,b)=>{
      const cmp=playDateKey(b).localeCompare(playDateKey(a));
      return cmp || String(b.rid||'').localeCompare(String(a.rid||''),undefined,{numeric:true});
    })[0];
  }
  function derivedLibraryPlayingState(g){
    const latest=getLatestPlayRecord(g?.id,g?.name);
    if(latest) return derivePlayingState(latest.start||null,latest.end||null,latest.playingState||latest.status||'');
    return String(g?.playingState||'').trim();
  }
  function getPlayCountBefore(gid,name,currentRecord){
    // Number of plays before the current record (used for New/Old status).
    const key=playDateKey(currentRecord);
    return getGamePlayRecords(gid,name).filter(r=>r!==currentRecord && playDateKey(r)<key).length;
  }
  function getPlayOrdinal(gid,name,currentRecord){
    // Display the play occurrence as 1, 2, 3... instead of starting at 0.
    // Records are ordered chronologically; the current record is always included.
    const records=getGamePlayRecords(gid,name).slice().sort((a,b)=>{
      const d=playDateKey(a).localeCompare(playDateKey(b));
      if(d!==0) return d;
      return String(a.rid||'').localeCompare(String(b.rid||''),undefined,{numeric:true,sensitivity:'base'});
    });
    const idx=records.indexOf(currentRecord);
    return idx>=0 ? idx+1 : getPlayCountBefore(gid,name,currentRecord)+1;
  }

  function isNewLibraryGame(g){
    // New = added to the library within the last month and not played yet.
    // Existing imported games without a createdAt are not retroactively marked New.
    if(getGamePlayCount(g.id,g.name)>0) return false;
    const raw=g.createdAt||g.addedAt||g.dateAdded||null;
    if(!raw) return false;
    const added=new Date(raw);
    if(isNaN(added.getTime())) return false;
    const now=new Date();
    const oneMonthAgo=new Date(now);
    oneMonthAgo.setMonth(oneMonthAgo.getMonth()-1);
    return added>=oneMonthAgo && added<=now;
  }

  /* ================= MULTI-CRITERIA SCORES ================= */
  function scoresLoad(){const d=loadJSON(SCORES_KEY,{}); return (d&&typeof d==='object'&&!Array.isArray(d))?d:{};}
  function scoreRound(n,crit){return crit==='Inspire'?Math.round(n*10)/10:Math.round(n*2)/2;}
  function gameScores(id){const s=scoresLoad()[String(id)]; return (s&&typeof s==='object')?s:{};}
  // sc -> {count,sum,avg5,rating10} or null when nothing is rated
  // Total (out of 10) = average of the 7 normal aspects x 2, PLUS the Inspire number added in full (not averaged), capped at 10.
  // Inspire alone (no other aspect rated) gives no total.
  const SCORE_BONUS='Inspire';
  function scoreTotals(sc){
    const vals=SCORE_CRITERIA.filter(c=>c!==SCORE_BONUS).map(c=>sc&&sc[c]).filter(v=>typeof v==='number'&&Number.isFinite(v));
    if(!vals.length) return null;
    const sum=vals.reduce((a,b)=>a+b,0), avg5=sum/vals.length;
    const bonus=(sc&&typeof sc[SCORE_BONUS]==='number'&&Number.isFinite(sc[SCORE_BONUS]))?sc[SCORE_BONUS]:0;
    return {count:vals.length,sum,avg5,bonus,base10:avg5*2,rating10:Math.min(10,Math.max(1,Math.round((avg5*2+bonus)*10)/10))};
  }
  function scoreBreakdown(t){ return t?'('+fmtScore(t.base10)+(t.bonus?' + '+fmtScore(t.bonus)+' Inspire':'')+')':''; }
  function scoresSave(id,sc){
    const d=scoresLoad(), clean={};
    SCORE_CRITERIA.forEach(c=>{if(typeof sc[c]==='number'&&Number.isFinite(sc[c]))clean[c]=sc[c];});
    if(Object.keys(clean).length) d[String(id)]=clean; else delete d[String(id)];
    saveJSON(SCORES_KEY,d);
  }
  // Writes the final numeric rating the same way the Library "Edit Rating" tool does
  function writeGameFields(id,fields){
    id=Number(id);
    if(userGames.some(x=>Number(x.id)===id)){const ug=userGames.find(x=>Number(x.id)===id);Object.assign(ug,fields);saveJSON(USERGAMES_KEY,userGames);}
    else{overrides[id]=Object.assign({},overrides[id]||{},fields);saveJSON(OVERRIDES_KEY,overrides);}
  }
  // A numeric rating (out of 10) also sets the Final Rating label automatically.
  // A game marked Nostalgic by hand keeps that label.
  function applyGameRating(id,n){
    id=Number(id);
    const fields={rating:n};
    const cur=GAMES.find(x=>Number(x.id)===id);
    const v=verdictFromRating(n);
    if(v && String(cur?.verdict||'')!=='NOSTALGIC') fields.verdict=v;
    writeGameFields(id,fields);
  }
  const fmtScore=n=>String(Math.round(n*10)/10);

  function numericGameRating(g){
    const n=Number(g?.rating);
    return Number.isFinite(n) && n>=1 && n<=10 ? n : null;
  }
  function ratingEmblem(g,extraClass=''){
    const n=numericGameRating(g);
    return `<div class="rating-emblem ${extraClass}" aria-label="Game rating ${n!=null?n:'not set'}">
      <span class="rating-circle">${n!=null?String(n).replace(/\.0$/,''):'—'}</span>
    </div>`;
  }


  /* ================= LIBRARY GAME TOOLS ================= */
  // الملاحظة محفوظة في نفس مفتاح الوسوم القديم (gameTags) عشان المزامنة بين الأجهزة تفضل شغالة؛ الوسوم القديمة بتتقرا كنص
  function gameNoteOf(id){const v=gameTags[id]; if(typeof v==='string')return v; if(Array.isArray(v))return v.join('، '); return '';}
  function gameToolData(g){
    const id=Number(g?.id);
    const records=getGamePlayRecords(id,g?.name).slice().sort((a,b)=>playDateKey(b).localeCompare(playDateKey(a)));
    return {id, records, note:gameNoteOf(id), favorite:favorites.has(id)};
  }
  function saveGameToolsState(){
    saveJSON(FAVORITES_KEY,[...favorites]);
    saveJSON(TAGS_KEY,gameTags);
  }
  function openGameTools(g, mode){
    const modal=document.getElementById('game-tools-modal'), body=document.getElementById('game-tools-body'), title=document.getElementById('game-tools-title');
    if(!modal||!body||!g)return;
    const d=gameToolData(g);
    title.textContent=`${g.name} — ${mode==='history'?'Game Session History':mode==='tags'?'Notes':mode==='rating'?'Edit Game Rating (1-10)':'Quick Actions'}`;
    const icons={favorite:'⭐',tags:'📝',history:'📜',play:'▶️',size:'💽'};
    const quick=`<div class="game-quick-actions">
      <button type="button" class="game-quick-btn ${d.favorite?'is-active':''}" data-tool="favorite"><span>${favStarSvg(d.favorite)}</span><b>Favorite</b></button>
      <button type="button" class="game-quick-btn" data-tool="tags"><span>${icons.tags}</span><b>Notes</b></button>
      <button type="button" class="game-quick-btn" data-tool="history"><span>${icons.history}</span><b>History</b></button>
      <button type="button" class="game-quick-btn" data-tool="play"><span>${icons.play}</span><b>Add Play Date</b></button>
      <button type="button" class="game-quick-btn" data-tool="size"><span>${icons.size}</span><b>Edit Size</b></button>
    </div>`;
    if(mode==='history'){
      body.innerHTML=quick+`<div class="game-tool-section"><div class="game-tool-section-title">Game Session History <span>${fmt(d.records.length)} sessions</span></div>
      ${d.records.length?`<div class="game-history-list">${d.records.map((r,i)=>`<div class="game-history-item">
        <div class="history-num">${i+1}</div><div class="history-main"><strong>${esc(r.start||'—')} → ${esc(r.end||'Playing Now')}</strong>
        <div class="history-meta"><span>Days: ${recordDays(r)!=null?fmt(recordDays(r)):'—'}</span><span>Screen: ${esc(r.screenType||'—')}</span><span>GPU: ${esc(r.gpu||'—')}</span><span>Resolution: ${esc(r.resolution||'—')}</span><span>Status: ${esc(r.playingState||r.status||'—')}</span></div></div>
      </div>`).join('')}</div>`:'<div class="empty-state">No play sessions recorded.</div>'}</div>`;
    } else if(mode==='tags'){
      body.innerHTML=quick+`<div class="game-tool-section"><div class="game-tool-section-title">Notes</div>
        <label class="tool-label">${esc(tr('ملاحظاتك عن اللعبة'))}</label><textarea id="tool-note-input" class="tool-input tool-note-input" rows="6" placeholder="${esc(tr('اكتب أي ملاحظة تحب تفتكرها عن اللعبة...'))}">${esc(d.note)}</textarea>
        <button type="button" class="tool-save-btn" id="tool-tags-save">💾 Save Note</button>
      </div>`;
    } else if(mode==='rating'){
      const n=numericGameRating(g), sc0=gameScores(d.id), t0=scoreTotals(sc0);
      body.innerHTML=quick+`<div class="game-tool-section"><div class="game-tool-section-title">Edit Game Rating (1-10)</div>
        <p class="tool-hint">Score each aspect out of 5. The total fills the final rating automatically. Inspire is added in full to the total (max 10).</p>
        <div class="score-grid">${SCORE_CRITERIA.map(c=>`<label class="score-cell"><span>${c}</span><input class="tool-input score-input" data-crit="${c}" type="number" inputmode="decimal" min="0" max="5" step="${c==='Inspire'?'0.1':'0.5'}" placeholder="0 - 5" value="${sc0[c]!=null?sc0[c]:''}"></label>`).join('')}</div>
        <div class="score-total">Total <b id="score-total-out">${t0?fmtScore(t0.rating10):'—'}</b> / 10 <small id="score-sum-out">${scoreBreakdown(t0)}</small></div>
        <label class="tool-label">Final rating (1-10)</label><input id="tool-rating-input" class="tool-input" type="number" inputmode="decimal" min="1" max="10" step="0.1" value="${n!=null?n:''}" placeholder="1 - 10">
        <button type="button" class="tool-save-btn" id="tool-rating-save">💾 Save Rating</button>
      </div>`;
    } else {
      body.innerHTML=quick+`<div class="game-tool-section"><div class="game-tool-section-title">Quick Actions</div><p class="tool-hint">Use the buttons above to manage this game.</p></div>`;
    }
    modal.hidden=false;
    body.querySelectorAll('[data-tool]').forEach(btn=>btn.addEventListener('click',()=>{
      const action=btn.dataset.tool;
      if(action==='favorite'){ favorites.has(d.id)?favorites.delete(d.id):favorites.add(d.id); saveGameToolsState(); renderResults(); openGameTools(g,'quick'); }
      if(action==='tags') openGameTools(g,'tags');
      if(action==='history') openGameTools(g,'history');
      if(action==='size') openSizeTool(g);
      if(action==='play') quickAddPlayDate(g);
    }));
    body.querySelector('#tool-tags-save')?.addEventListener('click',()=>{
      const note=(body.querySelector('#tool-note-input')?.value||'').trim();
      if(note) gameTags[d.id]=note; else delete gameTags[d.id];
      saveGameToolsState(); renderResultsKeepGame(d.id); showLibrarySaveSuccess(); openGameTools(GAMES.find(x=>Number(x.id)===d.id),'tags');
    });
    const critInputs=body.querySelectorAll('.score-input');
    const readCrit=()=>{const sc={}; critInputs.forEach(i=>{const raw=i.value.trim(); if(raw==='')return; const v=Number(raw); if(Number.isFinite(v)) sc[i.dataset.crit]=scoreRound(Math.min(5,Math.max(0,v)),i.dataset.crit);}); return sc;};
    const updTotal=setRating=>{
      const t=scoreTotals(readCrit()), out=body.querySelector('#score-total-out'), sumEl=body.querySelector('#score-sum-out'), ri=body.querySelector('#tool-rating-input');
      if(out) out.textContent=t?fmtScore(t.rating10):'—';
      if(sumEl) sumEl.textContent=scoreBreakdown(t);
      if(setRating && t && ri) ri.value=t.rating10;
    };
    critInputs.forEach(i=>i.addEventListener('input',()=>updTotal(true)));
    body.querySelector('#tool-rating-save')?.addEventListener('click',()=>{
      const sc=readCrit(), tot=scoreTotals(sc);
      scoresSave(d.id,sc);
      const raw=String(body.querySelector('#tool-rating-input')?.value??'').trim();
      let n=raw===''?null:Number(raw);
      if(n==null) n=tot?tot.rating10:null;
      n=Number.isFinite(n)?Math.min(10,Math.max(1,Math.round(n*10)/10)):null;
      applyGameRating(d.id,n);
      rebuildGamesArray(); renderResultsKeepGame(d.id);
      showLibrarySaveSuccess(); openGameTools(GAMES.find(x=>Number(x.id)===d.id),'quick');
    });
  }
  function closeGameTools(){const m=document.getElementById('game-tools-modal');if(m)m.hidden=true;}
  function openSizeTool(g){
    const modal=document.getElementById('game-tools-modal'), body=document.getElementById('game-tools-body'), title=document.getElementById('game-tools-title');
    if(!modal||!body)return;
    title.textContent=`${g.name} — Edit Size`;
    const bytes=bytesFromGB(sizeValueGB(g));
    body.innerHTML=`<div class="game-tool-section size-tool"><div class="game-tool-section-title">Edit Game Size</div>
      <label class="tool-label">Size in Bytes</label><input id="tool-size-bytes" class="tool-input tool-bytes-input" inputmode="numeric" value="${fmtBytes(bytes)}" autocomplete="off">
      <div class="size-live-convert"><span>GB</span><strong id="tool-size-gb">${gbFromBytes(bytes).toFixed(2)} GB</strong></div>
      <button type="button" class="tool-save-btn" id="tool-size-save">💾 Save Size</button>
      <p class="tool-hint">Enter bytes and the GB value updates automatically. The saved value replaces the old size in Library and Sizes.</p></div>`;
    modal.hidden=false;
    const inp=body.querySelector('#tool-size-bytes'), out=body.querySelector('#tool-size-gb');
    inp?.addEventListener('input',()=>{inp.value=inp.value.replace(/\D/g,'').replace(/\B(?=(\d{3})+(?!\d))/g,','); if(out)out.textContent=gbFromBytes(inp.value).toFixed(2)+' GB';});
    body.querySelector('#tool-size-save')?.addEventListener('click',()=>{
      const gb=gbFromBytes(inp?.value||0);
      sizeOverrides[g.id]=gb; saveJSON(SIZE_OVERRIDES_KEY,sizeOverrides);
      const gg=GAMES.find(x=>Number(x.id)===Number(g.id)); if(gg)gg.sizeGB=gb;
      renderResultsKeepGame(g.id); try{renderSizesTab();}catch(e){}
      showLibrarySaveSuccess(); openGameTools(g,'quick');
    });
  }
  function quickAddPlayDate(g){
    closeGameTools();
    const nav=document.querySelector('.tabnav-btn[data-tab="dates-section"]');
    if(nav){nav.click(); requestAnimationFrame(()=>{
      const add=document.getElementById('date-add-btn'); if(add)add.click();
      setTimeout(()=>{const s=document.getElementById('new-date-game-search'); if(s){s.value=g.name;s.dispatchEvent(new Event('input',{bubbles:true}));const first=document.querySelector('#new-date-game-results .dt-game-result'); if(first)first.click();}},80);
    });}
  }
  function installGameToolModal(){
    document.getElementById('game-tools-close')?.addEventListener('click',closeGameTools);
    document.getElementById('game-tools-modal')?.addEventListener('click',e=>{if(e.target.id==='game-tools-modal')closeGameTools();});
  }

  function renderResults(){
    let list = getFiltered();
    // Nothing starts with the typed letters? Fall back to matching it anywhere
    // in the name instead of showing an empty list.
    if(!list.length && (state.searchName||'').trim()) list = getFiltered('contains');
    document.getElementById('result-count').innerHTML = `<b>${fmt(list.length)}</b> لعبة من أصل ${fmt(GAMES.length)}`;
    list = sortList(list);
    const totalPages = Math.max(1, Math.ceil(list.length / state.pageSize));
    if(state.page > totalPages) state.page = totalPages;
    const start = (state.page-1)*state.pageSize; const pageItems = list.slice(start, start+state.pageSize);
    const container = document.getElementById('results-list');
    if(!pageItems.length){container.innerHTML=`<div class="empty-state">لا توجد ألعاب مطابقة لهذا البحث أو الفلاتر المحددة.</div>`;}
    else {
      const RANKS=gvGlobalRanks();
      container.innerHTML=pageItems.map((g,i)=>{
        const tags=[]; if(g.gameplay)tags.push('طور لعب مميز');if(g.graphic)tags.push('جرافيك مميز');if(g.world)tags.push('عالم مفتوح مميز');if(g.theme)tags.push('أجواء مميزة');if(g.story)tags.push('قصة مميزة');if(g.bugs)tags.push('بها أعطال');
        const isOpen=state.expandedId===g.id; const last=latestPlayDate(g.id,g.name); const libraryState=derivedLibraryPlayingState(g);
        return `<div class="g-row ${isOpen?'open':''}" data-id="${g.id}">
          ${g.verdict?`<span class="g-rating ${verdictBadgeClass(g.verdict)}" title="${esc(tr(VERDICT_LABEL[g.verdict]||g.verdict))}" aria-label="${esc(tr(VERDICT_LABEL[g.verdict]||g.verdict))}"><span class="g-rating-label">${esc(VERDICT_LABEL[g.verdict]||g.verdict)}</span><span class="g-rating-stars">${'★'.repeat({'Bad':1,'Not-Bad':2,'Good':3,'Very-Good':4,'Great':5,'NOSTALGIC':6,'Epic-9':7,'Legendary':8}[g.verdict]||0)}</span>${ratingEmblem(g,'rating-emblem-collapsed')}</span>`:''}
          <div class="g-row-top"><img class="g-thumb" data-cover-id="${g.id}" loading="lazy" decoding="async" src="${coverSvgDataUri(g)}" onerror="this.onerror=null;this.src='assets/new-badge.png'" alt=""><div class="g-idx">${fmt(start+i+1)}</div><div class="g-name">${gameNameLink(g.name, 'library-game-name')}${isNewLibraryGame(g)?` <img class="library-new-badge" src="assets/new-badge.png" alt="New">`:''}${g.series&&g.series!==g.name?`<span class="g-series">${esc(SERIES_LABEL[g.series]||g.series)}</span>`:''}</div><div class="g-badges">${RANKS[String(g.id)]?`<span class="badge rank-badge" title="${esc(tr('ترتيب اللعبة في Ranking'))}">🏆 <b class="rank-num">${fmt(RANKS[String(g.id)])}</b></span>`:''}${g.genre?`<span class="badge">${esc(g.genre)}</span>`:''}${g.hdd?`<span class="badge hdd">${esc(g.hdd)}</span>`:''}${g.year?`<span class="badge year">${g.year}</span>`:''}${g.sizeGB?`<span class="badge size">${fmt(g.sizeGB,1)} GB</span>`:''}${getGamePlayCount(g.id,g.name)?`<span class="badge play-count-badge">🎮 ${fmt(getGamePlayCount(g.id,g.name))} مرة</span>`:''}${libraryState?`<span class="badge ${stateBadgeClass(libraryState)}">${STATE_LABEL[libraryState]||libraryState}</span>`:''}${g.verdict?`<span class="badge ${verdictBadgeClass(g.verdict)}">${VERDICT_LABEL[g.verdict]||g.verdict}</span>`:''}</div></div>
          <div class="g-detail">
            <div class="g-detail-cover"><img class="game-cover-real" data-cover-id="${g.id}" loading="lazy" decoding="async" src="${coverSvgDataUri(g)}" onerror="this.onerror=null;this.src='assets/new-badge.png'" alt=""><div class="cover-tools"><label class="icon-btn cover-upload-label" title="${g.cover?tr('تحديث الصورة'):tr('إضافة صورة')}">🖼️<input type="file" accept="image/*" class="cover-upload" data-id="${g.id}" hidden></label>${g.cover?`<button type="button" class="icon-btn cover-remove" data-id="${g.id}" title="${tr('حذف الصورة')}">🗑️</button>`:''}</div></div>
            <div class="g-detail-fields">
              <div><span class="dk">${tr('السلسلة')}</span><span class="dv">${esc(SERIES_LABEL[g.series]||g.series||'—')}</span></div>
              <div><span class="dk">${tr('تاريخ الإصدار')}</span><span class="dv">${esc(g.releaseDate||'—')}</span></div>
              <div><span class="dk">${tr('نوع النسخة')}</span><span class="dv">${esc(g.versionType||'—')}</span></div>
              <div><span class="dk">${tr('الهارد')}</span><span class="dv">${esc(g.hdd||'—')}</span></div>
              <div><span class="dk">${tr('الشركة المطوّرة')}</span><span class="dv">${esc(g.developer||'—')}</span></div>
              <div><span class="dk">${tr('System')}</span><span class="dv">${esc(g.system||'—')}</span></div>
              <div><span class="dk">${tr('الشخصية Home')}</span><span class="dv">${esc(g.mainChar||'—')}</span></div>
              <div><span class="dk">${tr('المنظور')}</span><span class="dv">${esc(PERSP_LABEL[g.perspective]||g.perspective||'—')}</span></div>
              <div><span class="dk">${tr('نوع الإصدار')}</span><span class="dv">${esc(g.rem||'—')}</span></div>
              <div class="last-played-detail"><span class="dk">${tr('آخر تاريخ لعب')}</span><span class="dv last-played-value">${esc(last||'—')}${last&&daysSinceLastPlayed(last)!=null?`<span class="last-played-days" title="${esc(tr('عدد الأيام منذ آخر لعب'))}">${fmt(daysSinceLastPlayed(last))} ${esc(tr('يوم'))}</span>`:''}</span></div>
              <div><span class="dk">${tr('عدد مرات اللعب')}</span><span class="dv">${fmt(getGameDonePlayCount(g.id,g.name))}</span></div>
              <div><span class="dk">${tr('الدعم العربي')}</span><span class="dv">${esc(ARABIC_LABEL[g.arabic]||g.arabic||'—')}</span></div>
              <div><span class="dk">${tr('إصدار اللعبة')}</span><span class="dv">${esc(g.gameVersion||'—')}</span></div>
              ${libDateRow('تاريخ الإضافة للمكتبة',g.createdAt||g.addedAt||g.dateAdded)}
              ${libDateRow('آخر تعديل في المكتبة',g.editedAt)}
              <div><span class="dk">${tr('اختيار مفضّل')}</span><span class="dv">${g.goty==='Y'?tr('نعم'):tr('لا')}</span></div>
              <div><span class="dk">${tr('وقت التثبيت')}</span><span class="dv">${esc(g.installTime||'—')}</span></div>
              ${tags.length?`<div class="tag-strip">${tags.map(t=>`<span class="tag-pill">${esc(tr(t))}</span>`).join('')}</div>`:''}${gameNoteOf(g.id)?`<div class="game-note-box"><span class="dk">📝 ${tr('ملاحظات')}</span><div class="game-note-text">${esc(gameNoteOf(g.id))}</div></div>`:''}
            </div>${ratingEmblem(g,'rating-emblem-expanded')}
          </div>
          <div class="library-card-actions">
            <button type="button" class="game-quick-inline ${favorites.has(Number(g.id))?'is-favorite':''}" data-tool-inline="favorite" title="Favorite" aria-pressed="${favorites.has(Number(g.id))?'true':'false'}">${favStarSvg(favorites.has(Number(g.id)))} <span>Favorite</span></button>
            <button type="button" class="game-quick-inline" data-tool-inline="tags" title="Notes">📝 <span>Notes</span></button>
            <button type="button" class="game-quick-inline" data-tool-inline="history" title="History">📜 <span>History</span></button>
            <button type="button" class="game-quick-inline" data-tool-inline="play" title="Add Play Date">▶️ <span>Add Play Date</span></button>
            <button type="button" class="game-quick-inline" data-tool-inline="size" title="Edit Size">💽 <span>Edit Size</span></button>
            <button type="button" class="icon-btn edit-game" title="${tr('تحديث بيانات اللعبة')}" aria-label="${tr('تحديث بيانات اللعبة')}">✏️</button>
            <button type="button" class="icon-btn save-game" title="${tr('حفظ')}" aria-label="${tr('حفظ')}">💾</button>
            <button type="button" class="icon-btn delete-game" title="${tr('حذف اللعبة بالكامل')}" aria-label="${tr('حذف اللعبة بالكامل')}">🗑️</button>
          </div>
          ${editGameHtml(g)}
        </div>`;
      }).join('');
      container.querySelectorAll('.g-row').forEach(row=>row.addEventListener('click',e=>{if(e.target.closest('.cover-upload-label,.cover-remove,.library-card-actions,.game-edit-panel,.game-name-link'))return;const id=Number(row.dataset.id);state.expandedId=state.expandedId===id?null:id;row.classList.toggle('open');}));
      container.querySelectorAll('.edit-game').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();const row=btn.closest('.g-row');row.classList.add('open');snapshotGameEditRow(row);setGameEditMode(row,true);row.querySelector('[data-edit-field]')?.focus();}));
      container.querySelectorAll('.save-game').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();const row=btn.closest('.g-row');if(!row.classList.contains('editing')){setGameEditMode(row,true);return;}saveGameEdits(Number(row.dataset.id),row);}));
      container.querySelectorAll('.delete-game').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();deleteGameCompletely(Number(btn.closest('.g-row').dataset.id));}));
      container.querySelectorAll('[data-tool-inline]').forEach(btn=>btn.addEventListener('click',e=>{
        e.stopPropagation();
        const g=GAMES.find(x=>Number(x.id)===Number(btn.closest('.g-row')?.dataset.id)); if(!g)return;
        const action=btn.dataset.toolInline;
        if(action==='favorite'){favorites.has(Number(g.id))?favorites.delete(Number(g.id)):favorites.add(Number(g.id));saveGameToolsState();renderResults();return;}
        openGameTools(g,action==='history'?'history':action==='tags'?'tags':'quick');
      }));
      container.querySelectorAll('[data-add-field]').forEach(btn=>btn.addEventListener('click',e=>{
        e.stopPropagation();
        const key=btn.dataset.addField;
        const val=prompt(tr('أدخل شخصية رئيسية جديدة:'));
        if(!val||!val.trim())return;
        const trimmed=val.trim();
        const select=btn.closest('.game-edit-field')?.querySelector(`select[data-edit-field="${key}"]`);
        if(!select)return;
        if(![...select.options].some(o=>o.value===trimmed)){
          const opt=document.createElement('option'); opt.value=trimmed; opt.textContent=trimmed; select.appendChild(opt);
        }
        select.value=trimmed;
      }));
      container.querySelectorAll('.cancel-edit').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();const row=btn.closest('.g-row');restoreGameEditRow(row);setGameEditMode(row,false);renderResults();}));
      container.querySelectorAll('.save-edit').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();const row=btn.closest('.g-row');saveGameEdits(Number(row.dataset.id),row);}));
      container.querySelectorAll('[data-edit-field]').forEach(el=>{el.addEventListener('click',e=>{if(el.readOnly||el.disabled){e.preventDefault();e.stopPropagation();}});});
      container.querySelectorAll('.g-row.editing').forEach(row=>{ if(!row.dataset.editSnapshot) snapshotGameEditRow(row); });
      container.querySelectorAll('.cover-upload').forEach(inp=>inp.addEventListener('change',e=>{const id=Number(inp.dataset.id),file=inp.files?.[0];if(!file)return;const r=new FileReader();r.onload=()=>compressCover(r.result,data=>{if(!data)return;persistCoverOverride(id,data);const g=GAMES.find(x=>x.id===id);if(g)g.cover=data;renderResults();startDynamicBackground();});r.readAsDataURL(file);}));
      container.querySelectorAll('.cover-remove').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();const id=Number(btn.dataset.id);removeCoverOverride(id);const g=GAMES.find(x=>x.id===id);if(g)delete g.cover;renderResults();startDynamicBackground();}));
      scheduleOnlineCovers(pageItems);
    }
    renderPager(totalPages);
  }

  function renderPager(totalPages){
    const pager = document.getElementById('pager');
    if(totalPages<=1){ pager.innerHTML=''; return; }
    let html = '';
    html += `<button ${state.page===1?'disabled':''} data-p="${state.page-1}">السابق</button>`;
    const windowSize = 5;
    let startP = Math.max(1, state.page - Math.floor(windowSize/2));
    let endP = Math.min(totalPages, startP + windowSize - 1);
    startP = Math.max(1, endP - windowSize + 1);
    for(let p=startP; p<=endP; p++){
      html += `<button class="${p===state.page?'active':''}" data-p="${p}">${p}</button>`;
    }
    html += `<button ${state.page===totalPages?'disabled':''} data-p="${state.page+1}">التالي</button>`;
    html += `<button ${state.page===totalPages?'disabled':''} data-p="${totalPages}" title="آخر صفحة">الأخير</button>`;
    pager.innerHTML = html;
    pager.querySelectorAll('button[data-p]').forEach(btn=>{
      btn.addEventListener('click', ()=>{
        state.page = parseInt(btn.getAttribute('data-p'));
        renderResults();
        document.getElementById('library-section').scrollIntoView({behavior:'smooth', block:'start'});
      });
    });
  }

  function initLibraryControls(){
    const sortEl=document.getElementById('sort-select');
    const pageEl=document.getElementById('page-size-select');
    if(sortEl && sortEl.dataset.bound!=='1'){
      sortEl.dataset.bound='1';
      sortEl.value=state.sort;
      sortEl.addEventListener('change',()=>{
        state.sort=sortEl.value || 'name-asc';
        state.page=1;
        renderResults();
      });
    }
    if(document.documentElement.dataset.libraryEditEscBound!=='1'){
      document.documentElement.dataset.libraryEditEscBound='1';
      document.addEventListener('keydown',(e)=>{
        if(e.key!=='Escape') return;
        const row=document.querySelector('#results-list .g-row.editing');
        if(!row) return;
        e.preventDefault();
        e.stopPropagation();
        restoreGameEditRow(row);
        setGameEditMode(row,false);
        renderResults();
      },true);
    }
    if(pageEl && pageEl.dataset.bound!=='1'){
      pageEl.dataset.bound='1';
      pageEl.value=String(state.pageSize);
      pageEl.addEventListener('change',()=>{
        const n=parseInt(pageEl.value,10);
        state.pageSize=Number.isFinite(n)&&n>0?n:20;
        state.page=1;
        renderResults();
      });
    }
  }

  /* ================= TABS ================= */
  function initTabs(){
    const navBtns=[...document.querySelectorAll('.tabnav-btn')];
    const pages=[...document.querySelectorAll('.tab-page')];
    const setPageMode=(target)=>{
      const isHome=target==='dashboard-section';
      document.body.classList.toggle('tab-home-mode',isHome);
      document.body.classList.toggle('tab-fullscreen-mode',!isHome);
      document.documentElement.classList.toggle('tab-home-mode',isHome);
      document.documentElement.classList.toggle('tab-fullscreen-mode',!isHome);
    };
    setPageMode(document.querySelector('.tab-page.active')?.id || 'dashboard-section');
    const rendered=new Set(['dashboard-section','drives-section']);
    function renderTab(id){
      if(id==='drives-section'){ try{renderDrives();}catch(e){} return; } // دايمًا نحدّث Drives من أحدث أحجام Sizes
      if(rendered.has(id)) return;
      rendered.add(id);
      if(id==='library-section'){ initLibrarySearch(); initLibraryControls(); renderFilters(); renderResults(); }
      else if(id==='sizes-section') renderSizesTab();
      else if(id==='dates-section') renderDatesTab();
      else if(id==='reports-section') { if(typeof renderReport==='function') { rendered.delete(id); renderReport(); } }
    }
    navBtns.forEach(btn=>btn.addEventListener('click',(ev)=>{
      const target=btn.dataset.tab;
      if(!target) return;
            navBtns.forEach(b=>b.classList.toggle('active',b===btn));
      pages.forEach(p=>p.classList.toggle('active',p.id===target));
      setPageMode(target);
      requestAnimationFrame(()=>renderTab(target));
      window.scrollTo({top:0,behavior:'auto'});
    }));
    window.__renderActiveTab=()=>{const id=document.querySelector('.tab-page.active')?.id;if(id)renderTab(id);};
  }

  /* ================= ADD GAME TAB ================= */
  function uniqueValues(key){
    if(key==='verdict'){ const extra=new Set(); GAMES.forEach(g=>{ if(g.verdict && !VERDICT_ORDER.includes(String(g.verdict))) extra.add(String(g.verdict)); }); return VERDICT_ORDER.concat(Array.from(extra)); }
    const set = new Set();
    GAMES.forEach(g=>{ if(g[key]!=null && g[key]!=='') set.add(String(g[key])); });
    // الهاردات اللي اتضافت من تبويب Drives تظهر في قايمة الهارد حتى لو لسه مفيهاش ألعاب
    if(key==='hdd') Object.keys(capacities||{}).forEach(d=>{ if(d && !hiddenDrives.has(String(d))) set.add(String(d)); });
    return Array.from(set).sort((a,b)=>a.localeCompare(b));
  }

  const SELECT_FIELDS = [
    {key:'system', label:'System', options:SYSTEM_OPTIONS},
    {key:'series', label:'السلسلة'},
    {key:'genre', label:'النوع'},
    {key:'hdd', label:'الهارد'},
    {key:'developer', label:'الشركة المطوّرة'},
    {key:'mainChar', label:'الشخصية Home'},
    {key:'playingState', label:'Playing State', map:STATE_LABEL},
    {key:'verdict', label:'Final Rating', map:VERDICT_LABEL},
    {key:'perspective', label:'المنظور', map:PERSP_LABEL},
    {key:'versionType', label:'نوع النسخة'},
    {key:'rem', label:'نوع الإصدار (Remaster/Remake)'},
    {key:'ramadan', label:'رمضان'},
    {key:'arabic', label:'الدعم العربي', map:ARABIC_LABEL},
    {key:'goty', label:'اختيار مفضّل (GOTY)', map:{Y:'نعم', N:'لا'}},
    {key:'ledTv', label:'شوهدت على LED TV'},
    {key:'gameVersion', label:'إصدار اللعبة'},
    {key:'installTime', label:'وقت التثبيت'},
  ];

  function formText(ar,en){return lang==='en'?en:ar;}
  // الحقول الظاهرة في نافذة Add Game بالترتيب المطلوب (الاسم أولًا، ثم هذه، ثم Release Date ثم Size بالبايت)
  const AG_FIELD_ORDER=['series','genre','hdd','developer','playingState','perspective','versionType','rem','arabic','gameVersion'];
  const AG_LABELS={versionType:['نوع النسخة (الموقع)','Version Type (Site)']};
  function renderAddGameForm(){
    const wrap = document.getElementById('addgame-form-wrap') || document.getElementById('library-add-game-wrap');
    const selectsHtml = AG_FIELD_ORDER.map(k=>SELECT_FIELDS.find(f=>f.key===k)).filter(Boolean).map(f=>{
      const opts = Array.isArray(f.options) ? f.options : uniqueValues(f.key);
      const optionsHtml = opts.map(v=>`<option value="${esc(v)}">${esc(f.map && f.map[v] ? f.map[v] : v)}</option>`).join('');
      return `
      <div class="ag-field">
        <label>${esc(AG_LABELS[f.key]?formText(AG_LABELS[f.key][0],AG_LABELS[f.key][1]):formText(f.label,I18N[f.label]||f.label))}</label>
        <div class="select-with-plus"><select id="ag-${f.key}" class="ag-select">
          <option value="">${f.key==='series'?'— Choose series —':'— None —'}</option>
          ${optionsHtml}
        </select><button type="button" class="plus-btn ag-plus" data-key="${f.key}" title="${formText('إضافة قيمة جديدة','Add New Value')}">＋</button></div>
        <div id="ag-${f.key}-custom-wrap" class="ag-custom-wrap" style="display:none;"><input type="text" id="ag-${f.key}-custom" placeholder="${formText('اكتب القيمة الجديدة','Enter new value')}"><button type="button" class="plus-btn ag-save-custom" data-key="${f.key}">${formText('حفظ','Save')}</button></div>
      </div>`;
    }).join('');

    wrap.innerHTML = `
      <div class="ag-banner" id="ag-banner"></div>
      <div class="ag-grid">
        <div class="ag-field ag-wide">
          <label>${formText('اسم اللعبة *','Game Name *')}</label>
          <input type="text" id="ag-name" placeholder="Example: RESIDENT EVIL 2">
        </div>
        ${selectsHtml}
        <div class="ag-field">
          <label>${formText('تاريخ الإصدار','Release Date')}</label>
          <input type="date" id="ag-releaseDate">
        </div>
        <div class="ag-field">
          <label>${formText('الحجم (بالبايت)','Size (Bytes)')}</label>
          <input type="text" inputmode="numeric" autocomplete="off" id="ag-sizeBytes" placeholder="${formText('مثال: 46428596470','e.g. 46428596470')}">
          <small id="ag-size-hint" class="ag-size-hint"></small>
        </div>
      </div>
      <div class="ag-actions">
        <button type="button" class="ag-submit" id="ag-submit">${formText("إضافة اللعبة للمكتبة","Add Game to Library")}</button>
        <button type="button" class="ag-reset" id="ag-reset">${formText("إعادة تعيين","Reset")}</button>
      </div>
    `;

    document.querySelectorAll('.ag-plus').forEach(btn=>btn.addEventListener('click',()=>{const key=btn.dataset.key;const wrap=document.getElementById(`ag-${key}-custom-wrap`);wrap.style.display='flex';document.getElementById(`ag-${key}-custom`).focus();}));
    document.querySelectorAll('.ag-save-custom').forEach(btn=>btn.addEventListener('click',()=>{const key=btn.dataset.key;const inp=document.getElementById(`ag-${key}-custom`);const v=inp.value.trim();if(!v)return;const sel=document.getElementById(`ag-${key}`);const opt=document.createElement('option');opt.value=v;opt.textContent=v;sel.appendChild(opt);sel.value=v;document.getElementById(`ag-${key}-custom-wrap`).style.display='none';}));
    document.getElementById('ag-submit').addEventListener('click', submitNewGame);
    document.getElementById('ag-reset').addEventListener('click',()=>{renderAddGameForm();try{applyLanguage();}catch(e){}const n=document.getElementById('ag-name');if(n)n.focus();});
    const sizeInp=document.getElementById('ag-sizeBytes'), sizeHint=document.getElementById('ag-size-hint');
    sizeInp.addEventListener('input',()=>{
      const digits=sizeInp.value.replace(/[^\d]/g,'');
      sizeInp.value=digits?Number(digits).toLocaleString('en-US'):'';
      sizeHint.textContent=digits?('≈ '+gbFromBytes(digits).toFixed(2)+' GB'):'';
    });
  }

  function fieldValue(key){
    const sel = document.getElementById(`ag-${key}`);
    if(!sel) return null;
    if(sel.value==='__new__'){
      const custom = document.getElementById(`ag-${key}-custom`);
      const v = custom ? custom.value.trim() : '';
      return v || null;
    }
    return sel.value || null;
  }

  function submitNewGame(){
    const name = document.getElementById('ag-name').value.trim();
    const banner = document.getElementById('ag-banner');
    if(!name){
      banner.className = 'ag-banner ag-banner-error';
      banner.textContent = 'من فضلك اكتب اسم اللعبة أولاً.';
      return;
    }
    const selectedSeries = fieldValue('series');
    const releaseDate = document.getElementById('ag-releaseDate').value || null;
    const startDate = null;
    const endDate = null;
    const sizeBytes = parseBytes(document.getElementById('ag-sizeBytes').value);
    const deletedIds = loadJSON('mostafa_pc_deleted_games_v1', []).map(Number);
    const allIds = BASE_GAMES.map(g=>g.id||0).concat(userGames.map(g=>g.id||0)).concat(deletedIds);
    const maxId = allIds.reduce((m,id)=>Math.max(m,id), 0);

    const newGame = {
      id: maxId+1,
      name: name,
      system: fieldValue('system'),
      createdAt: new Date().toISOString(),
      series: fieldValue('series'),
      rem: fieldValue('rem'),
      versionType: fieldValue('versionType'),
      releaseDate: releaseDate,
      hdd: fieldValue('hdd'),
      sizeGB: sizeBytes ? gbFromBytes(sizeBytes) : 0,
      playingState: fieldValue('playingState'),
      mainChar: fieldValue('mainChar'),
      startDate: startDate,
      endDate: endDate,
      days: computeDays(startDate, endDate),
      ledTv: fieldValue('ledTv'),
      ramadan: fieldValue('ramadan'),
      verdict: fieldValue('verdict'),
      genre: fieldValue('genre'),
      perspective: fieldValue('perspective'),
      developer: fieldValue('developer'),
      gameVersion: fieldValue('gameVersion'),
      goty: fieldValue('goty'),
      arabic: fieldValue('arabic'),
      year: releaseDate ? parseInt(releaseDate.slice(0,4)) : null,
      installTime: fieldValue('installTime'),
      age: computeAge(releaseDate),
      gameplay: document.getElementById('ag-gameplay')?.checked ? 1 : 0,
      graphic: document.getElementById('ag-graphic')?.checked ? 1 : 0,
      world: document.getElementById('ag-world')?.checked ? 1 : 0,
      theme: document.getElementById('ag-theme')?.checked ? 1 : 0,
      story: document.getElementById('ag-story')?.checked ? 1 : 0,
      bugs: document.getElementById('ag-bugs')?.checked ? 1 : 0
    };

    userGames.push(newGame);
    saveJSON(USERGAMES_KEY, userGames);
    rebuildGamesArray();
    rebuildNormalizedMaps();

    renderHeroStats();


  renderDashboard();
    renderDrives();
    renderFilters();
    renderResults();
    renderAddGameForm();

    const freshBanner = document.getElementById('ag-banner');
    freshBanner.className = 'ag-banner ag-banner-ok';
    freshBanner.textContent = `تمت إضافة "${name}" إلى Library بنجاح.`;

    const addModal=document.getElementById('library-add-game-modal');
    if(addModal) addModal.style.display='none';
    const addWrap=document.getElementById('library-add-game-wrap');
    if(addWrap) addWrap.innerHTML='';
  }

  // ===== Home Live Digital + Analog Clock — Option 02 =====
  function initHomeLiveClock(){
    const root=document.getElementById('home-clock-dual');
    if(!root || root.dataset.clockReady==='1') return;
    root.dataset.clockReady='1';
    const digital=document.getElementById('home-clock-time');
    const dateEl=document.getElementById('home-clock-date');
    const hourHand=root.querySelector('.clock-hour');
    const minuteHand=root.querySelector('.clock-minute');
    const secondHand=root.querySelector('.clock-second');
    const pad=n=>String(n).padStart(2,'0');
    const update=()=>{
      const d=new Date();
      const h=d.getHours(), m=d.getMinutes(), s=d.getSeconds();
      const hh=(h%12)||12;
      if(digital) digital.textContent=(localStorage.getItem('gameVault_lang_v1')==='ar')?`${pad(hh)}:${pad(m)} ${h>=12?'م':'ص'}`.replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]):`${pad(hh)}:${pad(m)} ${h>=12?'PM':'AM'}`;
      if(dateEl) dateEl.textContent=d.toLocaleDateString(localStorage.getItem('gameVault_lang_v1')==='ar'?'ar-EG':'en-US',{weekday:'short',day:'2-digit',month:'short',year:'numeric'});
      const hourDeg=(h%12)*30 + m*.5 + s/120;
      const minuteDeg=m*6 + s*.1;
      const secondDeg=s*6;
      if(hourHand) hourHand.style.transform=`translateX(-50%) rotate(${hourDeg}deg)`;
      if(minuteHand) minuteHand.style.transform=`translateX(-50%) rotate(${minuteDeg}deg)`;
      if(secondHand) secondHand.style.transform=`translateX(-50%) rotate(${secondDeg}deg)`;
    };
    update();
    root._clockTimer=setInterval(update,1000);
  }
  initHomeLiveClock();

  /* ================= DATE OPTION LISTS ================= */
  const DATE_OPTIONS_STORE='mostafa_pc_date_options_v1';
  window.getEditableOptions=function(kind,current){
    const defaults={
      screen:['First Old Screen','IBM Screen','Toshiba Screen','NIKAI Screen 42','SAMSUNG 55','Lenovo Screen','Panasonic 4K (55)','BenQ-1080P','NIKAI 4K (70)'],
      device:['PC','Laptop','PS4','PS5','Xbox One','Xbox Series X/S','Nintendo Switch','Steam Deck'],
      gpu:['Pc Old (  The First Pc )','PC Mine','Toshiba Laptop','Laptop Lenovo (GTX 1060)','PS4','New Pc (RTX 3060)','Company PC','Laptop Lenovo (Intel HD630)'],
      resolution:['480P','720P','1080P','1440P','4k']
    };
    const saved=loadJSON(DATE_OPTIONS_STORE,{screen:[],device:[],gpu:[],resolution:[]});
    // Resolution is intentionally restricted to the five approved values only.
    if(kind==='resolution') return defaults.resolution.slice();
    const arr=[...(defaults[kind]||[]),...(saved[kind]||[])];
    if(current && !arr.includes(current))arr.push(current);
    return [...new Set(arr.filter(Boolean))];
  };
  window.addDateOption=function(kind){
    if(kind==='resolution'){
      alert(lang==='en'?'Resolution choices are limited to: 480P, 720P, 1080P, 1440P, 4k':'اختيارات الدقة محددة فقط بـ: 480P, 720P, 1080P, 1440P, 4k');
      return;
    }
    const labels={screen:'نوع الشاشة',device:'الجهاز',gpu:'كارت الشاشة',resolution:'الدقة'};
    const enLabels={screen:'Screen Type',device:'Device',gpu:'Graphics Card',resolution:'Resolution'};
    const val=prompt(lang==='en'?('Enter new '+enLabels[kind]+':'):('أدخل '+labels[kind]+' الجديدة:'));
    if(!val || !val.trim())return;
    const saved=loadJSON(DATE_OPTIONS_STORE,{screen:[],device:[],gpu:[],resolution:[]});
    saved[kind]=[...(saved[kind]||[]),val.trim()];
    saved[kind]=[...new Set(saved[kind])];
    saveJSON(DATE_OPTIONS_STORE,saved);
    renderDatesTab();
  };
  window.makeOptionControl=function(kind,value,field,id,locked){
    const opts=getEditableOptions(kind,value);
    const addTitle=lang==='en'?'Add new value':'إضافة قيمة جديدة';
    const dis=locked?' disabled':'';
    const safeValue=String(value||'');
    return '<div class="side-select"><select class="dt-choice-select" data-field="'+field+'" data-id="'+id+'" data-editable-lock="1"'+dis+'>'+
      '<option value="">— اختر من القائمة —</option>'+opts.map(o=>'<option '+(String(o)===safeValue?'selected':'')+' value="'+esc(o)+'">'+esc(o)+'</option>').join('')+
      '</select><button type="button" class="dt-option-add" '+(locked?'disabled':'')+' title="'+addTitle+'" aria-label="'+addTitle+'" onclick="addDateOption(\''+kind+'\')">＋</button></div>';
  };

  /* ================= DATES TAB ================= */
  let datesSearch='';
  let datesYearFilter='';
  let datesMonthFilter='';
  let datesScreenFilter='';
  let datesResolutionFilter='';
  let datesStatusFilter='';
  const datesSelectedRids=new Set();
  const datesBulkSnapshots=new Map();
  let datesBulkEditing=false;
  const normDateSearch=s=>String(s||'').replace(/[\u00A0\u2000-\u200B]/g,' ').replace(/[ًٌٍَُِّْـ]/g,'').replace(/\s+/g,' ').trim().toLocaleLowerCase('ar');
  function ensureDateRecords(){
    // v4 is intentionally independent from all previous broken date stores.
    // A null store means first initialization: load ALL original Excel play logs.
    // An empty array is a valid user state after deleting every record and must NOT
    // be repopulated on every render.
    if(dateRecords === null || dateRecords === undefined || !Array.isArray(dateRecords)){
      const source=Array.isArray(PLAY_LOGS) ? PLAY_LOGS : [];
      dateRecords=source.map((r,i)=>{
        const g=GAMES.find(x=>normDateSearch(x.name)===normDateSearch(r.name));
        return {
          rid:'excel-'+String(r.n||i+1),
          gameId:g ? Number(g.id) : null,
          name:String(r.name||''),
          start:r.start||null,
          end:r.end||null,
          days:(r.days!=='' && r.days!=null) ? Number(r.days) : computeDays(r.start,r.end),
          screenType:r.screenType||'',
          device:r.device||'',
          gpu:r.gpu||'',
          resolution:r.resolution||'',
          playingState:derivePlayingState(r.start||null,r.end||null,''),
          status:derivePlayingState(r.start||null,r.end||null,'')
        };
      });
      saveDateRecords();
    } else {
      // Keep the Excel "Playing State" synchronized for every original Excel row.
      // This also upgrades records already saved in localStorage by older versions.
      const byN=new Map((Array.isArray(PLAY_LOGS)?PLAY_LOGS:[]).map(r=>[String(r.n),r]));
      dateRecords.forEach(r=>{
        if(String(r.rid||'').startsWith('excel-')){
          const src=byN.get(String(r.rid).replace('excel-',''));
          if(src){
            const derived=derivePlayingState(r.start||null,r.end||null,'');
            r.playingState=derived;
            r.status=derived;
          }
        } else {
          // Playing State is always derived from the Game Dates row itself.
          // Start + End date = Done; Start only = Playing Now; Postponed = Not-Completed.
          const derived=derivePlayingState(r.start||null,r.end||null,r.playingState||r.status||'');
          r.playingState=derived;
          r.status=derived;
        }
      });
      saveDateRecords();
    }
    return dateRecords;
  }
  function saveDateRecords(){saveJSON(DATE_RECORDS_KEY,dateRecords);}
  function syncGameDate(r){const g=GAMES.find(x=>Number(x.id)===Number(r.gameId));if(!g)return;g.startDate=r.start||null;g.endDate=r.end||null;g.days=recordDays(r);g.screenType=r.screenType||null;g.device=r.device||null;g.gpu=r.gpu||null;g.resolution=r.resolution||null;const derived=derivePlayingState(r.start||null,r.end||null,r.playingState||r.status||g.playingState);r.playingState=derived;r.status=derived;g.playingState=derived;if(!overrides[g.id])overrides[g.id]={};Object.assign(overrides[g.id],{screenType:g.screenType,gpu:g.gpu,resolution:g.resolution});saveJSON(OVERRIDES_KEY,overrides);}
  if(typeof window.makeOptionControl!=='function'){
    window.makeOptionControl=function(kind,value,field,id){
      return `<input class="dt-inline" data-field="${field}" value="${esc(value||'')}" placeholder="${tr(kind==='screen'?'نوع الشاشة':kind==='gpu'?'كارت الشاشة':'الدقة')}">`;
    };
  }
  function derivePlayingState(start,end,current){
    if(String(end||'').trim().toLowerCase()==='postponed') return 'Not-Completed';
    if(start && end) return 'Done';
    if(start && !end) return 'Playing Now';
    return String(current||'').trim();
  }
  function endDateControl(v,rid){
    const postponed=String(v||'').trim().toLowerCase()==='postponed';
    const label=postponed?'Postponed':(v||'');
    return `<div class="dt-end-control" data-rid="${esc(rid)}"><input class="dt-date dt-end-date-input" data-field="endDate" data-editable-lock="1" type="text" value="${esc(label)}" placeholder="End Date" readonly disabled><div class="dt-end-popover" hidden><input class="dt-native-picker" type="date" value="${postponed?'':esc(v||'')}" aria-label="End Date"><button type="button" class="dt-postponed-btn" data-field="end" data-value="Postponed" data-editable-lock="1" disabled aria-label="Postponed" title="Postponed">⏸</button><button type="button" class="dt-now-btn" data-field="now" data-editable-lock="1" disabled aria-label="Now" title="Now">Now</button></div><input type="hidden" data-field="end" value="${postponed?'Postponed':''}"></div>`;
  }

  function restoreDatesEditPosition(rid, topOffset, scrollTop){
    requestAnimationFrame(()=>{
      const row=document.querySelector(`#dates-wrap tr[data-rid="${CSS.escape(String(rid))}"]`);
      if(row && Number.isFinite(topOffset)){
        const current=row.getBoundingClientRect().top;
        window.scrollBy(0, current-topOffset);
      }
      if(Number.isFinite(scrollTop)) window.scrollTo({top:scrollTop,behavior:'auto'});
    });
  }

  function renderDatesTab(){
    const wrap=document.getElementById('dates-wrap');if(!wrap)return;
    const records=ensureDateRecords();
    const old=document.getElementById('dates-search-input');datesSearch=old?old.value:datesSearch;
    const oldYear=document.getElementById('dates-year-filter');datesYearFilter=oldYear?oldYear.value:datesYearFilter;
    const oldMonth=document.getElementById('dates-month-filter');datesMonthFilter=oldMonth?oldMonth.value:datesMonthFilter;
    const oldScreen=document.getElementById('dates-screen-filter');datesScreenFilter=oldScreen?oldScreen.value:datesScreenFilter;
    const oldStatus=document.getElementById('dates-status-filter');datesStatusFilter=oldStatus?oldStatus.value:datesStatusFilter;
    if(!Array.isArray(records)){dateRecords=[];}
    const yearOptions=[...new Set((Array.isArray(dateRecords)?dateRecords:[]).map(r=>String(r.start||'').slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort((a,b)=>Number(b)-Number(a));
    const monthNames=lang==='en'?['January','February','March','April','May','June','July','August','September','October','November','December']:['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    const resolutionOptions=['4k','1440P','1080P','720P','480P'];
    const screenOptions=[...new Set((Array.isArray(dateRecords)?dateRecords:[]).map(r=>String(r.screenType||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'}));
    const statusOptions=[...new Set((Array.isArray(dateRecords)?dateRecords:[]).map(r=>String(r.playingState||r.status||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'}));
    const baseFiltered=(Array.isArray(dateRecords)?dateRecords:[]).filter(r=>{
      const matchesYear=!datesYearFilter||String(r.start||'').slice(0,4)===datesYearFilter;
      const matchesMonth=!datesMonthFilter||String(r.start||'').slice(5,7)===datesMonthFilter;
      const matchesScreen=!datesScreenFilter||String(r.screenType||'')===datesScreenFilter;
      const matchesResolution=!datesResolutionFilter||String(r.resolution||'').toLowerCase()===datesResolutionFilter.toLowerCase();
      const matchesStatus=!datesStatusFilter||String(r.playingState||r.status||'')===datesStatusFilter;
      return matchesYear&&matchesMonth&&matchesScreen&&matchesResolution&&matchesStatus;
    });
    // Same behaviour as the Library search: prefer names that START with the typed text,
    // and only if nothing starts with it, fall back to names that CONTAIN it anywhere.
    // Multiple searches are separated by a comma (, or Arabic ،), e.g. "odyssey, origins".
    // Each term is matched on its own (starts-with first, then contains) and the results are combined.
    const datesTerms=String(datesSearch||'').split(/[,،]/).map(normDateSearch).filter(Boolean);
    let filtered=baseFiltered;
    if(datesTerms.length){
      const matchedSet=new Set();
      datesTerms.forEach(term=>{
        let m=baseFiltered.filter(r=>normDateSearch(r.name).startsWith(term));
        if(!m.length) m=baseFiltered.filter(r=>normDateSearch(r.name).includes(term));
        m.forEach(r=>matchedSet.add(r));
      });
      filtered=baseFiltered.filter(r=>matchedSet.has(r));
    }
    const key=state.dateSortKey||'start',dir=state.dateSortDir||1;
    // Date columns must be sorted as real calendar dates, not as display/text values.
    // Keep missing/Postponed End Dates at the bottom in either direction.
    const dateSortValue=(value)=>{
      const raw=String(value??'').trim();
      if(!raw || raw.toLowerCase()==='now' || raw.toLowerCase()==='postponed') return null;
      const m=raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      if(m) return Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]));
      const parsed=Date.parse(raw);
      return Number.isNaN(parsed)?null:parsed;
    };
    const sorted=filtered.slice().sort((a,b)=>{
      if(key==='days'){
        const av=recordDays(a),bv=recordDays(b);
        if(av==null && bv==null)return 0;
        if(av==null)return 1;
        if(bv==null)return -1;
        return (Number(av)-Number(bv))*dir;
      }
      if(key==='start' || key==='end'){
        const av=dateSortValue(a[key]),bv=dateSortValue(b[key]);
        // Same date: follow the order the records were added, in the sort direction,
        // so with "newest first" the last added game is on top.
        const tie=()=>String(a.rid||'').localeCompare(String(b.rid||''),undefined,{numeric:true})*dir;
        if(av==null && bv==null)return tie();
        if(av==null)return 1;
        if(bv==null)return -1;
        return (av-bv)*dir || tie();
      }
      const ak=key==='name'?'name':key;
      return String(a[ak]??'').localeCompare(String(b[ak]??''),undefined,{numeric:true,sensitivity:'base'})*dir;
    });
    (window.__gvExport=window.__gvExport||{}).dates=sorted;
    const total=sorted.reduce((n,r)=>n+(Number(recordDays(r))||0),0),avg=sorted.length?total/sorted.length:0;
    const completedCount=sorted.filter(r=>{const end=String(r.end||'').trim();return end && end.toLowerCase()!=='postponed';}).length;
    const completionRate=sorted.length?(completedCount/sorted.length)*100:0;
    const playCountEl=document.getElementById('dates-play-count');
    const daysCountEl=document.getElementById('dates-days-count');
    const completionEl=document.getElementById('dates-completion-rate');
    if(playCountEl){const v=playCountEl.querySelector('strong');if(v)v.textContent=fmt(sorted.length);}
    if(daysCountEl){const v=daysCountEl.querySelector('strong');if(v)v.textContent=fmt(total);}
    if(completionEl){const v=completionEl.querySelector('strong');if(v)v.textContent=`${completionRate.toFixed(1)}%`; }
    // Resolution counters follow the currently filtered Game Dates records.
    const resolutionMetricIds={'480P':'dates-resolution-480','720P':'dates-resolution-720','1080P':'dates-resolution-1080','1440P':'dates-resolution-1440','4k':'dates-resolution-4k'};
    Object.entries(resolutionMetricIds).forEach(([resolution,id])=>{
      const el=document.getElementById(id);
      if(!el)return;
      const count=sorted.filter(r=>String(r.resolution||'').trim().toLowerCase()===resolution.toLowerCase()).length;
      const v=el.querySelector('strong');
      if(v)v.textContent=fmt(count);
    });
    const arrow=k=>`dt-sort ${key===k?(dir===1?'asc':'desc'):''}`;
    const totalDatePages=Math.max(1,Math.ceil(sorted.length/state.datePageSize));
    if(state.datePage>totalDatePages) state.datePage=totalDatePages;
    const dateStart=(state.datePage-1)*state.datePageSize;
    const pageDateItems=sorted.slice(dateStart,dateStart+state.datePageSize);
    const selectedVisibleCount=pageDateItems.filter(r=>datesSelectedRids.has(String(r.rid))).length;
    const bulkLabel=lang==='en'?'Edit Selected':'تعديل المحدد';
    const bulkSaveLabel=lang==='en'?'Save Selected':'حفظ المحدد';
    const bulkCancelLabel=lang==='en'?'Cancel Selected':'إلغاء التعديل';
    const allVisibleSelected=sorted.length>0 && sorted.every(r=>datesSelectedRids.has(String(r.rid)));
    wrap.innerHTML=`<div class="dt-toolbar dates-filters"><input type="text" class="search-input dt-filter" id="dates-search-input" placeholder="Game name..." value="${esc(datesSearch)}" autocomplete="off"><select id="dates-resolution-filter" class="search-input dt-filter dt-resolution-filter" aria-label="Resolution Filter"><option value="">All Resolution</option>${resolutionOptions.map(v=>`<option value="${esc(v)}" ${datesResolutionFilter===v?'selected':''}>${esc(v)}</option>`).join('')}</select><select id="dates-year-filter" class="search-input dt-filter dt-year-filter" aria-label="Start Year Filter"><option value="">All Years</option>${yearOptions.map(y=>`<option value="${y}" ${datesYearFilter===y?'selected':''}>${y}</option>`).join('')}</select><select id="dates-month-filter" class="search-input dt-filter dt-month-filter" aria-label="Start Month Filter"><option value="">All Months</option>${monthNames.map((n,i)=>{const v=String(i+1).padStart(2,'0');return `<option value="${v}" ${datesMonthFilter===v?'selected':''}>${n}</option>`;}).join('')}</select><select id="dates-screen-filter" class="search-input dt-filter" aria-label="Screen Filter"><option value="">All Screens</option>${screenOptions.map(v=>`<option value="${esc(v)}" ${datesScreenFilter===v?'selected':''}>${esc(v)}</option>`).join('')}</select><select id="dates-status-filter" class="search-input dt-filter" aria-label="Game Status Filter"><option value="">All Statuses</option>${statusOptions.map(v=>`<option value="${esc(v)}" ${datesStatusFilter===v?'selected':''}>${esc(v)}</option>`).join('')}</select><button type="button" class="plus-btn dt-add-game-btn dt-add-icon-btn" id="date-add-btn" title="Add Game" aria-label="Add Game">➕</button><select class="page-select dt-page-size-select" id="dates-page-size-select" aria-label="Rows per page"><option value="20">20 / page</option><option value="40">40 / page</option><option value="999999">All</option></select></div><div class="dt-bulk-toolbar" id="dt-bulk-toolbar"><label class="dt-select-all"><input type="checkbox" id="dt-select-all" ${allVisibleSelected?'checked':''}> <span>${lang==='en'?'Select All':'تحديد الكل'}</span></label><span class="dt-selected-count">${lang==='en'?`${selectedVisibleCount} selected`:`${selectedVisibleCount} محدد`}</span><button type="button" class="dt-bulk-btn" id="dt-bulk-edit" ${selectedVisibleCount?'':'disabled'}>✏️ ${bulkLabel}</button><button type="button" class="dt-bulk-btn" id="dt-bulk-save" ${datesBulkEditing&&selectedVisibleCount?'':'disabled'}>💾 ${bulkSaveLabel}</button><button type="button" class="dt-bulk-btn dt-bulk-cancel" id="dt-bulk-cancel" ${datesBulkEditing&&selectedVisibleCount?'':'disabled'}>✖ ${bulkCancelLabel}</button></div><div class="dt-table-wrap"><table class="dt-table"><thead><tr><th class="dt-select-col"><input type="checkbox" id="dt-select-all-head" ${allVisibleSelected?'checked':''} aria-label="Select all"></th><th class="${arrow('name')}" data-dsort="name">Game</th><th class="${arrow('start')}" data-dsort="start">Start Date</th><th class="${arrow('end')}" data-dsort="end">End Date</th><th class="${arrow('days')}" data-dsort="days">Days</th><th>Previous Plays</th><th>Play History</th><th class="${arrow('playingState')}" data-dsort="playingState">Playing State</th><th class="${arrow('screen')}" data-dsort="screen">Screen</th><th class="${arrow('gpu')}" data-dsort="gpu">GPU</th><th class="${arrow('resolution')}" data-dsort="resolution">Resolution</th><th>Edit</th><th>Save</th><th>Delete</th></tr></thead><tbody>${pageDateItems.map(r=>`<tr data-rid="${esc(r.rid)}" class="${datesSelectedRids.has(String(r.rid))?'dt-row-selected':''}"><td class="dt-select-col"><input type="checkbox" class="dt-row-select" data-rid="${esc(r.rid)}" ${datesSelectedRids.has(String(r.rid))?'checked':''} aria-label="Select ${esc(r.name)}"></td><td class="dt-name"><div class="dt-name-view">${gameNameLink(r.name)}</div><div class="dt-name-edit dt-game-picker"><input class="dt-game-search dt-name-input" data-field="gameName" data-editable-lock="1" type="text" value="${esc(r.name)}" placeholder="Type game name..." autocomplete="off" disabled><input type="hidden" data-field="gameId" value="${esc(r.gameId==null?'':r.gameId)}"><div class="dt-game-results dt-name-results"></div></div></td><td><input class="dt-date" data-field="start" data-editable-lock="1" type="date" value="${esc(r.start||'')}" ${datesSelectedRids.has(String(r.rid))&&datesBulkEditing?'':'disabled'}></td><td>${endDateControl(r.end,r.rid)}</td><td class="dt-days">${recordDays(r)!=null?fmt(recordDays(r)):'—'}</td><td class="dt-history-count">${fmt(getPlayOrdinal(r.gameId,r.name,r))}</td><td class="dt-history-status ${getPlayCountBefore(r.gameId,r.name,r)===0?'play-status-new':'play-status-old'}">${getPlayCountBefore(r.gameId,r.name,r)===0?'New':'Old'}</td><td class="dt-game-status">${esc(r.playingState||r.status||'—')}</td><td>${makeOptionControl('screen',r.screenType||'','screen',r.rid,true)}</td><td>${makeOptionControl('gpu',r.gpu||'','gpu',r.rid,true)}</td><td>${makeOptionControl('resolution',r.resolution||'','resolution',r.rid,true)}</td><td><button type="button" class="icon-action dt-edit-btn" title="تعديل السجل">✏️</button></td><td><button type="button" class="plus-btn dt-save" title="حفظ السجل" disabled>💾</button></td><td><button type="button" class="dt-delete" title="حذف السجل">🗑️</button></td></tr>`).join('')}</tbody></table></div><div class="pager dt-pager" id="dates-pager"></div>`;
    const datePager=document.getElementById('dates-pager');
    if(datePager){
      if(totalDatePages<=1){datePager.innerHTML='';}
      else{
        let ph=`<button ${state.datePage===1?'disabled':''} data-dp="${state.datePage-1}">Previous</button>`;
        const ws=5; let sp=Math.max(1,state.datePage-Math.floor(ws/2)); let ep=Math.min(totalDatePages,sp+ws-1); sp=Math.max(1,ep-ws+1);
        for(let pg=sp;pg<=ep;pg++) ph+=`<button class="${pg===state.datePage?'active':''}" data-dp="${pg}">${pg}</button>`;
        ph+=`<button ${state.datePage===totalDatePages?'disabled':''} data-dp="${state.datePage+1}">Next</button>`;
        datePager.innerHTML=ph;
        datePager.querySelectorAll('[data-dp]').forEach(btn=>btn.addEventListener('click',()=>{state.datePage=Number(btn.dataset.dp);renderDatesTab();}));
      }
    }
    const pageSizeEl=document.getElementById('dates-page-size-select');
    if(pageSizeEl){pageSizeEl.value=String(state.datePageSize);pageSizeEl.addEventListener('change',e=>{const n=parseInt(e.target.value,10);state.datePageSize=Number.isFinite(n)&&n>0?n:20;state.datePage=1;renderDatesTab();});}
    const inp=document.getElementById('dates-search-input');
    if(inp){
      // Keep the search input alive from the user's point of view while the table is re-rendered.
      // Replacing the input on every keystroke used to leave focus on the old DOM node, so only
      // the first typed character was accepted. Restore focus/caret to the newly rendered input.
      inp.addEventListener('input',e=>{
        datesSearch=e.target.value;
        state.datePage=1;
        const caret=Number.isFinite(e.target.selectionStart)?e.target.selectionStart:String(datesSearch).length;
        renderDatesTab();
        requestAnimationFrame(()=>{
          const next=document.getElementById('dates-search-input');
          if(next){
            next.focus();
            const pos=Math.min(caret,next.value.length);
            try{next.setSelectionRange(pos,pos);}catch(_){}
          }
        });
      });
      inp.addEventListener('keydown',e=>{if(e.key===' ')e.stopPropagation();});
    }
    const yearFilter=document.getElementById('dates-year-filter');
    if(yearFilter)yearFilter.addEventListener('change',e=>{datesYearFilter=e.target.value;state.datePage=1;renderDatesTab();});
    const monthFilter=document.getElementById('dates-month-filter');
    if(monthFilter)monthFilter.addEventListener('change',e=>{datesMonthFilter=e.target.value;state.datePage=1;renderDatesTab();});
    const resolutionFilter=document.getElementById('dates-resolution-filter');
    if(resolutionFilter)resolutionFilter.addEventListener('change',e=>{datesResolutionFilter=e.target.value;state.datePage=1;renderDatesTab();});
    const screenFilter=document.getElementById('dates-screen-filter');
    if(screenFilter)screenFilter.addEventListener('change',e=>{datesScreenFilter=e.target.value;state.datePage=1;renderDatesTab();});
    const statusFilter=document.getElementById('dates-status-filter');
    if(statusFilter)statusFilter.addEventListener('change',e=>{datesStatusFilter=e.target.value;state.datePage=1;renderDatesTab();});
    wrap.querySelectorAll('[data-dsort]').forEach(th=>th.addEventListener('click',()=>{const k=th.dataset.dsort;if(state.dateSortKey===k)state.dateSortDir*=-1;else{state.dateSortKey=k;state.dateSortDir=1;}state.datePage=1;renderDatesTab();}));
    const selectedRids=()=>Array.from(datesSelectedRids).filter(rid=>dateRecords.some(r=>String(r.rid)===String(rid)));
    const setRowEditMode=(row,editing)=>{
      if(!row)return;
      row.classList.toggle('dt-row-editing',editing);
      row.querySelectorAll('[data-editable-lock]').forEach(el=>{el.disabled=!editing;el.readOnly=!editing;el.classList.toggle('is-editing',editing);});
      row.querySelectorAll('.dt-option-add,.dt-postponed-btn,.dt-now-btn').forEach(el=>el.disabled=!editing);
      const save=row.querySelector('.dt-save'); if(save)save.disabled=!editing;
    };
    const snapshotRow=(row)=>{
      const endDateEl=row.querySelector('[data-field="endDate"]'), endHidden=row.querySelector('[data-field="end"]');
      row.__dtBulkSnapshot={gameName:row.querySelector('[data-field="gameName"]')?.value||'',gameId:row.querySelector('[data-field="gameId"]')?.value||'',start:row.querySelector('[data-field="start"]')?.value||'',endDate:endDateEl?.value||'',end:endHidden?.value||'',screen:row.querySelector('[data-field="screen"]')?.value||'',gpu:row.querySelector('[data-field="gpu"]')?.value||'',resolution:row.querySelector('[data-field="resolution"]')?.value||''};
    };
    const enterBulkEdit=()=>{
      const ids=selectedRids(); if(!ids.length)return;
      datesBulkSnapshots.clear();
      ids.forEach(rid=>{
        const row=wrap.querySelector(`tr[data-rid="${CSS.escape(String(rid))}"]`);
        if(row){snapshotRow(row);datesBulkSnapshots.set(String(rid),{...row.__dtBulkSnapshot});}
      });
      datesBulkEditing=true;
      renderDatesTab();
      // Re-enter edit mode after render so every selected row is editable at the same time.
      ids.forEach(rid=>{const row=wrap.querySelector(`tr[data-rid="${CSS.escape(String(rid))}"]`);if(row)setRowEditMode(row,true);});
    };
    const cancelBulkEdit=()=>{
      // No values have been written to the data model until Save Selected is pressed.
      // Re-rendering therefore restores the exact saved values and closes all edit states together.
      datesBulkEditing=false;
      datesBulkSnapshots.clear();
      renderDatesTab();
    };
    const saveBulkEdit=()=>{
      const ids=selectedRids(); if(!ids.length)return;
      for(const rid of ids){ const row=wrap.querySelector(`tr[data-rid="${CSS.escape(String(rid))}"]`); if(row&&!resolveRowGame(row).ok){ alert(tr('اختر لعبة من Library أولًا.')); return; } }
      ids.forEach(rid=>{
        const row=wrap.querySelector(`tr[data-rid="${CSS.escape(String(rid))}"]`),r=dateRecords.find(x=>String(x.rid)===String(rid)); if(!row||!r)return;
        applyRowGame(r,resolveRowGame(row).game);
        r.start=row.querySelector('[data-field="start"]')?.value||null;
        r.end=(row.querySelector('[data-field="end"]')?.value==='Postponed'?'Postponed':(row.querySelector('[data-field="endDate"]')?.value||null));
        r.screenType=row.querySelector('[data-field="screen"]')?.value||null;
        r.gpu=row.querySelector('[data-field="gpu"]')?.value||null;
        r.resolution=row.querySelector('[data-field="resolution"]')?.value||null;
        const g=GAMES.find(x=>Number(x.id)===Number(r.gameId));
        r.playingState=derivePlayingState(r.start,r.end,r.playingState||r.status||g?.playingState); r.status=r.playingState; r.days=recordDays(r); syncGameDate(r);
      });
      saveDateRecords(); rebuildNormalizedMaps(); datesBulkEditing=false; datesBulkSnapshots.clear(); renderDatesTab(); renderHeroStats(); renderDashboard(); renderResults();
    };
    const toggleAll=(checked)=>{sorted.forEach(r=>{const rid=String(r.rid);if(checked)datesSelectedRids.add(rid);else datesSelectedRids.delete(rid);});renderDatesTab();};
    // Keep the exact row in place when selecting a single Game Date record.
    // Do not re-render the whole table here: a full render can reset the table/scroll
    // position and makes the selected row appear to jump away from the user's cursor.
    wrap.querySelectorAll('.dt-row-select').forEach(cb=>cb.addEventListener('change',e=>{
      e.stopPropagation();
      const rid=String(cb.dataset.rid);
      const row=cb.closest('tr');
      if(cb.checked) datesSelectedRids.add(rid); else datesSelectedRids.delete(rid);
      row?.classList.toggle('dt-row-selected',cb.checked);

      // Update only the bulk-selection controls, preserving the current row and scroll position.
      const selectedVisibleCount=sorted.filter(r=>datesSelectedRids.has(String(r.rid))).length;
      const countEl=wrap.querySelector('.dt-selected-count');
      if(countEl) countEl.textContent=lang==='en'?`${selectedVisibleCount} selected`:`${selectedVisibleCount} محدد`;
      const editBtn=wrap.querySelector('#dt-bulk-edit');
      if(editBtn) editBtn.disabled=!selectedVisibleCount;
      const saveBtn=wrap.querySelector('#dt-bulk-save');
      if(saveBtn) saveBtn.disabled=!(datesBulkEditing&&selectedVisibleCount);
      const cancelBtn=wrap.querySelector('#dt-bulk-cancel');
      if(cancelBtn) cancelBtn.disabled=!(datesBulkEditing&&selectedVisibleCount);
      const allVisibleSelected=sorted.length>0 && sorted.every(r=>datesSelectedRids.has(String(r.rid)));
      const selectAll=wrap.querySelector('#dt-select-all');
      const selectAllHead=wrap.querySelector('#dt-select-all-head');
      if(selectAll) selectAll.checked=allVisibleSelected;
      if(selectAllHead) selectAllHead.checked=allVisibleSelected;
    }));
    wrap.querySelector('#dt-select-all')?.addEventListener('change',e=>toggleAll(e.target.checked));
    wrap.querySelector('#dt-select-all-head')?.addEventListener('change',e=>toggleAll(e.target.checked));
    wrap.querySelector('#dt-bulk-edit')?.addEventListener('click',enterBulkEdit);
    wrap.querySelector('#dt-bulk-save')?.addEventListener('click',saveBulkEdit);
    wrap.querySelector('#dt-bulk-cancel')?.addEventListener('click',cancelBulkEdit);

    wrap.querySelectorAll('.dt-edit-btn').forEach(btn=>btn.addEventListener('click',()=>{const row=btn.closest('tr');if(!row)return;row.__dtEditPosition={top:row.getBoundingClientRect().top,scrollTop:window.scrollY};const endDateEl=row.querySelector('[data-field="endDate"]');const endHidden=row.querySelector('[data-field="end"]');const screenEl=row.querySelector('[data-field="screen"]');const gpuEl=row.querySelector('[data-field="gpu"]');const resEl=row.querySelector('[data-field="resolution"]');const startEl=row.querySelector('[data-field="start"]');const daysEl=row.querySelector('.dt-days');row.__dtEditSnapshot={gameName:row.querySelector('[data-field="gameName"]')?.value||'',gameId:row.querySelector('[data-field="gameId"]')?.value||'',start:startEl?.value||'',endDate:endDateEl?.value||'',end:endHidden?.value||'',screen:screenEl?.value||'',gpu:gpuEl?.value||'',resolution:resEl?.value||'',days:daysEl?.textContent||'—'};row.classList.add('dt-row-editing');row.querySelectorAll('[data-editable-lock]').forEach(el=>{el.disabled=false;el.readOnly=false;el.classList.add('is-editing');});row.querySelectorAll('.dt-option-add').forEach(el=>el.disabled=false);row.querySelectorAll('.dt-postponed-btn,.dt-now-btn').forEach(el=>el.disabled=false);const save=row.querySelector('.dt-save');if(save)save.disabled=false;startEl?.focus();}));

    // Game Dates: editing a row also lets you change the game name.
    // Type to search the library (same rules as Add Game: starts-with first, then contains), then pick a game.
    // The suggestion list is moved to <body> while open so the table's own scrolling/clipping can never hide or displace it.
    const nameGames=GAMES.slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),undefined,{sensitivity:'base'}));
    const closeNameResults=(res)=>{ if(!res)return; res.classList.remove('is-open'); res.innerHTML=''; };
    const closeAllNameResults=()=>{ window.__dtNameActive=null; document.querySelectorAll('.dt-name-results.is-open').forEach(closeNameResults); };
    document.querySelectorAll('body > .dt-name-results').forEach(n=>n.remove());
    wrap.querySelectorAll('tr[data-rid]').forEach(row=>{
      const input=row.querySelector('.dt-name-input'), hid=row.querySelector('[data-field="gameId"]'), res=row.querySelector('.dt-name-results');
      if(!input||!hid||!res)return;
      const place=()=>{
        const b=input.getBoundingClientRect();
        res.style.position='fixed'; res.style.right='auto'; res.style.width=Math.max(b.width,260)+'px'; res.style.maxHeight='260px'; res.style.left=Math.max(4,b.left)+'px';
        let top=b.bottom+4; const h=res.offsetHeight;
        if(top+h>window.innerHeight-8 && b.top-4-h>8) top=b.top-4-h;
        res.style.top=top+'px';
      };
      const show=(q)=>{
        const nq=normDateSearch(q);
        let list=nameGames.filter(g=>!nq||normDateSearch(g.name).startsWith(nq));
        if(nq&&!list.length) list=nameGames.filter(g=>normDateSearch(g.name).includes(nq));
        res.innerHTML=list.length
          ? list.map(g=>`<button type="button" class="dt-game-result" data-gid="${g.id}"><span class="dt-result-icon">🎮</span><span>${esc(g.name)}</span></button>`).join('')
          : '<div class="dt-no-results">No games found</div>';
        if(res.parentNode!==document.body) document.body.appendChild(res);
        res.classList.add('is-open'); place();
        window.__dtNameActive={input,res,place};
      };
      const choose=(g)=>{ hid.value=String(g.id); input.value=g.name; input.classList.add('selected'); closeNameResults(res); window.__dtNameActive=null; };
      res.addEventListener('mousedown',e=>e.preventDefault());
      res.addEventListener('click',e=>{ const b=e.target.closest('.dt-game-result'); if(!b)return; const g=GAMES.find(x=>Number(x.id)===Number(b.dataset.gid)); if(g)choose(g); });
      input.addEventListener('input',()=>{ hid.value=''; input.classList.remove('selected'); show(input.value); });
      input.addEventListener('focus',()=>{ if(!input.disabled){ try{input.select();}catch(_){} show(input.value); } });
      input.addEventListener('keydown',e=>{
        if(e.key==='Enter'&&res.classList.contains('is-open')){ const first=res.querySelector('.dt-game-result'); if(first){ first.click(); e.preventDefault(); } }
      });
    });
    if(!window.__dtNameDocBound){
      window.__dtNameDocBound=true;
      document.addEventListener('click',e=>{ if(!(e.target.closest&&(e.target.closest('.dt-name-edit')||e.target.closest('.dt-name-results')))){ window.__dtNameActive=null; document.querySelectorAll('.dt-name-results.is-open').forEach(r=>{r.classList.remove('is-open');r.innerHTML='';}); } });
      const reposition=()=>{ const a=window.__dtNameActive; if(a&&a.res.classList.contains('is-open')) a.place(); };
      window.addEventListener('scroll',reposition,true);
      window.addEventListener('resize',reposition);
    }
    // Resolve the game picked/typed in a row: prefer the chosen id, otherwise an exact (normalized) name match.
    const resolveRowGame=(row)=>{
      const nameEl=row.querySelector('[data-field="gameName"]'), idEl=row.querySelector('[data-field="gameId"]');
      if(!nameEl||!idEl) return {ok:true,game:null};
      let g=idEl.value?GAMES.find(x=>Number(x.id)===Number(idEl.value)):null;
      if(!g){ const nq=normDateSearch(nameEl.value); if(nq) g=GAMES.find(x=>normDateSearch(x.name)===nq)||null; }
      return g?{ok:true,game:g}:{ok:false,game:null};
    };
    // Move a record to another game. The game it left gets its dates back from its remaining records (or cleared if none).
    const applyRowGame=(r,g)=>{
      if(!r||!g)return;
      const oldId=r.gameId;
      if(Number(oldId)===Number(g.id)&&r.name===g.name)return;
      r.gameId=g.id; r.name=g.name;
      if(oldId!=null&&Number(oldId)!==Number(g.id)){
        const og=GAMES.find(x=>Number(x.id)===Number(oldId));
        if(og){
          const left=dateRecords.filter(x=>x!==r&&Number(x.gameId)===Number(oldId)).sort((a,b)=>playDateKey(b).localeCompare(playDateKey(a)));
          if(left.length) syncGameDate(left[0]); else { og.startDate=null; og.endDate=null; og.days=null; }
        }
      }
    };
    // Game Dates: Esc cancels the active row edit, restores the exact pre-edit values, and exits edit mode.
    const cancelDatesEdit=(event)=>{
      if(event.key!=='Escape')return;
      if(datesBulkEditing){
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        cancelBulkEdit();
        return;
      }
      const active=document.activeElement;
      const row=active?.closest?.('tr.dt-row-editing')||wrap.querySelector('tr.dt-row-editing');
      if(!row||!row.__dtEditSnapshot)return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      const snap=row.__dtEditSnapshot;
      const set=(sel,val)=>{const el=row.querySelector(sel);if(el)el.value=val;};
      set('[data-field="gameName"]',snap.gameName||'');
      set('[data-field="gameId"]',snap.gameId||'');
      closeAllNameResults();
      row.querySelector('.dt-name-input')?.classList.remove('selected');
      set('[data-field="start"]',snap.start);
      set('[data-field="endDate"]',snap.endDate);
      set('[data-field="end"]',snap.end);
      set('[data-field="screen"]',snap.screen);
      set('[data-field="gpu"]',snap.gpu);
      set('[data-field="resolution"]',snap.resolution);
      const daysEl=row.querySelector('.dt-days');
      if(daysEl)daysEl.textContent=snap.days;
      // Always close the End Date popup and restore its controls to the pre-edit state.
      const pop=row.querySelector('.dt-end-popover');
      if(pop)pop.hidden=true;
      const postponed=row.querySelector('.dt-postponed-btn');
      if(postponed)postponed.classList.toggle('selected',String(snap.end).toLowerCase()==='postponed');
      row.querySelectorAll('[data-editable-lock]').forEach(el=>{el.disabled=true;el.readOnly=true;el.classList.remove('is-editing');});
      row.querySelectorAll('.dt-option-add,.dt-postponed-btn,.dt-now-btn').forEach(el=>el.disabled=true);
      const save=row.querySelector('.dt-save');
      if(save)save.disabled=true;
      row.classList.remove('dt-row-editing');
      delete row.__dtEditSnapshot;
      active?.blur?.();
      row.__dtEditPosition=null;
    };
    // Capture Escape at document level so it also works while the End Date picker/popover is focused.
    document.addEventListener('keydown',cancelDatesEdit,true);
    
    wrap.querySelectorAll('.dt-save').forEach(btn=>btn.addEventListener('click',()=>{const row=btn.closest('tr'),r=dateRecords.find(x=>x.rid===row.dataset.rid);if(!r||btn.disabled)return;const rg=resolveRowGame(row);if(!rg.ok){alert(tr('اختر لعبة من Library أولًا.'));return;}applyRowGame(r,rg.game);const rid=r.rid;const pos=row.__dtEditPosition||{top:row.getBoundingClientRect().top,scrollTop:window.scrollY};r.start=row.querySelector('[data-field="start"]')?.value||null;r.end=(row.querySelector('[data-field="end"]')?.value==='Postponed'?'Postponed':(row.querySelector('[data-field="endDate"]')?.value||null));r.screenType=row.querySelector('[data-field="screen"]')?.value||null;['gpu','resolution'].forEach(f=>r[f]=row.querySelector(`[data-field="${f}"]`)?.value||null);const gameForState=GAMES.find(x=>Number(x.id)===Number(r.gameId));r.playingState=derivePlayingState(r.start,r.end,r.playingState||r.status||gameForState?.playingState);r.status=r.playingState;r.days=recordDays(r);saveDateRecords();syncGameDate(r);rebuildNormalizedMaps();renderDatesTab();restoreDatesEditPosition(rid,pos.top,pos.scrollTop);renderHeroStats();renderDashboard();renderResults();}));
    wrap.querySelectorAll('.dt-end-date-input').forEach(inp=>inp.addEventListener('click',()=>{const row=inp.closest('tr');const pop=row?.querySelector('.dt-end-popover');if(pop&&!inp.disabled)pop.hidden=!pop.hidden;}));
    wrap.querySelectorAll('.dt-native-picker').forEach(inp=>inp.addEventListener('change',()=>{const row=inp.closest('tr');const visible=row?.querySelector('.dt-end-date-input');const hidden=row?.querySelector('[data-field="end"]');if(visible){visible.value=inp.value;}if(hidden)hidden.value='';const pop=row?.querySelector('.dt-end-popover');if(pop)pop.hidden=true;}));
    wrap.querySelectorAll('.dt-now-btn').forEach(btn=>btn.addEventListener('click',()=>{const row=btn.closest('tr');const visible=row?.querySelector('.dt-end-date-input');const picker=row?.querySelector('.dt-native-picker');const hidden=row?.querySelector('[data-field="end"]');const start=row?.querySelector('[data-field="start"]')?.value||'';const today=localTodayISO();if(visible)visible.value='';if(picker)picker.value='';if(hidden)hidden.value='';const pop=row?.querySelector('.dt-end-popover');if(pop)pop.hidden=true;row?.querySelector('.dt-postponed-btn')?.classList.remove('selected');const state=row?.querySelector('.dt-game-status');if(state)state.textContent='Playing Now';const days=row?.querySelector('.dt-days');if(days)days.textContent=fmt(computeDays(start,today));}));
    wrap.querySelectorAll('.dt-postponed-btn').forEach(btn=>btn.addEventListener('click',()=>{const row=btn.closest('tr');const visible=row?.querySelector('.dt-end-date-input');const picker=row?.querySelector('.dt-native-picker');const hidden=row?.querySelector('[data-field="end"]');if(hidden)hidden.value='Postponed';if(visible)visible.value='Postponed';if(picker)picker.value='';const pop=row?.querySelector('.dt-end-popover');if(pop)pop.hidden=true;btn.classList.add('selected');const state=row?.querySelector('.dt-game-status');if(state)state.textContent='Not-Completed';const days=row?.querySelector('.dt-days');if(days)days.textContent='—';}));
    wrap.querySelectorAll('.dt-delete').forEach(btn=>btn.addEventListener('click',()=>{const row=btn.closest('tr'),r=dateRecords.find(x=>x.rid===row.dataset.rid);if(!r)return;if(!confirm(tr(`حذف سجل "${r.name}" بالكامل؟`)))return;dateRecords=dateRecords.filter(x=>x.rid!==r.rid);saveDateRecords();const g=GAMES.find(x=>Number(x.id)===Number(r.gameId));if(g){g.startDate=null;g.endDate=null;g.days=null;}renderDatesTab();renderHeroStats();renderDashboard();renderResults();}));
    document.getElementById('date-add-btn').addEventListener('click',openDateAddForm);
  }
  function openDateAddForm(){
    const wrap=document.getElementById('dates-wrap');
    const available=GAMES.slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),undefined,{sensitivity:'base'}));
    const box=document.createElement('div');
    box.className='dt-add-panel';
    box.innerHTML=`<h3>${formText('إضافة لعبة إلى التواريخ','Add Game to Dates')}</h3><p class="note">${formText('اكتب اسم اللعبة للبحث في جميع ألعاب Library.','Type to search all games available in the library.')}</p>
      <div class="dt-add-grid">
        <div class="dt-game-picker">
          <input id="new-date-game-search" class="dt-game-search" type="text" placeholder="Type game name..." autocomplete="off">
          <div id="new-date-game-results" class="dt-game-results"></div>
          <input id="new-date-game-id" type="hidden" value="">
        </div>
        <div class="dt-labeled-field"><label for="new-date-start">${formText('تاريخ البداية','Start Date')}</label><input id="new-date-start" class="dt-start-date-gold" type="date" aria-label="Start Date"></div>
        <div class="dt-labeled-field"><label for="new-date-end">${formText('تاريخ الانتهاء','End Date')}</label><input id="new-date-end" class="dt-start-date-gold" type="date" aria-label="End Date"></div>
        <div class="dt-labeled-field"><label>${formText('الشاشة','Screen')}</label><div id="new-date-screen-wrap"></div></div>
        <div class="dt-labeled-field"><label>${formText('كارت الشاشة','Graphics Card')}</label><div id="new-date-gpu-wrap"></div></div>
        <div class="dt-labeled-field"><label>${formText('الريزولوشن','Resolution')}</label><div id="new-date-res-wrap"></div></div>
        <div class="dt-add-actions">
          <button type="button" class="plus-btn" id="new-date-save">💾 Save Record</button>
          <button type="button" class="dt-cancel-btn" id="new-date-cancel">✕ Cancel</button>
        </div>`;
    wrap.prepend(box);

    // New-record controls are active immediately: choose Device, Screen, GPU and Resolution from lists.
    document.getElementById('new-date-screen-wrap').innerHTML=makeOptionControl('screen','','new-screen','new',false);
    document.getElementById('new-date-gpu-wrap').innerHTML=makeOptionControl('gpu','','new-gpu','new',false);
    document.getElementById('new-date-res-wrap').innerHTML=makeOptionControl('resolution','','new-res','new',false);

    const search=document.getElementById('new-date-game-search');
    const results=document.getElementById('new-date-game-results');
    const hidden=document.getElementById('new-date-game-id');

    function renderGameResults(q=''){
      const nq=normDateSearch(q);
      let list=available.filter(g=>!nq||normDateSearch(g.name).startsWith(nq));
      if(nq && !list.length) list=available.filter(g=>normDateSearch(g.name).includes(nq));
      results.innerHTML=list.length
        ? list.map(g=>`<button type="button" class="dt-game-result" data-gid="${g.id}"><span class="dt-result-icon">🎮</span><span>${esc(g.name)}</span></button>`).join('')
        : '<div class="dt-no-results">No games found</div>';
      results.classList.add('is-open');
    }
    renderGameResults();

    results.addEventListener('click',e=>{
      const btn=e.target.closest('.dt-game-result'); if(!btn)return;
      const g=available.find(x=>Number(x.id)===Number(btn.dataset.gid)); if(!g)return;
      hidden.value=String(g.id);
      search.value=g.name;
      results.classList.remove('is-open');
      results.innerHTML='';
      search.classList.add('selected');
      search.blur();
    });
    document.addEventListener('click',e=>{
      if(!box.contains(e.target)){results.classList.remove('is-open');}
    },{once:false});
    search.addEventListener('input',()=>{
      hidden.value='';
      search.classList.remove('selected');
      renderGameResults(search.value);
    });
    search.addEventListener('focus',()=>renderGameResults(search.value));
    search.addEventListener('keydown',e=>{
      if(e.key==='Enter'){
        const first=results.querySelector('.dt-game-result');
        if(first){first.click();e.preventDefault();}
      } else if(e.key==='Escape'){
        search.value=''; hidden.value=''; search.classList.remove('selected'); results.classList.remove('is-open'); results.innerHTML='';
      }
    });

    document.getElementById('new-date-cancel').addEventListener('click',()=>box.remove());
    box.addEventListener('keydown',e=>{ if(e.key==='Escape'){ e.preventDefault(); box.remove(); } });
    box.tabIndex=0; box.focus();
    document.getElementById('new-date-save').addEventListener('click',()=>{
      const gid=Number(hidden.value);
      if(!gid){alert(tr('اختر لعبة من Library أولًا.'));return;}
      const g=GAMES.find(x=>Number(x.id)===gid); if(!g)return;
      const r={rid:'user-'+Date.now(),gameId:gid,name:g.name,
        start:document.getElementById('new-date-start').value||null,
        end:document.getElementById('new-date-end').value||null,days:null,
        screenType:document.querySelector('[data-field="new-screen"]')?.value.trim()||'',
        gpu:document.querySelector('[data-field="new-gpu"]')?.value.trim()||'',
        resolution:document.querySelector('[data-field="new-res"]')?.value.trim()||'',
        playingState:derivePlayingState(document.getElementById('new-date-start').value||null,document.getElementById('new-date-end').value||null,g.playingState),
        status:derivePlayingState(document.getElementById('new-date-start').value||null,document.getElementById('new-date-end').value||null,g.playingState)};
      r.days=computeDays(r.start,r.end);
      dateRecords.push(r);saveDateRecords();syncGameDate(r);box.remove();renderDatesTab();renderHeroStats();renderDashboard();renderResults();const ok=document.createElement('div');ok.className='dt-save-success';ok.textContent='تم الحفظ بنجاح';document.getElementById('dates-wrap')?.prepend(ok);setTimeout(()=>ok.remove(),2500);
    });
    search.focus();
  }

  /* ================= SIZES TAB ================= */
  function bytesFromGB(gb){return Number.isFinite(Number(gb)) ? Math.round(Number(gb)*1024*1024*1024) : 0;}
  function parseBytes(value){
    const n=Number(String(value??'').replace(/,/g,'').replace(/\s/g,''));
    return Number.isFinite(n)&&n>=0 ? Math.round(n) : 0;
  }
  function fmtBytes(value){return parseBytes(value).toLocaleString('en-US');}
  function gbFromBytes(bytes){const n=parseBytes(bytes);return Number.isFinite(n)&&n>=0 ? n/(1024*1024*1024) : 0;}
  function sizeValueGB(g){return sizeOverrides[g.id]!=null ? Number(sizeOverrides[g.id]) : (g.sizeGB!=null?Number(g.sizeGB):0);}
  function renderSizesTab(){
    const wrap=document.getElementById('sizes-wrap'); if(!wrap)return;
    const search=document.getElementById('sizes-search-input');
    const filter=document.getElementById('sizes-drive-filter');
    // Several searches can be separated by a comma (, or Arabic ،), e.g. "odyssey, origins".
    const qTerms=String(search?.value||'').split(/[,،]/).map(t=>t.toLocaleLowerCase('ar').trim()).filter(Boolean);
    const drives=[...new Set(GAMES.map(g=>g.hdd).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:'base'}));
    if(filter){
      const cur=filter.value;
      filter.innerHTML='<option value="">كل Drives</option>'+drives.map(d=>`<option value="${esc(d)}">${esc(d)}</option>`).join('');
      if(drives.includes(cur))filter.value=cur;
    }
    const scanStatus=loadJSON(SIZE_SCAN_STATUS_KEY,{})||{};
    const stFilter=document.getElementById('sizes-status-filter');
    if(stFilter){
      const cur=stFilter.value||'';
      let nMiss=0,nFound=0;
      GAMES.forEach(g=>{ if(sizeDeleted.has(Number(g.id)))return; const st=scanStatus[g.id]; if(st==='missing')nMiss++; else if(st==='found')nFound++; });
      stFilter.innerHTML=`<option value="">كل العلامات</option><option value="missing">✕ مالقاهوش (${nMiss})</option><option value="found">🔵 اتلقى (${nFound})</option><option value="none">بدون علامة</option>`;
      stFilter.value=cur;
      if(!stFilter.dataset.bound){stFilter.dataset.bound='1';stFilter.addEventListener('change',renderSizesTab);}
    }
    const stSel=stFilter?.value||'';
    const rowsBase=GAMES.filter(g=>{
      if(sizeDeleted.has(Number(g.id))) return false;
      const st=scanStatus[g.id];
      if(stSel==='missing'&&st!=='missing')return false;
      if(stSel==='found'&&st!=='found')return false;
      if(stSel==='none'&&(st==='missing'||st==='found'))return false;
      return (!filter?.value||String(g.hdd||'')===filter.value);
    });
    // Per term: starts-with first, then contains-anywhere if nothing starts with it. Results are combined.
    let rowsMatched=rowsBase;
    if(qTerms.length){
      const szText=g=>`${g.name||''} ${g.hdd||''}`.toLocaleLowerCase('ar');
      const matchedSet=new Set();
      qTerms.forEach(term=>{
        let m=rowsBase.filter(g=>szText(g).startsWith(term));
        if(!m.length) m=rowsBase.filter(g=>szText(g).includes(term));
        m.forEach(g=>matchedSet.add(g));
      });
      rowsMatched=rowsBase.filter(g=>matchedSet.has(g));
    }
    const rows=rowsMatched.slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),undefined,{numeric:true,sensitivity:'base'}));
    (window.__gvExport=window.__gvExport||{}).sizes={rows,scanStatus};
    const iconEdit='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17.25V20h2.75L18.81 7.94l-2.75-2.75L4 17.25Zm15.71-10.46c.39-.39.39-1.03 0-1.42l-1.08-1.08a1.003 1.003 0 0 0-1.42 0l-1.07 1.07 2.75 2.75 1.07-1.07Z"/></svg>';
    const iconSave='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7l-4-4Zm-5 16a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM6 5h8v4H6V5Z"/></svg>';
    const iconDelete='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12ZM8 9h8v10H8V9Zm7.5-5-1-1h-5l-1 1H5v2h14V4h-3.5Z"/></svg>';
    // إجماليات بالجيجا — بتتغير مع البحث وفلتر الهارد
    let totalGB=0, withSize=0; const perDrive={};
    rows.forEach(g=>{ const v=sizeValueGB(g); if(v>0){totalGB+=v;withSize++;} const d=g.hdd||'—'; perDrive[d]=(perDrive[d]||0)+v; });
    const gbTxt2=v=>fmt(v,2)+' GB';
    const driveChips=(!filter?.value && Object.keys(perDrive).length>1)
      ? Object.keys(perDrive).sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:'base'}))
          .map(d=>`<span class="sz-chip"><b>${esc(d)}</b> ${gbTxt2(perDrive[d])}</span>`).join('') : '';
    const totalsHtml=`<div class="sz-totals"><div class="sz-total-main"><span>إجمالي الحجم</span><b>${gbTxt2(totalGB)}</b>${totalGB>=1024?`<small>(${fmt(totalGB/1024,2)} TB)</small>`:''}</div><div class="sz-total-side"><span>${fmt(rows.length)} لعبة</span><span>${fmt(withSize)} ليها حجم</span></div>${driveChips?`<div class="sz-chips">${driveChips}</div>`:''}<div class="sz-legend"><span class="sz-dot-blue"></span> اتلقى في الفحص <span class="sz-x sz-x-mini">✕</span> مالقاهوش</div></div>`;
    // ---- Pagination (Sizes): بنرسم صفحة واحدة بس عشان الأداء ----
    const szSig=JSON.stringify([search?.value||'',filter?.value||'',stSel]);
    if(window.__szSig!==szSig){ window.__szSig=szSig; window.__szPage=1; }
    const szSize=window.__szPageSize||50;
    const szPages=Math.max(1,Math.ceil(rows.length/szSize));
    if(!(window.__szPage>=1)) window.__szPage=1;
    if(window.__szPage>szPages) window.__szPage=szPages;
    const szPage=window.__szPage;
    const pageRows=rows.slice((szPage-1)*szSize,szPage*szSize);
    let szPagerHtml='';
    if(rows.length>25){
      let b=`<button type="button" ${szPage===1?'disabled':''} data-szp="${szPage-1}">السابق</button>`;
      let sp=Math.max(1,szPage-2), ep=Math.min(szPages,sp+4); sp=Math.max(1,ep-4);
      for(let q=sp;q<=ep;q++) b+=`<button type="button" class="${q===szPage?'active':''}" data-szp="${q}">${q}</button>`;
      b+=`<button type="button" ${szPage===szPages?'disabled':''} data-szp="${szPage+1}">التالي</button>`;
      b+=`<button type="button" ${szPage===szPages?'disabled':''} data-szp="${szPages}" title="آخر صفحة">الأخير</button>`;
      const opts=[25,50,100].map(n=>`<option value="${n}" ${n===szSize?'selected':''}>${n} / صفحة</option>`).join('');
      szPagerHtml=`<div class="pager sizes-pager">${szPages>1?b:''}<select class="page-select" id="sizes-page-size">${opts}</select></div>`;
    }
    wrap.innerHTML=`${totalsHtml}<div class="dt-table-wrap"><table class="dt-table sizes-table"><thead><tr><th>اللعبة</th><th>الهارد</th><th>الحجم (Byte)</th><th>الحجم (GB)</th><th>إجراءات</th></tr></thead><tbody>${pageRows.map(g=>{
      const gb=sizeValueGB(g), bytes=bytesFromGB(gb);
      const st=scanStatus[g.id], fc=st==='found'?' sz-found':'';
      const xMark=st==='missing'?'<span class="sz-x" title="مالقاهوش في الفحص">✕</span>':'';
      return `<tr data-size-id="${esc(g.id)}">
        <td class="dt-name">${gameNameLink(g.name)}</td>
        <td>${esc(g.hdd||'—')}</td>
        <td><input class="size-kb-input${fc}" type="text" inputmode="numeric" autocomplete="off" data-size-bytes data-editable-lock="1" value="${fmtBytes(bytes)}" readonly></td>
        <td class="size-gb-cell"><div class="sz-gb-wrap"><input class="size-gb-output${fc}" type="text" data-size-gb value="${gb.toFixed(2)} GB" readonly>${xMark}</div></td>
        <td><div class="size-actions">
          <button type="button" class="icon-action size-edit" title="تعديل بيانات الحجم" aria-label="تعديل بيانات الحجم">${iconEdit}</button>
          <button type="button" class="icon-action size-save" title="حفظ الحجم" aria-label="حفظ الحجم" disabled>${iconSave}</button>
          <button type="button" class="icon-action danger size-delete" title="حذف سجل الحجم" aria-label="حذف سجل الحجم">${iconDelete}</button>
        </div></td>
      </tr>`;
    }).join('')}</tbody></table></div>${szPagerHtml}`;
    wrap.querySelectorAll('[data-szp]').forEach(btn=>btn.addEventListener('click',()=>{ window.__szPage=parseInt(btn.dataset.szp,10)||1; renderSizesTab(); document.getElementById('sizes-section')?.scrollIntoView({behavior:'smooth',block:'start'}); }));
    wrap.querySelector('#sizes-page-size')?.addEventListener('change',e=>{ window.__szPageSize=parseInt(e.target.value,10)||50; window.__szPage=1; renderSizesTab(); });
    wrap.querySelectorAll('.size-kb-input').forEach(inp=>{
      inp.addEventListener('input',()=>{
        const row=inp.closest('tr'), out=row?.querySelector('[data-size-gb]');
        if(out) out.value=gbFromBytes(inp.value).toFixed(2)+' GB';
        inp.value=inp.value.replace(/[^0-9]/g,'').replace(/\B(?=(\d{3})+(?!\d))/g,',');
      });
    });
    wrap.querySelectorAll('.size-edit').forEach(btn=>btn.addEventListener('click',()=>{
      const row=btn.closest('tr'); if(!row)return;
      const inp=row.querySelector('[data-size-bytes]');
      const out=row.querySelector('[data-size-gb]');
      // Keep a snapshot so Esc can restore exactly what was shown before editing.
      row.dataset.sizeOriginalKb=inp?.value ?? '';
      row.dataset.sizeOriginalGb=out?.value ?? '';
      row.classList.add('size-row-editing');
      if(inp){inp.readOnly=false;inp.classList.add('is-editing');inp.focus();}
      const save=row.querySelector('.size-save'); if(save)save.disabled=false;
    }));

    // Esc while editing a Sizes row cancels the edit and restores the previous values.
    wrap.addEventListener('keydown',e=>{
      if(e.key!=='Escape')return;
      const active=document.activeElement;
      const row=active?.closest?.('.sizes-table tr.size-row-editing') || wrap.querySelector('.sizes-table tr.size-row-editing');
      if(!row)return;
      const inp=row.querySelector('[data-size-bytes]');
      const out=row.querySelector('[data-size-gb]');
      if(inp && Object.prototype.hasOwnProperty.call(row.dataset,'sizeOriginalKb')){
        inp.value=fmtBytes(row.dataset.sizeOriginalKb);
      }
      if(out && Object.prototype.hasOwnProperty.call(row.dataset,'sizeOriginalGb')){
        out.value=row.dataset.sizeOriginalGb;
      }
      if(inp){inp.readOnly=true;inp.classList.remove('is-editing');}
      const save=row.querySelector('.size-save'); if(save)save.disabled=true;
      row.classList.remove('size-row-editing');
      delete row.dataset.sizeOriginalKb;
      delete row.dataset.sizeOriginalGb;
      e.preventDefault();
      e.stopPropagation();
    });
    wrap.querySelectorAll('.size-save').forEach(btn=>btn.addEventListener('click',()=>{
      const row=btn.closest('tr'); const id=Number(row?.dataset.sizeId); const inp=row?.querySelector('[data-size-bytes]');
      if(!id||!inp||btn.disabled)return;
      const gb=gbFromBytes(inp.value);
      sizeOverrides[id]=gb;
      sizeDeleted.delete(id);
      // لو اللعبة كان عليها علامة ✕ حمراء: التعديل اليدوي بيشيلها
      try{ const ss=loadJSON(SIZE_SCAN_STATUS_KEY,{})||{}; if(ss[id]==='missing'){ delete ss[id]; saveJSON(SIZE_SCAN_STATUS_KEY,ss); } }catch(e){}
      saveJSON(SIZE_OVERRIDES_KEY,sizeOverrides);
      saveJSON(SIZE_DELETED_KEY,[...sizeDeleted]);
      const g=GAMES.find(x=>Number(x.id)===id); if(g) g.sizeGB=gb;
      row.classList.remove('size-row-editing');
      delete row.dataset.sizeOriginalKb;
      delete row.dataset.sizeOriginalGb;
      renderSizesTab(); renderHeroStats(); renderDashboard(); renderResults(); renderDrives();
    }));
    wrap.querySelectorAll('.size-delete').forEach(btn=>btn.addEventListener('click',()=>{
      const row=btn.closest('tr'); const id=Number(row?.dataset.sizeId); if(!id)return;
      const g=GAMES.find(x=>Number(x.id)===id);
      if(!confirm(tr(`حذف سجل الحجم "${g?.name||''}"؟`)))return;
      sizeDeleted.add(id);
      saveJSON(SIZE_DELETED_KEY,[...sizeDeleted]);
      renderSizesTab(); renderDrives();
    }));
    if(search && !search.dataset.bound){
      search.dataset.bound='1';
      search.addEventListener('input',renderSizesTab);
      search.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();renderSizesTab();}});
    }
    if(filter && !filter.dataset.bound){filter.dataset.bound='1';filter.addEventListener('change',renderSizesTab);}
    bindSizesImport();
  }
  function normSizeName(x){return String(x||'').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g,'');}
const _sizeTokCache=new Map();
// كلمات مالهاش علاقة باسم اللعبة: ريباكرز، نوع الإصدار، لغات، صيغ...
const SIZE_JUNK=new Set(['repack','repacks','dodi','fitgirl','plaza','gog','gogcom','multi','multilingual','multilanguage','www','gamestorrents','com','win','win64','win32','x64','x86','64bit','32bit','codex','skidrow','elamigos','rune','tenoke','flt','empress','rld','kaos','kaoss','steamrip','drmfree','portable','update','updates','build','hotfix','dlc','dlcs','bundle','pc','the','a','an','and','of','series','edition','version','deluxe','delux','ultimate','definitive','complete','goty','enhanced','anniversary','remastered','remaster','xatab','qoob','igggames','ovagames','corepack','blackbox','cpy','hoodlum','razor1911','p2p','preinstalled','crack','cracked','crackfix','compressed','highlycompressed','selective','download','torrent','iso','rip','setup','installer']);
// أرقام رومانية (I = 1, II = 2 ...) — بتتحول لأرقام عادية في الطرفين
const SIZE_ROMAN={i:'1',ii:'2',iii:'3',iv:'4',v:'5',vi:'6',vii:'7',viii:'8',ix:'9',x:'10',xi:'11',xii:'12',xiii:'13',xiv:'14',xv:'15',xvi:'16',xvii:'17',xviii:'18',xix:'19',xx:'20'};
const SIZE_WORDNUM={one:'1',two:'2',three:'3',four:'4',five:'5',six:'6',seven:'7',eight:'8',nine:'9',ten:'10'};
// "Gold Edition" / "Game of the Year" / "Director's Cut" ... = نوع إصدار مش اسم لعبة
const SIZE_EDITION_RE=/\b(?:game\s+of\s+the\s+year(?:\s+edition)?|director'?s\s+cut|(?:special|gold|royal|legendary|platinum|limited|standard|premium|digital|extended|expanded|enhanced|ultimate|deluxe|delux|definitive|complete|anniversary|collector'?s?|goty|remastered|steam|launch|day\s*one|next[\s-]*gen)\s+(?:edition|version|collection|bundle|pack|cut))\b/gi;
const SIZE_TAG_PAREN=/(?:^\s*v?\d+(?:[._]\d+)+|^\s*v\d+|\b(?:repack|fitgirl|dodi|multi\d*|build|update|dlcs?|gog|win(?:32|64)?|x64|x86|steam|portable|crack|fix|bonus|ost|selective|iso|rip|codex|skidrow|plaza|empress|elamigos|xatab|cpy|early\s*access)\b)/i;
function sizeTokens(raw){
  const key=String(raw||''); let c=_sizeTokCache.get(key); if(c)return c;
  let s=key.replace(/\u00a0/g,' ');
  s=s.replace(/\[[^\]]*\]|\{[^}]*\}/g,' ');                                  // [FitGirl Repack] [DODI-REPACK] [v1.2]
  s=s.replace(/\(([^)]*)\)/g,(m,t)=>SIZE_TAG_PAREN.test(t)?' ':' '+t+' ');   // (v1.0) (Repack) تتشال — (Last Light) (2033) بتفضل
  s=s.replace(/\+\s*(?:\d+\s*)?(?:dlcs?|bonus|ost|soundtrack|updates?|multiplayer|fix|crack|mods?|extras?)\b.*$/i,' ');
  s=s.replace(/\b(?:build|update|patch|hotfix|rev|revision|ver|version)[\s._-]*v?\d+(?:[._]\d+)*[a-z]?\b/gi,' ');
  s=s.replace(/\bv\d+(?:[._]\d+)*[a-z]?\b/gi,' ');                           // v1.2.3 / v2
  s=s.replace(/\b\d+\.\d+\.\d+(?:\.\d+)*\b/g,' ');
  s=s.replace(/\bb\d{4,}\b/gi,' ');
  s=s.replace(SIZE_EDITION_RE,' ');
  s=s.replace(/^\s*\d{1,2}\s*[-_.)]+\s*(?=[a-z])/i,'');                      // "01 - Hitman" / "2. Halo"
  s=s.replace(/([a-z])([A-Z])/g,'$1 $2');                                    // BulletStorm -> Bullet Storm
  s=s.replace(/['’`]/g,'');                                                   // Assassin's -> Assassins
  s=s.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g,' ').trim();
  const all=[]; s.split(' ').forEach(t=>{ if(!t)return; const m=/^([a-z]{3,})(\d{1,2})$/.exec(t); if(m){all.push(m[1],m[2]);} else all.push(t); });
  const kept=all.filter(t=>!SIZE_JUNK.has(t)&&!/^multi\d*$/.test(t));
  const base=kept.length?kept:all;
  const out=base.map((t,i)=>SIZE_WORDNUM[t]||(i>0&&SIZE_ROMAN[t])||t);
  _sizeTokCache.set(key,out); return out;
}
function sizeEd(a,b){ // Levenshtein
  if(a===b)return 0; const m=a.length,n=b.length; if(!m)return n; if(!n)return m;
  let prev=Array.from({length:n+1},(_,i)=>i);
  for(let i=1;i<=m;i++){ const cur=[i]; for(let j=1;j<=n;j++) cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1)); prev=cur; }
  return prev[n];
}
// كلمتين متشابهتين بغلطة إملائية بسيطة (aftur ≈ after)
function sizeFuzzyTok(x,y){
  if(/^\d+$/.test(x)||/^\d+$/.test(y))return false;
  if(Math.min(x.length,y.length)<5)return false;
  const lim=Math.max(x.length,y.length)>=8?2:1;
  return Math.abs(x.length-y.length)<=lim && sizeEd(x,y)<=lim;
}
function sizeMatchTokens(a,b){
  const used=new Array(b.length).fill(false); let exact=0,fuzzy=0; const rest=[];
  a.forEach(x=>{ const k=b.findIndex((y,i)=>!used[i]&&y===x); if(k>=0){used[k]=true;exact++;} else rest.push(x); });
  rest.forEach(x=>{ const k=b.findIndex((y,i)=>!used[i]&&sizeFuzzyTok(x,y)); if(k>=0){used[k]=true;fuzzy++;} });
  return {exact,fuzzy};
}
const _isNumTok=x=>/^\d+$/.test(x);
function sizeScore(a,b,lenient){
  if(!a.length||!b.length)return 0;
  let _soft=false;
  // الجزء الأول بيتكتب كتير من غير رقم: "Resident Evil" = "Resident Evil I" = "Resident Evil 1"
  const _n=x=>x.filter(_isNumTok), _only1=x=>{const n=_n(x);return n.length===1&&n[0]==='1';};
  if(_only1(a)&&!_n(b).length){ a=a.filter(t=>t!=='1'); _soft=true; } else if(_only1(b)&&!_n(a).length){ b=b.filter(t=>t!=='1'); _soft=true; }
  if(!a.length||!b.length)return 0;
  const nA=a.filter(_isNumTok), nB=b.filter(_isNumTok);
  if(nA.length&&nB.length&&!nA.some(x=>nB.includes(x)))return 0;   // أرقام مختلفة = لعبة تانية
  const {exact,fuzzy}=sizeMatchTokens(a,b), tot=a.length+b.length;
  let best=2*exact/tot;
  if(fuzzy) best=Math.max(best,Math.min(0.84,2*(exact+fuzzy)/tot*0.97));        // غلطة إملائية: اسأل دايماً
  // مقارنة الاسم ملزوق: Black List = Blacklist / after-us = afterus / أخطاء إملائية
  const sq=sizeDice(a.join(''),b.join(''));
  if(sq>=0.9) best=Math.max(best,Math.abs(a.join("").length-b.join("").length)<=1?sq:Math.min(0.84,sq)); else if(sq>=0.6) best=Math.max(best,Math.min(0.84,sq*0.95));
  // اسم اللعبة كله موجود جوه الاسم التاني (Bulletstorm ⊂ Bulletstorm Full Clip): اسأل
  const [S,L]=a.length<=b.length?[a,b]:[b,a];
  if(S.length<L.length && S.join('').length>=6){
    const mm=sizeMatchTokens(S,L), nL=L.filter(_isNumTok), nS=S.filter(_isNumTok);
    if(mm.exact+mm.fuzzy===S.length && nL.every(n=>nS.includes(n))) best=Math.max(best,Math.min(0.84,0.62+0.22*S.length/L.length));
  }
  // رقم موجود في اسم واحد بس (Resident Evil ↔ Resident Evil 2): ممكن تكون لعبة تانية، اسأل
  if((nA.length>0)!==(nB.length>0)&&!lenient) best=Math.min(best,0.8);   // lenient = لعبة جوه فولدر سلسلة: الرقم ممكن يتسكت عنه (Black Flag = AC IV)
  // Remake ≠ الأصلية (Resident Evil 4 Remake ↔ Resident Evil 4): اسأل
  if(a.includes('remake')!==b.includes('remake')) best=Math.min(best,0.8);
  if(_soft) best=Math.min(best,0.97);   // "بدون رقم" = الجزء الأول، بس التطابق الحرفي (MK 1 = MK 1) يكسب عليه
  return best;
}
function sizeDice(a,b){
  if(a.length<2||b.length<2)return 0;
  const m=new Map(); for(let i=0;i<a.length-1;i++){const k=a.substr(i,2);m.set(k,(m.get(k)||0)+1);}
  let ov=0; for(let i=0;i<b.length-1;i++){const k=b.substr(i,2);const c=m.get(k)||0;if(c>0){m.set(k,c-1);ov++;}}
  return 2*ov/(a.length+b.length-2);
}
function matchSizes(list,games,minScore){
  const G=games.map(g=>({g,t:sizeTokens(g.name)}));
  const _SER=/\s*series\s*$/i;
  const items=list.map((it,i)=>{
    const lvl=Number(it.level||1), segs=String(it.path||'').split(/[\\/]+/).filter(Boolean), par=segs.length>=2?segs[segs.length-2]:'';
    const ct=(lvl>=2&&_SER.test(par))?sizeTokens(par.replace(_SER,'')+' '+it.name):null;   // لعبة جوه فولدر سلسلة: بنجرب اسم السلسلة + اسم الفولدر
    return {it,i,t:sizeTokens(it.name),ct,lvl,bytes:Number(it.bytes)||0,path:String(it.path||'').toLowerCase()};
  }).filter(x=>x.bytes>0&&x.t.length);
  const pairs=[]; items.forEach(x=>G.forEach(y=>{const sc=Math.max(sizeScore(x.t,y.t),x.ct?sizeScore(x.ct,y.t,true):0); if(sc>=minScore)pairs.push({x,y,sc});}));
  pairs.sort((p,q)=>q.sc-p.sc);
  const usedItem=new Set(), usedGame=new Set(), res=[];
  // pass 1: level-2 folders first (they are the real games inside series folders)
  [2,1].forEach(level=>pairs.forEach(p=>{
    if(p.x.lvl!==level||usedItem.has(p.x.i)||usedGame.has(p.y.g.id))return;
    if(level===1){
      if(_SER.test(String(p.x.it.name)))return;     // فولدر SERIES = حاوية للألعاب اللي جواه، مش لعبة
      if(items.some(o=>o.lvl===2&&usedItem.has(o.i)&&o.path.startsWith(p.x.path))&&p.sc<1)return;
    }
    usedItem.add(p.x.i); usedGame.add(p.y.g.id); res.push({folder:p.x.it.name,game:p.y.g,bytes:p.x.bytes,score:p.sc});
  }));
  const missed=items.filter(x=>x.lvl===1&&!usedItem.has(x.i)&&!/series\s*$/i.test(String(x.it.name))).map(x=>x.it.name);
  return {res,missed};
}

  function bindSizesImport(){
    const btn=document.getElementById('sizes-import-btn'), file=document.getElementById('sizes-import-file');
    if(!btn||!file||btn.dataset.bound)return; btn.dataset.bound='1';
    btn.addEventListener('click',()=>file.click());
    file.addEventListener('change',async()=>{
      const f=file.files&&file.files[0]; if(!f)return;
      let list; try{ list=JSON.parse((await f.text()).replace(/^\uFEFF/,'')); }catch(e){ alert('ملف JSON غير صالح'); file.value=''; return; }
      if(!Array.isArray(list)){ alert('الملف لازم يكون قائمة (array)'); file.value=''; return; }
      const {res,missed}=matchSizes(list,GAMES.filter(g=>!sizeDeleted.has(Number(g.id))),0.6);
      const sure=res.filter(r=>r.score>=0.85), maybe=res.filter(r=>r.score<0.85);
      let take=sure.slice();
      if(maybe.length){
        const txt=maybe.map(r=>`• ${r.folder}  ←→  ${r.game.name}`).join('\n');
        if(confirm(`${maybe.length} تطابق مش مؤكد 100%، راجعهم:\n\n${txt.slice(0,1500)}\n\nموافق = طبّقهم كلهم، إلغاء = تجاهلهم (وتقدر تعدّلهم يدوي).`)) take=take.concat(maybe);
      }
      take.forEach(r=>{ const gb=gbFromBytes(r.bytes); sizeOverrides[r.game.id]=gb; r.game.sizeGB=gb; sizeDeleted.delete(Number(r.game.id)); });
      saveJSON(SIZE_OVERRIDES_KEY,sizeOverrides); saveJSON(SIZE_DELETED_KEY,[...sizeDeleted]);
      file.value='';
      renderSizesTab(); try{renderHeroStats();renderDashboard();renderResults();renderDrives();}catch(e){}
      alert(`تم تحديث ${take.length} لعبة.\n`+(missed.length?`\nمجلدات ملقتش لها لعبة في المكتبة (${missed.length}):\n`+missed.slice(0,30).join('\n')+(missed.length>30?'\n...':''):'\nكل المجلدات اتطابقت.'));
    });
  }

  /* ================= SIZE SCANNER API (js/size-scanner.js) ================= */
  window.GameVaultSizes={
    getGames:()=>GAMES.filter(g=>!sizeDeleted.has(Number(g.id))),
    getAllGames:()=>GAMES.slice(),
    getDrives:()=>[...new Set(GAMES.map(g=>g.hdd).filter(Boolean))],
    matchSizes,
    tokens:sizeTokens,
    similarity:(a,b,o)=>sizeScore(sizeTokens(a),sizeTokens(b),!!(o&&o.lenient)),
    // rows: [{id, bytes}] — بيسجل الأحجام زي ما بيعمل زرار Import بالظبط
    apply(rows){
      let n=0; const srcs=loadJSON(SIZE_SRC_KEY,{})||{};
      rows.forEach(r=>{ const g=GAMES.find(x=>Number(x.id)===Number(r.id)); if(!g||!(r.bytes>0))return;
        const gb=gbFromBytes(r.bytes); sizeOverrides[g.id]=gb; g.sizeGB=gb; sizeDeleted.delete(Number(g.id)); n++;
        if(r.src) srcs[g.id]={drive:r.src.drive||'',path:r.src.path||'',bytes:r.bytes}; });
      saveJSON(SIZE_OVERRIDES_KEY,sizeOverrides); saveJSON(SIZE_DELETED_KEY,[...sizeDeleted]); saveJSON(SIZE_SRC_KEY,srcs);
      return n;
    },
    // نتيجة الفحص: found = ids اتلقت (أزرق) — missing = ids ملقيناهاش (X أحمر)
    setScanStatus(found,missing){
      const m=loadJSON(SIZE_SCAN_STATUS_KEY,{})||{};
      (missing||[]).forEach(id=>{m[id]='missing';});
      (found||[]).forEach(id=>{m[id]='found';});
      saveJSON(SIZE_SCAN_STATUS_KEY,m);
    },
    refresh(){ try{renderSizesTab();}catch(e){} try{renderHeroStats();renderDashboard();renderResults();renderDrives();}catch(e){} }
  };

  /* ================= REQUESTED UPGRADES ================= */
  const PLAY_LOGS = window.GameVaultData.playLogs || [];
  state.dateSortKey='start'; state.dateSortDir=1;
  let lang = localStorage.getItem('gameVault_lang_v1') || 'en';
  const I18N = {
    "كل العلامات":"All marks","✕ مالقاهوش":"✕ Not found","🔵 اتلقى":"🔵 Found","بدون علامة":"No mark",
    "اسم الهارد (مثال: SSD-01)":"Drive name (e.g. SSD-01)","السعة GB":"Capacity GB","＋ إضافة هارد":"＋ Add drive","✏️ تعديل":"✏️ Edit","💾 حفظ":"💾 Save","✖ إلغاء":"✖ Cancel",
    "المساحة الكلية":"Total space","المساحة المستخدمة":"Used space","مساحات أخرى":"Other space","المساحة الفارغة":"Free space","فارغة":"Free","إجمالي السعة":"Total capacity","إجمالي المستخدم":"Total used","إجمالي الفارغ":"Total free",
    "⚠ تجاوز السعة":"⚠ Over capacity","اكتب السعة الكلية فوق":"Enter the total capacity above",
    'أرشيف الألعاب':"Mostafa's Pc Data",'سجل شخصي':'Personal Record','فهرسة كاملة لمقتنياتك عبر Drives، مع بحث وفرز وتحليل للمجموعة':'Complete catalog of your games across drives, with search, sorting and analytics',
    'Home':'Home','Drives':'Drives','Library':'Library','Game Dates':'Game Dates','إضافة لعبة':'Add Game',
    'Collection Overview':'Collection Overview','Dynamic Reports':'Dynamic Reports','اختر التقرير الذي تريد عرضه وسيتم تحديثه مباشرة من بيانات Library.':'Choose a report and it will update directly from your library data.',
    'Collection Summary':'Collection Summary','Genres':'Genres','Release Years':'Release Years','Screens, Resolution & GPUs':'Screens, Resolutions & GPUs','الجهاز':'Device','كارت الشاشة':'Graphics Card','Play Activity by Year':'Play Activity by Year','Series':'Series',
    'Genres الأكثر تكرارًا':'Top Genres','Playing State':'Play Status','Final Rating':'Final Verdict','Games by Release Decade':'Games by Release Decade','Perspective':'Perspective','أكثر Series تكرارًا':'Top Series',
    'توزيع المساحة':'Storage Distribution','البحث والتصفح':'Search & Browse','Game Dates ومدة اللعب':'Game Dates & Play Duration','إضافة لعبة جديدة للمكتبة':'Add a New Game',
    'بحث باسم اللعبة، السلسلة، الشركة المطوّرة، أو الشخصية Home...':'Search by game, series, developer, or main character...',
    'ابحث باسم اللعبة...':'Search by game name...','إجمالي الألعاب':'Total Games','ألعاب مكتملة':'Completed','بانتظار اللعب':'Awaiting Play','ألعاب مسجّل لها تواريخ':'Games with Dates',
    'إجمالي أيام اللعب':'Total Play Days','متوسط الأيام لكل لعبة':'Average Days per Game','سجلات اللعب':'Play Records','متوسط الأيام':'Average Days',
    'اللعبة':'Game','تاريخ البدء':'Start Date','تاريخ الانتهاء':'End Date','المدة (أيام)':'Duration (Days)','نوع الشاشة':'Screen Type','كارت الشاشة':'Graphics Card','الدقة':'Resolution','ملاحظات':'Notes','ملاحظاتك عن اللعبة':'Your notes about this game','اكتب أي ملاحظة تحب تفتكرها عن اللعبة...':'Write anything you want to remember about this game...','عدد مرات اللعب':'Play Count','ترتيب اللعبة في Ranking':'Game rank in Ranking',
    'السابق':'Previous','التالي':'Next','عرض الكل':'Show All','الاسم (أ-ي)':'Name (A-Z)','سنة الإصدار (الأحدث أولاً)':'Release Year (Newest)','سنة الإصدار (الأقدم أولاً)':'Release Year (Oldest)','الحجم (الأكبر أولاً)':'Size (Largest)','الحجم (الأصغر أولاً)':'Size (Smallest)',
    'Site Options':'Site Options','التصنيف العمري':'Age Rating','الدعم العربي':'Arabic Support','الدعم العربي':'Arabic Support','شركة التطوير':'Developer','الهارد':'Drive',
    'الأحجام / Sizes':'Sizes','＋ 🎮':'＋ 🎮','آخر تاريخ لعب':'Last Played Date','تحديث بيانات اللعبة':'Edit Game Data','حذف اللعبة بالكامل':'Delete Game Completely','حذف السجل':'Delete Record','رمضان':'Ramadan','الأحجام':'Sizes','أحجام الألعاب':'Game Sizes','بيانات الأحجام محمّلة تلقائيًا من صفحة Sizes في ملف Excel، ويمكن تعديلها من هنا.':'Game sizes are loaded automatically from the Excel data and can be edited here.',
    '＋ إضافة / تعديل حجم':'＋ Add / Edit Size','Actions':'Actions','Edit':'Edit','حجم':'Size','الحجم':'Size',
    'إضافة لعبة إلى التواريخ':'Add Game to Dates','الاختيار متاح فقط من الألعاب الموجودة في Library.':'Only games already in the library can be selected.',
    '— اختر لعبة من Library —':'— Choose a game from the library —','حفظ السجل':'Save Record','حفظ':'Save',
    'قيمة جديدة':'New Value','اكتب اسم اللعبة كاملًا أو جزءًا منه...':'Type the full or partial game name...',
    'جميع التقارير في مكان واحد، ويتم تحديثها مباشرة من بيانات Library وتواريخ اللعب.':'All reports in one place, updated directly from library data and play dates.',
    'Plays by Year (New / Old / Total)':'Play by Year (New / Old / Total)','Most and Least Played Years':'Most and Least Played Years','Series Completion Rate':'Series Completion Rate','Last 30 Games Played':'Last 30 Games Played',
    'الألعاب المكتملة':'Completed Games','حجم الألعاب المكتملة':'Completed Games Size','ألعاب مكتملة تم لعبها':'Completed Games Played','سجلات اللعب للألعاب المكتملة':'Play Records for Completed Games',
    'لا توجد بيانات.':'No data.','الشاشات':'Screens','الدقة':'Resolution','عدد مرات اللعب':'Play Count','ترتيب اللعبة في Ranking':'Game rank in Ranking','كروت الشاشة':'Graphics Cards','إجمالي مرات اللعب':'Total Play Sessions','عدد الألعاب التي تم لعبها':'Games Played','مرات لعب جديدة':'New Play Sessions','مرات لعب قديمة':'Old Play Sessions',
    'عدد الألعاب التي لعبت في كل سنة':'Games Played Each Year','أكثر السنوات لعبًا':'Most Played Years','أقل السنوات لعبًا':'Least Played Years','جديدة':'New','قديمة':'Old','الإجمالي':'Total','عدد Series':'Number of Series','ألعاب مكتملة داخل Series':'Completed Games in Series','إجمالي ألعاب Series':'Total Series Games','نسبة إكمال Series':'Series Completion Rate','السلسلة':'Series','المكتمل':'Completed','نسبة الإكمال':'Completion Rate','آخر سجلات اللعب':'Latest Play Records','ألعاب جديدة':'New Games','ألعاب قديمة':'Old Games','اسم اللعبة':'Game Name','التاريخ':'Date','التصنيف':'Type'

,
    "أرشيف الألعاب":"Mostafa's PC Data",
    "سجل شخصي":"Personal Record",
    "فهرسة كاملة لمقتنياتك عبر Drives، مع بحث وفرز وتحليل للمجموعة":"Complete catalog of your collection across drives, with search, sorting, and collection analysis",
    "أدخل السعة الكلية لكل هارد لمعرفة المساحة المتبقية (تُحفظ في متصفحك)":"Enter the total capacity of each drive to calculate remaining space (saved in your browser)",
    "عرض اختياراتي المفضّلة فقط (GOTY)":"Show only my favorites (GOTY)",
    "عرض الألعاب المفضّلة فقط":"Show only Favorites",
    "مسح كل الفلاتر":"Clear All Filters",
    "لا توجد ألعاب مطابقة لهذا البحث أو الفلاتر المحددة.":"No games match this search or the selected filters.",
    "طور لعب مميز":"Featured Gameplay",
    "جرافيك مميز":"Featured Graphics",
    "عالم مفتوح مميز":"Featured Open World",
    "أجواء مميزة":"Featured Atmosphere",
    "قصة مميزة":"Featured Story",
    "بها أعطال":"Has Bugs",
    "السلسلة":"Series",
    "الشركة المطوّرة":"Developer",
    "الشخصية Home":"Main Character",
    "المنظور":"Perspective",
    "نوع النسخة":"Version Type",
    "نوع الإصدار":"Edition Type",
    "System":"System",
    "تاريخ الإصدار":"Release Date",
    "آخر تاريخ لعب":"Last Played Date",
    "مدة اللعب (أيام)":"Play Duration (Days)",
    "الدعم العربي":"Arabic Support",
    "إصدار اللعبة":"Game Version",
    "آخر تحديث للعبة":"Last Game Update",
    "تاريخ الإضافة للمكتبة":"Added to Library",
    "آخر تعديل في المكتبة":"Last Edited in Library",
    "اختيار مفضّل":"Favorite",
    "وقت التثبيت":"Install Time",
    "إضافة صورة":"Add Image",
    "تحديث الصورة":"Update Image",
    "حذف الصورة":"Delete Image",
    "تحديث بيانات اللعبة":"Edit Game Data",
    "حذف اللعبة بالكامل":"Delete Game Completely",
    "اسم اللعبة":"Game Name",
    "نوع":"Genre",
    "Playing State":"Play Status",
    "Final Rating":"Final Verdict",
    "نوع الإصدار (Remaster/Remake)":"Edition Type (Remaster/Remake)",
    "اختيار مفضّل (GOTY)":"Favorite (GOTY)",
    "شوهدت على LED TV":"Seen on LED TV",
    "سمات مميزة":"Featured Attributes",
    "من فضلك اكتب اسم اللعبة أولاً.":"Please enter the game name first.",
    "السلسلة حقل إجباري. اختر سلسلة أو أضف سلسلة جديدة من زر ＋.":"Series is required. Choose a series or add a new one with ＋.",
    "إضافة اللعبة للمكتبة":"Add Game to Library",
    "إضافة لعبة جديدة":"Add New Game",
    "إضافة قيمة جديدة":"Add New Value",
    "اكتب القيمة الجديدة":"Enter new value",
    "حفظ":"Save",
    "إضافة لعبة إلى التواريخ":"Add Game to Dates",
    "سجلات اللعب":"Play Records",
    "متوسط الأيام":"Average Days",
    "إجمالي أيام اللعب":"Total Play Days",
    "اكتب اسم اللعبة كاملًا أو جزءًا منه...":"Type the full or partial game name...",
    "حفظ السجل":"Save Record",
    "حذف السجل":"Delete Record",
    "تاريخ البدء":"Start Date",
    "تاريخ الانتهاء":"End Date",
    "المدة (أيام)":"Duration (Days)",
    "نوع الشاشة":"Screen Type",
    "كارت الشاشة":"Graphics Card",
    "الدقة":"Resolution",
    "— اختر لعبة من Library —":"— Choose a game from the library —",
    "اختر لعبة من Library أولًا.":"Choose a game from the library first.",
    "هذه اللعبة مضافة بالفعل إلى التواريخ.":"This game is already added to dates.",
    "الاختيار متاح فقط من الألعاب الموجودة في Library.":"Only games already in the library can be selected.",
    "مكتملة":"Completed",
    "لم تُلعب بعد":"Not Played Yet",
    "غير مكتملة":"Not Completed",
    "غير قابلة للتقييم":"Not Rankable",
    "مثبّتة":"Installed",
    "قيد اللعب حاليًا":"Playing Now",
    "أسطورية":"Epic",
    "رائعة":"Great",
    "جيدة جدًا":"Very Good",
    "جيدة":"Good",
    "مقبولة":"Not Bad",
    "ضعيفة":"Bad",
    "حنين للماضي":"Nostalgic",
    "منظور أول":"First Person",
    "منظور ثالث":"Third Person",
    "أول وثالث":"First & Third",
    "منصات ثنائية الأبعاد":"2D Platformer",
    "منصات 2.5D":"2.5D Platformer",
    "علوي ثلاثي الأبعاد":"3D Top-Down",
    "مدعوم من الشركة":"Company Supported",
    "مدعوم كامل معربين":"Fully Arabized",
    "مدعوم جزئي معربين":"Partially Arabized",
    "نعم":"Yes",
    "لا":"No",
    "بدون سلسلة (مستقلة)":"Standalone (No Series)",
    "Dynamic Reports":"Dynamic Reports",
    "اختر التقرير الذي تريد عرضه وسيتم تحديثه مباشرة من بيانات Library.":"Choose a report and it will update directly from your library data.",
    "إجمالي الألعاب":"Total Games",
    "حجم Library":"Library Size",
    "ألعاب لها تواريخ لعب":"Games with Play Dates",
    "سجلات التواريخ من Excel":"Date Records from Excel",
    "لا توجد بيانات.":"No data.",
    "الشاشات":"Screens",
    "كروت الشاشة":"Graphics Cards",
    "Play Activity by Year":"Play Activity by Year",
    "آخر 5 ألعاب تم لعبها":"Last 5 Games Played",
    "أقدم 5 ألعاب تم لعبها":"5 Oldest Games Played",
    "إنجاز Series":"Series Progress",
    "مكتمل ÷ إجمالي ألعاب السلسلة":"Completed ÷ Total Series Games",
    "أكثر Series لعبًا":"Most Played Series",
    "لا توجد سلاسل.":"No series.",
    "السابق":"Previous",
    "التالي":"Next",
    "الأخير":"Last",
    "الاسم (أ-ي)":"Name (A-Z)",
    "سنة الإصدار (الأحدث أولاً)":"Release Year (Newest First)",
    "سنة الإصدار (الأقدم أولاً)":"Release Year (Oldest First)",
    "الحجم (الأكبر أولاً)":"Size (Largest First)",
    "الحجم (الأصغر أولاً)":"Size (Smallest First)",
    "المضاف حديثًا (الأحدث أولاً)":"Recently Added (Newest First)",
    "20 / صفحة":"20 / page",
    "40 / صفحة":"40 / page",
    "80 / صفحة":"80 / page",
    "عرض الكل":"Show All",
    "هاردات نشطة":"Active Drives",
    "بانتظار اللعب":"Awaiting Play",
    "من اختياراتك المفضّلة (GOTY)":"From My Favorites (GOTY)",
    "القيمة الجديدة":"New Value",
    "إلغاء":"Cancel",
    "إغلاق":"Close",
    "موافق":"OK",
    "لا توجد ألعاب مسجلة.":"No games recorded.",
    "لا توجد بيانات بعد":"No data yet",
    "Home":"Home",
    "Drives":"Drives",
    "Library":"Library",
    "Game Dates":"Game Dates",
    "إجراءات":"Actions",
    "تعديل بيانات الحجم":"Edit Size Data",
    "حفظ الحجم":"Save Size",
    "حذف سجل الحجم":"Delete Size Record",
    "إضافة صورة":"Add Image",
    "تحديث الصورة":"Update Image",
    "حذف الصورة":"Delete Image",
    "آخر صفحة":"Last Page",
    "هاردات نشطة":"Active Drives",
    "ألعاب مكتملة":"Completed Games",
    "ألعاب مسجّل لها تواريخ":"Games with Dates",
    "مكتملة":"Completed",
    "لم تُلعب بعد":"Not Played Yet",
    "غير مكتملة":"Not Completed",
    "غير قابلة للتقييم":"Not Rankable",
    "مثبّتة":"Installed",
    "قيد اللعب حاليًا":"Playing Now",
    "أسطورية":"Epic",
    "جيدة جدًا":"Very Good",
    "جيدة":"Good",
    "مقبولة":"Not Bad",
    "ضعيفة":"Bad",
    "حنين للماضي":"Nostalgic",
    "مدعوم من الشركة":"Company Supported",
    "مدعوم كامل معربين":"Fully Arabized",
    "مدعوم جزئي معربين":"Partially Arabized",
    "نعم":"Yes",
    "لا":"No",
    "بدون سلسلة (مستقلة)":"Standalone (No Series)",
    "السعة":"Capacity",
    "اسم الهارد":"Drive Name",
    "إضافة هارد":"Add Drive",
    "إجمالي المساحة":"Total Capacity",
    "المتبقي":"Remaining",
    "مستخدمة":"Used",
    "كل Drives":"All Drives",
    "ابحث باسم اللعبة أو الهارد...":"Search by game or drive...",
    "أحجام الألعاب":"Game Sizes",
    "بيانات الأحجام محمّلة تلقائيًا من صفحة Sizes في ملف Excel، ويمكن تعديلها من هنا.":"Game size data is loaded automatically from the Sizes sheet in the Excel file and can be edited here.",
    "الحجم (Byte)":"Size (Byte)",
    "الحجم (GB)":"Size (GB)",
    "أدخل السعة الكلية":"Enter total capacity",
    "القيمة الجديدة":"New Value",
    "يمكنك إدخال أي سعة تريدها، وتُحفظ محليًا.":"You can enter any capacity; it is saved locally.",
    "تُحفظ في متصفحك":"Saved in your browser.",
    "إضافة لعبة إلى التواريخ":"Add Game to Dates",
    "إضافة لعبة جديدة":"Add New Game",
    "إضافة لعبة جديدة للمكتبة":"Add a New Game",
    "Playing State":"Play Status",
    "Final Rating":"Final Verdict",
    "Perspective":"Perspective",
    "السلسلة":"Series",
    "النوع":"Genre",
    "الشركة المطوّرة":"Developer",
    "الشخصية Home":"Main Character",
    "نوع النسخة":"Version Type",
    "نوع الإصدار":"Edition Type",
    "رمضان":"Ramadan",
    "الدعم العربي":"Arabic Support",
    "اختيار مفضّل":"Favorite",
    "اختيار مفضّل (GOTY)":"Favorite (GOTY)",
    "شوهدت على LED TV":"Seen on LED TV",
    "إصدار اللعبة":"Game Version",
    "آخر تحديث للعبة":"Last Game Update",
    "تاريخ الإضافة للمكتبة":"Added to Library",
    "آخر تعديل في المكتبة":"Last Edited in Library",
    "وقت التثبيت":"Install Time",
    "تاريخ الإصدار":"Release Date",
    "مدة اللعب (أيام)":"Play Duration (Days)",
    "طور لعب مميز":"Featured Gameplay",
    "جرافيك مميز":"Featured Graphics",
    "عالم مفتوح مميز":"Featured Open World",
    "أجواء مميزة":"Featured Atmosphere",
    "قصة مميزة":"Featured Story",
    "بها أعطال":"Has Bugs",
    "من فضلك اكتب اسم اللعبة أولاً.":"Please enter the game name first.",
    "السلسلة حقل إجباري. اختر سلسلة أو أضف سلسلة جديدة من زر ＋.":"Series is required. Choose a series or add a new one with ＋.",
    "تمت إضافة":"Added",
    "إلى Library بنجاح.":"to the library successfully.",
    "هذه اللعبة مضافة بالفعل إلى التواريخ.":"This game is already added to dates.",
    "اختر لعبة من Library أولًا.":"Choose a game from the library first.",
    "الاختيار متاح فقط من الألعاب الموجودة في Library.":"Only games already in the library can be selected.",
    "إضافة قيمة جديدة":"Add New Value",
    "اكتب القيمة الجديدة":"Enter new value",
    "حفظ":"Save",
    "إلغاء":"Cancel",
    "إغلاق":"Close",
    "موافق":"OK",
    "لا توجد بيانات.":"No data.",
    "لا توجد بيانات بعد":"No data yet",
    "لا توجد ألعاب مسجلة.":"No games recorded.",
    "لا توجد ألعاب مطابقة لهذا البحث أو الفلاتر المحددة.":"No games match this search or the selected filters.",
    "مسح كل الفلاتر":"Clear All Filters",
    "عرض اختياراتي المفضّلة فقط (GOTY)":"Show only my favorites (GOTY)",
    "عرض الألعاب المفضّلة فقط":"Show only Favorites",
    "Dynamic Reports":"Dynamic Reports",
    "Collection Summary":"Collection Summary",
    "Genres":"Genres",
    "Release Years":"Release Years",
    "Screens, Resolution & GPUs":"Screens, Resolutions & Graphics Cards",
    "Play Activity by Year":"Play Activity by Year",
    "Series":"Series",
    "Genres الأكثر تكرارًا":"Top Genres",
    "Games by Release Decade":"Games by Release Decade",
    "أكثر Series تكرارًا":"Top Series",
    "أكثر Series لعبًا":"Most Played Series",
    "آخر 5 ألعاب تم لعبها":"Last 5 Games Played",
    "أقدم 5 ألعاب تم لعبها":"5 Oldest Games Played",
    "إنجاز Series":"Series Progress",
    "مكتمل ÷ إجمالي ألعاب السلسلة":"Completed ÷ Total Series Games",
    "لا توجد سلاسل.":"No series.",
    "توزيع المساحة":"Storage Distribution",
    "البحث والتصفح":"Search & Browse",
    "Game Dates ومدة اللعب":"Game Dates & Play Duration",
    "فهرسة كاملة لمقتنياتك عبر Drives، مع بحث وفرز وتحليل للمجموعة":"Complete catalog of your collection across drives, with search, sorting, and collection analysis",
    "سجل شخصي":"Personal Record",
    "أرشيف الألعاب":"Mostafa's PC Data",
    "Site Options":"Site Options",
    "إجمالي الألعاب":"Total Games",
    "حجم Library":"Library Size",
    "ألعاب لها تواريخ لعب":"Games with Play Dates",
    "سجلات التواريخ من Excel":"Date Records from Excel",
    "الشاشات":"Screens",
    "كروت الشاشة":"Graphics Cards",
    "الدقة":"Resolution",
    "اللعبة":"Game",
    "تاريخ البدء":"Start Date",
    "تاريخ الانتهاء":"End Date",
    "المدة (أيام)":"Duration (Days)",
    "السابق":"Previous",
    "التالي":"Next",
    "عرض الكل":"Show All",
    "الاسم (أ-ي)":"Name (A-Z)",
    "سنة الإصدار (الأحدث أولاً)":"Release Year (Newest First)",
    "سنة الإصدار (الأقدم أولاً)":"Release Year (Oldest First)",
    "الحجم (الأكبر أولاً)":"Size (Largest First)",
    "الحجم (الأصغر أولاً)":"Size (Smallest First)",
    "المضاف حديثًا (الأحدث أولاً)":"Recently Added (Newest First)",
    "20 / صفحة":"20 / page",
    "40 / صفحة":"40 / page",
    "80 / صفحة":"80 / page",
    "＋ إضافة لعبة إلى التواريخ":"＋ Add Game to Dates",
    "＋ إضافة هارد":"＋ Add Drive",
    "＋ 🎮":"＋ 🎮",
    "نوع الشاشة":"Screen Type",
    "كارت الشاشة":"Graphics Card",
    "حفظ السجل":"Save Record",
    "حذف السجل":"Delete Record",
    "بحث باسم اللعبة، السلسلة، الشركة المطوّرة، أو الشخصية Home...":"Search by game, series, developer, or main character...",
    "ابحث باسم اللعبة...":"Search by game name...",
    "نوع الإصدار (Remaster/Remake)":"Edition Type (Remaster/Remake)",
    "سمات مميزة":"Featured Attributes",
    "إضافة اللعبة للمكتبة":"Add Game to Library",
    "GOTY":"GOTY",
    "غير محدد":"Not Specified",
    "مثال: SSD-01":"Example: SSD-01",
    "تعديل السعة":"Edit Capacity",
    "حفظ السعة":"Save Capacity",
    "اكتب اسم الهارد والسعة أولاً.":"Enter the drive name and capacity first.",
    "التقييم":"Rating",
    "سنة الإصدار":"Release Year",
    "التحكم في الفلاتر":"Filter Controls",
    "طي الكل":"Collapse All",
    "فرد الكل":"Expand All",
    "فتح الفلاتر":"Open Filters",
    "إغلاق الفلاتر":"Close Filters",
    "تم حفظ التغيرات بنجاح":"Changes saved successfully",
    "عدد الأيام منذ آخر لعب":"Days Since Last Played",
    "يوم":"days",
    "اسم اللعبة *":"Game Name *",
    "اختيارات الدقة محددة فقط بـ: 480P, 720P, 1080P, 1440P, 4k":"Resolution options are limited to: 480P, 720P, 1080P, 1440P, 4k",
    "تعديل السجل":"Edit Record",
    "اكتب اسم اللعبة للبحث في جميع ألعاب Library.":"Type the game name to search all Library games.",
    "تاريخ البداية":"Start Date",
    "الشاشة":"Screen",
    "الريزوليوشن":"Resolution",
    "تم الحفظ بنجاح":"Saved successfully",
    "العربية":"Arabic",
    "يرجى السماح بالنوافذ المنبثقة للتصدير والطباعة.":"Please allow pop-ups for export and printing.",
    "تصدير PDF":"Export PDF",
    "تصدير Excel 365":"Export Excel 365",
    "طباعة":"Print",
    "Expand all":"فرد الكل",
    "Collapse all":"طي الكل",
    "السجل":"History",
    "سجل":"record",
    "سجل لعب":"play records",
    "كل سجلات اللعب":"All play records",
    "سجل جميع ألعاب السلسلة من التاريخ الأول إلى الأخير":"All games in this series from the first date to the last",
    "لا يوجد سجل لعب":"No play history",
    "تاريخ البداية":"Start Date",
    "تاريخ النهاية":"End Date",
    "مدة اللعب (أيام)":"Play Duration (Days)",
    "الشاشة":"Screen",
    "الدقة":"Resolution",
    "الجهاز":"Device",
    "كارت الشاشة":"Graphics Card",
    "يوم منذ آخر لعب":"days since last played",
    "لم يتم لعبها":"Never played"  };
  /* ===== محرك الترجمة الكامل (عربي ⇄ إنجليزي): كلمات + حروف + أرقام + علامات ===== */
  const GVX = window.GV_I18N_EXTRA || {ar2en:[],en2ar:[],rulesEN2AR:[],rulesAR2EN:[]};
  const DICT_AR2EN = Object.assign({}, I18N); GVX.ar2en.forEach(([a,e])=>{ DICT_AR2EN[a]=e; });
  const DICT_EN2AR = {}; Object.keys(DICT_AR2EN).forEach(a=>{ const e=DICT_AR2EN[a]; if(e && !(e in DICT_EN2AR) && !/[\u0600-\u06FF]/.test(e)) DICT_EN2AR[e]=a; });
  GVX.en2ar.forEach(([e,a])=>{ DICT_EN2AR[e]=a; });
  const I18N_REV = DICT_EN2AR;
  const L_AR='\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF', L_EN='A-Za-z0-9';
  function compileDict(map, cls, exactOnly){
    const escRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const keys=Object.keys(map).filter(k=>k && k.trim() && !exactOnly(k)).sort((a,b)=>b.length-a.length).map(escRe);
    return keys.length ? new RegExp('(?<!['+cls+'])(?:'+keys.join('|')+')(?!['+cls+'])','g') : null;
  }
  const RE_AR2EN = compileDict(DICT_AR2EN, L_AR, k=>k.length<=2);
  const RE_EN2AR = compileDict(DICT_EN2AR, L_EN, k=>k.length<=3 || !/\s/.test(k));
  const RE_EN2AR_MIXED = compileDict(DICT_EN2AR, L_EN, k=>k.length<=1);   // نص عربي فيه كلمات إنجليزية: نترجم حتى الكلمة الواحدة
  const HAS_AR=/[\u0600-\u06FF]/, HAS_LAT=/[A-Za-z]/;
  // قيم عربية في القاموس فيها كلمات إنجليزية (من القاموس القديم): نصلّحها مرة واحدة هنا
  const EXPLICIT_EN2AR=new Set(GVX.en2ar.map(a=>a[0]));
  Object.keys(DICT_EN2AR).forEach(k=>{ const v=DICT_EN2AR[k]; if(RE_EN2AR_MIXED && !EXPLICIT_EN2AR.has(k) && HAS_AR.test(v) && HAS_LAT.test(v)) DICT_EN2AR[k]=v.replace(RE_EN2AR_MIXED,m=>DICT_EN2AR[m]||m); });
  const AR_DIG='٠١٢٣٤٥٦٧٨٩', FA_DIG='۰۱۲۳۴۵۶۷۸۹';
  const UNIT_AR={GB:'جيجا',TB:'تيرا',MB:'ميجا',KB:'كيلو'};
  const toArNum=t=>t.replace(/\d/g,d=>AR_DIG[d]).replace(/\./g,'٫').replace(/,/g,'٬');
  function normalizeNums(s){
    if(lang==='en'){
      return s.replace(/[٠-٩]/g,d=>String(AR_DIG.indexOf(d))).replace(/[۰-۹]/g,d=>String(FA_DIG.indexOf(d)))
        .replace(/٫/g,'.').replace(/٬/g,',').replace(/،/g,',').replace(/؟/g,'?').replace(/؛/g,';').replace(/٪/g,'%');
    }
    s=s.replace(/(\d[\d,]*(?:\.\d+)?)\s*(GB|TB|MB|KB)\b/g,(m,n,u)=>n+' '+UNIT_AR[u]);
    if(/[A-Za-z]/.test(s)) return s;            // أسماء ألعاب/بيانات لاتينية: نسيب أرقامها زي ما هي
    return s.replace(/\d[\d,]*(?:\.\d+)?/g,toArNum).replace(/%/g,'٪').replace(/\?/g,'؟');
  }
  const MEMO=new Map();
  function translateNode(raw){
    const s=String(raw??''); if(!s.trim()) return s;
    const mk=lang+'\u0001'+s; if(MEMO.has(mk)) return MEMO.get(mk);
    const lead=s.match(/^\s*/)[0], trail=s.match(/\s*$/)[0];
    let out=s.slice(lead.length, s.length-trail.length);
    const toEn=lang==='en', D=toEn?DICT_AR2EN:DICT_EN2AR, RE=toEn?RE_AR2EN:(HAS_AR.test(out)?RE_EN2AR_MIXED:RE_EN2AR);
    if(toEn ? HAS_AR.test(out) : HAS_LAT.test(out)){
      if(Object.prototype.hasOwnProperty.call(D,out)) out=D[out];
      else{
        (toEn?GVX.rulesAR2EN:GVX.rulesEN2AR).forEach(([re,rep])=>{ out=out.replace(re,rep); });
        if(RE){ const before=out; out=out.replace(RE,m=>D[m]);
          if(!toEn && out!==before && HAS_LAT.test(out) && RE_EN2AR_MIXED) out=out.replace(RE_EN2AR_MIXED,m=>D[m]); }   // تمرير تاني للكلمات المتبقية (جُمل واجهة فقط، مش أسماء ألعاب)
      }
    }
    out=lead+normalizeNums(out)+trail;
    if(MEMO.size>8000) MEMO.clear();
    MEMO.set(mk,out); return out;
  }
  function tr(text){ return translateNode(text); }
  window.__gvTr=translateNode;
  // نحتفظ بالنص الأصلي لكل عقدة عشان الرجوع للغة التانية يبقى مضبوط 100%
  const TXT_REC=new WeakMap(), ATTR_REC=new WeakMap();
  const SKIP_TAGS={SCRIPT:1,STYLE:1,TEXTAREA:1,NOSCRIPT:1};
  const ATTRS=['placeholder','title','aria-label','alt'];
  function skipEl(el){ return !el || SKIP_TAGS[el.tagName] || (el.closest && el.closest('#lang-toggle,[data-no-translate]')); }
  function xText(n){
    const p=n.parentElement; if(skipEl(p)) return;
    const cur=n.nodeValue; const rec=TXT_REC.get(n);
    const src=(rec && cur===rec.out)?rec.src:cur;
    const out=translateNode(src);
    if(out!==cur) n.nodeValue=out;
    TXT_REC.set(n,{src,out});
  }
  function xAttrs(el){
    if(skipEl(el)) return;
    ATTRS.forEach(a=>{
      if(!el.hasAttribute(a)) return;
      const cur=el.getAttribute(a); let recs=ATTR_REC.get(el); if(!recs){recs={};ATTR_REC.set(el,recs);}
      const rec=recs[a]; const src=(rec && cur===rec.out)?rec.src:cur; const out=translateNode(src);
      if(out!==cur) el.setAttribute(a,out); recs[a]={src,out};
    });
  }
  function translateSubtree(root){
    if(!root) return;
    if(root.nodeType===3){ xText(root); return; }
    if(root.nodeType!==1) return;
    xAttrs(root);
    root.querySelectorAll('[placeholder],[title],[aria-label],[alt]').forEach(xAttrs);
    const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT); const nodes=[]; while(w.nextNode()) nodes.push(w.currentNode);
    nodes.forEach(xText);
  }
  function translateAllText(){ translateSubtree(document.body); }
  // مراقب خفيف: بيترجم بس العناصر اللي اتضافت أو اتغيرت (نوافذ، رسائل، جداول...) في الاتجاهين
  let __obs=null, __pending=new Set(), __timer=null;
  function flushTranslate(){
    __timer=null; const list=[...__pending]; __pending.clear();
    list.forEach(n=>{ if(n.isConnected) translateSubtree(n); });
    if(__obs) __obs.takeRecords();            // نتجاهل التغييرات اللي إحنا عملناها
  }
  function initTranslationObserver(){
    if(__obs || !document.body || typeof MutationObserver==='undefined') return;
    __obs=new MutationObserver(muts=>{
      muts.forEach(m=>{
        if(m.type==='childList') m.addedNodes.forEach(n=>__pending.add(n));
        else __pending.add(m.target);
      });
      if(!__timer) __timer=setTimeout(flushTranslate,30);
    });
    __obs.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:ATTRS});
  }
  initTranslationObserver();
  // رسائل alert / confirm / prompt بتتترجم كمان
  if(!window.__gvDialogsWrapped){
    window.__gvDialogsWrapped=true;
    ['alert','confirm','prompt'].forEach(fn=>{ const o=window[fn].bind(window); window[fn]=function(m,...r){ return o(translateNode(m),...r); }; });
  }

  function applyLanguage(){
    document.documentElement.lang=lang;
    document.documentElement.dir=lang==='ar'?'rtl':'ltr';
    const t=document.getElementById('lang-toggle');if(t){t.textContent=lang==='en'?'Arabic':'الإنجليزية';t.title=lang==='en'?'Language':'اللغة';t.setAttribute('aria-label',t.title);}
    try{if(typeof renderDashboard==='function' && document.getElementById('dashboard-section')?.classList.contains('active'))renderDashboard();}catch(e){}
    try{if(typeof renderDrives==='function' && document.getElementById('drives-section')?.classList.contains('active'))renderDrives();}catch(e){}
    try{window.__renderActiveTab?.();}catch(e){}
    try{if(typeof renderReport==='function' && document.getElementById('reports-section')?.classList.contains('active'))renderReport();}catch(e){}
    try{if(typeof renderAddGameForm==='function' && document.getElementById('library-add-game-modal')?.style.display==='block')renderAddGameForm();}catch(e){}
    if(window.__gvTitleSrc===undefined) window.__gvTitleSrc=document.title;
    document.title=translateNode(window.__gvTitleSrc);
    translateAllText();
    const si=document.getElementById('search-name-input');if(si)si.value=state.searchName||''; const ss=document.getElementById('search-series-input');if(ss)ss.value=state.searchSeries||'';
    const di=document.getElementById('dates-search-input');if(di)di.value=datesSearch||'';
  }
  document.getElementById('lang-toggle').addEventListener('click',()=>{lang=lang==='ar'?'en':'ar';localStorage.setItem('gameVault_lang_v1',lang);applyLanguage();});
  // Translation observer disabled for performance; renders translate explicitly when needed.
  document.getElementById('theme-toggle').addEventListener('click',()=>{
    document.body.classList.toggle('light'); localStorage.setItem('gameVault_theme_v1',document.body.classList.contains('light')?'light':'dark');
  });
  if(localStorage.getItem('gameVault_theme_v1')==='light') document.body.classList.add('light');
  installGameToolModal();
  document.getElementById('backup-project-btn')?.addEventListener('click',backupProject);

  function reportBars(items){
    if(!items.length) return '<div class="empty-state">لا توجد بيانات.</div>';
    const max=Math.max(...items.map(x=>x.value),1);
    return items.slice(0,15).map(x=>`<div class="bar-row"><div class="b-label" title="${esc(x.label)}">${esc(x.label)}</div><div class="b-track"><div class="b-fill" style="width:${(x.value/max*100).toFixed(1)}%"></div></div><div class="b-val">${fmt(x.value)}</div></div>`).join('');
  }
  function gameNameLink(name, extraClass=''){
    const n=String(name||'').trim();
    if(!n) return '—';
    return `<button type="button" class="game-name-link ${extraClass}" data-game-name="${esc(n)}" title="Open in Library">${esc(n)}<span class="game-link-icon" aria-hidden="true">↗</span></button>`;
  }

  function openLibraryGameFromReport(gameName){
    const key=normDateSearch(gameName);
    const target=GAMES.find(g=>normDateSearch(g.name)===key);
    if(!target)return;

    // Clear Library filters so the linked game is guaranteed to be visible.
    state.searchName='';
    state.searchSeries='';
    state.genres.clear(); state.hdds.clear(); state.states.clear();
    state.verdicts.clear(); state.persp.clear(); state.arabic.clear(); state.series.clear();
    state.gotyOnly=false; state.favOnly=false; state.yearMin=null; state.yearMax=null;
    state.sizeMin=null; state.sizeMax=null;
    state.sort='name-asc';
    state.expandedId=Number(target.id);

    const visible=[...GAMES].sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
    const index=visible.findIndex(g=>Number(g.id)===Number(target.id));
    state.page=Math.max(1,Math.floor(Math.max(0,index)/state.pageSize)+1);

    const nav=document.querySelector('.tabnav-btn[data-tab="library-section"]');
    // Switch to Library first, then force a fresh render so the exact target
    // page/card is present even when Library was already rendered earlier.
    if(nav) nav.click();
    renderFilters();
    renderResults();

    requestAnimationFrame(()=>{
      const row=document.querySelector(`#results-list .g-row[data-id="${Number(target.id)}"]`);
      if(row){
        state.expandedId=Number(target.id);
        row.classList.add('open');

        row.scrollIntoView({behavior:'smooth',block:'center'});
        row.classList.add('game-link-target');
        setTimeout(()=>row.classList.remove('game-link-target'),1400);
      }
    });
  }
  // يستخدمه js/notifications.js: الضغط على إشعار يفتح اللعبة في المكتبة
  window.__gvOpenLibraryGame=function(name){
    try{
      const k=normDateSearch(name);
      if(!GAMES.find(g=>normDateSearch(g.name)===k)) return false;
      openLibraryGameFromReport(name); return true;
    }catch(e){ return false; }
  };

  document.addEventListener('click',e=>{
    const link=e.target.closest('.game-name-link');
    if(!link) return;
    e.preventDefault();
    e.stopPropagation();
    openLibraryGameFromReport(link.dataset.gameName||link.textContent.replace('↗','').trim());
  }, true);

  // SERIES report: show every series in the Library and expand its games inline.
  function librarySeriesList(){
    const map=new Map();
    GAMES.forEach(g=>{
      const raw=String(g?.series||'').trim();
      if(!raw || raw.toUpperCase()==='SOLO') return;
      const key=norm(raw);
      if(!map.has(key)) map.set(key, raw);
    });
    return [...map.values()].sort((a,b)=>a.localeCompare(b,undefined,{sensitivity:'base'}));
  }

  const openSeriesKeys=new Set();
  let seriesDirectorySearch='';

  function ensureSeriesHistoryModal(){
    let modal=document.getElementById('series-history-modal');
    if(modal) return modal;
    modal=document.createElement('div');
    modal.id='series-history-modal';
    modal.className='series-history-modal';
    modal.hidden=true;
    modal.innerHTML=`
      <div class="series-history-backdrop" data-close-series-history></div>
      <div class="series-history-dialog" role="dialog" aria-modal="true" aria-labelledby="series-history-title">
        <div class="series-history-head">
          <div>
            <h3 id="series-history-title">History</h3>
            <p id="series-history-subtitle"></p>
          </div>
          <button type="button" class="icon-btn series-history-close" data-close-series-history aria-label="Close">✕</button>
        </div>
        <div id="series-history-body" class="series-history-body"></div>
      </div>`;
    document.body.appendChild(modal);

    modal.addEventListener('click',e=>{
      if(e.target.closest('[data-close-series-history]')) closeSeriesHistory();
    });
    return modal;
  }

  function closeSeriesHistory(){
    const modal=document.getElementById('series-history-modal');
    if(modal){ modal.hidden=true; document.body.classList.remove('series-history-open'); }
  }

  function formatHistoryDate(v){
    if(!v) return '—';
    return String(v);
  }

  function renderHistoryRows(records, title){
    const rows=[...(Array.isArray(records)?records:[])].sort((a,b)=>{
      const da=new Date(a.start||a.end||0).getTime();
      const db=new Date(b.start||b.end||0).getTime();
      return (isNaN(da)?0:da)-(isNaN(db)?0:db);
    });
    if(!rows.length){
      return `<div class="series-history-empty">${esc(tr('لا يوجد سجل لعب'))}</div>`;
    }
    return `<div class="series-history-meta">${fmt(rows.length)} ${esc(tr('سجل لعب'))}</div>
      <div class="dt-table-wrap series-history-table-wrap">
        <table class="dt-table series-history-table">
          <thead><tr>
            <th>${esc(tr('اللعبة'))}</th>
            <th>${esc(tr('تاريخ البداية'))}</th>
            <th>${esc(tr('تاريخ النهاية'))}</th>
            <th>${esc(tr('مدة اللعب (أيام)'))}</th>
            <th>${esc(tr('الشاشة'))}</th>
            <th>${esc(tr('الدقة'))}</th>
            <th>${esc(tr('الجهاز'))}</th>
            <th>${esc(tr('كارت الشاشة'))}</th>
          </tr></thead>
          <tbody>
            ${rows.map(r=>{
              const d=recordDays(r);
              return `<tr>
                <td>${gameNameLink(r.name||'—','series-history-game-name')}</td>
                <td>${esc(formatHistoryDate(r.start))}</td>
                <td>${esc(formatHistoryDate(r.end))}</td>
                <td>${d!=null?fmt(d):'—'}</td>
                <td>${esc(r.screenType||'—')}</td>
                <td>${esc(r.resolution||'—')}</td>
                <td>${esc(r.device||'—')}</td>
                <td>${esc(r.gpu||'—')}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function openSeriesHistory({game=null, series=null}={}){
    const modal=ensureSeriesHistoryModal();
    const isGame=!!game;

    // History must show the complete original play log, not only the subset
    // currently present in the editable Game Dates/localStorage store.
    // The imported playLogs contains every historical play record (for example
    // MAX PAYNE has 20 separate plays), while dateRecords may be incomplete
    // after an older migration/version. Merge both sources and de-duplicate by
    // the original Excel record number (excel-N) / matching play identity.
    const localRecords=Array.isArray(dateRecords)?dateRecords:[];
    const sourceLogs=Array.isArray(PLAY_LOGS)?PLAY_LOGS:[];
    const historyRecords=[];
    const seen=new Set();
    const addRecord=(r,i,source)=>{
      if(!r)return;
      const name=String(r.name||'');
      const g=GAMES.find(x=>Number(x.id)===Number(r.gameId)) || GAMES.find(x=>normDateSearch(x.name)===normDateSearch(name));
      const gameId=g?Number(g.id):(r.gameId!=null?Number(r.gameId):null);
      const seriesName=g?.series || r.series || '';
      const matches=isGame
        ? (gameId===Number(game.id) || normDateSearch(name)===normDateSearch(game.name))
        : norm(seriesName)===norm(series);
      if(!matches)return;
      const key=source==='log'
        ? `excel-${String(r.n??i+1)}`
        : String(r.rid||`local-${i}`);
      if(seen.has(key))return;
      seen.add(key);
      historyRecords.push({
        ...r,
        rid:key,
        gameId,
        name:name || g?.name || '',
        series:seriesName,
        start:r.start||null, end:r.end||null,
        days:(r.days!=null && r.days!=='')?Number(r.days):computeDays(r.start,r.end),
        screenType:r.screenType||'', device:r.device||'', gpu:r.gpu||'', resolution:r.resolution||''
      });
    };

    // Original imported history first: this guarantees all historical plays
    // are visible even if the editable local store was previously truncated.
    sourceLogs.forEach((r,i)=>addRecord(r,i,'log'));
    // Then include genuinely user-added records that are not part of the
    // original imported log.
    localRecords.forEach((r,i)=>{
      if(String(r.rid||'').startsWith('excel-'))return;
      addRecord(r,i,'local');
    });
    const records=historyRecords;

    const title=isGame ? (game.name||'History') : series;
    const subtitle=isGame
      ? `${esc(tr('كل سجلات اللعب'))} • ${esc(title)}`
      : `${esc(tr('سجل جميع ألعاب السلسلة من التاريخ الأول إلى الأخير'))} • ${esc(title)} • ${fmt(records.length)} ${esc(tr('سجل'))}`;

    modal.querySelector('#series-history-title').textContent=title;
    modal.querySelector('#series-history-subtitle').innerHTML=subtitle;
    modal.querySelector('#series-history-body').innerHTML=renderHistoryRows(records,title);
    modal.hidden=false;
    document.body.classList.add('series-history-open');
  }

  /* ================= RAMADAN GAMES PAGE (themed) =================
     Night-sky banner with fanous lanterns, the Ramadan crescent and the
     iftar cannon. The art is one static inline SVG (no images to load). */
  const RMD_BANNER=`<svg class="rmd-art" viewBox="0 0 900 190" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
<defs>
<linearGradient id="rmdSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#091428"/><stop offset=".6" stop-color="#0f2547"/><stop offset="1" stop-color="#1d3d6b"/></linearGradient>
<radialGradient id="rmdGlow" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#fff0b8"/><stop offset=".6" stop-color="#f2b84a"/><stop offset="1" stop-color="#c9822a"/></radialGradient>
<linearGradient id="rmdMoon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset="1" stop-color="#e3b15c"/></linearGradient>
<radialGradient id="rmdHalo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f6d48a" stop-opacity=".35"/><stop offset="1" stop-color="#f6d48a" stop-opacity="0"/></radialGradient>
</defs>
<rect width="900" height="190" fill="url(#rmdSky)"/>
<circle cx="610" cy="62" r="80" fill="url(#rmdHalo)"/>
<circle cx="341" cy="27" r="1.8" fill="#f6e7bd" opacity="0.35"/><circle cx="84" cy="113" r="2.4" fill="#f6e7bd" opacity="0.35"/><circle cx="384" cy="82" r="1" fill="#f6e7bd" opacity="0.5"/><circle cx="48" cy="19" r="1.8" fill="#f6e7bd" opacity="0.9"/><circle cx="81" cy="38" r="1" fill="#f6e7bd" opacity="0.9"/><circle cx="70" cy="113" r="2.4" fill="#f6e7bd" opacity="0.35"/><circle cx="238" cy="88" r="2.4" fill="#f6e7bd" opacity="0.35"/><circle cx="416" cy="14" r="1.2" fill="#f6e7bd" opacity="0.35"/><circle cx="580" cy="117" r="1.2" fill="#f6e7bd" opacity="0.7"/><circle cx="439" cy="26" r="2.4" fill="#f6e7bd" opacity="0.35"/><circle cx="583" cy="112" r="1.2" fill="#f6e7bd" opacity="0.35"/><circle cx="391" cy="20" r="2.4" fill="#f6e7bd" opacity="0.35"/><circle cx="518" cy="95" r="2.4" fill="#f6e7bd" opacity="0.9"/><circle cx="805" cy="48" r="1.8" fill="#f6e7bd" opacity="0.9"/><circle cx="380" cy="46" r="1.2" fill="#f6e7bd" opacity="0.5"/><circle cx="725" cy="107" r="1.2" fill="#f6e7bd" opacity="0.35"/><circle cx="361" cy="101" r="1.8" fill="#f6e7bd" opacity="0.7"/><circle cx="130" cy="73" r="1.8" fill="#f6e7bd" opacity="0.5"/><circle cx="785" cy="51" r="1.2" fill="#f6e7bd" opacity="0.9"/><circle cx="441" cy="13" r="1" fill="#f6e7bd" opacity="0.7"/><circle cx="358" cy="96" r="1.5" fill="#f6e7bd" opacity="0.9"/><circle cx="603" cy="110" r="1.8" fill="#f6e7bd" opacity="0.35"/><circle cx="870" cy="19" r="1.5" fill="#f6e7bd" opacity="0.9"/><circle cx="723" cy="93" r="1" fill="#f6e7bd" opacity="0.35"/><circle cx="758" cy="97" r="1.5" fill="#f6e7bd" opacity="0.9"/><polygon points="130.0,33.0 131.2,36.8 135.0,38.0 131.2,39.2 130.0,43.0 128.8,39.2 125.0,38.0 128.8,36.8" fill="#f6d48a" opacity=".9"/><polygon points="420.0,26.0 421.0,29.0 424.0,30.0 421.0,31.0 420.0,34.0 419.0,31.0 416.0,30.0 419.0,29.0" fill="#f6d48a" opacity=".9"/><polygon points="850.0,65.0 851.2,68.8 855.0,70.0 851.2,71.2 850.0,75.0 848.8,71.2 845.0,70.0 848.8,68.8" fill="#f6d48a" opacity=".9"/><polygon points="300.0,91.5 300.9,94.1 303.5,95.0 300.9,95.9 300.0,98.5 299.1,95.9 296.5,95.0 299.1,94.1" fill="#f6d48a" opacity=".9"/>
<path transform="translate(610,62) scale(1.15)" d="M0 -28 A34 34 0 1 0 0 28 A44 44 0 0 1 0 -28 Z" fill="url(#rmdMoon)"/>
<polygon points="654.0,53.0 656.2,58.9 662.6,59.2 657.6,63.2 659.3,69.3 654.0,65.8 648.7,69.3 650.4,63.2 645.4,59.2 651.8,58.9" fill="#f6d48a"/>
<g transform="translate(250,36) scale(1.0)"><g class="rmd-lantern" style="--d:5.2s;animation-delay:-0.5s"><g transform="translate(-20,0)">
<line x1="20" y1="-36" x2="20" y2="4" stroke="#c9963f" stroke-width="1.4"/>
<path d="M13 4h14l-2-5h-10z" fill="#c9963f"/>
<path d="M7 10h26l-3 7H10z" fill="#e3b15c"/>
<path d="M11 17h18l5 21-5 21H11L6 38z" fill="url(#rmdGlow)" stroke="#e3b15c" stroke-width="1.6"/>
<path d="M17 17v42M23 17v42" stroke="#9a6f1f" stroke-width="1.2" opacity=".75"/>
<path d="M9 59h22l-4 8H13z" fill="#e3b15c"/>
<path d="M20 67v7" stroke="#c9963f" stroke-width="1.4"/><circle cx="20" cy="77" r="2.6" fill="#f6d48a"/>
</g></g></g>
<g transform="translate(398,48) scale(0.9)"><g class="rmd-lantern" style="--d:6.4s;animation-delay:-2.1s"><g transform="translate(-20,0)">
<line x1="20" y1="-53" x2="20" y2="4" stroke="#c9963f" stroke-width="1.4"/>
<path d="M13 4h14l-2-5h-10z" fill="#c9963f"/>
<path d="M7 10h26l-3 7H10z" fill="#e3b15c"/>
<path d="M11 17h18l5 21-5 21H11L6 38z" fill="url(#rmdGlow)" stroke="#e3b15c" stroke-width="1.6"/>
<path d="M17 17v42M23 17v42" stroke="#9a6f1f" stroke-width="1.2" opacity=".75"/>
<path d="M9 59h22l-4 8H13z" fill="#e3b15c"/>
<path d="M20 67v7" stroke="#c9963f" stroke-width="1.4"/><circle cx="20" cy="77" r="2.6" fill="#f6d48a"/>
</g></g></g>
<g transform="translate(742,48) scale(1.0)"><g class="rmd-lantern" style="--d:5.8s;animation-delay:-1.2s"><g transform="translate(-20,0)">
<line x1="20" y1="-48" x2="20" y2="4" stroke="#c9963f" stroke-width="1.4"/>
<path d="M13 4h14l-2-5h-10z" fill="#c9963f"/>
<path d="M7 10h26l-3 7H10z" fill="#e3b15c"/>
<path d="M11 17h18l5 21-5 21H11L6 38z" fill="url(#rmdGlow)" stroke="#e3b15c" stroke-width="1.6"/>
<path d="M17 17v42M23 17v42" stroke="#9a6f1f" stroke-width="1.2" opacity=".75"/>
<path d="M9 59h22l-4 8H13z" fill="#e3b15c"/>
<path d="M20 67v7" stroke="#c9963f" stroke-width="1.4"/><circle cx="20" cy="77" r="2.6" fill="#f6d48a"/>
</g></g></g>
<g transform="translate(812,92) scale(0.85)"><g class="rmd-lantern" style="--d:6.9s;animation-delay:-3.3s"><g transform="translate(-20,0)">
<line x1="20" y1="-108" x2="20" y2="4" stroke="#c9963f" stroke-width="1.4"/>
<path d="M13 4h14l-2-5h-10z" fill="#c9963f"/>
<path d="M7 10h26l-3 7H10z" fill="#e3b15c"/>
<path d="M11 17h18l5 21-5 21H11L6 38z" fill="url(#rmdGlow)" stroke="#e3b15c" stroke-width="1.6"/>
<path d="M17 17v42M23 17v42" stroke="#9a6f1f" stroke-width="1.2" opacity=".75"/>
<path d="M9 59h22l-4 8H13z" fill="#e3b15c"/>
<path d="M20 67v7" stroke="#c9963f" stroke-width="1.4"/><circle cx="20" cy="77" r="2.6" fill="#f6d48a"/>
</g></g></g>
<g fill="#050d1a">
  <rect x="0" y="170" width="900" height="30"/>
  <!-- left houses -->
  <rect x="20" y="150" width="34" height="30"/><rect x="60" y="140" width="26" height="40"/><path d="M96 180v-28q14-16 28 0v28z"/><rect x="132" y="154" width="30" height="26"/>
  <!-- left minaret -->
  <path d="M341 180V84h9v96z"/><rect x="336" y="94" width="19" height="4"/><path d="M339 84l6.5-30 6.5 30z"/><rect x="345" y="44" width="1.6" height="12"/>
  <!-- main mosque -->
  <rect x="376" y="142" width="148" height="38"/>
  <path d="M388 142q62-88 124 0z"/><rect x="449" y="52" width="2" height="22"/>
  <path d="M356 150q18-30 36 0v30h-36z"/><path d="M508 150q18-30 36 0v30h-36z"/>
  <!-- right minaret -->
  <path d="M550 180V84h9v96z"/><rect x="545" y="94" width="19" height="4"/><path d="M548 84l6.5-30 6.5 30z"/><rect x="554" y="44" width="1.6" height="12"/>
  <!-- right houses -->
  <rect x="590" y="148" width="30" height="32"/><path d="M628 180v-30q15-18 30 0v30z"/><rect x="668" y="140" width="28" height="40"/><rect x="702" y="156" width="40" height="24"/><path d="M752 180v-26q13-15 26 0v26z"/><rect x="790" y="146" width="32" height="34"/><rect x="828" y="158" width="40" height="22"/><rect x="872" y="142" width="28" height="38"/>
</g>
<g fill="#f6d48a"><rect x="64" y="152" width="4" height="6" opacity=".8"/><rect x="598" y="158" width="4" height="6" opacity=".7"/><rect x="674" y="150" width="4" height="6" opacity=".8"/><rect x="796" y="156" width="4" height="6" opacity=".7"/><rect x="450" y="156" width="6" height="9" opacity=".6"/><rect x="480" y="156" width="6" height="9" opacity=".6"/><rect x="420" y="156" width="6" height="9" opacity=".6"/></g>
<path transform="translate(450,50) scale(.38)" d="M0 -28 A34 34 0 1 0 0 28 A44 44 0 0 1 0 -28 Z" fill="#e3b15c"/>
<g transform="translate(232,167)">
  <g opacity=".5"><circle cx="112" cy="-52" r="9" fill="#9fb2c8"/><circle cx="124" cy="-62" r="12" fill="#9fb2c8" opacity=".7"/><circle cx="140" cy="-70" r="9" fill="#9fb2c8" opacity=".5"/></g>
  <polygon points="104.0,-81.0 105.9,-74.6 111.8,-77.8 108.6,-71.9 115.0,-70.0 108.6,-68.1 111.8,-62.2 105.9,-65.4 104.0,-59.0 102.1,-65.4 96.2,-62.2 99.4,-68.1 93.0,-70.0 99.4,-71.9 96.2,-77.8 102.1,-74.6" fill="#ffd35a"/>
  <g transform="rotate(-24 10 -22)">
    <rect x="-6" y="-31" width="96" height="19" rx="4" fill="#0b1626" stroke="#e3b15c" stroke-width="2"/>
    <rect x="80" y="-35" width="13" height="27" rx="3" fill="#0b1626" stroke="#e3b15c" stroke-width="2"/>
    <rect x="30" y="-33" width="5" height="23" fill="#e3b15c" opacity=".7"/>
    <circle cx="-8" cy="-21" r="8" fill="#0b1626" stroke="#e3b15c" stroke-width="2"/>
  </g>
  <path d="M-8 -14 L44 -14 L52 6 L-16 6Z" fill="#0b1626" stroke="#e3b15c" stroke-width="2"/>
  <g stroke="#e3b15c" stroke-width="2.4" fill="#0b1626">
    <circle cx="14" cy="-4" r="19"/>
  </g>
  <g stroke="#e3b15c" stroke-width="1.5"><path d="M14 -23V15M-5 -4H33M0.6 -17.4L27.4 9.4M27.4 -17.4L0.6 9.4"/></g>
  <circle cx="14" cy="-4" r="4" fill="#e3b15c"/>
</g>
</svg>`;
  const RMD_ICON={
    crescent:'<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" fill="currentColor" stroke="none"/>',
    star:'<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" fill="currentColor" stroke="none"/>',
    lantern:'<path d="M12 2v2"/><path d="M9 4h6l1 3H8z" fill="currentColor" fill-opacity=".35"/><path d="M8 7h8l2 6-2 6H8l-2-6z" fill="currentColor" fill-opacity=".18"/><path d="M10.5 7v12M13.5 7v12"/><path d="M9 19l-.7 2.5h7.4L15 19"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    chevron:'<path d="m9 6 6 6-6 6"/>',
    trophy:'<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3"/><path d="M12 13v4M9 20h6M10 17h4"/>'
  };
  function rmdIcon(name){
    return `<svg class="rmd-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${RMD_ICON[name]||''}</svg>`;
  }
  const RMD_MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function rmdDay(iso){
    const m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m?`${Number(m[3])} ${RMD_MON[Number(m[2])-1]||''}`:'';
  }
  function rmdHijri(iso){
    try{
      const y=new Intl.DateTimeFormat('en-u-ca-islamic-umalqura',{year:'numeric'}).format(new Date(iso+'T12:00:00Z')).replace(/\D+/g,'');
      return y?y+' AH':'';
    }catch(e){ return ''; }
  }
  function rmdCard(k,unique,w){
    const y=(String(k).match(/\d{4}/)||[''])[0];
    const part=String(k).match(/\((\d+)\)/);
    const title='Ramadan '+y+(part?' ('+part[1]+')':'');
    const range=(w&&w[0]&&w[1])?`${rmdDay(w[0])} – ${rmdDay(w[1])}`:'';
    const hij=(w&&w[0])?rmdHijri(w[0]):'';
    return `<details class="rmd-year"><summary class="rmd-sum">
      <span class="rmd-chev">${rmdIcon('chevron')}</span>
      <span class="rmd-lant">${rmdIcon('lantern')}</span>
      <span class="rmd-sum-main">
        <span class="rmd-year-title">${esc(title)}</span>
        <span class="rmd-sum-meta">${hij?`<span class="rmd-tag">${rmdIcon('crescent')}${esc(hij)}</span>`:''}${range?`<span class="rmd-tag">${rmdIcon('calendar')}${esc(range)}</span>`:''}</span>
      </span>
      <span class="rmd-count"><b>${fmt(unique.length)}</b><small>${unique.length===1?'game':'games'}</small></span>
    </summary>
    <div class="rmd-games">${unique.map(([,name])=>`<div class="rmd-game">${rmdIcon('star')}${gameNameLink(name)}</div>`).join('')}</div></details>`;
  }
  function rmdPage(cards,yearCounts,totalGames,totalYears){
    const top=yearCounts.slice(0,3).map((x,i)=>`<span class="rmd-podium p${i+1}">${rmdIcon('trophy')}<span class="rmd-podium-txt"><b>${esc(String(x.year).replace('Ramadan-','Ramadan '))}</b><small>${fmt(x.count)} games</small></span></span>`).join('');
    return `<div class="rmd">
      <div class="rmd-banner">${RMD_BANNER}</div>
      <div class="rmd-body">
        <div class="rmd-head">
          <span class="rmd-head-ic">${rmdIcon('crescent')}</span>
          <div class="rmd-head-text">
            <div class="rmd-title">RAMADAN GAMES</div>
            <div class="rmd-sub">${fmt(totalYears)} Ramadans • ${fmt(totalGames)} different games</div>
          </div>
          ${top?`<div class="rmd-top"><span class="rmd-top-label">MOST PLAYED</span><div class="rmd-top-list">${top}</div></div>`:''}
        </div>
        <div class="rmd-list">${cards}</div>
      </div>
    </div>`;
  }

  /* ================= SERIES DIRECTORY (redesigned, lightweight) =================
     - Games of a series are rendered only when its group is opened (lazy), and
       "Expand all" fills groups in small batches so the page never freezes.
     - One delegated click handler instead of one listener per button.
     - Icons are inline SVG (no external files, they follow the theme color). */
  const SD_ICON={
    layers:'<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/>',
    gamepad:'<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258A4 4 0 0 0 17.32 5z"/>',
    search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    chevron:'<path d="m9 6 6 6-6 6"/>',
    expand:'<path d="m7 7 5 5 5-5"/><path d="m7 13 5 5 5-5"/>',
    collapse:'<path d="m7 11 5-5 5 5"/><path d="m7 17 5-5 5 5"/>',
    history:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
    check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    dashed:'<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/>',
    play:'<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5 3.5-5 3.5z"/>',
    pause:'<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>',
    download:'<path d="M12 4v11m0 0-4-4m4 4 4-4"/><path d="M5 20h14"/>',
    minus:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
  };
  function sdIcon(name){
    return `<svg class="sd-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SD_ICON[name]||''}</svg>`;
  }
  const SD_STATUS={
    'done':{cls:'done',label:'Completed',icon:'check'},
    'brand-new':{cls:'new',label:'Not played yet',icon:'dashed'},
    'playing now':{cls:'live',label:'Playing now',icon:'play'},
    'not-completed':{cls:'part',label:'Not completed',icon:'pause'},
    'installed':{cls:'live',label:'Installed',icon:'download'},
    'not-rankable':{cls:'na',label:'Not rankable',icon:'minus'}
  };
  const SD_MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function sdStatus(g){
    const raw=String(g?.playingState||'').trim();
    return SD_STATUS[raw.toLowerCase()] || {cls:'na',label:raw||'Unknown',icon:'minus'};
  }
  function sdRelease(g){
    const full=String(g?.releaseDate||'').slice(0,10);
    const m=full.match(/^(\d{4})(?:-(\d{2}))?/);
    if(!m) return {text:'',full:''};
    const mi=m[2]?Number(m[2])-1:-1;
    return {text:(mi>=0&&mi<12?SD_MONTHS[mi]+' ':'')+m[1], full};
  }
  // series key -> games, oldest release first (no release date = last), then by name
  function sdGamesBySeries(){
    const map=new Map();
    GAMES.forEach(g=>{
      const raw=String(g?.series||'').trim();
      if(!raw || raw.toUpperCase()==='SOLO') return;
      const k=norm(raw);
      if(!map.has(k)) map.set(k,[]);
      map.get(k).push(g);
    });
    const rel=g=>{const d=String(g.releaseDate||'').slice(0,10);return /^\d{4}/.test(d)?d:'9999-12-31';};
    map.forEach(arr=>arr.sort((a,b)=>rel(a).localeCompare(rel(b))||String(a.name||'').localeCompare(String(b.name||''),undefined,{sensitivity:'base'})));
    return map;
  }
  function sdGameRows(games){
    return games.map((g,i)=>{
      const st=sdStatus(g), rel=sdRelease(g);
      const last=latestPlayDate(g.id,g.name);
      const dd=last?daysSinceLastPlayed(last):null;
      return `<div class="sd-game st-${st.cls}">
        <span class="sd-idx" aria-hidden="true">${i+1}</span>
        <div class="sd-game-name">${gameNameLink(g.name||'—')}</div>
        <div class="sd-game-meta">
          ${rel.text?`<span class="sd-pill sd-date" title="${esc(rel.full)}">${sdIcon('calendar')}${esc(rel.text)}</span>`:''}
          <span class="sd-pill sd-status">${sdIcon(st.icon)}${esc(st.label)}</span>
          <span class="sd-pill sd-days${dd==null?' none':''}" title="${dd==null?'Never played':'Days since last played'}">${sdIcon('clock')}${dd==null?'—':fmt(dd)+'d'}</span>
          <button type="button" class="sd-hist sd-hist-sm" data-game-id="${esc(g.id)}" title="Game history" aria-label="Game history">${sdIcon('history')}</button>
        </div>
      </div>`;
    }).join('');
  }
  function sdGroupHTML(series,key,games,open){
    const done=games.filter(g=>String(g.playingState||'').trim().toLowerCase()==='done').length;
    const pct=games.length?Math.round(done/games.length*100):0;
    return `<section class="sd-group${open?' open':''}" data-key="${esc(key)}">
      <div class="sd-row-wrap">
        <button type="button" class="sd-row" data-series-key="${esc(key)}" aria-expanded="${open?'true':'false'}">
          <span class="sd-chev">${sdIcon('chevron')}</span>
          <span class="sd-badge">${sdIcon('gamepad')}</span>
          <span class="sd-info">
            <span class="sd-name">${esc(series)}</span>
            <span class="sd-prog"><span class="sd-bar"><i style="width:${pct}%"></i></span><em>${fmt(done)}/${fmt(games.length)} completed</em></span>
          </span>
          <span class="sd-chips">
            <span class="sd-chip games" title="Games">${sdIcon('gamepad')}<b>${fmt(games.length)}</b></span>
            <span class="sd-chip pct" title="Completed">${sdIcon('check')}<b>${fmt(pct)}%</b></span>
          </span>
        </button>
        <button type="button" class="sd-hist" data-series-history="${esc(key)}" title="Series history">${sdIcon('history')}<span>History</span></button>
      </div>
      <div class="sd-games"${open?'':' hidden'}></div>
    </section>`;
  }

  function renderSeriesDirectory(el){
    const allSeriesList=librarySeriesList();
    if(!allSeriesList.length){
      el.innerHTML='<div class="empty-state">No series found in the Library.</div>';
      return;
    }
    const bySeries=sdGamesBySeries();
    let totalGames=0, doneGames=0;
    allSeriesList.forEach(s=>{
      const arr=bySeries.get(norm(s))||[];
      totalGames+=arr.length;
      doneGames+=arr.filter(g=>String(g.playingState||'').trim().toLowerCase()==='done').length;
    });
    const overallPct=totalGames?Math.round(doneGames/totalGames*100):0;

    el.innerHTML=`<div class="series-directory sd">
      <header class="sd-head">
        <div class="sd-head-main">
          <span class="sd-head-ic">${sdIcon('layers')}</span>
          <div>
            <h2>SERIES</h2>
            <p id="sd-sub"></p>
          </div>
        </div>
        <div class="sd-tools">
          <label class="sd-search">${sdIcon('search')}
            <input type="search" id="series-directory-search" value="${esc(seriesDirectorySearch)}"
              placeholder="Search series..." autocomplete="off" aria-label="Search series">
          </label>
          <button type="button" class="sd-btn" id="series-expand-all">${sdIcon('expand')}<span>Expand all</span></button>
          <button type="button" class="sd-btn" id="series-collapse-all">${sdIcon('collapse')}<span>Collapse all</span></button>
        </div>
      </header>
      <div class="sd-list" id="sd-list"></div>
    </div>`;

    const root=el.querySelector('.series-directory');
    const listEl=root.querySelector('#sd-list');
    const subEl=root.querySelector('#sd-sub');
    const input=root.querySelector('#series-directory-search');

    const currentList=()=>{
      const q=norm(seriesDirectorySearch);
      return q?allSeriesList.filter(s=>norm(s).startsWith(q)):allSeriesList;
    };
    const fillGroup=grp=>{
      const box=grp.querySelector('.sd-games');
      if(!box || box.dataset.filled==='1') return;
      box.innerHTML=sdGameRows(bySeries.get(grp.dataset.key)||[]);
      box.dataset.filled='1';
    };
    // Fill groups a few at a time so opening many series never blocks the page.
    const fillMany=groups=>{
      const queue=[...groups];
      const step=()=>{
        if(!root.isConnected) return;
        queue.splice(0,4).forEach(fillGroup);
        if(queue.length) requestAnimationFrame(step);
      };
      step();
    };
    const setOpen=(grp,open,fillNow=true)=>{
      grp.classList.toggle('open',open);
      grp.querySelector('.sd-row')?.setAttribute('aria-expanded',open?'true':'false');
      const box=grp.querySelector('.sd-games');
      if(box) box.hidden=!open;
      if(open && fillNow) fillGroup(grp);
    };
    const paint=()=>{
      const list=currentList();
      subEl.textContent=seriesDirectorySearch.trim()
        ? `${fmt(list.length)} matching series`
        : `${fmt(allSeriesList.length)} series • ${fmt(totalGames)} games • ${fmt(overallPct)}% completed`;
      if(!list.length){
        listEl.innerHTML='<div class="empty-state">No matching series found.</div>';
        return;
      }
      listEl.innerHTML=list.map(series=>{
        const key=norm(series);
        return sdGroupHTML(series,key,bySeries.get(key)||[],openSeriesKeys.has(key));
      }).join('');
      fillMany(listEl.querySelectorAll('.sd-group.open'));
    };
    paint();

    input.addEventListener('input',()=>{
      seriesDirectorySearch=input.value;
      paint();
    });

    root.addEventListener('click',e=>{
      const seriesHist=e.target.closest('[data-series-history]');
      if(seriesHist){
        e.stopPropagation();
        const series=allSeriesList.find(s=>norm(s)===norm(seriesHist.dataset.seriesHistory));
        if(series) openSeriesHistory({series});
        return;
      }
      const gameHist=e.target.closest('[data-game-id]');
      if(gameHist){
        e.stopPropagation();
        const game=GAMES.find(g=>String(g.id)===String(gameHist.dataset.gameId));
        if(game) openSeriesHistory({game});
        return;
      }
      if(e.target.closest('#series-expand-all')){
        const groups=[...listEl.querySelectorAll('.sd-group')];
        groups.forEach(g=>{openSeriesKeys.add(g.dataset.key);setOpen(g,true,false);});
        fillMany(groups);
        return;
      }
      if(e.target.closest('#series-collapse-all')){
        openSeriesKeys.clear();
        listEl.querySelectorAll('.sd-group').forEach(g=>setOpen(g,false));
        return;
      }
      const row=e.target.closest('.sd-row');
      if(row){
        const grp=row.closest('.sd-group');
        const open=!grp.classList.contains('open');
        if(open) openSeriesKeys.add(grp.dataset.key); else openSeriesKeys.delete(grp.dataset.key);
        setOpen(grp,open);
      }
    });
  }

  /* ================= GAME OF THE YEAR REPORT ================= */
  // Display only: one showcase card per year with the winner of that year (name, cover, a few details, rating).
  // The winner of each year is picked in  Insights > Game Rating  (trophy icon), all rating work happens there.
  // Stored in localStorage (GOTY_KEY) and synced to the cloud:
  //   { "2021": { nominees: {legacy, unused}, winner: "<gameId>"|null } }
  const GOTY_TROPHY='<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>';
  const gotyIcon=(inner,size)=>`<svg class="goty-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="${size}" height="${size}" aria-hidden="true">${inner}</svg>`;
  function gotyLoad(){const d=loadJSON(GOTY_KEY,{}); return (d&&typeof d==='object'&&!Array.isArray(d))?d:{};}
  function gotyYearOf(g){const y=String(g?.releaseDate||g?.year||'').slice(0,4); return /^\d{4}$/.test(y)?y:null;}
  function gotyGamesByYear(){
    const m=new Map();
    GAMES.forEach(g=>{const y=gotyYearOf(g); if(!y)return; if(!m.has(y))m.set(y,[]); m.get(y).push(g);});
    return m;
  }
  function gotyYearData(data,y){
    const d=(data&&data[y])||{};
    return {nominees:(d.nominees&&typeof d.nominees==='object')?d.nominees:{}, winner:d.winner!=null?String(d.winner):null};
  }
  function gotyMutate(y,fn){
    const data=gotyLoad(), yd=gotyYearData(data,y);
    fn(yd);
    data[y]={nominees:yd.nominees,winner:yd.winner};
    saveJSON(GOTY_KEY,data);
  }
  function gotyShowcaseCard(y,g){
    const ar=lang!=='en';
    const sc=gameScores(g.id), tot=scoreTotals(sc);
    const n=numericGameRating(g)!=null?numericGameRating(g):(tot?tot.rating10:null);
    const v=g.verdict||verdictFromRating(n)||'';
    const vLabel=v?tr(VERDICT_LABEL[v]||v):'';
    const vClass=verdictBadgeClass(v);
    const dash='—';
    const serLab=(g.series&&String(g.series).toUpperCase()!=='SOLO')?(SERIES_LABEL[g.series]||g.series):dash;
    // نفس الصفوف الأربعة في كل كارت (القيمة الفاضية بتظهر —) عشان الكروت تبقى متساوية
    const facts=[
      [ar?'تاريخ الإصدار':'Released', g.releaseDate||dash],
      [ar?'النوع':'Genre', g.genre||dash],
      [ar?'الشركة المطوّرة':'Developer', g.developer||dash],
      [ar?'السلسلة':'Series', serLab]
    ].map(x=>`<div><dt>${esc(x[0])}</dt><dd>${esc(x[1])}</dd></div>`).join('');
    const chips=SCORE_CRITERIA.filter(c=>sc[c]!=null).map(c=>`<span class="goty-sc-chip"><b>${esc(fmtScore(sc[c]))}</b><i>${esc(c)}</i></span>`).join('');
    return `<article class="goty-showcase-card ${vClass?'gc-'+vClass:'gc-verdict-none'}">
      <div class="goty-sc-year">${gotyIcon(GOTY_TROPHY,20)}<span class="goty-sc-y">${esc(y)}</span><em>${ar?'لعبة السنة':'Game of the Year'}</em></div>
      <div class="goty-sc-main">
        <div class="goty-sc-side">
          <img class="goty-sc-img" data-cover-id="${esc(g.id)}" loading="lazy" decoding="async" src="${esc(gameImage(g))}" onerror="this.onerror=null;this.src='assets/new-badge.png'" alt="">
          <div class="goty-sc-rating">
            ${n!=null?`<span class="goty-sc-score"><b>${esc(fmtScore(n))}</b><small>/10</small></span>`:`<span class="goty-sc-score goty-sc-score-empty"><b>${dash}</b></span>`}
            ${vLabel?`<span class="badge goty-sc-verdict ${vClass}">${esc(vLabel)}</span>`:`<span class="goty-sc-verdict goty-sc-verdict-empty">${dash}</span>`}
          </div>
        </div>
        <div class="goty-sc-info">
          <h3 class="goty-sc-name">${gameNameLink(g.name,'goty-link')}</h3>
          <dl class="goty-sc-facts">${facts}</dl>
          ${chips?`<div class="goty-sc-scores">${chips}</div>`:''}
        </div>
      </div>
    </article>`;
  }
  function renderGameOfTheYear(el){
    const data=gotyLoad(), byYear=gotyGamesByYear();
    const winners=[];
    [...byYear.keys()].sort((a,b)=>Number(b)-Number(a)).forEach(y=>{
      const yd=gotyYearData(data,y); if(!yd.winner) return;
      const g=(byYear.get(y)||[]).find(x=>String(x.id)===yd.winner); if(g) winners.push({y,g});
    });
    if(!winners.length){
      el.innerHTML=`<div class="report-empty">${lang!=='en'?'لم يتم اختيار لعبة السنة بعد. اختارها من Insights ← Game Rating (أيقونة الكأس).':'No Game of the Year picked yet. Pick one in Insights \u2192 Game Rating (trophy icon).'}</div>`;
      return;
    }
    el.innerHTML=`<div class="goty-showcase-grid">${winners.map(w=>gotyShowcaseCard(w.y,w.g)).join('')}</div>`;
    try{ setTimeout(()=>scheduleOnlineCovers(winners.map(w=>w.g)),0); }catch(e){}
    el.querySelectorAll('.goty-link[data-game-name]').forEach(link=>link.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();openLibraryGameFromReport(link.dataset.gameName);}));
  }

  function renderReport(){
    const el=document.getElementById('dynamic-report'); if(!el)return;
    const type=document.getElementById('report-select')?.value||'overview';
    const reportsSection=document.getElementById('reports-section');
    if(reportsSection) reportsSection.dataset.reportType=type;
    // Reports use completed games as the reporting population.
    // A game marked Done is counted; incomplete games are excluded from
    // genre/year/hardware/play-history reports, while series-completion
    // keeps them in the denominator so the completion percentage remains meaningful.
    const isCompletedGame=g=>String(g?.playingState||'').trim().toLowerCase()==='done';
    // Always derive completion from the live Game Dates records first.
    // This keeps Year Summary in sync immediately after a date is saved, even
    // when the Library game object has not yet been rebuilt.
    const liveDateRecords=ensureDateRecords();
    const doneGameIds=new Set();
    const doneGameNames=new Set();
    liveDateRecords.forEach(r=>{
      if(!r || !(r.start||r.end)) return;
      const derived=derivePlayingState(r.start||null,r.end||null,r.playingState||r.status||'');
      r.playingState=derived; r.status=derived;
      if(derived==='Done'){
        if(r.gameId!=null && Number.isFinite(Number(r.gameId))) doneGameIds.add(Number(r.gameId));
        const nk=normDateSearch(r.name); if(nk) doneGameNames.add(nk);
      }
    });
    const completedGames=GAMES.filter(g=>isCompletedGame(g) || doneGameIds.has(Number(g.id)) || doneGameNames.has(normDateSearch(g.name)));
    const completedIds=new Set(completedGames.map(g=>Number(g.id)).filter(Number.isFinite));
    const completedNames=new Set(completedGames.map(g=>normDateSearch(g.name)).filter(Boolean));
    const records=liveDateRecords.filter(r=>r && (r.start||r.end) && (
      (r.gameId!=null && completedIds.has(Number(r.gameId))) ||
      (normDateSearch(r.name) && completedNames.has(normDateSearch(r.name)))
    ));
    const yearOf=r=>String(r.start||r.end||'').slice(0,4);
    const gameKey=r=>Number(r.gameId)||normDateSearch(r.name);
    const sortedRecords=[...records].sort((x,y)=>playDateKey(y).localeCompare(playDateKey(x)));
    const isNewPlay=r=>getPlayCountBefore(r.gameId,r.name,r)===0;
    saveDateRecords();
    const years=[...new Set(records.map(yearOf).filter(y=>/^\d{4}$/.test(y)))].sort((x,y)=>Number(x)-Number(y));
    const empty='<div class="report-empty">لا توجد بيانات لعب مسجلة.</div>';

    const statCard=(value,label)=>`<div class="report-card"><div class="rv">${fmt(value)}</div><div class="rl">${esc(label)}</div></div>`;
    const yearTable=(rows)=>{
      if(!rows.length)return empty;
      return `<div class="dt-table-wrap report-table-wrap"><table class="dt-table report-table"><thead><tr>
        <th>السنة</th><th>جديدة</th><th>قديمة</th><th>الإجمالي</th>
      </tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.year)}</td><td>${fmt(x.newCount)}</td><td>${fmt(x.oldCount)}</td><td><b>${fmt(x.total)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr><th>الإجمالي</th><th>${fmt(rows.reduce((s,x)=>s+x.newCount,0))}</th><th>${fmt(rows.reduce((s,x)=>s+x.oldCount,0))}</th><th>${fmt(rows.reduce((s,x)=>s+x.total,0))}</th></tr></tfoot></table></div>`;
    };

if(type==='overview'){
      const total=completedGames.length, size=completedGames.reduce((a,g)=>a+(Number(g.sizeGB)||0),0), playedGames=new Set(records.map(gameKey)).size;
      if(window.GVCollection){ window.GVCollection.render(el,{games:GAMES,completed:completedGames,records,dateRecords:liveDateRecords,sizeOf:sizeValueGB,openGame:openLibraryGameFromReport}); } else
      el.innerHTML=`<div class="report-grid">${statCard(total,'الألعاب المكتملة')}${statCard(size.toFixed(2)+' GB','حجم الألعاب المكتملة')}${statCard(playedGames,'ألعاب مكتملة تم لعبها')}${statCard(records.length,'سجلات اللعب للألعاب المكتملة')}</div>`;
    } else if(type==='ramadan'){
      const ramadanWindows={
        'Ramadan-2005':['2005-10-05','2005-11-03'],'Ramadan-2006':['2006-09-24','2006-10-23'],'Ramadan-2007':['2007-09-13','2007-10-12'],'Ramadan-2008':['2008-09-01','2008-09-30'],'Ramadan-2009':['2009-08-22','2009-09-19'],'Ramadan-2010':['2010-08-11','2010-09-08'],'Ramadan-2011':['2011-08-01','2011-08-29'],'Ramadan-2012':['2012-07-20','2012-08-18'],'Ramadan-2013':['2013-07-10','2013-08-07'],'Ramadan-2014':['2014-06-29','2014-07-27'],'Ramadan-2015':['2015-06-18','2015-07-16'],'Ramadan-2016':['2016-06-06','2016-07-05'],'Ramadan-2017':['2017-05-27','2017-06-24'],'Ramadan-2018':['2018-05-16','2018-06-14'],'Ramadan-2019':['2019-05-06','2019-06-03'],'Ramadan-2020':['2020-04-24','2020-05-23'],'Ramadan-2021':['2021-04-13','2021-05-12'],'Ramadan-2022':['2022-04-02','2022-05-01'],'Ramadan-2023':['2023-03-23','2023-04-20'],'Ramadan-2024':['2024-03-11','2024-04-09'],'Ramadan-2025':['2025-03-01','2025-03-30'],'Ramadan-2026':['2026-02-18','2026-03-19']
      };
      // Auto-update: Ramadan windows after the fixed table (2026) are generated from the Islamic
      // (Umm al-Qura) calendar up to the newest year found in Game Dates (or the current year).
      // A play date saved in Game Dates (e.g. 2027-02-10) then lands in its Ramadan card by itself.
      const autoRamadanKeys=new Set();
      (function addAutoRamadanWindows(){
        const lastKnown=Math.max(...Object.keys(ramadanWindows).map(k=>Number(k.slice(-4))));
        const recY=liveDateRecords.flatMap(r=>[r&&r.start,r&&r.end]).map(v=>Number(String(v||'').slice(0,4))).filter(Number.isFinite);
        const lastY=Math.max(new Date().getFullYear(),...recY);
        if(lastY<=lastKnown) return;
        let f; try{f=new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn',{month:'numeric',timeZone:'UTC'});}catch(e){return;}
        const perYear={}; let cur=null;
        for(let t=Date.UTC(lastKnown+1,0,1,12); t<=Date.UTC(lastY,11,31,12); t+=864e5){
          const month=Number(f.formatToParts(new Date(t)).find(x=>x.type==='month')?.value);
          const iso=new Date(t).toISOString().slice(0,10);
          if(month===9){
            if(!cur){const y=iso.slice(0,4); perYear[y]=(perYear[y]||0)+1; cur={key:'Ramadan-'+y+(perYear[y]>1?' ('+perYear[y]+')':'')}; ramadanWindows[cur.key]=[iso,iso]; autoRamadanKeys.add(cur.key);}
            else ramadanWindows[cur.key][1]=iso;
          } else cur=null;
        }
      })();
      const groups={}; Object.keys(ramadanWindows).forEach(k=>groups[k]=[]);
      // Years up to 2026 keep their original rule (completed games, end date first).
      records.forEach(r=>{const d=String(r.end||r.start||'').slice(0,10); if(!d)return; Object.entries(ramadanWindows).forEach(([k,w])=>{if(!autoRamadanKeys.has(k)&&d>=w[0]&&d<=w[1])groups[k].push(r);});});
      // Auto years: every dated record in Game Dates counts (the game need not be finished),
      // if its START date or END date falls inside that Ramadan.
      liveDateRecords.forEach(r=>{if(!r||!(r.start||r.end))return; const ds=[r.start,r.end].map(v=>String(v||'').slice(0,10)).filter(Boolean); autoRamadanKeys.forEach(k=>{const w=ramadanWindows[k]; if(ds.some(d=>d>=w[0]&&d<=w[1]))groups[k].push(r);});});
      const yearCounts=Object.entries(groups).map(([year,rs])=>({year,count:new Set(rs.map(gameKey)).size})).filter(x=>x.count>0).sort((a,b)=>b.count-a.count||a.year.localeCompare(b.year));
      const rmdAllGames=new Set(); Object.values(groups).forEach(rs=>rs.forEach(r=>rmdAllGames.add(gameKey(r))));
      const rmdCards=Object.entries(groups).filter(([,rs])=>rs.length).map(([k,rs])=>{
        const unique=Array.from(new Map(rs.map(r=>[gameKey(r),String(r.name||'Unnamed Game')])).entries()).sort((a,b)=>a[1].localeCompare(b[1]));
        return rmdCard(k,unique,ramadanWindows[k]);
      }).join('');
      el.innerHTML=rmdCards?rmdPage(rmdCards,yearCounts,rmdAllGames.size,Object.values(groups).filter(rs=>rs.length).length):empty;
    } else if(type==='year-summary'){
      // ===== Year Summary (v2) =====
      // Rules: a game belongs to the year it was FINISHED (END date) and must be Done.
      // Optional switch: also list Not-Completed (postponed) games. They have no end date,
      // so they are placed in the year they were STARTED.
      const YS_OPT_KEY='gameVault_ysOptions_v1';
      const ysOpt=(()=>{try{return JSON.parse(localStorage.getItem(YS_OPT_KEY)||'{}')||{};}catch(e){return {};}})();
      const ysSaveOpt=()=>{try{localStorage.setItem(YS_OPT_KEY,JSON.stringify({nc:!!ysOpt.nc}));}catch(e){}};
      const ysState=(window.__yearSummaryState=window.__yearSummaryState||{});
      if(!ysState.year) ysState.year='all';
      if(!ysState.sort) ysState.sort='date';
      if(!ysState.dir) ysState.dir='asc';
      if(!ysState.yDir) ysState.yDir='desc';
      if(typeof ysState.q!=='string') ysState.q='';
      const showNC=!!ysOpt.nc;
      const yr4=v=>{const m=String(v||'').match(/^(\d{4})/);return m?m[1]:null;};
      const d10=v=>String(v||'').slice(0,10);

      // one entry per (game, year): Done by end date first, then Not-Completed by start date
      const entries=[], gmap=new Map();
      records.forEach(r=>{
        if(r.playingState!=='Done') return;
        const y=yr4(r.end); if(!y) return;
        const k=y+'|'+gameKey(r), d=d10(r.end);
        let e=gmap.get(k);
        if(!e){e={year:y,name:String(r.name||'Unnamed Game'),st:'done',date:d,start:d10(r.start),isNew:false};gmap.set(k,e);entries.push(e);}
        else if(d>e.date){e.date=d;e.start=d10(r.start);}
        if(isNewPlay(r)) e.isNew=true;
      });
      if(showNC) liveDateRecords.forEach(r=>{
        if(!r||r.playingState!=='Not-Completed') return;
        const y=yr4(r.start); if(!y) return;
        const k=y+'|'+gameKey(r);
        if(gmap.has(k)) return; // finished in the same year -> already counted as Done
        const e={year:y,name:String(r.name||'Unnamed Game'),st:'nc',date:d10(r.start),start:d10(r.start),isNew:false};
        gmap.set(k,e);entries.push(e);
      });

      const yearsAll=[...new Set(entries.map(e=>e.year))].sort();
      if(ysState.year!=='all' && !yearsAll.includes(ysState.year)) ysState.year='all';
      const stat={}; yearsAll.forEach(y=>stat[y]={done:0,nc:0,nw:0,old:0});
      entries.forEach(e=>{const s=stat[e.year]; if(e.st==='done'){s.done++; if(e.isNew)s.nw++; else s.old++;} else s.nc++;});
      const scope=ysState.year==='all'?yearsAll:[ysState.year];
      const sumOf=k=>scope.reduce((a,y)=>a+stat[y][k],0);
      const dN=sumOf('done'), nN=sumOf('nc'), newN=sumOf('nw'), oldN=sumOf('old');
      const pct=(n,t)=>t?((n/t)*100):0;
      const maxBar=Math.max(1,...yearsAll.map(y=>stat[y].done+stat[y].nc));
      let best=null; yearsAll.forEach(y=>{if(stat[y].done>0&&(best===null||stat[y].done>stat[best].done))best=y;});
      const activeYears=yearsAll.filter(y=>stat[y].done>0).length;

      const openYears=new Set([...el.querySelectorAll('.ys-year[open]')].map(d=>d.dataset.year));
      const hadPanels=!!el.querySelector('.ys-year');

      const card=(v,l)=>`<div class="report-card"><div class="rv">${v}</div><div class="rl">${esc(l)}</div></div>`;
      const cardsHtml=`<div class="report-grid ys-cards">`+(ysState.year==='all'
        ? card(fmt(dN),'Done games')+(showNC?card(fmt(nN),'Not-Completed'):'')+card(best?`${best} · ${fmt(stat[best].done)}`:'—','Best year')+card(fmt(activeYears?dN/activeYears:0,1),'Avg per year')
        : card(fmt(dN),'Done games')+(showNC?card(fmt(nN),'Not-Completed'):'')+card(`${fmt(newN)} · ${pct(newN,dN).toFixed(0)}%`,'New')+card(`${fmt(oldN)} · ${pct(oldN,dN).toFixed(0)}%`,'Old'))+`</div>`;

      const navHtml=`<div class="ys-nav"><button type="button" class="ys-sort-btn ys-all-btn${ysState.year==='all'?' active':''}" data-ys-all>All years</button><div class="ys-timeline" role="group" aria-label="Games per year">${yearsAll.map(y=>{
        const s=stat[y];
        return `<button type="button" class="ys-tl-col${ysState.year===y?' active':''}" data-year="${y}" title="${y}: ${s.done}${s.nc?' + '+s.nc:''}"><span class="ys-tl-num">${s.done+s.nc}</span><span class="ys-tl-bar"><i class="ys-tl-nc" style="height:${(s.nc/maxBar)*100}%"></i><i class="ys-tl-done" style="height:${(s.done/maxBar)*100}%"></i></span><span class="ys-tl-year">${y}</span></button>`;
      }).join('')}</div></div>`;

      const toolbarHtml=`<div class="ys-toolbar">
        <label class="ys-switch"><input type="checkbox" data-ys-nc${showNC?' checked':''}><span class="ys-switch-ui"></span><span>Show Not-Completed games</span></label>
        <input type="search" class="ys-search" data-ys-q placeholder="Search games…" value="${esc(ysState.q)}">
        <span class="ys-sort-title">Sort games</span><button type="button" class="ys-sort-btn" data-sort="date"></button><button type="button" class="ys-sort-btn" data-sort="name"></button>
        ${ysState.year==='all'?`<button type="button" class="ys-sort-btn" data-ys-yorder></button><button type="button" class="ys-sort-btn" data-ys-open="1">Expand all</button><button type="button" class="ys-sort-btn" data-ys-open="0">Collapse all</button>`:''}
      </div>
      <div class="ys-hint"><span>Done games are counted by their end date.</span>${showNC?' <span>Not-Completed games have no end date, so they use their start date.</span>':''}</div>`;

      const rowHtml=e=>{
        const nc=e.st==='nc';
        const tag=nc?'<span class="ys-tag nc">Not-Completed</span>':(e.isNew?'<span class="ys-tag new">New</span>':'<span class="ys-tag old">Old</span>');
        const dates=nc?esc(e.date):((e.start&&e.start!==e.date?esc(e.start)+' → ':'')+esc(e.date));
        // finished in this year but started in an earlier year -> small note so it never looks like a mistake
        const cross=(!nc&&e.start&&e.start.slice(0,4)!==e.year)?`<span class="ys-cross"><span>Started in</span> <b>${esc(e.start.slice(0,4))}</b></span>`:'';
        return `<div class="ys-game-row${nc?' is-nc':''}" data-name="${esc(e.name)}" data-date="${esc(e.date)}"><span class="ys-idx" aria-hidden="true"></span><div class="ys-game-main">${gameNameLink(e.name,'ys-game-link')}${cross}<div class="ys-game-sub">${tag}<span class="ys-game-date">${dates}</span></div></div></div>`;
      };
      const shown=ysState.year==='all'?[...yearsAll]:[ysState.year];
      if(ysState.year==='all' && ysState.yDir==='desc') shown.reverse();
      const panelsHtml=shown.map((y,idx)=>{
        const s=stat[y], np=pct(s.nw,s.done), op=pct(s.old,s.done);
        const isOpen=(ysState.year!=='all'||openYears.has(y)||(!hadPanels&&idx===0))?' open':'';
        return `<details class="panel ys-year" data-year="${y}"${isOpen}>
          <summary><span class="ys-year-title">${y}</span><span class="ys-sum-right">${s.nc?`<span class="ys-nc-pill">${fmt(s.nc)} Not-Completed</span>`:''}<span class="ramadan-count-circle">${fmt(s.done)}</span></span></summary>
          <div class="ys-body">
            <div class="ys-stats">
              <div class="ys-stat ys-stat-total"><span class="ys-stat-label">Done</span><span class="ys-stat-val">${fmt(s.done)}</span></div>
              <div class="ys-stat ys-stat-new"><span class="ys-stat-label">New</span><span class="ys-stat-val">${fmt(s.nw)}</span><span class="ys-stat-pct">${np.toFixed(1)}%</span></div>
              <div class="ys-stat ys-stat-old"><span class="ys-stat-label">Old</span><span class="ys-stat-val">${fmt(s.old)}</span><span class="ys-stat-pct">${op.toFixed(1)}%</span></div>
              ${s.nc?`<div class="ys-stat ys-stat-nc"><span class="ys-stat-label">Not-Completed</span><span class="ys-stat-val">${fmt(s.nc)}</span></div>`:''}
              <div class="ys-bar" role="img" title="New ${np.toFixed(1)}% · Old ${op.toFixed(1)}%" aria-label="New ${np.toFixed(1)} percent, Old ${op.toFixed(1)} percent"><div class="ys-bar-new" style="width:${np}%"></div><div class="ys-bar-old" style="width:${op}%"></div></div>
            </div>
            <div class="ys-games">${entries.filter(e=>e.year===y).map(rowHtml).join('')}</div>
          </div>
        </details>`;
      }).join('');

      el.innerHTML=entries.length
        ? cardsHtml+navHtml+toolbarHtml+panelsHtml+'<div class="ys-noresult" hidden>No matching games</div>'
        : toolbarHtml+'<div class="report-empty">No finished games yet.</div>';

      const applyYsView=()=>{
        const m=ysState.dir==='desc'?-1:1;
        const nameCmp=(a,b)=>a.dataset.name.localeCompare(b.dataset.name,undefined,{sensitivity:'base'});
        el.querySelectorAll('.ys-games').forEach(box=>{
          const rows=[...box.querySelectorAll('.ys-game-row')];
          rows.sort((a,b)=>ysState.sort==='name'?m*nameCmp(a,b):(m*a.dataset.date.localeCompare(b.dataset.date)||nameCmp(a,b)));
          rows.forEach(r=>box.appendChild(r));
        });
        el.querySelectorAll('.ys-sort-btn[data-sort]').forEach(b=>{
          const active=b.dataset.sort===ysState.sort, asc=ysState.dir!=='desc';
          b.classList.toggle('active',active);
          b.textContent=b.dataset.sort==='date'
            ?(active?(asc?'Date ↑ Oldest first':'Date ↓ Newest first'):'Date')
            :(active?(asc?'Name ↑ A → Z':'Name ↓ Z → A'):'Name');
        });
        const yb=el.querySelector('[data-ys-yorder]'); if(yb) yb.textContent=ysState.yDir==='desc'?'Years ↓ Newest first':'Years ↑ Oldest first';
        const q=ysState.q.trim().toLowerCase(); let any=false;
        el.querySelectorAll('.ys-year').forEach(d=>{
          let vis=0;
          d.querySelectorAll('.ys-game-row').forEach(r=>{const ok=!q||r.dataset.name.toLowerCase().includes(q); r.hidden=!ok; if(ok)vis++;});
          d.hidden=!!q&&!vis; if(q&&vis) d.open=true; if(!d.hidden) any=true;
        });
        const nr=el.querySelector('.ys-noresult'); if(nr) nr.hidden=!(q&&!any);
      };
      applyYsView();
      el.querySelectorAll('.ys-sort-btn[data-sort]').forEach(b=>b.addEventListener('click',()=>{
        if(ysState.sort===b.dataset.sort) ysState.dir=(ysState.dir==='desc'?'asc':'desc');
        else {ysState.sort=b.dataset.sort; ysState.dir=b.dataset.sort==='date'?'desc':'asc';}
        applyYsView();
      }));
      const yo=el.querySelector('[data-ys-yorder]'); if(yo) yo.addEventListener('click',()=>{ysState.yDir=ysState.yDir==='desc'?'asc':'desc'; renderReport();});
      el.querySelectorAll('[data-ys-open]').forEach(b=>b.addEventListener('click',()=>{const o=b.dataset.ysOpen==='1'; el.querySelectorAll('.ys-year:not([hidden])').forEach(d=>{d.open=o;});}));
      const ncBox=el.querySelector('[data-ys-nc]'); if(ncBox) ncBox.addEventListener('change',()=>{ysOpt.nc=ncBox.checked; ysSaveOpt(); renderReport();});
      const qBox=el.querySelector('[data-ys-q]'); if(qBox) qBox.addEventListener('input',()=>{ysState.q=qBox.value; applyYsView();});
      el.querySelectorAll('.ys-tl-col').forEach(b=>b.addEventListener('click',()=>{ysState.year=(ysState.year===b.dataset.year?'all':b.dataset.year); renderReport();}));
      const allBtn=el.querySelector('[data-ys-all]'); if(allBtn) allBtn.addEventListener('click',()=>{ysState.year='all'; renderReport();});
      el.querySelectorAll('.ys-game-link[data-game-name]').forEach(link=>link.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();openLibraryGameFromReport(link.dataset.gameName);}));
    
} else if(type==='goty'){
      renderGameOfTheYear(el);
    } else if(type==='years'){
      const c={};completedGames.forEach(g=>{if(g.year)c[g.year]=(c[g.year]||0)+1;});el.innerHTML=reportBars(Object.entries(c).map(([label,value])=>({label,value})).sort((a,b)=>Number(a.label)-Number(b.label)));
    } else if(type==='year-status'){
      // Play Status by Year: one row per year (2003 -> latest year found / current year),
      // built live from ALL Game Dates records (any state), so it updates itself
      // when a play date or a new year is added.
      const allRecs=liveDateRecords.filter(r=>r && (r.start||r.end));
      const yOfRec=r=>{const m=String(r.start||r.end||'').match(/^(\d{4})/);return m?Number(m[1]):null;};
      const stateOfRec=r=>{const st=derivePlayingState(r.start||null,r.end||null,r.playingState||r.status||'');return st==='Done'?'done':(st==='Not-Completed'?'nc':'playing');};
      const recYears=allRecs.map(yOfRec).filter(Number.isFinite);
      const firstY=Math.min(2003,...recYears), lastY=Math.max(2026,new Date().getFullYear(),...recYears);
      const rowsByYear=new Map();
      for(let y=firstY;y<=lastY;y++)rowsByYear.set(y,{year:y,total:0,done:0,nc:0,playing:0,oldC:0,newC:0});
      allRecs.forEach(r=>{const y=yOfRec(r);const row=rowsByYear.get(y);if(!row)return;row.total++;row[stateOfRec(r)]++;if(isNewPlay(r))row.newC++;else row.oldC++;});
      const rows=[...rowsByYear.values()];
      const pct=(n,t)=>t?((n/t)*100).toFixed(1)+'%':'—';
      const sum=k=>rows.reduce((a,x)=>a+x[k],0);
      const tTotal=sum('total'), tDone=sum('done'), tNc=sum('nc'), tPlaying=sum('playing'), tOld=sum('oldC'), tNew=sum('newC');
      const Y='#facc15';
      const pctBar=(n,o)=>{const t=n+o; if(!t) return '<span style="opacity:.5">—</span>';
        const np=(n/t)*100, op=100-np;
        return `<div role="img" aria-label="New ${np.toFixed(1)} percent, Old ${op.toFixed(1)} percent" style="display:flex;width:100%;min-width:170px;height:22px;border-radius:11px;overflow:hidden;background:rgba(255,255,255,.08)">`
          +(np>0?`<div style="width:${np}%;background:#22c55e;color:#06260f;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden">${np.toFixed(0)}%</div>`:'')
          +(op>0?`<div style="width:${op}%;background:#f97316;color:#2b1100;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden">${op.toFixed(0)}%</div>`:'')
          +`</div>`;};
      el.innerHTML=`<div class="report-grid">${statCard(tTotal,'Total Plays')}${statCard(tDone,'Done')}${statCard(tNc,'Not-Completed')}${statCard(tPlaying,'Playing Now')}</div>
      <div style="display:flex;gap:14px;align-items:center;margin:8px 4px;font-size:12px;opacity:.9"><span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#22c55e"></i> New</span><span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#f97316"></i> Old</span></div>
      <div class="dt-table-wrap report-table-wrap"><table class="dt-table report-table"><thead><tr>
        <th>Year</th><th>Done</th><th>Not-Completed</th><th>Playing Now</th><th style="color:${Y}">Total</th><th>Old</th><th>New</th><th>Percent</th>
      </tr></thead><tbody>${rows.map(x=>`<tr><td>${x.year}</td><td>${fmt(x.done)}</td><td>${fmt(x.nc)}</td><td>${fmt(x.playing)}</td><td style="color:${Y};font-weight:700">${fmt(x.total)}</td><td>${fmt(x.oldC)}</td><td>${fmt(x.newC)}</td><td>${pctBar(x.newC,x.oldC)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th>All</th><th>${fmt(tDone)}</th><th>${fmt(tNc)}</th><th>${fmt(tPlaying)}</th><th style="color:${Y}">${fmt(tTotal)}</th><th>${fmt(tOld)}</th><th>${fmt(tNew)}</th><th>${pctBar(tNew,tOld)}</th></tr></tfoot></table></div>`;
    } else if(type==='last30'){
      const last30=sortedRecords.slice(0,30);
      el.innerHTML=last30.length?`<div class="report-grid">${statCard(last30.length,'آخر سجلات اللعب')}${statCard(last30.filter(isNewPlay).length,'ألعاب جديدة')}${statCard(last30.filter(r=>!isNewPlay(r)).length,'ألعاب قديمة')}</div>
      <div class="dt-table-wrap report-table-wrap"><table class="dt-table report-table"><thead><tr><th>#</th><th>اسم اللعبة</th><th>التاريخ</th><th>التصنيف</th></tr></thead><tbody>
      ${last30.map((r,i)=>`<tr><td>${i+1}</td><td>${gameNameLink(r.name||'—')}</td><td>${esc(r.start||r.end||'—')}</td><td><span class="report-type ${isNewPlay(r)?'new':'old'}">${isNewPlay(r)?'جديدة':'قديمة'}</span></td></tr>`).join('')}
      </tbody></table></div>`:empty;
    } else if(type==='series'){
      renderSeriesDirectory(el);
    } else if(type==='games-in-years'){
      // Games-in-Years (v3): one flat list of Library games by RELEASE year, with full filters
      // (year / status / search / sort) and a summary that follows the selected year.
      // Status per game (from its Game Dates records): Done = at least one Done record,
      // Not Completed = has play records but none Done, Not played yet = no play records.
      const gyState=(window.__gyFilters=window.__gyFilters||{year:'all',status:'all',q:'',sort:'date-asc'});
      const gyYearOf=g=>{const y=String(g.releaseDate||g.year||'').slice(0,4);return /^\d{4}$/.test(y)?y:'—';};
      const gyPct=(n,t)=>!t?0:(n>=t?100:Math.min(99,Math.floor((n/t)*100)));
      const GY_STATUS=[['done','Done'],['nc','Not Completed'],['np','Not played yet']];
      const gyLabel=k=>(GY_STATUS.find(s=>s[0]===k)||[,''])[1];
      const gyStatusOf=g=>{
        const recs=getGamePlayRecords(g.id,g.name).filter(r=>r&&(r.start||r.end));
        if(!recs.length) return {key:'np',plays:0};
        const done=recs.some(r=>derivePlayingState(r.start||null,r.end||null,r.playingState||r.status||'')==='Done');
        return {key:done?'done':'nc',plays:recs.length};
      };
      const items=GAMES.map(g=>Object.assign({g,year:gyYearOf(g)},gyStatusOf(g)));
      if(!items.length){ el.innerHTML=empty; }
      else{
        const years=[...new Set(items.map(x=>x.year))].sort((a,b)=>{ if(a==='—')return 1; if(b==='—')return -1; return Number(a)-Number(b); });
        if(gyState.year!=='all' && !years.includes(gyState.year)) gyState.year='all';
        const scope=items.filter(x=>gyState.year==='all'||x.year===gyState.year);
        const cnt={done:0,nc:0,np:0}; scope.forEach(x=>{cnt[x.key]++;});
        const q=String(gyState.q||'').trim().toLowerCase();
        const rows=scope.filter(x=>(gyState.status==='all'||x.key===gyState.status)
          &&(!q||String(x.g.name||'').toLowerCase().includes(q)||String(x.g.series||'').toLowerCase().includes(q)));
        const nameCmp=(a,b)=>String(a.g.name||'').localeCompare(String(b.g.name||''),undefined,{sensitivity:'base'});
        const relOf=x=>String(x.g.releaseDate||x.g.year||'');
        const sorters={
          'date-asc':(a,b)=>(!relOf(a)-!relOf(b))||relOf(a).localeCompare(relOf(b))||nameCmp(a,b),
          'date-desc':(a,b)=>(!relOf(a)-!relOf(b))||relOf(b).localeCompare(relOf(a))||nameCmp(a,b),
          'name-asc':nameCmp,
          'name-desc':(a,b)=>nameCmp(b,a),
          'plays-desc':(a,b)=>b.plays-a.plays||nameCmp(a,b)
        };
        rows.sort(sorters[gyState.sort]||sorters['date-asc']);
        const isDefault=gyState.year==='all'&&gyState.status==='all'&&!q&&gyState.sort==='date-asc';
        const sel=(a,b)=>a===b?' selected':'';

        const yearOpts=`<option value="all"${sel(gyState.year,'all')}>All years (${items.length})</option>`+
          years.map(y=>`<option value="${esc(y)}"${sel(gyState.year,y)}>${y==='—'?'Unknown':esc(y)} (${items.filter(x=>x.year===y).length})</option>`).join('');
        const statusOpts=`<option value="all"${sel(gyState.status,'all')}>All</option>`+
          GY_STATUS.map(([k,l])=>`<option value="${k}"${sel(gyState.status,k)}>${l}</option>`).join('');
        const sortOpts=[['date-asc','Release date ↑ Oldest first'],['date-desc','Release date ↓ Newest first'],['name-asc','Name A → Z'],['name-desc','Name Z → A'],['plays-desc','Most played']]
          .map(([k,l])=>`<option value="${k}"${sel(gyState.sort,k)}>${l}</option>`).join('');

        const filtersHtml=`<div class="gy-filters">
          <label class="gy-field"><span>Year</span><select class="sort-select" data-gy-year>${yearOpts}</select></label>
          <label class="gy-field"><span>Status</span><select class="sort-select" data-gy-status-sel>${statusOpts}</select></label>
          <label class="gy-field"><span>Sort</span><select class="sort-select" data-gy-sort>${sortOpts}</select></label>
          <label class="gy-field gy-field-grow"><span>Search</span><input type="text" class="gy-search" placeholder="Game or series name…" value="${esc(gyState.q)}" autocomplete="off"></label>
          ${isDefault?'':'<button type="button" class="gy-reset" data-gy-reset>Reset</button>'}
        </div>`;

        const tile=(key,label,n,withPct)=>`<button type="button" class="gy-tile ${key}${gyState.status===(key==='all'?'all':key)?' active':''}" data-gy-tile="${key}"><b>${fmt(n)}</b><span>${label}</span>${withPct?`<em>${gyPct(n,scope.length)}%</em>`:''}</button>`;
        const summaryHtml=`<div class="gy-summary">
          <div class="gy-sum-head"><span class="gy-sum-title">Summary</span><span class="gy-sum-scope">${gyState.year==='all'?'All years':(gyState.year==='—'?'Unknown':esc(gyState.year))}</span></div>
          <div class="gy-tiles">${tile('all','Total games',scope.length,false)}${GY_STATUS.map(([k,l])=>tile(k,l,cnt[k],true)).join('')}</div>
          <div class="gy-stack" role="img" aria-label="Done / Not Completed / Not played yet">${GY_STATUS.map(([k])=>`<i class="${k}" style="width:${scope.length?(cnt[k]/scope.length)*100:0}%"></i>`).join('')}</div>
        </div>`;

        const bodyHtml=rows.length?rows.map((x,i)=>{
          const g=x.g;
          return `<tr data-game-id="${Number(g.id)}" data-game-name="${esc(g.name)}">
            <td>${i+1}</td>
            <td>${gameNameLink(g.name,'gy-link')}</td>
            <td class="gy-series" title="${esc(g.series||'')}">${esc(g.series||'—')}</td>
            <td class="gy-date">${esc(String(g.releaseDate||g.year||'').slice(0,10)||'—')}</td>
            <td><span class="gy-badge ${x.key}">${gyLabel(x.key)}</span></td>
            <td><span class="gy-plays${x.plays?'':' zero'}">${fmt(x.plays)}</span></td>
          </tr>`;}).join(''):'<tr><td colspan="6" class="gy-empty">No games match these filters.</td></tr>';

        el.innerHTML=filtersHtml+summaryHtml+
          `<div class="gy-count">Showing ${fmt(rows.length)} of ${fmt(scope.length)} games</div>`+
          `<div class="dt-table-wrap report-table-wrap"><table class="dt-table report-table gy-table"><thead><tr><th>#</th><th>Game</th><th>Series</th><th>Released</th><th>Status</th><th>Plays</th></tr></thead><tbody>${bodyHtml}</tbody></table></div>`;

        el.querySelector('[data-gy-year]')?.addEventListener('change',e=>{gyState.year=e.target.value;renderReport();});
        el.querySelector('[data-gy-status-sel]')?.addEventListener('change',e=>{gyState.status=e.target.value;renderReport();});
        el.querySelector('[data-gy-sort]')?.addEventListener('change',e=>{gyState.sort=e.target.value;renderReport();});
        el.querySelectorAll('[data-gy-tile]').forEach(b=>b.addEventListener('click',()=>{gyState.status=b.dataset.gyTile;renderReport();}));
        el.querySelector('[data-gy-reset]')?.addEventListener('click',()=>{Object.assign(gyState,{year:'all',status:'all',q:'',sort:'date-asc'});renderReport();});
        const gySearch=el.querySelector('.gy-search');
        if(gySearch){
          if(window.__gyKeepFocus){window.__gyKeepFocus=false;gySearch.focus();const n=gySearch.value.length;try{gySearch.setSelectionRange(n,n);}catch(e){}}
          let timer=null;
          gySearch.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{gyState.q=gySearch.value;window.__gyKeepFocus=true;renderReport();},180);});
        }
        el.querySelectorAll('.gy-link[data-game-name]').forEach(link=>link.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();openLibraryGameFromReport(link.dataset.gameName);}));
      }
    }
  }
  document.getElementById('report-select')?.addEventListener('change',renderReport);
  document.getElementById('report-select')?.addEventListener('input',renderReport);

  /* ================= PROJECT BACKUP ================= */
  async function backupProject(){
    const btn=document.getElementById('backup-project-btn');
    const status=document.getElementById('backup-status');
    if(btn)btn.disabled=true;
    if(status){status.hidden=false;status.textContent='Preparing full backup…';}
    try{
      if(!window.GameVaultBackup) throw new Error('Backup module is not loaded. Refresh the page and try again.');
      const b=await window.GameVaultBackup.download();
      const s=b.summary||{};
      const msg='Backup saved: '+(s.userGames||0)+' added games, '+(s.editedGames||0)+' edited, '+(s.playDateRecords||0)+' play records, '+Object.keys(b.covers||{}).length+' covers.';
      if(status){status.textContent=msg;setTimeout(()=>status.hidden=true,6000);}
    }catch(err){
      console.error(err);
      if(status){status.textContent='Backup failed: '+(err?.message||'Unknown error');setTimeout(()=>status.hidden=true,5000);}
      alert('Backup failed: '+(err?.message||'Unknown error'));
    }finally{if(btn)btn.disabled=false;}
  }

  function startDynamicBackground(){
    const bg=document.getElementById('dynamic-bg'); if(!bg)return;
    // Use the real game artwork already stored in the project instead of one repeated wallpaper.
    // This keeps the background fully local/offline and makes it reflect the user's library.
    const localGames=(Array.isArray(GAMES)?GAMES:[])
      .filter(g=>g && g.cover)
      .map(g=>({name:g.name||'',cover:String(g.cover).replace(/\\/g,'/')}));
    const unique=[]; const seen=new Set();
    localGames.forEach(g=>{if(!seen.has(g.cover)){seen.add(g.cover);unique.push(g);}});
    // Prefer a varied rotation rather than the first few alphabetic/ID entries.
    for(let i=unique.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[unique[i],unique[j]]=[unique[j],unique[i]];}
    const wallpapers=unique.slice(0,16);
    if(!wallpapers.length) return;
    let i=0;
    const show=()=>{
      const item=wallpapers[i];
      bg.classList.remove('bg-fade');
      void bg.offsetWidth;
      bg.style.backgroundImage=`url("${item.cover}")`;
      bg.setAttribute('aria-label', item.name ? `Game background: ${item.name}` : 'Game background');
      bg.classList.add('bg-fade');
      i=(i+1)%wallpapers.length;
    };
    show();
    clearInterval(window.__gameBgRotation);
    window.__gameBgRotation=setInterval(show,120000);
  }

  const _renderDashboard=renderDashboard;
  renderDashboard=function(){_renderDashboard();renderReport();};
  startDynamicBackground();


  /* ================= EXPORT / PRINT / PDF / EXCEL =================
     بيانات فقط في جدول (بدون صور ولا كروت أفقية) — ويشمل كل النتائج وليس الصفحة الحالية فقط.
     لتعديل الأعمدة: كل عمود = col(مفتاح, عربي, English, دالة القيمة, {def:true/false}).
     def:false = العمود موجود في قائمة "الأعمدة" لكنه غير محدد افتراضيًا في الطباعة (Excel يشمل كل الأعمدة). */
  function exportBuildTable(sectionId){
    const L=(ar,en)=>lang==='en'?en:ar;
    const dash='—';
    const val=v=>(v===null||v===undefined||String(v).trim()==='')?dash:String(v);
    const day=v=>v?String(v).slice(0,10):dash;
    const cache=(window.__gvExport=window.__gvExport||{});
    const col=(k,ar,en,get,o)=>Object.assign({k,ar,en,get,def:true,cls:''},o||{});
    const out={title:'',cols:[],rows:[],foot:null,summary:[]};

    if(sectionId==='library-section'){
      let list=getFiltered();
      if(!list.length && (state.searchName||'').trim()) list=getFiltered('contains');
      list=sortList(list);
      const tagsOf=g=>{
        const t=[];
        if(g.gameplay)t.push(L('طور لعب مميز','Great gameplay'));
        if(g.graphic)t.push(L('جرافيك مميز','Great graphics'));
        if(g.world)t.push(L('عالم مفتوح مميز','Great open world'));
        if(g.theme)t.push(L('أجواء مميزة','Great atmosphere'));
        if(g.story)t.push(L('قصة مميزة','Great story'));
        if(g.bugs)t.push(L('بها أعطال','Has bugs'));
        
        return t.join(' ، ')||dash;
      };
      out.title=L('المكتبة','Library');
      out.rows=list;
      out.cols=[
        col('idx','#','#',(g,i)=>fmt(i+1),{cls:'n'}),
        col('name','اللعبة','Game',g=>val(g.name),{cls:'nm'}),
        col('series','السلسلة','Series',g=>g.series?tr(SERIES_LABEL[g.series]||g.series):dash),
        col('genre','النوع','Genre',g=>val(g.genre)),
        col('hdd','الهارد','Drive',g=>val(g.hdd)),
        col('year','السنة','Year',g=>val(g.year),{cls:'n'}),
        col('size','الحجم (GB)','Size (GB)',g=>{const v=sizeValueGB(g);return v>0?fmt(v,2):dash;},{cls:'n'}),
        col('plays','مرات اللعب','Plays',g=>fmt(getGamePlayCount(g.id,g.name)),{cls:'n'}),
        col('state','حالة اللعب','Playing State',g=>{const s=derivedLibraryPlayingState(g);return s?tr(STATE_LABEL[s]||s):dash;}),
        col('verdict','التقييم','Rating',g=>g.verdict?(VERDICT_LABEL[g.verdict]||g.verdict):dash),
        col('release','تاريخ الإصدار','Release Date',g=>val(g.releaseDate),{cls:'n'}),
        col('dev','الشركة المطوّرة','Developer',g=>val(g.developer)),
        col('system','System','System',g=>val(g.system)),
        col('persp','المنظور','Perspective',g=>g.perspective?tr(PERSP_LABEL[g.perspective]||g.perspective):dash),
        col('res','الدقة','Resolution',g=>val(g.resolution)),
        col('arabic','الدعم العربي','Arabic',g=>g.arabic?tr(ARABIC_LABEL[g.arabic]||g.arabic):dash),
        col('last','آخر لعب','Last Played',g=>day(latestPlayDate(g.id,g.name)),{cls:'n'}),
        col('days','مدة اللعب (أيام)','Play Days',g=>{const d=computeDays(g.startDate,g.endDate);return d!=null?fmt(d):dash;},{cls:'n'}),
        col('goty','مفضّلة GOTY','GOTY',g=>g.goty==='Y'?L('نعم','Yes'):L('لا','No')),
        col('fav','المفضلة ★','Favorite ★',g=>favorites.has(Number(g.id))?'★':dash,{def:false}),
        col('note','ملاحظات','Notes',g=>gameNoteOf(g.id)||dash,{def:false}),
        col('vtype','نوع النسخة','Version Type',g=>val(g.versionType),{def:false}),
        col('char','الشخصية الرئيسية','Main Character',g=>val(g.mainChar),{def:false}),
        col('rem','نوع الإصدار','Release Type',g=>val(g.rem),{def:false}),
        col('gver','إصدار اللعبة','Game Version',g=>val(g.gameVersion),{def:false}),
        col('gupd','آخر تحديث للعبة','Game Updated',g=>day(gameUpdatedISO(g)),{def:false,cls:'n'}),
        col('added','تاريخ الإضافة','Added',g=>day(g.createdAt||g.addedAt||g.dateAdded),{def:false,cls:'n'}),
        col('edited','آخر تعديل','Last Edit',g=>day(g.editedAt),{def:false,cls:'n'}),
        col('inst','وقت التثبيت','Install Time',g=>val(g.installTime),{def:false}),
        col('tags','المميزات','Tags',tagsOf,{def:false,cls:'nm'})
      ];
      out.summary=[L('عدد الألعاب','Games')+': '+fmt(list.length)+' / '+fmt(GAMES.length)];
    }

    else if(sectionId==='sizes-section'){
      if(!cache.sizes && typeof renderSizesTab==='function') renderSizesTab();
      const d=cache.sizes||{rows:[],scanStatus:{}};
      const rows=d.rows, ss=d.scanStatus||{};
      let total=0; rows.forEach(g=>{const v=sizeValueGB(g); if(v>0)total+=v;});
      out.title=L('أحجام الألعاب','Game Sizes');
      out.rows=rows;
      out.cols=[
        col('idx','#','#',(g,i)=>fmt(i+1),{cls:'n'}),
        col('name','اللعبة','Game',g=>val(g.name),{cls:'nm'}),
        col('hdd','الهارد','Drive',g=>val(g.hdd)),
        col('bytes','الحجم (Byte)','Size (Byte)',g=>fmtBytes(bytesFromGB(sizeValueGB(g))),{cls:'n'}),
        col('gb','الحجم (GB)','Size (GB)',g=>sizeValueGB(g).toFixed(2)+' GB',{cls:'n'}),
        col('mark','العلامة','Mark',g=>ss[g.id]==='missing'?L('✕ مالقاهوش','✕ Not found'):ss[g.id]==='found'?L('اتلقى','Found'):dash)
      ];
      out.foot={name:L('الإجمالي','Total')+' ('+fmt(rows.length)+')',gb:fmt(total,2)+' GB',bytes:fmtBytes(bytesFromGB(total))};
      out.summary=[L('عدد الألعاب','Games')+': '+fmt(rows.length),L('إجمالي الحجم','Total size')+': '+fmt(total,2)+' GB'+(total>=1024?' ('+fmt(total/1024,2)+' TB)':'')];
    }

    else if(sectionId==='dates-section'){
      if(!cache.dates && typeof renderDatesTab==='function') renderDatesTab();
      const rows=cache.dates||[];
      const totalDays=rows.reduce((n,r)=>n+(Number(recordDays(r))||0),0);
      out.title=L('تواريخ اللعب ومدة اللعب','Game Dates & Play Duration');
      out.rows=rows;
      out.cols=[
        col('idx','#','#',(r,i)=>fmt(i+1),{cls:'n'}),
        col('name','اللعبة','Game',r=>val(r.name),{cls:'nm'}),
        col('start','تاريخ البداية','Start Date',r=>val(r.start),{cls:'n'}),
        col('end','تاريخ النهاية','End Date',r=>{const e=String(r.end||'').trim();return e?(e.toLowerCase()==='postponed'?'Postponed':e):dash;},{cls:'n'}),
        col('days','الأيام','Days',r=>{const d=recordDays(r);return d!=null?fmt(d):dash;},{cls:'n'}),
        col('ord','رقم مرة اللعب','Play #',r=>fmt(getPlayOrdinal(r.gameId,r.name,r)),{cls:'n'}),
        col('hist','السجل','History',r=>getPlayCountBefore(r.gameId,r.name,r)===0?'New':'Old'),
        col('state','حالة اللعب','Playing State',r=>val(r.playingState||r.status)),
        col('screen','الشاشة','Screen',r=>val(r.screenType)),
        col('gpu','كرت الشاشة','GPU',r=>val(r.gpu)),
        col('res','الدقة','Resolution',r=>val(r.resolution))
      ];
      out.foot={name:L('الإجمالي','Total')+' ('+fmt(rows.length)+')',days:fmt(totalDays)};
      out.summary=[L('عدد السجلات','Records')+': '+fmt(rows.length),L('إجمالي الأيام','Total days')+': '+fmt(totalDays)];
    }

    else if(sectionId==='drives-section'){
      const stats={};
      GAMES.forEach(g=>{const h=g.hdd||'غير محدد';const st=stats[h]||(stats[h]={count:0,size:0});st.count++;if(!sizeDeleted.has(Number(g.id)))st.size+=sizeValueGB(g);});
      Object.keys(capacities).forEach(k=>{if(!stats[k])stats[k]={count:0,size:0};});
      const normName=s=>String(s).toLowerCase().replace(/[\s_\-]+/g,'');
      const visible=Object.keys(stats).filter(n=>!hiddenDrives.has(n));
      const pick=list=>list.map(k=>visible.find(n=>normName(n)===k)).filter(Boolean);
      const r1=pick(['a2','ac','the7th','mester']), r2=pick(['pcksa','laptop','company']);
      const placed=new Set([...r1,...r2]);
      const rest=visible.filter(n=>!placed.has(n)).sort((a,b)=>(a==='Deleted')-(b==='Deleted')||String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:'base'}));
      const names=[...r1,...r2,...rest];
      let sumCap=0,sumCapUsed=0,sumFree=0,sumGames=0,sumUsedG=0,sumOther=0,sumUsedAll=0;
      const rows=names.map(n=>{
        const st=stats[n],isDel=n==='Deleted';
        const cap=Number(capacities[n])>0?Number(capacities[n]):0;
        const other=isDel?0:Math.max(0,Number(otherSpace[n])||0);
        const usedAll=st.size+other;
        const free=cap?Math.max(0,cap-usedAll):0;
        sumGames+=st.count;
        if(!isDel){sumUsedG+=st.size;sumOther+=other;sumUsedAll+=usedAll;}
        if(cap>0&&!isDel){sumCap+=cap;sumCapUsed+=usedAll;sumFree+=free;}
        return {name:n,isDel,count:st.count,cap,used:st.size,other,usedAll,free,pct:cap?Math.min(100,usedAll/cap*100):null};
      });
      const g2=v=>(Number(v)||0).toFixed(2)+' GB';
      out.title=L('توزيع المساحة على الهاردات','Storage Distribution');
      out.rows=rows;
      out.cols=[
        col('name','الهارد','Drive',r=>r.name,{cls:'nm'}),
        col('count','عدد الألعاب','Games',r=>fmt(r.count),{cls:'n'}),
        col('cap','المساحة الكلية','Total Space',r=>r.isDel?dash:(r.cap?g2(r.cap):dash),{cls:'n'}),
        col('used','المساحة المستخدمة','Used (Games)',r=>g2(r.used),{cls:'n'}),
        col('other','مساحات أخرى','Other Space',r=>r.isDel?dash:g2(r.other),{cls:'n'}),
        col('usedAll','إجمالي المستخدم','Total Used',r=>r.isDel?dash:g2(r.usedAll),{cls:'n'}),
        col('free','المساحة الفارغة','Free Space',r=>r.isDel?dash:(r.cap?g2(r.free):dash),{cls:'n'}),
        col('pct','نسبة الاستخدام','Used %',r=>r.pct==null?dash:r.pct.toFixed(1)+'%',{cls:'n'})
      ];
      out.foot={name:L('الإجمالي','Total'),count:fmt(sumGames),cap:sumCap?g2(sumCap):dash,used:g2(sumUsedG),other:g2(sumOther),usedAll:g2(sumUsedAll),free:sumCap?g2(sumFree):dash,pct:sumCap?(Math.min(100,sumCapUsed/sumCap*100)).toFixed(1)+'%':dash};
      out.summary=[L('عدد الهاردات','Drives')+': '+fmt(rows.length),L('ملاحظة: الإجمالي لا يشمل Deleted، والسعة/الفارغ/النسبة تخص الهاردات التي لها سعة محفوظة فقط.','Note: totals exclude Deleted; capacity/free/% cover only drives with a saved capacity.')];
    }
    else return null;
    return out;
  }

  function exportSectionHTML(sectionId, mode){
    const t=exportBuildTable(sectionId); if(!t)return;
    const isEn=lang==='en', excel=mode==='excel', pdf=mode==='pdf';
    const L=(ar,en)=>isEn?en:ar;
    const stamp=new Date().toLocaleString(isEn?'en-GB':'ar-EG');
    const fileTitle=(t.title+' - '+new Date().toISOString().slice(0,10)).replace(/[\\/:*?"<>|]/g,'_');
    const head=t.cols.map((c,i)=>`<th class="c-${i}">${esc(isEn?c.en:c.ar)}</th>`).join('');
    const body=t.rows.length
      ? t.rows.map((r,ri)=>`<tr>${t.cols.map((c,i)=>`<td class="c-${i}${c.cls?' '+c.cls:''}">${esc(c.get(r,ri))}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${t.cols.length}" class="empty">${esc(L('لا توجد بيانات للتصدير.','No data to export.'))}</td></tr>`;
    const foot=t.foot?`<tfoot><tr class="tot">${t.cols.map((c,i)=>`<td class="c-${i}${c.cls?' '+c.cls:''}">${esc(t.foot[c.k]!=null?t.foot[c.k]:'')}</td>`).join('')}</tr></tfoot>`:'';
    const table=`<table class="data" ${excel?'border="1"':''}><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table>`;
    const titleBlock=`<h1>${esc(t.title)}</h1><div class="meta">${esc([...t.summary,stamp].join('   |   '))}</div>`;
    const baseCss=`body{font-family:Tahoma,"Segoe UI",Arial,sans-serif;color:#111;background:#fff;margin:0;padding:14px}
h1{font-size:18px;margin:0 0 4px}.meta{font-size:11px;color:#444;margin-bottom:10px}
table.data{width:100%;border-collapse:collapse;table-layout:auto}
table.data th,table.data td{border:1px solid #777;padding:3px 5px;vertical-align:middle;text-align:center;overflow-wrap:break-word;unicode-bidi:plaintext}
table.data th{background:#dfe8f2;font-weight:700}
table.data td.nm{text-align:start}
table.data td.n{white-space:nowrap}
table.data tbody tr:nth-child(even) td{background:#f5f7fa}
table.data tfoot td{background:#eaf0f7;font-weight:700}
table.data td.empty{padding:20px;color:#666}
thead{display:table-header-group}tfoot{display:table-row-group}tr{page-break-inside:avoid;break-inside:avoid}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}`;

    if(excel){
      const html=`<!doctype html><html dir="${isEn?'ltr':'rtl'}"><head><meta charset="utf-8"><title>${esc(fileTitle)}</title><style>${baseCss} td{mso-number-format:"\\@"}</style></head><body>${titleBlock}${table}</body></html>`;
      const blob=new Blob(['\ufeff',html],{type:'application/vnd.ms-excel;charset=utf-8'});
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=fileTitle+'.xls';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
      return;
    }

    const hiddenCss=t.cols.map((c,i)=>c.def?'':`.c-${i}{display:none}`).join('');
    const picker=t.cols.map((c,i)=>`<label><input type="checkbox" data-c="${i}" ${c.def?'checked':''}> ${esc(isEn?c.en:c.ar)}</label>`).join('');
    const hint=pdf?L('لحفظ PDF: في نافذة الطباعة اختر الطابعة «Save as PDF / حفظ كـ PDF».','To save as PDF: choose “Save as PDF” as the printer in the print dialog.'):L('اختر الأعمدة المطلوبة ثم اضغط طباعة.','Pick the columns you need, then press Print.');
    const toolbar=`<div class="noprint bar"><button type="button" id="btn-print">${pdf?'⬇ PDF':'🖨'} ${esc(pdf?L('حفظ PDF','Save PDF'):L('طباعة','Print'))}</button><span class="hint">${esc(hint)}</span><details><summary>${esc(L('الأعمدة','Columns'))}</summary><div class="colpick">${picker}</div></details></div>`;
    const popupCss=`${baseCss}
.bar{position:sticky;top:0;background:#fff;border-bottom:1px solid #ccc;padding:8px 0;margin-bottom:10px;display:flex;flex-wrap:wrap;gap:10px;align-items:flex-start;z-index:5}
.bar button{padding:6px 14px;font-size:13px;cursor:pointer}.hint{font-size:12px;color:#444;align-self:center}
.colpick{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:4px 12px;margin-top:6px;font-size:12px}
@media print{.noprint{display:none!important}body{padding:0}}`;
    const script=`(function(){
var boxes=[].slice.call(document.querySelectorAll('.colpick input')),hc=document.getElementById('hc'),pg=document.getElementById('pg'),tb=document.querySelector('table.data');
function fit(){var css='',n=0;boxes.forEach(function(b){if(b.checked)n++;else css+='.c-'+b.getAttribute('data-c')+'{display:none}';});
hc.textContent=css;tb.style.fontSize=(n<=6?12:n<=9?10.5:n<=12?9.5:n<=15?8.5:n<=18?7.8:n<=22?7.2:6.6)+'px';
pg.textContent='@page{size:A4 '+(n<=6?'portrait':'landscape')+';margin:8mm}';}
boxes.forEach(function(b){b.addEventListener('change',fit);});
document.getElementById('btn-print').addEventListener('click',function(){window.print();});
fit();setTimeout(function(){window.focus();window.print();},450);
})();`;
    const html=`<!doctype html><html dir="${isEn?'ltr':'rtl'}" lang="${isEn?'en':'ar'}"><head><meta charset="utf-8"><title>${esc(fileTitle)}</title><style>${popupCss}</style><style id="hc">${hiddenCss}</style><style id="pg">@page{size:A4 landscape;margin:8mm}</style></head><body>${toolbar}${titleBlock}${table}<script>${script}<\/script></body></html>`;
    const w=window.open('','_blank','width=1200,height=850');
    if(!w){alert(tr('يرجى السماح بالنوافذ المنبثقة للتصدير والطباعة.'));return;}
    w.document.open();w.document.write(html);w.document.close();
  }
  function initExportButtons(){
    document.querySelectorAll('.tab-page').forEach(section=>{
      const head=section.querySelector('.section-head'); if(!head||head.querySelector('.section-tools'))return;
      const tools=document.createElement('div');tools.className='section-tools';
      tools.innerHTML=`<button type="button" class="export-icon-btn pdf" data-export="pdf" title="${tr('تصدير PDF')}" aria-label="${tr('تصدير PDF')}"><svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M8 16h2.2a1.5 1.5 0 0 0 0-3H8v5M13 18v-5h2a2.5 2.5 0 0 1 0 5h-2M19 13h-3v5"/></svg></button><button type="button" class="export-icon-btn excel" data-export="excel" title="${tr('تصدير Excel 365')}" aria-label="${tr('تصدير Excel 365')}"><svg viewBox="0 0 24 24"><path d="M4 4h10v16H4zM14 7h6v10h-6z"/><path d="m7 8 4 8M11 8l-4 8"/></svg></button><button type="button" class="export-icon-btn print" data-export="print" title="${tr('طباعة')}" aria-label="${tr('طباعة')}"><svg viewBox="0 0 24 24"><path d="M7 8V4h10v4M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v7H7zM18 12h.01"/></svg></button>`;
      head.appendChild(tools);
      tools.addEventListener('click',e=>{const b=e.target.closest('[data-export]');if(!b)return;const mode=b.dataset.export;exportSectionHTML(section.id,mode);});
    });
  }

  /* ================= INIT ================= */
  renderHeroStats();


  /* ================= GLOBAL RIGHT-CLICK MENU ================= */
  function contextGameFromTarget(target){
    const row=target?.closest?.('.g-row, .dt-table tbody tr, .gy-game-row');
    if(!row) return null;
    let id=null, game=null, record=null;
    if(row.classList.contains('g-row')) id=Number(row.dataset.id);
    else if(row.dataset.rid){
      record=(Array.isArray(dateRecords)?dateRecords:[]).find(r=>String(r.rid)===String(row.dataset.rid));
      id=record?.gameId!=null?Number(record.gameId):null;
      game=id!=null?GAMES.find(g=>Number(g.id)===id):GAMES.find(g=>normDateSearch(g.name)===normDateSearch(record?.name));
    } else if(row.dataset.sizeId) id=Number(row.dataset.sizeId);
    else if(row.dataset.gameId) id=Number(row.dataset.gameId);
    if(!game && id!=null) game=GAMES.find(g=>Number(g.id)===id);
    if(!game && row.dataset.gameName) game=GAMES.find(g=>normDateSearch(g.name)===normDateSearch(row.dataset.gameName));
    return {row,game,record};
  }
  function getGamePath(g){
    if(!g)return '';
    return String(g.gamePath||g.installPath||g.folderPath||g.path||g.location||g.gameLocation||'').trim();
  }
  function openGameLocation(g){
    const path=getGamePath(g);
    if(!path){
      alert(tr('لا يوجد مسار محفوظ لهذه اللعبة. أضف مسار اللعبة في بياناتها أولاً.'));
      return;
    }
    let url=path;
    if(!/^file:\/\//i.test(url)){
      if(/^[A-Za-z]:[\\/]/.test(url)) url='file:///'+url.replace(/\\/g,'/');
      else if(/^\\\\/.test(url)) url='file:'+url.replace(/\\/g,'/');
      else url='file:///'+url.replace(/\\/g,'/');
    }
    window.open(url,'_blank');
  }
  function contextEditRow(info){
    if(!info?.row)return;
    const row=info.row;
    if(row.classList.contains('g-row')){
      row.classList.add('open');
      snapshotGameEditRow(row);
      setGameEditMode(row,true);
      row.querySelector('[data-edit-field]')?.focus();
      return;
    }
    if(row.dataset.rid){
      const btn=row.querySelector('.dt-edit-btn');
      if(btn){btn.click();return;}
    }
    if(row.dataset.sizeId){
      const btn=row.querySelector('.size-edit');
      if(btn){btn.click();return;}
    }
  }
  function contextEditGame(info){
    if(!info?.game)return;
    openLibraryGameFromReport(info.game.name);
    requestAnimationFrame(()=>{
      const row=document.querySelector(`#results-list .g-row[data-id="${Number(info.game.id)}"]`);
      if(row){snapshotGameEditRow(row);setGameEditMode(row,true);row.querySelector('[data-edit-field]')?.focus();}
    });
  }
  function contextAdd(tabId){
    if(tabId==='library-section'){
      const b=document.getElementById('library-add-game-btn'); if(b)b.click();
    }else if(tabId==='dates-section'){
      document.getElementById('date-add-btn')?.click();
    }else if(tabId==='sizes-section'){
      alert(tr('إضافة سجل حجم تتم من خلال بيانات اللعبة في Library.'));
    }else{
      alert(tr('لا توجد نافذة إضافة مستقلة في هذا التبويب.'));
    }
  }
  function contextAddToUpcoming(g){
    if(!g)return;
    const ids=loadUpcomingIds();
    if(ids.includes(Number(g.id))){
      alert(tr('اللعبة موجودة بالفعل في قائمة الألعاب القادمة.'));
      return;
    }
    ids.push(Number(g.id));
    saveJSON(UPCOMING_GAMES_KEY,ids);
    renderDashboard();
    showLibrarySaveSuccess();
  }
  function ensureGlobalContextMenu(){
    if(document.getElementById('global-context-menu'))return;
    const menu=document.createElement('div');
    menu.id='global-context-menu';
    menu.className='global-context-menu';
    menu.hidden=true;
    menu.innerHTML=`
      <button type="button" data-context-action="location">📁 <span>${tr('فتح مكان اللعبة')}</span></button>
      <button type="button" data-context-action="row-edit">✏️ <span>${tr('التعديل على السطر')}</span></button>
      <button type="button" data-context-action="game-edit">🎮 <span>${tr('التعديل على اللعبة')}</span></button>
      <div class="context-menu-sep"></div>
      <button type="button" data-context-action="add-play-date">▶️ <span>${tr('إضافة تاريخ لعب')}</span></button>
      <button type="button" data-context-action="history">📜 <span>History</span></button>
      <button type="button" data-context-action="edit-rating">⭐ <span>${tr('تعديل التقييم (1-10)')}</span></button>
      <button type="button" data-context-action="add-upcoming">📅 <span>${tr('إضافة للألعاب القادمة')}</span></button>
      <div class="context-menu-sep"></div>
      <button type="button" class="danger" data-context-action="delete-game">🗑️ <span>${tr('حذف اللعبة')}</span></button>
      <div class="context-menu-sep"></div>
      <button type="button" data-context-action="add">＋ <span>${tr('إضافة')}</span></button>`;
    document.body.appendChild(menu);
    let info=null, tabId='';
    const hide=()=>{menu.hidden=true;info=null;};
    document.addEventListener('contextmenu',e=>{
      const page=e.target.closest?.('.tab-page');
      if(!page)return;
      e.preventDefault();
      info=contextGameFromTarget(e.target);
      tabId=page.id;
      menu.querySelector('[data-context-action="location"]').disabled=!info?.game;
      menu.querySelector('[data-context-action="row-edit"]').disabled=!info?.row;
      menu.querySelector('[data-context-action="game-edit"]').disabled=!info?.game;
      menu.querySelector('[data-context-action="add-play-date"]').disabled=!info?.game;
      menu.querySelector('[data-context-action="history"]').disabled=!info?.game;
      menu.querySelector('[data-context-action="edit-rating"]').disabled=!info?.game;
      menu.querySelector('[data-context-action="add-upcoming"]').disabled=!info?.game;
      menu.querySelector('[data-context-action="delete-game"]').disabled=!info?.game;
      const rect=menu.getBoundingClientRect();
      const x=Math.min(e.clientX,window.innerWidth-rect.width-8);
      const y=Math.min(e.clientY,window.innerHeight-rect.height-8);
      menu.style.left=Math.max(8,x)+'px';menu.style.top=Math.max(8,y)+'px';menu.hidden=false;
    },true);
    menu.addEventListener('click',e=>{
      const btn=e.target.closest('[data-context-action]'); if(!btn||btn.disabled)return;
      const action=btn.dataset.contextAction;
      // Keep the selected context target before hide() clears the menu state.
      const selectedInfo=info;
      const selectedTabId=tabId;
      hide();
      if(action==='location')openGameLocation(selectedInfo?.game);
      else if(action==='row-edit')contextEditRow(selectedInfo);
      else if(action==='game-edit')contextEditGame(selectedInfo);
      else if(action==='add-play-date'){if(selectedInfo?.game)quickAddPlayDate(selectedInfo.game);}
      else if(action==='history'){if(selectedInfo?.game)openGameTools(selectedInfo.game,'history');}
      else if(action==='edit-rating'){if(selectedInfo?.game)openGameTools(selectedInfo.game,'rating');}
      else if(action==='add-upcoming'){if(selectedInfo?.game)contextAddToUpcoming(selectedInfo.game);}
      else if(action==='delete-game'){if(selectedInfo?.game)deleteGameCompletely(Number(selectedInfo.game.id));}
      else if(action==='add')contextAdd(selectedTabId);
    });
    document.addEventListener('mousedown',e=>{if(!menu.hidden&&!menu.contains(e.target))hide();});
    document.addEventListener('scroll',hide,true);
    document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});
  }
  ensureGlobalContextMenu();

  // ===== REALTIME CLOUD SYNC =====
  // Firestore notifies every open copy of the app. Refresh the in-memory
  // stores from localStorage and redraw the UI without requiring a reload.
  if(!window.__gameVaultRealtimeBound){
    window.__gameVaultRealtimeBound=true;
    window.addEventListener('gamevault:cloud-update', e=>{
      const __anchor=document.getElementById('library-section')?.classList.contains('active')?gvCaptureAnchor(state.expandedId):null;
      try{
        const keys=new Set(e?.detail?.keys||[]);
        if(keys.has(USERGAMES_KEY)){ userGames=loadJSON(USERGAMES_KEY,[]); }
        if(keys.has(OVERRIDES_KEY)){ overrides=loadJSON(OVERRIDES_KEY,{}); }
        if(keys.has(DATE_RECORDS_KEY)){ dateRecords=loadJSON(DATE_RECORDS_KEY,null); }
        if(keys.has(SIZE_OVERRIDES_KEY)){ sizeOverrides=loadJSON(SIZE_OVERRIDES_KEY,{}); }
        if(keys.has(SIZE_DELETED_KEY)){ sizeDeleted=new Set(loadJSON(SIZE_DELETED_KEY,[]).map(Number)); }
        if(keys.has(CAP_KEY)){ capacities=loadJSON(CAP_KEY,{}); }
        if(keys.has(OTHER_KEY)){ otherSpace=loadJSON(OTHER_KEY,{}); }
        if(keys.has(HIDDEN_DRIVES_KEY)){ hiddenDrives=new Set(loadJSON(HIDDEN_DRIVES_KEY,[]).map(String)); }
        if(keys.has(FAVORITES_KEY)){ favorites=new Set(loadJSON(FAVORITES_KEY,[]).map(Number)); }
        if(keys.has(TAGS_KEY)){ gameTags=loadJSON(TAGS_KEY,{}); }
        // Library is built from BASE_GAMES + userGames + overrides.
        // A remote edit to an existing/base game lands in OVERRIDES_KEY,
        // so OVERRIDES must also trigger a rebuild; otherwise the new data
        // sits in localStorage but the in-memory GAMES array stays stale
        // until a full page reload.
        if(keys.has('mostafa_pc_deleted_games_v1') || keys.has(USERGAMES_KEY) ||
           keys.has(OVERRIDES_KEY) || keys.has(SIZE_OVERRIDES_KEY)){
          rebuildGamesArray();
        }
        if(keys.has(DATE_RECORDS_KEY)){
          try{ ensureDateRecords(); }catch(err){ console.warn('Realtime date records refresh failed',err); }
        }
        try{ rebuildNormalizedMaps(); }catch(err){}
        renderHeroStats();
        renderDashboard();
        renderDrives();
        renderFilters();
        renderResults();
        refreshDriveSelects();
        try{ renderDatesTab(); }catch(err){}
        try{ renderSizesTab(); }catch(err){}
        try{ window.__renderActiveTab?.(); }catch(err){}
        if(__anchor) gvRestoreAnchor(__anchor);
      }catch(err){
        console.error('Realtime UI refresh failed',err);
      }
    });
  }

  /* ===== Game Rating bridge (used by Insights > Game Rating) =====
     Insights has no access to this file's private state, so every write goes through here:
     scores -> Total (out of 10) -> rating + Final Rating label -> Library/Reports refresh. */
  let __ratingRefreshT=null;
  function ratingRefreshSoon(){
    clearTimeout(__ratingRefreshT);
    __ratingRefreshT=setTimeout(()=>{ try{ rebuildNormalizedMaps(); renderHeroStats(); renderDashboard(); renderFilters(); renderResults(); }catch(e){} },350);
  }
  window.GameVaultRating={
    criteria:SCORE_CRITERIA.slice(),
    totals:sc=>scoreTotals(sc),
    verdictFromRating,
    setScore(id,crit,val){
      id=Number(id); if(!SCORE_CRITERIA.includes(crit)) return null;
      const sc=Object.assign({},gameScores(id));
      const raw=(val===''||val==null)?null:Number(val);
      if(raw==null||!Number.isFinite(raw)) delete sc[crit]; else sc[crit]=scoreRound(Math.min(5,Math.max(0,raw)),crit);
      scoresSave(id,sc);
      const t=scoreTotals(sc);
      if(t) applyGameRating(id,t.rating10); else writeGameFields(id,{rating:null});
      rebuildGamesArray(); ratingRefreshSoon();
      const g=GAMES.find(x=>Number(x.id)===id)||{};
      return {value:sc[crit]!=null?sc[crit]:null,total:t?t.rating10:null,verdict:g.verdict||null};
    },
    setNostalgic(id,on){
      id=Number(id);
      const g=GAMES.find(x=>Number(x.id)===id)||{};
      writeGameFields(id,{verdict:on?'NOSTALGIC':(verdictFromRating(g.rating)||null)});
      rebuildGamesArray(); ratingRefreshSoon();
      const g2=GAMES.find(x=>Number(x.id)===id)||{};
      return {verdict:g2.verdict||null};
    },
    setWinner(y,id){
      y=String(y);
      const cur=gotyYearData(gotyLoad(),y).winner;
      const next=(id==null||String(id)===cur)?null:String(id);
      gotyMutate(y,yd=>{yd.winner=next;});
      return next;
    },
    // Sets the winner of a year explicitly (id or null to clear)
    setWinnerExact(y,id){
      y=String(y); const next=(id==null||id==='')?null:String(id);
      gotyMutate(y,yd=>{yd.winner=next;});
      return next;
    },
    // One save for many games (Insights > Game Rating "Save").
    // items: [{id, scores?:{Gameplay:4.5, Story:null...}, nostalgic?:true|false}]
    // Writes scores once, rating + Final Rating label once per game, rebuilds/refreshes once.
    saveMany(items){
      const out={};
      const all=scoresLoad();
      let userDirty=false, ovDirty=false;
      (items||[]).forEach(it=>{
        const id=Number(it.id); if(!Number.isFinite(id)) return;
        const cur=GAMES.find(x=>Number(x.id)===id)||{};
        const fields={};
        let t=null;
        if(it.scores){
          const sc=Object.assign({},all[String(id)]||{});
          Object.keys(it.scores).forEach(c=>{
            if(!SCORE_CRITERIA.includes(c)) return;
            const raw=it.scores[c], num=(raw===''||raw==null)?null:Number(raw);
            if(num==null||!Number.isFinite(num)) delete sc[c]; else sc[c]=scoreRound(Math.min(5,Math.max(0,num)),c);
          });
          if(Object.keys(sc).length) all[String(id)]=sc; else delete all[String(id)];
          t=scoreTotals(sc);
          fields.rating=t?t.rating10:null;
        }
        const rating=('rating' in fields)?fields.rating:cur.rating;
        if(it.nostalgic===true) fields.verdict='NOSTALGIC';
        else if(it.nostalgic===false) fields.verdict=verdictFromRating(rating)||null;
        else if(t && String(cur.verdict||'')!=='NOSTALGIC'){ const v=verdictFromRating(t.rating10); if(v) fields.verdict=v; }
        if(!Object.keys(fields).length) return;
        if(userGames.some(x=>Number(x.id)===id)){ Object.assign(userGames.find(x=>Number(x.id)===id),fields); userDirty=true; }
        else{ overrides[id]=Object.assign({},overrides[id]||{},fields); ovDirty=true; }
        out[id]={total:('rating' in fields)?fields.rating:(cur.rating!=null?cur.rating:null),verdict:fields.verdict!==undefined?fields.verdict:(cur.verdict||null)};
      });
      saveJSON(SCORES_KEY,all);
      if(userDirty) saveJSON(USERGAMES_KEY,userGames);
      if(ovDirty) saveJSON(OVERRIDES_KEY,overrides);
      rebuildGamesArray(); ratingRefreshSoon();
      return out;
    }
  };

  renderDashboard();
  renderDrives();
  initTabs();
  initExportButtons();
  initSearchClearButtons();
  const closeLibraryAddGame=()=>{
    const modal=document.getElementById('library-add-game-modal');
    if(modal) modal.style.display='none';
  };
  const goToLibraryTab=()=>{
    const libraryBtn=document.querySelector('.tabnav-btn[data-tab="library-section"]');
    if(libraryBtn){
      libraryBtn.click();
    }else{
      document.querySelectorAll('.tab-page').forEach(p=>p.classList.toggle('active',p.id==='library-section'));
    }
  };
  document.getElementById('library-add-game-btn')?.addEventListener('click',()=>{const m=document.getElementById('library-add-game-modal');m.style.display='block';renderAddGameForm();applyLanguage();});
  document.getElementById('close-library-add')?.addEventListener('click',()=>{closeLibraryAddGame();goToLibraryTab();});
  document.getElementById('library-add-game-modal')?.addEventListener('click',e=>{if(e.target.id==='library-add-game-modal'){closeLibraryAddGame();goToLibraryTab();}});
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape') return;
    const modal=document.getElementById('library-add-game-modal');
    if(!modal || modal.style.display==='none') return;
    e.preventDefault();
    closeLibraryAddGame();
    goToLibraryTab();
  });
  applyLanguage();
})();

