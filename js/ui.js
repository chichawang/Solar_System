(function (global) {
  'use strict';

  function boot() {
    var App = global.SolarApp;
    if (!App || !App.DATA || !App.Engine) {
      return;
    }

    var DATA = App.DATA;
    var canvas = document.getElementById('solar-canvas');
    if (!canvas) return;

    // -------------------------------------------------------------------------
    // Lookup Maps
    // -------------------------------------------------------------------------
    var planets = Array.isArray(DATA.planets) ? DATA.planets : [];
    var dwarfs = Array.isArray(DATA.dwarfPlanets) ? DATA.dwarfPlanets : [];
    var spacecraft = Array.isArray(DATA.spacecraft) ? DATA.spacecraft : [];
    var allBodies = [DATA.sun].concat(planets, dwarfs).filter(Boolean);

    var entityMap = {};
    if (DATA.sun) {
      entityMap[DATA.sun.id] = { kind: 'sun', id: DATA.sun.id, data: DATA.sun };
    }
    planets.forEach(function (p) {
      entityMap[p.id] = { kind: 'planet', id: p.id, data: p };
      if (Array.isArray(p.moons)) {
        p.moons.forEach(function (m) {
          entityMap[m.id] = { kind: 'moon', id: m.id, data: m, parentData: p };
        });
      }
    });
    dwarfs.forEach(function (d) {
      entityMap[d.id] = { kind: 'dwarf', id: d.id, data: d };
      if (Array.isArray(d.moons)) {
        d.moons.forEach(function (m) {
          entityMap[m.id] = { kind: 'moon', id: m.id, data: m, parentData: d };
        });
      }
    });
    spacecraft.forEach(function (sp) {
      entityMap[sp.id] = { kind: 'spacecraft', id: sp.id, data: sp };
    });
    if (DATA.kuiperBelt) {
      entityMap.kuiper = { kind: 'kuiper', id: 'kuiper', data: DATA.kuiperBelt };
    }

    // -------------------------------------------------------------------------
    // DOM Elements
    // -------------------------------------------------------------------------
    var toolbar = document.getElementById('hud-toolbar');
    var srStatus = document.getElementById('sr-status');
    var hoverTooltip = document.getElementById('hover-tooltip');

    var btnPlayPause = document.getElementById('btn-play-pause');
    var iconPlayPause = document.getElementById('icon-play-pause');
    var playPauseText = document.getElementById('play-pause-text');
    var simDateEl = document.getElementById('sim-date');
    var btnResetNow = document.getElementById('btn-reset-now');

    var speedButtons = Array.prototype.slice.call(document.querySelectorAll('[data-speed]'));
    var presetButtons = Array.prototype.slice.call(document.querySelectorAll('[data-preset]'));

    var btnLayers = document.getElementById('btn-layers');
    var layersPopover = document.getElementById('layers-popover');
    var layerToggleButtons = Array.prototype.slice.call(document.querySelectorAll('.layer-toggle[data-option]'));
    var scaleSegButtons = Array.prototype.slice.call(document.querySelectorAll('.seg-btn[data-scale]'));
    var btnScaleMode = document.getElementById('btn-scale-mode');
    var scaleModeLabel = document.getElementById('scale-mode-label');

    var btnProbesDrawer = document.getElementById('btn-probes-drawer');
    var probesCountBadge = document.getElementById('probes-count-badge');
    var probesDrawer = document.getElementById('probes-drawer');
    var btnCloseProbes = document.getElementById('btn-close-probes');
    var probesListEl = document.getElementById('probes-list');
    var filterChipButtons = Array.prototype.slice.call(document.querySelectorAll('.filter-chip[data-probe-filter]'));
    var filterCountAllEl = document.getElementById('filter-count-all');

    var detailDrawer = document.getElementById('detail-drawer');
    var btnCloseDetail = document.getElementById('btn-close-detail');
    var detailEmblem = document.getElementById('detail-emblem');
    var detailType = document.getElementById('detail-type');
    var detailEnName = document.getElementById('detail-en-name');
    var detailName = document.getElementById('detail-name');
    var detailActions = document.getElementById('detail-actions');
    var detailSummary = document.getElementById('detail-summary');
    var detailHighlights = document.getElementById('detail-highlights');
    var detailStats = document.getElementById('detail-stats');
    var detailMoonsSection = document.getElementById('detail-moons-section');
    var detailMoonsBadge = document.getElementById('detail-moons-badge');
    var detailMoonsList = document.getElementById('detail-moons-list');
    var detailKuiperSection = document.getElementById('detail-kuiper-section');
    var detailKuiperList = document.getElementById('detail-kuiper-list');
    var detailLinksSection = document.getElementById('detail-links-section');
    var detailLinksList = document.getElementById('detail-links-list');

    var btnMobileMenu = document.getElementById('btn-mobile-menu');
    var mobileMenuPopover = document.getElementById('mobile-menu-popover');
    var btnCloseMobileMenu = document.getElementById('btn-close-mobile-menu');
    var btnMobileResetNow = document.getElementById('btn-mobile-reset-now');
    var btnMobileProbes = document.getElementById('btn-mobile-probes');
    var mobileProbesBadge = document.getElementById('mobile-probes-badge');

    var planetBarList = document.getElementById('planet-bar-list');
    var auTrackEl = document.getElementById('au-track');

    // -------------------------------------------------------------------------
    // UI State
    // -------------------------------------------------------------------------
    var layerOpts = {
      showOrbits: true,
      showOrbitalPlanes: false,
      showAxes: false,
      showMoons: true,
      showProbes: true,
      showISS: false,
      showKuiperBelt: true,
      showLabels: true,
      scaleMode: 'compressed'
    };

    var currentFocusedId = 'overview';
    var currentDetailEntity = null;
    var currentProbeFilter = 'all';
    var lastLiveProbeRefreshMs = 0;
    var lastLiveProbeDays = null;

    function announce(msg) {
      if (srStatus && msg) {
        srStatus.textContent = msg;
      }
    }

    // -------------------------------------------------------------------------
    // Inline SVG Planet & Body Glyphs (100% Offline)
    // -------------------------------------------------------------------------
    function createPlanetGlyphSVG(id, size) {
      var s = size || 28;
      var body = entityMap[id] ? entityMap[id].data : null;
      var color = (body && body.color) || '#8fb8ff';

      if (id === 'sun') {
        return (
          '<svg viewBox="0 0 36 36" width="' + s + '" height="' + s + '" aria-hidden="true">' +
          '<defs><radialGradient id="sun-g-' + s + '" cx="40%" cy="38%" r="60%">' +
          '<stop offset="0%" stop-color="#fff6c7"/>' +
          '<stop offset="52%" stop-color="#ffbe3b"/>' +
          '<stop offset="100%" stop-color="#ff6d0a"/>' +
          '</radialGradient></defs>' +
          '<circle cx="18" cy="18" r="16" fill="rgba(255,165,45,0.22)"/>' +
          '<circle cx="18" cy="18" r="11.5" fill="url(#sun-g-' + s + ')"/>' +
          '</svg>'
        );
      }

      if (id === 'saturn') {
        return (
          '<svg viewBox="0 0 36 36" width="' + s + '" height="' + s + '" aria-hidden="true">' +
          '<ellipse cx="18" cy="18" rx="16" ry="5.5" transform="rotate(-22 18 18)" fill="none" stroke="#e8cf9b" stroke-width="2.6" opacity="0.88"/>' +
          '<circle cx="18" cy="18" r="8.2" fill="#e6c88a"/>' +
          '<path d="M10.4 16.5c4.5 1.2 10.7 1.2 15.2 0" stroke="#c7a05d" stroke-width="1.4" fill="none"/>' +
          '<path d="M3.2 23.8c4.2 1.8 11.4 0.8 16.8-1.4 5.4-2.2 10.6-5.7 12.8-8.8" stroke="#f3dfae" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
          '</svg>'
        );
      }

      if (id === 'uranus') {
        return (
          '<svg viewBox="0 0 36 36" width="' + s + '" height="' + s + '" aria-hidden="true">' +
          '<ellipse cx="18" cy="18" rx="5" ry="14" transform="rotate(14 18 18)" fill="none" stroke="#a6eff5" stroke-width="1.4" opacity="0.72"/>' +
          '<circle cx="18" cy="18" r="8.5" fill="#7be0ea"/>' +
          '<circle cx="15" cy="15" r="2.8" fill="rgba(255,255,255,0.25)"/>' +
          '</svg>'
        );
      }

      if (id === 'earth') {
        return (
          '<svg viewBox="0 0 36 36" width="' + s + '" height="' + s + '" aria-hidden="true">' +
          '<circle cx="18" cy="18" r="10.5" fill="#1e6bd6"/>' +
          '<path d="M13 13c2.5-1.2 4.8.5 5.2 2.4.4 1.8-1.5 3.1-1.2 5 .3 1.7 2.8 2.4 2.2 4.2-.5 1.5-2.8 1.8-4.5 1.2-2.2-.8-3.8-3.4-3.7-6.2.1-2.8.6-5.9 2-6.6Z" fill="#46b978"/>' +
          '<path d="M21 11.5c2 .6 4.2 2.6 4.6 5.2.4 2.1-1.5 3.4-2.8 2.6-1.4-.9-1-2.5-2-3.6-1-1-.9-4.5.2-4.2Z" fill="#4ec783"/>' +
          '<path d="M12.5 11.5c3-1.4 7.5-1.2 10.5.8" stroke="rgba(255,255,255,0.65)" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
          '</svg>'
        );
      }

      if (id === 'jupiter') {
        return (
          '<svg viewBox="0 0 36 36" width="' + s + '" height="' + s + '" aria-hidden="true">' +
          '<circle cx="18" cy="18" r="11" fill="#d9b38c"/>' +
          '<path d="M8 14h20M7.5 18h21M8.5 22h19" stroke="#b57a4c" stroke-width="2" stroke-linecap="round"/>' +
          '<ellipse cx="21.5" cy="20.6" rx="2.7" ry="1.7" fill="#c9573b"/>' +
          '</svg>'
        );
      }

      if (id === 'mars') {
        return (
          '<svg viewBox="0 0 36 36" width="' + s + '" height="' + s + '" aria-hidden="true">' +
          '<circle cx="18" cy="18" r="10" fill="#d46242"/>' +
          '<ellipse cx="18" cy="9.4" rx="3.4" ry="1.3" fill="#f2ece9"/>' +
          '<circle cx="15" cy="18" r="2.6" fill="#a84327" opacity="0.6"/>' +
          '</svg>'
        );
      }

      if (id === 'kuiper') {
        return (
          '<svg viewBox="0 0 36 36" width="' + s + '" height="' + s + '" aria-hidden="true">' +
          '<circle cx="18" cy="18" r="13.5" fill="none" stroke="#7ec8ff" stroke-width="1.3" stroke-dasharray="2.5 2.5" opacity="0.75"/>' +
          '<circle cx="18" cy="18" r="4.6" fill="#d9c6b0"/>' +
          '<circle cx="8.5" cy="11.5" r="1.4" fill="#9de0ff"/>' +
          '<circle cx="27.5" cy="12.2" r="1.5" fill="#ccefff"/>' +
          '<circle cx="10.2" cy="26.5" r="1.3" fill="#b4dcff"/>' +
          '<circle cx="25.8" cy="25.4" r="1.6" fill="#88d0ff"/>' +
          '<circle cx="18" cy="4.6" r="1.2" fill="#e6f7ff"/>' +
          '</svg>'
        );
      }

      if (entityMap[id] && entityMap[id].kind === 'spacecraft') {
        return (
          '<svg viewBox="0 0 36 36" width="' + s + '" height="' + s + '" aria-hidden="true">' +
          '<polygon points="18,6 28,18 18,30 8,18" fill="rgba(82,227,168,0.22)" stroke="#52e3a8" stroke-width="1.8"/>' +
          '<circle cx="18" cy="18" r="3" fill="#5ce1ff"/>' +
          '</svg>'
        );
      }

      return (
        '<svg viewBox="0 0 36 36" width="' + s + '" height="' + s + '" aria-hidden="true">' +
        '<circle cx="18" cy="18" r="10" fill="' + color + '"/>' +
        '<circle cx="14.5" cy="14" r="3.2" fill="rgba(255,255,255,0.24)"/>' +
        '</svg>'
      );
    }

    // -------------------------------------------------------------------------
    // Bottom Solar System Distribution Bar & Proportional AU Strip
    // -------------------------------------------------------------------------
    var dockNodes = [];
    var auMarkers = {};

    function auToPercent(au) {
      if (!au || au <= 0) return 2;
      // Smooth power scale 0..55 AU mapped to 4%..96%
      var norm = Math.pow(Math.min(au, 55) / 55, 0.42);
      return 4 + norm * 90;
    }

    function shortMoonBadge(body) {
      if (!body) return '';
      if (body.id === 'sun') return '8 行星';
      if (body.id === 'kuiper') return '4+ 矮行星';
      var countMap = {
        mercury: '0 衛星',
        venus: '0 衛星',
        earth: '1 衛星',
        mars: '2 衛星',
        jupiter: '95 衛星',
        saturn: '146 衛星',
        uranus: '28 衛星',
        neptune: '16 衛星'
      };
      if (countMap[body.id]) return countMap[body.id];
      var mLen = Array.isArray(body.moons) ? body.moons.length : 0;
      return mLen + ' 衛星';
    }

    function shortAuLabel(body) {
      if (!body) return '';
      if (body.id === 'sun') return '0 AU';
      if (body.id === 'kuiper') return '30–50 AU';
      if (typeof body.semiMajorAxisAU === 'number') {
        return body.semiMajorAxisAU < 10
          ? body.semiMajorAxisAU.toFixed(2) + ' AU'
          : body.semiMajorAxisAU.toFixed(1) + ' AU';
      }
      return (body.stats && body.stats.distanceAU) || '';
    }

    function buildBottomBar() {
      if (!planetBarList || !auTrackEl) return;

      // AU strip Kuiper band (30..50 AU)
      var kStart = auToPercent(30);
      var kEnd = auToPercent(50);
      var bandEl = document.createElement('div');
      bandEl.className = 'au-kuiper-band';
      bandEl.style.left = kStart.toFixed(2) + '%';
      bandEl.style.width = Math.max(4, kEnd - kStart).toFixed(2) + '%';
      bandEl.title = '庫伯帶 30–50 AU';
      auTrackEl.appendChild(bandEl);

      var barItems = [];
      if (DATA.sun) barItems.push({ id: 'sun', name: '太陽', body: DATA.sun, au: 0 });
      planets.forEach(function (p) {
        barItems.push({ id: p.id, name: p.name, body: p, au: p.semiMajorAxisAU || 0 });
      });
      if (DATA.kuiperBelt) {
        barItems.push({
          id: 'kuiper',
          name: '庫伯帶 (冥王星等)',
          shortName: '庫伯帶',
          body: DATA.kuiperBelt,
          au: 39.5
        });
      }

      planetBarList.innerHTML = '';
      dockNodes = [];

      barItems.forEach(function (entry) {
        // AU strip dot
        if (entry.id !== 'kuiper') {
          var marker = document.createElement('span');
          marker.className = 'au-marker';
          marker.style.left = auToPercent(entry.au).toFixed(2) + '%';
          marker.style.backgroundColor = (entry.body && entry.body.color) || '#ffffff';
          marker.title = entry.name + ' (' + shortAuLabel(entry.body) + ')';
          auTrackEl.appendChild(marker);
          auMarkers[entry.id] = marker;
        } else {
          auMarkers.kuiper = bandEl;
        }

        // Planet card button
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'planet-node';
        btn.setAttribute('data-body-id', entry.id);
        btn.setAttribute('aria-pressed', 'false');
        btn.title = entry.name + ' · ' + shortAuLabel(entry.body);

        var displayLabel = entry.id === 'kuiper' ? '庫伯帶 (冥王星等)' : entry.name;
        btn.innerHTML =
          '<span class="planet-node-glyph">' + createPlanetGlyphSVG(entry.id, 28) + '</span>' +
          '<span class="planet-node-info">' +
            '<span class="planet-node-name">' + escapeHtml(displayLabel) + '</span>' +
            '<span class="planet-node-sub">' +
              '<span>' + escapeHtml(shortAuLabel(entry.body)) + '</span>' +
              '<span class="planet-node-moons">' + escapeHtml(shortMoonBadge(entry.body)) + '</span>' +
            '</span>' +
          '</span>';

        btn.addEventListener('click', function () {
          focusAndInspect(entry.id);
        });

        planetBarList.appendChild(btn);
        dockNodes.push(btn);
      });
    }

    // -------------------------------------------------------------------------
    // Right Detail Drawer
    // -------------------------------------------------------------------------
    function setDrawerOpen(drawerEl, triggerBtn, isOpen) {
      if (!drawerEl) return;
      drawerEl.classList.toggle('is-open', isOpen);
      drawerEl.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
      if (isOpen) {
        drawerEl.removeAttribute('inert');
      } else {
        drawerEl.setAttribute('inert', '');
      }
      if (triggerBtn) {
        triggerBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      }
    }

    function openDetailDrawer() {
      setDrawerOpen(detailDrawer, null, true);
      if (global.innerWidth < 1100 && probesDrawer.classList.contains('is-open')) {
        setDrawerOpen(probesDrawer, btnProbesDrawer, false);
      }
    }

    function closeDetailDrawer() {
      setDrawerOpen(detailDrawer, null, false);
    }

    function addStatItem(label, value, extraHtml, fullWidth, valueId) {
      var div = document.createElement('div');
      div.className = 'stat-item' + (fullWidth ? ' stat-item--full' : '');
      var dt = document.createElement('dt');
      dt.className = 'stat-term';
      dt.innerHTML = escapeHtml(label) + (extraHtml || '');
      var dd = document.createElement('dd');
      dd.className = 'stat-desc';
      if (valueId) dd.id = valueId;
      dd.textContent = value || '—';
      div.appendChild(dt);
      div.appendChild(dd);
      detailStats.appendChild(div);
    }

    function createExternalLinkIconSVG() {
      return (
        '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5">' +
        '<path d="M6.5 3.5H3.5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3" stroke-linecap="round"/>' +
        '<path d="M9.5 2.5h4v4M13.5 2.5 7.5 8.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</svg>'
      );
    }

    function isSafeExternalUrl(url) {
      return typeof url === 'string' && /^https?:\/\//i.test(url);
    }

    function formatRotationText(body) {
      if (body.stats && body.stats.rotationPeriodText) {
        return body.stats.rotationPeriodText;
      }
      if (typeof body.rotationPeriodHours === 'number') {
        var absH = Math.abs(body.rotationPeriodHours);
        if (absH >= 48) {
          return (absH / 24).toFixed(2) + ' 地球日';
        }
        return absH.toFixed(2) + ' 小時';
      }
      return '—';
    }

    function isRetrogradeBody(body) {
      if (!body) return false;
      if (body.retrograde === true) return true;
      if (typeof body.rotationPeriodHours === 'number' && body.rotationPeriodHours < 0) return true;
      return false;
    }

    function renderDetailForEntity(item) {
      if (!item || !item.data) return;
      currentDetailEntity = item;
      var data = item.data;
      var kind = item.kind;

      detailEmblem.innerHTML = createPlanetGlyphSVG(item.id, 40);
      detailName.textContent = data.name || item.id;
      detailEnName.textContent = data.enName || '';

      var badgeText = data.type || '天體';
      if (kind === 'moon') badgeText = '天然衛星';
      else if (kind === 'spacecraft') badgeText = data.status || '人造探測器';
      else if (kind === 'kuiper') badgeText = '外太陽系帶狀結構';
      detailType.textContent = badgeText;

      // Contextual action buttons
      detailActions.innerHTML = '';
      var hasActions = false;

      if (kind === 'moon' && item.parentData) {
        hasActions = true;
        var backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'action-pill-btn';
        backBtn.textContent = '← 返回母行星：' + item.parentData.name;
        backBtn.addEventListener('click', function () {
          focusAndInspect(item.parentData.id);
        });
        detailActions.appendChild(backBtn);
      }

      if (item.id === 'earth') {
        hasActions = true;
        var probesBtn = document.createElement('button');
        probesBtn.type = 'button';
        probesBtn.className = 'action-pill-btn';
        probesBtn.textContent = '查看地球發射探測器 (' + spacecraft.length + ')';
        probesBtn.addEventListener('click', function () {
          setDrawerOpen(probesDrawer, btnProbesDrawer, true);
        });
        detailActions.appendChild(probesBtn);
      }

      if (kind === 'spacecraft') {
        hasActions = true;
        var listBtn = document.createElement('button');
        listBtn.type = 'button';
        listBtn.className = 'action-pill-btn';
        listBtn.textContent = '開啟探測器總覽清單';
        listBtn.addEventListener('click', function () {
          setDrawerOpen(probesDrawer, btnProbesDrawer, true);
        });
        detailActions.appendChild(listBtn);

        if (data.hostId && entityMap[data.hostId]) {
          var hostBtn = document.createElement('button');
          hostBtn.type = 'button';
          hostBtn.className = 'action-pill-btn';
          hostBtn.textContent = '前往所屬天體：' + entityMap[data.hostId].data.name;
          hostBtn.addEventListener('click', function () {
            focusAndInspect(data.hostId);
          });
          detailActions.appendChild(hostBtn);
        }
      }

      detailActions.hidden = !hasActions;

      // Summary & Highlights
      detailSummary.textContent = data.summary || '';
      detailHighlights.innerHTML = '';
      if (Array.isArray(data.highlights) && data.highlights.length > 0) {
        detailHighlights.hidden = false;
        data.highlights.forEach(function (hl) {
          var li = document.createElement('li');
          li.textContent = hl;
          detailHighlights.appendChild(li);
        });
      } else {
        detailHighlights.hidden = true;
      }

      // Stats Grid
      detailStats.innerHTML = '';

      if (kind === 'moon') {
        var moonDiam = typeof data.radiusKm === 'number' ? Math.round(data.radiusKm * 2).toLocaleString('en-US') + ' km' : '—';
        var moonDist = typeof data.distanceKm === 'number' ? data.distanceKm.toLocaleString('en-US') + ' km' : '—';
        var moonPeriod = typeof data.orbitalPeriodDays === 'number' ? Math.abs(data.orbitalPeriodDays).toFixed(2) + ' 天' : '—';
        var moonInc = typeof data.inclinationDeg === 'number' ? data.inclinationDeg.toFixed(2) + '°' : '—';
        var rotTag = isRetrogradeBody(data) ? '<span class="retrograde-tag">逆行</span>' : '';

        addStatItem('所屬母星', item.parentData ? item.parentData.name : '—');
        addStatItem('平均軌道半徑', moonDist);
        addStatItem('公轉週期', moonPeriod);
        addStatItem('軌道傾角', moonInc);
        addStatItem('自轉週期', formatRotationText(data), rotTag);
        addStatItem('衛星直徑', moonDiam);
      } else if (kind === 'spacecraft') {
        var simState = engine.getSimState();
        var livePos = computeProbeLiveState(data, simState.daysSinceEpoch);
        var modeLabelMap = {
          heliocentric_escape: '星際逃逸雙曲/直線軌道',
          heliocentric_orbit: '日心橢圓轉移軌道',
          bound_orbit: '行星環繞軌道',
          l2_earth: '日地 L2 暈軌道'
        };
        var activeHostId = livePos.hostId || data.hostId;
        var modeText = livePos.active === false
          ? '尚未發射'
          : (modeLabelMap[activeHostId && data.mode !== 'bound_orbit' && data.mode !== 'l2_earth' ? 'bound_orbit' : data.mode] || data.mode);

        if (livePos.active === false) {
          detailType.textContent = '尚未發射';
        }

        addStatItem('發射機構', data.agency || '—');
        addStatItem('發射日期', data.launchDate || '—');
        addStatItem('目前距太陽距離', livePos.active === false ? '尚未發射' : livePos.rAU.toFixed(2) + ' AU', '', false, 'detail-probe-au');
        addStatItem('相對太陽速率', livePos.active === false ? '—' : livePos.speedKms.toFixed(1) + ' km/s', '', false, 'detail-probe-speed');
        addStatItem('任務階段', livePos.phaseText || data.status || '—', '', true, 'detail-probe-phase');
        addStatItem('軌道模式', modeText, '', true);
        addStatItem('目前位置說明', data.currentLocationText || '—', '', true);
        addStatItem('科學任務目標', data.targetSummary || '—', '', true);
      } else {
        // Sun, Planet, Dwarf Planet, Kuiper Belt
        var st = data.stats || {};
        var retroTag = isRetrogradeBody(data) ? '<span class="retrograde-tag">逆行自轉</span>' : '';

        addStatItem('公轉週期', st.orbitalPeriodText || (data.orbitalPeriodDays ? data.orbitalPeriodDays + ' 天' : '—'));
        addStatItem('公轉軌道傾角', st.orbitalInclinationText || (typeof data.inclinationDeg === 'number' ? data.inclinationDeg + '°' : '—'));
        addStatItem('自轉週期', formatRotationText(data), retroTag);
        addStatItem('自轉軸傾角', st.axialTiltText || (typeof data.axialTiltDeg === 'number' ? data.axialTiltDeg + '°' : '—'));
        addStatItem('距太陽距離', st.distanceAU || (typeof data.semiMajorAxisAU === 'number' ? data.semiMajorAxisAU + ' AU' : '—'));
        addStatItem('直徑 / 尺度', st.diameterKm || '—');
        addStatItem('表面溫度', st.temperatureC || '—');
        addStatItem('表面重力', st.gravityMs2 || '—');
        addStatItem('衛星 / 成員', st.moonsCount || '—');
        addStatItem('質量', st.massEarths || '—');
        addStatItem('大氣 / 組成成分', st.atmosphere || '—', '', true);
      }

      // Moons Section
      var moons = Array.isArray(data.moons) ? data.moons : [];
      if (moons.length > 0) {
        detailMoonsSection.hidden = false;
        detailMoonsBadge.textContent = '已收錄 ' + moons.length + ' 顆主要衛星';
        detailMoonsList.innerHTML = '';

        moons.forEach(function (m) {
          var mBtn = document.createElement('button');
          mBtn.type = 'button';
          mBtn.className = 'moon-card-btn';
          var mRetro = isRetrogradeBody(m) ? ' <span class="retrograde-tag">逆行</span>' : '';
          var mDist = typeof m.distanceKm === 'number' ? Math.round(m.distanceKm).toLocaleString('en-US') + ' km' : '—';
          var mPer = typeof m.orbitalPeriodDays === 'number' ? Math.abs(m.orbitalPeriodDays).toFixed(2) + ' 天' : '—';
          var mDiam = typeof m.radiusKm === 'number' ? Math.round(m.radiusKm * 2).toLocaleString('en-US') + ' km' : '—';

          mBtn.innerHTML =
            '<div class="moon-card-head">' +
              '<span class="moon-card-title">' +
                '<span class="moon-dot" style="background:' + escapeHtml(m.color || '#ccc') + '"></span>' +
                '<span>' + escapeHtml(m.name) + '</span>' +
                mRetro +
              '</span>' +
              '<span class="detail-en-name">' + escapeHtml(m.enName || '') + '</span>' +
            '</div>' +
            '<div class="moon-card-meta">' +
              '<span>軌道半徑 ' + escapeHtml(mDist) + '</span>' +
              '<span>週期 ' + escapeHtml(mPer) + '</span>' +
              '<span>直徑 ' + escapeHtml(mDiam) + '</span>' +
            '</div>' +
            '<div class="moon-card-summary">' + escapeHtml(m.summary || '') + '</div>';

          mBtn.addEventListener('click', function () {
            focusAndInspect(m.id);
          });
          detailMoonsList.appendChild(mBtn);
        });
      } else {
        detailMoonsSection.hidden = true;
        detailMoonsList.innerHTML = '';
      }

      // Kuiper Belt Notable Objects Section
      if (kind === 'kuiper') {
        detailKuiperSection.hidden = false;
        detailKuiperList.innerHTML = '';

        var kuiperFocusIds = dwarfs.map(function (d) { return d.id; });
        if (entityMap.new_horizons && kuiperFocusIds.indexOf('new_horizons') === -1) {
          kuiperFocusIds.push('new_horizons');
        }

        kuiperFocusIds.forEach(function (kId) {
          var kItem = entityMap[kId];
          if (!kItem) return;
          var kd = kItem.data;
          var kBtn = document.createElement('button');
          kBtn.type = 'button';
          kBtn.className = 'moon-card-btn';
          var auText = kItem.kind === 'spacecraft'
            ? (kd.distanceSunAU ? kd.distanceSunAU.toFixed(1) + ' AU' : '外庫伯帶')
            : (kd.stats && kd.stats.distanceAU) || (kd.semiMajorAxisAU + ' AU');

          kBtn.innerHTML =
            '<div class="moon-card-head">' +
              '<span class="moon-card-title">' +
                '<span class="moon-dot" style="background:' + escapeHtml(kd.color || '#52e3a8') + '"></span>' +
                '<span>' + escapeHtml(kd.name) + '</span>' +
              '</span>' +
              '<span class="detail-en-name">' + escapeHtml(kd.enName || '') + '</span>' +
            '</div>' +
            '<div class="moon-card-meta">' +
              '<span>' + escapeHtml(kItem.kind === 'spacecraft' ? '深空探測器' : (kd.type || '矮行星')) + '</span>' +
              '<span>距太陽 ' + escapeHtml(auText) + '</span>' +
            '</div>' +
            '<div class="moon-card-summary">' + escapeHtml(kd.summary || '') + '</div>';

          kBtn.addEventListener('click', function () {
            focusAndInspect(kId);
          });
          detailKuiperList.appendChild(kBtn);
        });
      } else {
        detailKuiperSection.hidden = true;
        detailKuiperList.innerHTML = '';
      }

      // External Reference Links Section (Passive links only)
      if (detailLinksSection && detailLinksList) {
        var links = Array.isArray(data.links)
          ? data.links.filter(function (lk) { return lk && isSafeExternalUrl(lk.url); })
          : [];
        if (links.length > 0) {
          detailLinksSection.hidden = false;
          detailLinksList.innerHTML = '';
          links.forEach(function (lk) {
            var li = document.createElement('li');
            var a = document.createElement('a');
            a.className = 'external-link-item';
            a.href = lk.url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            var labelText = lk.label || lk.url;
            a.innerHTML =
              '<span class="external-link-main">' +
                createExternalLinkIconSVG() +
                '<span>' + escapeHtml(labelText) + '</span>' +
              '</span>' +
              '<span class="external-link-hint">外部網站</span>';
            li.appendChild(a);
            detailLinksList.appendChild(li);
          });
        } else {
          detailLinksSection.hidden = true;
          detailLinksList.innerHTML = '';
        }
      }

      openDetailDrawer();
    }

    function updateDetailProbeLiveValues(daysSinceEpoch) {
      if (!detailDrawer || !detailDrawer.classList.contains('is-open')) return;
      if (!currentDetailEntity || currentDetailEntity.kind !== 'spacecraft') return;
      var sp = currentDetailEntity.data;
      var livePos = computeProbeLiveState(sp, daysSinceEpoch);
      var auEl = document.getElementById('detail-probe-au');
      var spdEl = document.getElementById('detail-probe-speed');
      var phEl = document.getElementById('detail-probe-phase');
      if (auEl) auEl.textContent = livePos.active === false ? '尚未發射' : livePos.rAU.toFixed(2) + ' AU';
      if (spdEl) spdEl.textContent = livePos.active === false ? '—' : livePos.speedKms.toFixed(1) + ' km/s';
      if (phEl) phEl.textContent = livePos.phaseText || sp.status || '—';
      detailType.textContent = livePos.active === false ? '尚未發射' : (sp.status || '人造探測器');
    }

    // -------------------------------------------------------------------------
    // Left Earth-Launched Spacecraft / Probes Drawer
    // -------------------------------------------------------------------------
    function buildBodyPosMap(daysSinceEpoch) {
      var bodyPosMap = { sun: { x: 0, y: 0, z: 0, rAU: 0 } };
      allBodies.forEach(function (b) {
        if (b.id !== 'sun' && typeof DATA.computeBodyPositionAU === 'function') {
          bodyPosMap[b.id] = DATA.computeBodyPositionAU(b, daysSinceEpoch || 0);
        }
      });
      return bodyPosMap;
    }

    function computeProbeLiveState(probe, daysSinceEpoch, prebuiltBodyPosMap) {
      if (!probe) {
        return { active: false, rAU: 0, speedKms: 0, phaseText: '尚未發射', hostId: null };
      }
      if (typeof DATA.computeSpacecraftPositionAU === 'function') {
        try {
          var bodyPosMap = prebuiltBodyPosMap || buildBodyPosMap(daysSinceEpoch);
          var pPos = DATA.computeSpacecraftPositionAU(probe, daysSinceEpoch || 0, bodyPosMap);
          if (pPos && typeof pPos === 'object') {
            return {
              active: pPos.active !== false,
              rAU: typeof pPos.rAU === 'number' && isFinite(pPos.rAU) ? pPos.rAU : (probe.distanceSunAU || 0),
              speedKms: typeof pPos.speedKms === 'number' && isFinite(pPos.speedKms) ? pPos.speedKms : (probe.speedKms || 0),
              phaseText: pPos.phaseText || probe.status || '',
              hostId: pPos.hostId || probe.hostId || null
            };
          }
        } catch (err) {
          // Fallback to static metadata below
        }
      }
      return {
        active: true,
        rAU: typeof probe.distanceSunAU === 'number' ? probe.distanceSunAU : 1,
        speedKms: typeof probe.speedKms === 'number' ? probe.speedKms : 0,
        phaseText: probe.status || '',
        hostId: probe.hostId || null
      };
    }

    function matchesProbeFilter(probe, filter) {
      if (filter === 'all') return true;
      if (filter === 'escape') return probe.mode === 'heliocentric_escape';
      if (filter === 'earth') return probe.hostId === 'earth' || probe.mode === 'l2_earth';
      if (filter === 'planetary') {
        return probe.mode === 'heliocentric_orbit' || (probe.mode === 'bound_orbit' && probe.hostId !== 'earth');
      }
      return true;
    }

    function renderProbesList(daysSinceEpoch) {
      if (!probesListEl) return;
      if (probesCountBadge) probesCountBadge.textContent = String(spacecraft.length);
      if (mobileProbesBadge) mobileProbesBadge.textContent = String(spacecraft.length);
      if (filterCountAllEl) filterCountAllEl.textContent = String(spacecraft.length);

      var sharedBodyPosMap = buildBodyPosMap(daysSinceEpoch);
      probesListEl.innerHTML = '';
      var filtered = spacecraft.filter(function (sp) {
        return matchesProbeFilter(sp, currentProbeFilter);
      });

      filtered.forEach(function (sp) {
        var card = document.createElement('article');
        card.className = 'probe-card' + (currentFocusedId === sp.id ? ' is-focused' : '');
        card.setAttribute('data-probe-id', sp.id);

        var livePos = computeProbeLiveState(sp, daysSinceEpoch, sharedBodyPosMap);
        var isPrelaunch = livePos.active === false;
        var isHistorical = !isPrelaunch && ((sp.status || '').indexOf('失聯') !== -1 || (sp.status || '').indexOf('休眠') !== -1);
        var statusCls = 'status-badge' + (isPrelaunch ? ' status-badge--prelaunch' : (isHistorical ? ' status-badge--historical' : ''));
        var statusIcon = isPrelaunch ? '⏳' : (isHistorical ? '⏸' : '●');
        var statusText = isPrelaunch ? '尚未發射' : (livePos.phaseText || sp.status || '運行中');

        var distText = isPrelaunch ? '尚未發射' : (livePos.rAU.toFixed(2) + ' AU');
        var speedText = isPrelaunch ? '—' : (livePos.speedKms.toFixed(1) + ' km/s');
        var locationDesc = isPrelaunch
          ? ('預定發射日：' + (sp.launchDate || '未知') + ' · 目前模擬日期早於發射時間')
          : (sp.currentLocationText || sp.targetSummary || '');

        var firstLink = Array.isArray(sp.links)
          ? sp.links.find(function (lk) { return lk && isSafeExternalUrl(lk.url); })
          : null;
        var extLinkHtml = firstLink
          ? '<a class="probe-ext-link" href="' + escapeHtml(firstLink.url) + '" target="_blank" rel="noopener noreferrer" aria-label="開啟 ' + escapeHtml(sp.name) + ' 外部參考資料（需連網）" title="' + escapeHtml(firstLink.label || '外部資料') + '（外部網站，需連網）">' + createExternalLinkIconSVG() + '</a>'
          : '';

        card.innerHTML =
          '<div class="probe-card-top">' +
            '<div>' +
              '<h3 class="probe-name">' + escapeHtml(sp.name) + '</h3>' +
              '<span class="probe-en">' + escapeHtml(sp.enName || '') + '</span>' +
            '</div>' +
            '<span class="' + statusCls + '"><span aria-hidden="true">' + statusIcon + '</span> ' + escapeHtml(statusText) + '</span>' +
          '</div>' +
          '<div class="probe-meta-grid">' +
            '<div class="probe-meta-item">' +
              '<span class="probe-meta-label">距太陽距離</span>' +
              '<span class="probe-meta-val">' + escapeHtml(distText) + '</span>' +
            '</div>' +
            '<div class="probe-meta-item">' +
              '<span class="probe-meta-label">運行速率 / 發射日</span>' +
              '<span class="probe-meta-val">' + escapeHtml(speedText) + ' · ' + escapeHtml((sp.launchDate || '').slice(0, 4)) + '</span>' +
            '</div>' +
          '</div>' +
          '<p class="probe-location">' + escapeHtml(locationDesc) + '</p>' +
          '<div class="probe-card-actions">' +
            '<span class="probe-agency">' + escapeHtml(sp.agency || '') + '</span>' +
            '<div class="probe-card-btns">' +
              extLinkHtml +
              '<button type="button" class="focus-btn" data-focus-probe="' + escapeHtml(sp.id) + '"' + (isPrelaunch ? ' aria-disabled="true" title="目前模擬日期早於此探測器發射日"' : '') + '>' + (isPrelaunch ? '尚未發射' : '定位追蹤') + '</button>' +
            '</div>' +
          '</div>';

        var focusBtn = card.querySelector('[data-focus-probe]');
        focusBtn.addEventListener('click', function () {
          if (focusBtn.getAttribute('aria-disabled') === 'true') {
            announce(sp.name + ' 於目前模擬日期尚未發射');
            return;
          }
          focusAndInspect(sp.id);
          if (global.innerWidth < 1100) {
            setDrawerOpen(probesDrawer, btnProbesDrawer, false);
          }
        });

        probesListEl.appendChild(card);
      });
    }

    // -------------------------------------------------------------------------
    // Shared Focus & Sync Helpers
    // -------------------------------------------------------------------------
    function syncActiveHighlights(focusedId, eclipticAligned) {
      currentFocusedId = focusedId || 'overview';

      // Bottom planet dock nodes (if a moon is focused, keep its parent highlighted too)
      var dockTargetId = focusedId;
      if (entityMap[focusedId] && entityMap[focusedId].kind === 'moon' && entityMap[focusedId].parentData) {
        dockTargetId = entityMap[focusedId].parentData.id;
      } else if (entityMap[focusedId] && entityMap[focusedId].kind === 'dwarf') {
        dockTargetId = 'kuiper';
      }

      dockNodes.forEach(function (node) {
        var isAct = node.getAttribute('data-body-id') === dockTargetId;
        node.setAttribute('aria-pressed', isAct ? 'true' : 'false');
        if (isAct) {
          node.setAttribute('aria-current', 'true');
        } else {
          node.removeAttribute('aria-current');
        }
      });

      Object.keys(auMarkers).forEach(function (key) {
        auMarkers[key].classList.toggle('is-active', key === dockTargetId);
      });

      // Top & mobile view presets
      presetButtons.forEach(function (btn) {
        var preset = btn.getAttribute('data-preset');
        var isMatch = preset === 'ecliptic'
          ? Boolean(eclipticAligned)
          : (preset === focusedId && !eclipticAligned);
        btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
      });

      // Probes list focus outline
      if (probesListEl) {
        Array.prototype.slice.call(probesListEl.querySelectorAll('.probe-card')).forEach(function (c) {
          c.classList.toggle('is-focused', c.getAttribute('data-probe-id') === focusedId);
        });
      }
    }

    function focusAndInspect(id) {
      if (!engine) return;
      engine.focusBody(id);
      var st = engine.getSimState();
      syncActiveHighlights(id, st && st.eclipticAligned);
      var item = entityMap[id];
      if (item) {
        renderDetailForEntity(item);
        announce('已聚焦於 ' + (item.data.name || id));
      } else if (id === 'overview' || id === 'inner' || id === 'edge-on' || id === 'ecliptic') {
        announce('已切換視角');
      }
    }

    function syncTimeAndStateUI(simState) {
      if (!simState) return;

      if (simDateEl && simState.dateISO) {
        simDateEl.textContent = simState.dateISO;
        simDateEl.setAttribute('datetime', simState.dateISO);
      }

      if (btnPlayPause && playPauseText && iconPlayPause) {
        var playing = !!simState.playing;
        playPauseText.textContent = playing ? '暫停' : '播放';
        btnPlayPause.setAttribute('aria-label', playing ? '暫停公轉與自轉' : '播放公轉與自轉');
        iconPlayPause.innerHTML = playing
          ? '<rect x="3" y="2.5" width="3.5" height="11" rx="0.8" fill="currentColor"></rect><rect x="9.5" y="2.5" width="3.5" height="11" rx="0.8" fill="currentColor"></rect>'
          : '<polygon points="4,2.5 13.5,8 4,13.5" fill="currentColor"></polygon>';
      }

      speedButtons.forEach(function (btn) {
        var val = parseFloat(btn.getAttribute('data-speed'));
        var isMatch = Math.abs(val - simState.speedDaysPerSec) < 0.01;
        btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
      });

      var isTrueAU = simState.scaleMode === 'true_au';
      layerOpts.scaleMode = simState.scaleMode || 'compressed';
      if (scaleModeLabel) {
        scaleModeLabel.textContent = isTrueAU ? '真實距離(AU)' : '視覺優化';
      }
      if (btnScaleMode) {
        btnScaleMode.setAttribute('aria-pressed', isTrueAU ? 'true' : 'false');
      }
      scaleSegButtons.forEach(function (btn) {
        btn.setAttribute('aria-pressed', btn.getAttribute('data-scale') === layerOpts.scaleMode ? 'true' : 'false');
      });

      syncActiveHighlights(simState.focusedId, simState.eclipticAligned);

      // Throttled ~4 Hz live probe AU/speed/phase refresh when drawer or probe detail is open
      var probesOpen = probesDrawer && probesDrawer.classList.contains('is-open');
      var probeDetailOpen = detailDrawer && detailDrawer.classList.contains('is-open') &&
        currentDetailEntity && currentDetailEntity.kind === 'spacecraft';

      if (probesOpen || probeDetailOpen) {
        var nowMs = Date.now();
        var simDays = simState.daysSinceEpoch || 0;
        if (nowMs - lastLiveProbeRefreshMs >= 250 && lastLiveProbeDays !== simDays) {
          lastLiveProbeRefreshMs = nowMs;
          lastLiveProbeDays = simDays;
          if (probesOpen) {
            renderProbesList(simDays);
          }
          if (probeDetailOpen) {
            updateDetailProbeLiveValues(simDays);
          }
        }
      }
    }

    function updateHoverTooltip(item, screenPos) {
      if (!hoverTooltip) return;
      if (!item || !screenPos || !item.data) {
        hoverTooltip.hidden = true;
        return;
      }

      var d = item.data;
      var meta = '';
      if (item.kind === 'sun') {
        meta = '恆星 (G2V) · 太陽系中心';
      } else if (item.kind === 'moon') {
        meta = (item.parentData ? item.parentData.name + ' 衛星' : '天然衛星');
      } else if (item.kind === 'spacecraft') {
        var hovSim = engine ? engine.getSimState() : { daysSinceEpoch: 0 };
        var hovPos = computeProbeLiveState(d, hovSim.daysSinceEpoch || 0);
        meta = (hovPos.phaseText || d.status || '探測器') + (hovPos.active !== false ? ' · ' + hovPos.rAU.toFixed(2) + ' AU' : '');
      } else {
        meta = (d.type || '天體') + ' · ' + shortAuLabel(d);
      }

      hoverTooltip.innerHTML =
        '<div class="hover-tooltip-title">' +
          '<span>' + escapeHtml(d.name || item.id) + '</span>' +
          '<span class="hover-tooltip-en">' + escapeHtml(d.enName || '') + '</span>' +
        '</div>' +
        '<div class="hover-tooltip-meta">' + escapeHtml(meta) + '</div>' +
        '<div class="hover-tooltip-hint">點擊聚焦並查看詳細資料</div>';

      hoverTooltip.hidden = false;
      var tipRect = hoverTooltip.getBoundingClientRect();
      var pad = 14;
      var x = screenPos.x + 16;
      var y = screenPos.y + 16;
      if (x + tipRect.width + pad > global.innerWidth) {
        x = Math.max(pad, screenPos.x - tipRect.width - 14);
      }
      if (y + tipRect.height + pad > global.innerHeight - 100) {
        y = Math.max(pad, screenPos.y - tipRect.height - 14);
      }
      hoverTooltip.style.transform = 'translate3d(' + Math.round(x) + 'px, ' + Math.round(y) + 'px, 0)';
    }

    // -------------------------------------------------------------------------
    // Initialize Engine
    // -------------------------------------------------------------------------
    buildBottomBar();

    var engine = App.Engine.create(canvas, DATA, {
      onSelectBody: function (item) {
        if (!item) return;
        var st = engine.getSimState();
        syncActiveHighlights(item.id, st && st.eclipticAligned);
        renderDetailForEntity(item);
      },
      onTimeUpdate: function (simState) {
        syncTimeAndStateUI(simState);
      },
      onHoverBody: function (item, screenPos) {
        updateHoverTooltip(item, screenPos);
      }
    });

    var topHudEl = document.querySelector('.top-hud');
    var planetDockEl = document.getElementById('planet-dock');

    function syncHudOffsets() {
      var rootStyle = document.documentElement.style;
      if (global.innerWidth <= 768) {
        rootStyle.removeProperty('--hud-top-offset');
        rootStyle.removeProperty('--hud-bottom-offset');
        return;
      }
      if (topHudEl) {
        var topRect = topHudEl.getBoundingClientRect();
        rootStyle.setProperty('--hud-top-offset', Math.ceil(topRect.bottom + 8) + 'px');
      }
      if (planetDockEl) {
        var dockRect = planetDockEl.getBoundingClientRect();
        var bottomGap = Math.max(100, Math.ceil(global.innerHeight - dockRect.top + 8));
        rootStyle.setProperty('--hud-bottom-offset', bottomGap + 'px');
      }
    }

    syncHudOffsets();
    global.addEventListener('resize', syncHudOffsets);
    if (typeof ResizeObserver === 'function') {
      var hudResizeObserver = new ResizeObserver(syncHudOffsets);
      if (topHudEl) hudResizeObserver.observe(topHudEl);
      if (planetDockEl) hudResizeObserver.observe(planetDockEl);
    }

    // Initial sync (including explicit showISS: false default)
    engine.setOptions({ showISS: false });
    var initState = engine.getSimState();
    syncTimeAndStateUI(initState);
    renderProbesList(initState.daysSinceEpoch);

    // -------------------------------------------------------------------------
    // Controls Wiring
    // -------------------------------------------------------------------------
    function closeMobileMenuPopover() {
      if (!mobileMenuPopover) return;
      if (typeof mobileMenuPopover.hidePopover === 'function' && mobileMenuPopover.matches(':popover-open')) {
        mobileMenuPopover.hidePopover();
      } else {
        mobileMenuPopover.classList.remove(':popover-open');
      }
      if (btnMobileMenu) btnMobileMenu.setAttribute('aria-expanded', 'false');
    }

    function handleResetNow() {
      engine.resetToNow();
      lastLiveProbeDays = 0;
      renderProbesList(0);
      updateDetailProbeLiveValues(0);
      announce('已回到基準日期 2026-12-05');
    }

    if (btnPlayPause) {
      btnPlayPause.addEventListener('click', function () {
        var nowPlaying = engine.togglePlay();
        announce(nowPlaying ? '模擬已繼續播放' : '模擬已暫停');
      });
    }

    if (btnResetNow) {
      btnResetNow.addEventListener('click', handleResetNow);
    }

    if (btnMobileResetNow) {
      btnMobileResetNow.addEventListener('click', function () {
        handleResetNow();
        closeMobileMenuPopover();
      });
    }

    speedButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var val = parseFloat(btn.getAttribute('data-speed'));
        if (!isNaN(val)) {
          engine.setSpeed(val);
          announce('模擬倍速已設為 ' + btn.textContent.trim());
        }
      });
    });

    presetButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var preset = btn.getAttribute('data-preset');
        engine.setViewPreset(preset);
        var st = engine.getSimState();
        syncActiveHighlights(st.focusedId, st.eclipticAligned);
        if (preset === 'kuiper' && entityMap.kuiper) {
          renderDetailForEntity(entityMap.kuiper);
        }
        if (mobileMenuPopover && mobileMenuPopover.contains(btn)) {
          closeMobileMenuPopover();
        }
        announce('視角已切換至 ' + btn.textContent.trim());
      });
    });

    function setScaleMode(mode) {
      layerOpts.scaleMode = mode;
      engine.setOptions({ scaleMode: mode });
      announce(mode === 'true_au' ? '已切換為真實天文單位距離比例' : '已切換為視覺優化比例');
    }

    if (btnScaleMode) {
      btnScaleMode.addEventListener('click', function () {
        setScaleMode(layerOpts.scaleMode === 'true_au' ? 'compressed' : 'true_au');
      });
    }

    scaleSegButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        setScaleMode(btn.getAttribute('data-scale'));
      });
    });

    layerToggleButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var optKey = btn.getAttribute('data-option');
        var nextVal = !(btn.getAttribute('aria-pressed') === 'true');
        layerOpts[optKey] = nextVal;
        layerToggleButtons.forEach(function (other) {
          if (other.getAttribute('data-option') === optKey) {
            other.setAttribute('aria-pressed', nextVal ? 'true' : 'false');
          }
        });
        var patch = {};
        patch[optKey] = nextVal;
        engine.setOptions(patch);
      });
    });

    function toggleProbesDrawer() {
      var willOpen = !probesDrawer.classList.contains('is-open');
      if (willOpen) {
        var st = engine.getSimState();
        lastLiveProbeDays = st.daysSinceEpoch || 0;
        lastLiveProbeRefreshMs = Date.now();
        renderProbesList(lastLiveProbeDays);
        if (global.innerWidth < 1100 && detailDrawer.classList.contains('is-open')) {
          closeDetailDrawer();
        }
      }
      setDrawerOpen(probesDrawer, btnProbesDrawer, willOpen);
    }

    // Probes Drawer
    if (btnProbesDrawer) {
      btnProbesDrawer.addEventListener('click', toggleProbesDrawer);
    }

    if (btnMobileProbes) {
      btnMobileProbes.addEventListener('click', function () {
        closeMobileMenuPopover();
        var st = engine.getSimState();
        lastLiveProbeDays = st.daysSinceEpoch || 0;
        lastLiveProbeRefreshMs = Date.now();
        renderProbesList(lastLiveProbeDays);
        if (detailDrawer.classList.contains('is-open')) {
          closeDetailDrawer();
        }
        setDrawerOpen(probesDrawer, btnProbesDrawer, true);
      });
    }

    if (btnCloseProbes) {
      btnCloseProbes.addEventListener('click', function () {
        setDrawerOpen(probesDrawer, btnProbesDrawer, false);
        if (btnProbesDrawer && global.innerWidth > 768) btnProbesDrawer.focus();
      });
    }

    if (btnCloseMobileMenu) {
      btnCloseMobileMenu.addEventListener('click', closeMobileMenuPopover);
    }

    filterChipButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        currentProbeFilter = btn.getAttribute('data-probe-filter') || 'all';
        filterChipButtons.forEach(function (b) {
          b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        });
        var st = engine.getSimState();
        renderProbesList(st.daysSinceEpoch || 0);
      });
    });

    if (btnCloseDetail) {
      btnCloseDetail.addEventListener('click', function () {
        closeDetailDrawer();
      });
    }

    // -------------------------------------------------------------------------
    // Modern Web Guidance Fallbacks (Popover, Anchor Positioning, Focusgroup)
    // -------------------------------------------------------------------------
    var hasPopover = Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover');

    function wirePopoverWithFallbacks(triggerEl, popoverEl, anchored) {
      if (!triggerEl || !popoverEl) return;

      function positionPopoverFallback() {
        if (!anchored || CSS.supports('position-area', 'block-end')) return;
        var t = triggerEl.getBoundingClientRect();
        var m = popoverEl.getBoundingClientRect();
        var below = t.bottom + 8 + m.height <= global.innerHeight;
        popoverEl.style.top = (below ? t.bottom + 8 : Math.max(8, t.top - m.height - 8)) + 'px';
        popoverEl.style.left = Math.max(8, Math.min(t.right - m.width, global.innerWidth - m.width - 8)) + 'px';
      }

      if (hasPopover) {
        popoverEl.addEventListener('toggle', function (event) {
          var isOpen = event.newState === 'open';
          triggerEl.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
          if (isOpen) {
            positionPopoverFallback();
          }
        });
      } else {
        triggerEl.addEventListener('click', function (e) {
          e.stopPropagation();
          var isOpen = popoverEl.classList.toggle(':popover-open');
          triggerEl.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
          if (isOpen) positionPopoverFallback();
        });
        document.addEventListener('click', function (e) {
          if (popoverEl.classList.contains(':popover-open') &&
              !popoverEl.contains(e.target) &&
              e.target !== triggerEl) {
            popoverEl.classList.remove(':popover-open');
            triggerEl.setAttribute('aria-expanded', 'false');
          }
        });
      }
    }

    wirePopoverWithFallbacks(btnLayers, layersPopover, true);
    wirePopoverWithFallbacks(btnMobileMenu, mobileMenuPopover, false);

    // Toolbar roving-tabindex fallback ONLY when native focusgroup is unsupported
    if (toolbar && !('focusGroup' in HTMLElement.prototype)) {
      var toolbarItems = Array.prototype.slice.call(toolbar.querySelectorAll('button'));
      if (toolbarItems.length > 0) {
        toolbarItems.forEach(function (b, idx) {
          b.tabIndex = idx === 0 ? 0 : -1;
        });

        toolbar.addEventListener('focusin', function (event) {
          var target = event.target;
          if (toolbarItems.indexOf(target) !== -1) {
            toolbarItems.forEach(function (b) {
              b.tabIndex = b === target ? 0 : -1;
            });
          }
        });

        toolbar.addEventListener('keydown', function (event) {
          var activeIdx = toolbarItems.indexOf(document.activeElement);
          if (activeIdx === -1) return;

          var rtl = global.getComputedStyle(toolbar).direction === 'rtl';
          var step = 0;
          if (event.key === 'ArrowRight') step = rtl ? -1 : 1;
          else if (event.key === 'ArrowLeft') step = rtl ? 1 : -1;
          else if (event.key === 'Home') {
            event.preventDefault();
            toolbarItems[0].focus();
            return;
          } else if (event.key === 'End') {
            event.preventDefault();
            toolbarItems[toolbarItems.length - 1].focus();
            return;
          } else {
            return;
          }

          event.preventDefault();
          var nextIdx = (activeIdx + step + toolbarItems.length) % toolbarItems.length;
          toolbarItems[nextIdx].focus();
        });
      }
    }

    // -------------------------------------------------------------------------
    // Global Keyboard Shortcuts (Space: Play/Pause, Esc: Close drawer / Overview)
    // -------------------------------------------------------------------------
    document.addEventListener('keydown', function (event) {
      var tag = event.target && event.target.tagName ? event.target.tagName.toUpperCase() : '';
      var isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (event.target && event.target.isContentEditable);
      if (isEditable) return;

      if (event.code === 'Space') {
        // Keep native Space activation when focused on a button
        if (tag === 'BUTTON' || tag === 'A') return;
        event.preventDefault();
        var nowPlaying = engine.togglePlay();
        announce(nowPlaying ? '模擬已繼續播放' : '模擬已暫停');
      } else if (event.key === 'Escape') {
        if (mobileMenuPopover && mobileMenuPopover.classList.contains(':popover-open')) {
          closeMobileMenuPopover();
          return;
        }
        if (layersPopover && layersPopover.classList.contains(':popover-open')) {
          layersPopover.classList.remove(':popover-open');
          if (btnLayers) btnLayers.setAttribute('aria-expanded', 'false');
          return;
        }
        var closedAny = false;
        if (detailDrawer && detailDrawer.classList.contains('is-open')) {
          closeDetailDrawer();
          closedAny = true;
        }
        if (probesDrawer && probesDrawer.classList.contains('is-open')) {
          setDrawerOpen(probesDrawer, btnProbesDrawer, false);
          closedAny = true;
        }
        if (!closedAny) {
          engine.setViewPreset('overview');
          var escState = engine.getSimState();
          syncActiveHighlights('overview', escState && escState.eclipticAligned);
          announce('已回到太陽系全覽視角');
        }
      }
    });

    function escapeHtml(str) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
