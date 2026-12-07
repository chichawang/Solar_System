(function (global) {
  'use strict';

  var SolarApp = global.SolarApp = global.SolarApp || {};

  var DEG2RAD = Math.PI / 180;
  var TWO_PI = Math.PI * 2;
  var TRUE_AU_SCALE = 18.0;
  var DEFAULT_EPOCH_MS = Date.UTC(2026, 11, 5, 0, 0, 0); // 2026-12-05T00:00:00Z
  var MIN_DIST = 0.55;
  var MAX_DIST = 6500;
  var LOG_MIN_DIST = Math.log(MIN_DIST);
  var LOG_MAX_DIST = Math.log(MAX_DIST);

  // ---------------------------------------------------------------------------
  // Deterministic PRNG & Noise Helpers (for procedural textures & Kuiper Belt)
  // ---------------------------------------------------------------------------
  function hashString(str) {
    var h = 2166136261 >>> 0;
    var s = String(str || 'solar');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function hexToRgb(hex) {
    if (!hex || typeof hex !== 'string') return [180, 190, 210];
    var h = hex.replace('#', '').trim();
    if (h.length === 3) {
      h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    var n = parseInt(h, 16);
    if (isNaN(n)) return [180, 190, 210];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // 3D value noise on unit sphere -> seamlessly wraps across longitude 0..2pi!
  function hash3(ix, iy, iz, seed) {
    var n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647) + Math.imul(seed, 1274126177);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  function noise3D(x, y, z, seed) {
    var ix = Math.floor(x);
    var iy = Math.floor(y);
    var iz = Math.floor(z);
    var fx = x - ix;
    var fy = y - iy;
    var fz = z - iz;
    var ux = fx * fx * (3 - 2 * fx);
    var uy = fy * fy * (3 - 2 * fy);
    var uz = fz * fz * (3 - 2 * fz);

    var n000 = hash3(ix, iy, iz, seed);
    var n100 = hash3(ix + 1, iy, iz, seed);
    var n010 = hash3(ix, iy + 1, iz, seed);
    var n110 = hash3(ix + 1, iy + 1, iz, seed);
    var n001 = hash3(ix, iy, iz + 1, seed);
    var n101 = hash3(ix + 1, iy, iz + 1, seed);
    var n011 = hash3(ix, iy + 1, iz + 1, seed);
    var n111 = hash3(ix + 1, iy + 1, iz + 1, seed);

    var nx00 = lerp(n000, n100, ux);
    var nx10 = lerp(n010, n110, ux);
    var nx01 = lerp(n001, n101, ux);
    var nx11 = lerp(n011, n111, ux);

    var nxy0 = lerp(nx00, nx10, uy);
    var nxy1 = lerp(nx01, nx11, uy);
    return lerp(nxy0, nxy1, uz);
  }

  function fbm3D(x, y, z, seed, octaves) {
    var val = 0;
    var amp = 0.5;
    var freq = 1;
    var norm = 0;
    for (var o = 0; o < octaves; o++) {
      val += amp * noise3D(x * freq, y * freq, z * freq, seed + o * 101);
      norm += amp;
      amp *= 0.5;
      freq *= 2.05;
    }
    return val / norm;
  }

  // ---------------------------------------------------------------------------
  // Procedural Equirectangular Texture Generator (256 x 128 RGBA)
  // ---------------------------------------------------------------------------
  var TEX_W = 256;
  var TEX_H = 128;

  function buildBodyTexture(body, isMoon) {
    var buf = new Uint8ClampedArray(TEX_W * TEX_H * 4);
    var id = body && body.id ? String(body.id) : 'rock';
    var seed = hashString(id);
    var baseRgb = hexToRgb((body && body.palette && body.palette.primary) || (body && body.color) || '#9aa8bd');
    var secRgb = hexToRgb((body && body.palette && body.palette.secondary) || (body && body.color) || '#627084');
    var bandColors = (body && body.palette && Array.isArray(body.palette.bandColors) && body.palette.bandColors.length)
      ? body.palette.bandColors.map(hexToRgb)
      : null;

    var craters = [];
    var needCraters = (id === 'mercury' || id === 'mars' || id === 'pluto' || id === 'haumea' ||
      id === 'makemake' || id === 'eris' || isMoon);
    if (needCraters) {
      var rng = mulberry32(seed + 77);
      var craterCount = (id === 'mercury' || id === 'moon' || id === 'callisto') ? 44 : 24;
      for (var c = 0; c < craterCount; c++) {
        var u = rng() * TWO_PI - Math.PI;
        var sinLat = rng() * 1.8 - 0.9;
        var cosLat = Math.sqrt(Math.max(0, 1 - sinLat * sinLat));
        craters.push({
          x: cosLat * Math.cos(u),
          y: sinLat,
          z: cosLat * Math.sin(u),
          r: 0.06 + rng() * 0.19,
          depth: 0.5 + rng() * 0.5
        });
      }
    }

    for (var py = 0; py < TEX_H; py++) {
      var v = (py + 0.5) / TEX_H;
      var lat = (0.5 - v) * Math.PI;
      var cosLat = Math.cos(lat);
      var sinLat = Math.sin(lat);
      var absLat = Math.abs(sinLat);

      for (var px = 0; px < TEX_W; px++) {
        var u = (px + 0.5) / TEX_W;
        var lon = u * TWO_PI - Math.PI;
        var sx = cosLat * Math.cos(lon);
        var sy = sinLat;
        var sz = cosLat * Math.sin(lon);

        var r = baseRgb[0];
        var g = baseRgb[1];
        var b = baseRgb[2];

        if (id === 'sun') {
          var gran = fbm3D(sx * 7.5, sy * 7.5, sz * 7.5, seed, 4);
          var flare = fbm3D(sx * 3.0, sy * 3.0, sz * 3.0, seed + 19, 3);
          var spot = smoothstep(0.73, 0.85, fbm3D(sx * 4.5, sy * 4.5, sz * 4.5, seed + 53, 3)) * (1 - absLat * 0.7);
          var heat = gran * 0.65 + flare * 0.35 - spot * 0.55;
          r = clamp(220 + heat * 65, 175, 255);
          g = clamp(95 + heat * 145, 55, 245);
          b = clamp(14 + Math.max(0, heat - 0.35) * 140, 8, 175);
        } else if (id === 'earth') {
          var cont = fbm3D(sx * 2.25 + 0.4, sy * 2.25 - 0.2, sz * 2.25 + 0.7, seed, 4);
          var detail = fbm3D(sx * 6.5, sy * 6.5, sz * 6.5, seed + 11, 3);
          var landMask = cont + (detail - 0.5) * 0.22;
          var iceMask = smoothstep(0.82, 0.92, absLat + (detail - 0.5) * 0.08);
          var cloud = smoothstep(0.55, 0.76, fbm3D(sx * 3.8 + 1.3, sy * 5.2, sz * 3.8 - 0.9, seed + 99, 4));

          if (landMask > 0.515) {
            var dry = smoothstep(0.38, 0.72, fbm3D(sx * 4.1, sy * 4.1, sz * 4.1, seed + 33, 3)) * (1 - absLat * 0.6);
            r = lerp(42, 168, dry);
            g = lerp(122, 144, dry);
            b = lerp(58, 86, dry);
            if (landMask > 0.68) {
              var mtn = smoothstep(0.68, 0.78, landMask);
              r = lerp(r, 155, mtn);
              g = lerp(g, 148, mtn);
              b = lerp(b, 138, mtn);
            }
          } else {
            var shallow = smoothstep(0.42, 0.515, landMask);
            r = lerp(12, 26, shallow);
            g = lerp(52, 108, shallow);
            b = lerp(128, 178, shallow);
          }

          r = lerp(r, 236, iceMask);
          g = lerp(g, 244, iceMask);
          b = lerp(b, 252, iceMask);

          r = lerp(r, 248, cloud * 0.68);
          g = lerp(g, 251, cloud * 0.68);
          b = lerp(b, 255, cloud * 0.68);
        } else if (id === 'mars') {
          var mNoise = fbm3D(sx * 3.0, sy * 3.0, sz * 3.0, seed, 4);
          var mDark = smoothstep(0.48, 0.68, fbm3D(sx * 2.1 + 1.1, sy * 2.1, sz * 2.1, seed + 29, 3));
          r = lerp(198, 118, mDark) + (mNoise - 0.5) * 38;
          g = lerp(96, 56, mDark) + (mNoise - 0.5) * 24;
          b = lerp(56, 40, mDark) + (mNoise - 0.5) * 16;
          var mIce = smoothstep(0.89, 0.95, absLat + (mNoise - 0.5) * 0.04);
          r = lerp(r, 240, mIce);
          g = lerp(g, 238, mIce);
          b = lerp(b, 236, mIce);
        } else if (id === 'venus') {
          var vSwirl = fbm3D(sx * 2.5, sy * 6.5 + Math.cos(lon) * 0.4, sz * 2.5, seed, 4);
          var vBand = 0.5 + 0.5 * Math.sin(sy * 11.0 + vSwirl * 3.5);
          r = lerp(212, 244, vBand);
          g = lerp(164, 206, vBand);
          b = lerp(92, 134, vBand);
        } else if (id === 'jupiter') {
          var turb = fbm3D(sx * 4.5, sy * 10.0, sz * 4.5, seed, 4);
          var bandT = clamp(v + (turb - 0.5) * 0.055, 0, 0.999);
          var palJ = bandColors || [
            [218, 198, 168], [184, 128, 86], [235, 222, 200],
            [176, 110, 72], [224, 194, 152], [154, 118, 92], [216, 196, 168]
          ];
          var idxF = bandT * (palJ.length - 1);
          var i0 = Math.floor(idxF);
          var i1 = Math.min(palJ.length - 1, i0 + 1);
          var ft = idxF - i0;
          r = lerp(palJ[i0][0], palJ[i1][0], ft) + (turb - 0.5) * 18;
          g = lerp(palJ[i0][1], palJ[i1][1], ft) + (turb - 0.5) * 15;
          b = lerp(palJ[i0][2], palJ[i1][2], ft) + (turb - 0.5) * 12;

          var dLon = Math.atan2(Math.sin(lon - 0.6), Math.cos(lon - 0.6));
          var dLat = lat + 0.38;
          var spotDist = (dLon * dLon) / 0.085 + (dLat * dLat) / 0.022;
          if (spotDist < 1.2) {
            var grs = smoothstep(1.2, 0.15, spotDist);
            var ringSwirl = 0.85 + 0.15 * Math.sin(spotDist * 9.0);
            r = lerp(r, 208 * ringSwirl, grs);
            g = lerp(g, 84 * ringSwirl, grs);
            b = lerp(b, 56 * ringSwirl, grs);
          }
        } else if (id === 'saturn') {
          var sTurb = fbm3D(sx * 3.0, sy * 9.0, sz * 3.0, seed, 3);
          var sT = clamp(v + (sTurb - 0.5) * 0.03, 0, 0.999);
          var palS = bandColors || [
            [218, 198, 152], [234, 218, 174], [202, 178, 132], [228, 210, 166], [190, 168, 128]
          ];
          var sIdxF = sT * (palS.length - 1);
          var s0 = Math.floor(sIdxF);
          var s1 = Math.min(palS.length - 1, s0 + 1);
          var sFt = sIdxF - s0;
          r = lerp(palS[s0][0], palS[s1][0], sFt);
          g = lerp(palS[s0][1], palS[s1][1], sFt);
          b = lerp(palS[s0][2], palS[s1][2], sFt);
          var sPol = smoothstep(0.84, 0.98, absLat);
          r = lerp(r, 145, sPol * 0.55);
          g = lerp(g, 150, sPol * 0.55);
          b = lerp(b, 138, sPol * 0.55);
        } else if (id === 'uranus') {
          var uBand = 0.5 + 0.5 * Math.sin(sy * 8.0);
          var uPolar = smoothstep(0.7, 0.98, absLat);
          r = lerp(128, 168, uBand * 0.4 + uPolar * 0.6);
          g = lerp(212, 232, uBand * 0.4 + uPolar * 0.6);
          b = lerp(224, 238, uBand * 0.4 + uPolar * 0.6);
        } else if (id === 'neptune') {
          var nTurb = fbm3D(sx * 4.0, sy * 8.0, sz * 4.0, seed, 4);
          var nBand = 0.5 + 0.5 * Math.sin(sy * 12.0 + nTurb * 2.5);
          r = lerp(38, 72, nBand) + (nTurb - 0.5) * 16;
          g = lerp(82, 134, nBand) + (nTurb - 0.5) * 18;
          b = lerp(196, 242, nBand) + (nTurb - 0.5) * 20;
          var ndLon = Math.atan2(Math.sin(lon + 0.8), Math.cos(lon + 0.8));
          var ndLat = lat + 0.34;
          var nSpot = (ndLon * ndLon) / 0.07 + (ndLat * ndLat) / 0.025;
          if (nSpot < 1.0) {
            var ndFade = smoothstep(1.0, 0.2, nSpot);
            r = lerp(r, 24, ndFade * 0.7);
            g = lerp(g, 48, ndFade * 0.7);
            b = lerp(b, 138, ndFade * 0.7);
          }
        } else if (id === 'pluto') {
          var pNoise = fbm3D(sx * 3.5, sy * 3.5, sz * 3.5, seed, 4);
          r = lerp(148, 198, pNoise);
          g = lerp(118, 164, pNoise);
          b = lerp(96, 136, pNoise);
          var hLon = Math.atan2(Math.sin(lon - 0.3), Math.cos(lon - 0.3)) * 2.2;
          var hLat = (lat - 0.05) * 2.6;
          var heartEq = Math.pow(hLon * hLon + hLat * hLat - 0.35, 3) - hLon * hLon * Math.pow(hLat, 3) * 1.4;
          if (heartEq < 0.02 && Math.abs(hLon) < 0.9 && Math.abs(hLat) < 0.9) {
            var hMask = smoothstep(0.02, -0.05, heartEq);
            r = lerp(r, 238, hMask * 0.88);
            g = lerp(g, 228, hMask * 0.88);
            b = lerp(b, 214, hMask * 0.88);
          }
        } else if (id === 'io') {
          var ioN = fbm3D(sx * 4.5, sy * 4.5, sz * 4.5, seed, 4);
          r = lerp(218, 246, ioN);
          g = lerp(132, 224, ioN);
          b = lerp(38, 92, ioN);
        } else if (id === 'europa' || id === 'enceladus') {
          var eN = fbm3D(sx * 5.0, sy * 5.0, sz * 5.0, seed, 3);
          var cracks = Math.abs(Math.sin((sx * 6 + sy * 4 + eN * 2) * 5.5));
          var crackMask = smoothstep(0.18, 0.02, cracks);
          r = lerp(225, 162, crackMask * 0.6);
          g = lerp(230, 146, crackMask * 0.6);
          b = lerp(236, 132, crackMask * 0.6);
        } else if (id === 'titan') {
          var tSwirl = fbm3D(sx * 2.5, sy * 5.0, sz * 2.5, seed, 3);
          r = lerp(196, 228, tSwirl);
          g = lerp(136, 174, tSwirl);
          b = lerp(62, 92, tSwirl);
        } else {
          var rockN = fbm3D(sx * 4.2, sy * 4.2, sz * 4.2, seed, 4);
          r = lerp(secRgb[0], baseRgb[0], rockN);
          g = lerp(secRgb[1], baseRgb[1], rockN);
          b = lerp(secRgb[2], baseRgb[2], rockN);
        }

        if (craters.length) {
          var shadeDelta = 0;
          for (var ci = 0; ci < craters.length; ci++) {
            var cr = craters[ci];
            var dx = sx - cr.x;
            var dy = sy - cr.y;
            var dz = sz - cr.z;
            var d2 = dx * dx + dy * dy + dz * dz;
            var rr = cr.r * cr.r;
            if (d2 < rr * 1.45) {
              var d = Math.sqrt(d2) / cr.r;
              if (d < 0.82) {
                shadeDelta -= (1 - d / 0.82) * 0.24 * cr.depth;
              } else if (d < 1.12) {
                shadeDelta += (1 - Math.abs(d - 0.96) / 0.16) * 0.16 * cr.depth;
              }
            }
          }
          r += shadeDelta * 180;
          g += shadeDelta * 180;
          b += shadeDelta * 180;
        }

        var idx = (py * TEX_W + px) * 4;
        buf[idx] = clamp(Math.round(r), 0, 255);
        buf[idx + 1] = clamp(Math.round(g), 0, 255);
        buf[idx + 2] = clamp(Math.round(b), 0, 255);
        buf[idx + 3] = 255;
      }
    }

    return buf;
  }

  // Pre-render Sun corona glow sprite once (avoids per-frame radial gradient allocation)
  function buildCoronaSprite() {
    var c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    var gctx = c.getContext('2d');
    var grad = gctx.createRadialGradient(80, 80, 12, 80, 80, 80);
    grad.addColorStop(0, 'rgba(255, 225, 130, 0.56)');
    grad.addColorStop(0.35, 'rgba(255, 158, 42, 0.28)');
    grad.addColorStop(0.7, 'rgba(255, 102, 20, 0.08)');
    grad.addColorStop(1, 'rgba(255, 90, 10, 0)');
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 160, 160);
    return c;
  }

  // ---------------------------------------------------------------------------
  // 3D Vector Helpers
  // ---------------------------------------------------------------------------
  function vecNorm(x, y, z) {
    var len = Math.hypot(x, y, z);
    if (len < 1e-9) return { x: 0, y: 1, z: 0 };
    return { x: x / len, y: y / len, z: z / len };
  }

  function vecCross(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x
    };
  }

  function buildSpinBasis(axialTiltDeg, seed) {
    var tiltRad = (axialTiltDeg || 0) * DEG2RAD;
    var az = ((seed % 360) * DEG2RAD);
    var sinT = Math.sin(tiltRad);
    var cosT = Math.cos(tiltRad);
    var pole = vecNorm(sinT * Math.cos(az), cosT, sinT * Math.sin(az));
    var ref = Math.abs(pole.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    var e1 = vecNorm(
      ref.y * pole.z - ref.z * pole.y,
      ref.z * pole.x - ref.x * pole.z,
      ref.x * pole.y - ref.y * pole.x
    );
    var e2 = vecCross(pole, e1);
    return { pole: pole, e1: e1, e2: e2 };
  }

  // ---------------------------------------------------------------------------
  // Main Engine Factory
  // ---------------------------------------------------------------------------
  function create(canvas, data, callbacks) {
    if (!canvas) {
      throw new Error('SolarApp.Engine.create requires a <canvas> element.');
    }
    var ctx = canvas.getContext('2d');
    data = data || {};
    callbacks = callbacks || {};

    var sunData = data.sun || {
      id: 'sun', name: '太陽', enName: 'Sun', displayRadius: 4.2,
      rotationPeriodHours: 609.12, axialTiltDeg: 7.25, color: '#ffae34'
    };
    var planets = Array.isArray(data.planets) ? data.planets : [];
    var dwarfPlanets = Array.isArray(data.dwarfPlanets) ? data.dwarfPlanets : [];
    var allPrimaryBodies = planets.concat(dwarfPlanets);
    var spacecraftList = Array.isArray(data.spacecraft) ? data.spacecraft : [];
    var kuiperMeta = data.kuiperBelt || {
      id: 'kuiper', name: '庫伯帶', enName: 'Kuiper Belt',
      innerAU: 30, outerAU: 50, particleCount: 1800, inclinationSpreadDeg: 18
    };

    var epochMs = DEFAULT_EPOCH_MS;
    if (data.epoch) {
      var parsedEpoch = Date.parse(data.epoch + 'T00:00:00Z');
      if (!isNaN(parsedEpoch)) epochMs = parsedEpoch;
    }

    var isCoarsePointer = !!(global.matchMedia && global.matchMedia('(pointer: coarse)').matches);

    // Simulation state & visual options
    var sim = {
      playing: true,
      speedDaysPerSec: 1,
      daysSinceEpoch: 0,
      focusedId: 'overview',
      scaleMode: 'compressed', // 'compressed' | 'true_au'
      eclipticAligned: false
    };

    var opts = {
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

    // Camera state (spherical around target, zoom damped in log space)
    var cam = {
      target: { x: 0, y: 0, z: 0 },
      goalTarget: { x: 0, y: 0, z: 0 },
      yaw: 0.68,
      pitch: 0.50,
      distance: 122,
      goalYaw: 0.68,
      goalPitch: 0.50,
      goalDistance: 122,
      goalLogDist: Math.log(122),
      fovRad: 46 * DEG2RAD
    };
    var preEclipticPitch = 0.34;

    // Viewport dimensions & adaptive quality
    var width = 1280;
    var height = 720;
    var dpr = 1;
    var bgGradient = null;
    var coronaSprite = buildCoronaSprite();

    // Adaptive quality state (tier 2 = High, 1 = Medium, 0 = Low)
    var qualityTier = isCoarsePointer ? 1 : 2;
    var avgFrameMs = 10;
    var highFrameStreak = 0;
    var lowFrameStreak = 0;
    var frameCount = 0;

    // Per-body offscreen sphere raster cache
    var sphereCacheMap = {};

    function getSphereCache(id) {
      var entry = sphereCacheMap[id];
      if (!entry) {
        var c = document.createElement('canvas');
        c.width = 96;
        c.height = 96;
        entry = {
          canvas: c,
          sctx: c.getContext('2d'),
          imgCache: {},
          lastFrame: -10,
          lastRPx: 0,
          lastSpin: 999,
          lastSunX: 0, lastSunY: 0, lastSunZ: 0,
          lastFwdX: 0, lastFwdY: 0, lastFwdZ: 0
        };
        sphereCacheMap[id] = entry;
      }
      return entry;
    }

    // Precompute procedural textures, spin bases, and lookup tables
    var textureMap = {};
    var spinBasisMap = {};
    var spinAngleMap = {};
    var bodyById = {};
    var bodyOrderIndex = {};
    var moonIndex = [];
    var probeById = {};

    var sunId = sunData.id || 'sun';
    bodyById[sunId] = { kind: 'sun', id: sunId, data: sunData };
    bodyOrderIndex[sunId] = 0;
    textureMap[sunId] = buildBodyTexture(sunData, false);
    spinBasisMap[sunId] = buildSpinBasis(sunData.axialTiltDeg || 7.25, 17);
    spinAngleMap[sunId] = 0;

    var orderCounter = 1;
    for (var bi = 0; bi < allPrimaryBodies.length; bi++) {
      var b = allPrimaryBodies[bi];
      if (!b || !b.id) continue;
      var kind = planets.indexOf(b) !== -1 ? 'planet' : 'dwarf';
      bodyById[b.id] = { kind: kind, id: b.id, data: b };
      bodyOrderIndex[b.id] = orderCounter++;
      textureMap[b.id] = buildBodyTexture(b, false);
      spinBasisMap[b.id] = buildSpinBasis(b.axialTiltDeg || 0, hashString(b.id));
      spinAngleMap[b.id] = (hashString(b.id) % 360) * DEG2RAD;

      if (Array.isArray(b.moons)) {
        for (var mi = 0; mi < b.moons.length; mi++) {
          var m = b.moons[mi];
          if (!m || !m.id) continue;
          var mItem = { kind: 'moon', id: m.id, data: m, parentData: b };
          bodyById[m.id] = mItem;
          bodyOrderIndex[m.id] = orderCounter++;
          moonIndex.push(mItem);
          textureMap[m.id] = buildBodyTexture(m, true);
          spinBasisMap[m.id] = buildSpinBasis(m.inclinationDeg || 0, hashString(m.id));
          spinAngleMap[m.id] = 0;
        }
      }
    }

    // Pre-sample spacecraft heliocentric trails from DATA.computeSpacecraftPositionAU
    var probeTrailMeta = {};
    var probeWorldTrailCache = { compressed: {}, true_au: {} };
    var parkerOrbitWorldCache = { compressed: null, true_au: null };

    function buildProbeTrailSamples(sp) {
      if (typeof data.computeSpacecraftPositionAU !== 'function') return null;
      var tl = Array.isArray(sp.trajectoryTimeline) ? sp.trajectoryTimeline : null;
      var lastKfDays = null;
      var kfList = [];
      if (tl && tl.length > 0) {
        for (var ki = 0; ki < tl.length; ki++) {
          var kMs = Date.parse(tl[ki].date + 'T00:00:00Z');
          if (!isNaN(kMs)) {
            kfList.push({
              days: (kMs - epochMs) / 86400000,
              rAU: tl[ki].rAU || 1
            });
          }
        }
        if (kfList.length > 0) {
          lastKfDays = kfList[kfList.length - 1].days;
        }
      }

      var isEscape = sp.mode === 'heliocentric_escape';
      if (!isEscape && lastKfDays === null) return null;

      var launchDays = null;
      if (sp.launchDate) {
        var lMs = Date.parse(sp.launchDate + 'T00:00:00Z');
        if (!isNaN(lMs)) launchDays = (lMs - epochMs) / 86400000;
      }
      if (launchDays === null && kfList.length > 0) {
        launchDays = kfList[0].days;
      }
      if (launchDays === null) return null;

      var endDays = isEscape
        ? Math.max(lastKfDays !== null ? lastKfDays : 0, 60 * 365.25)
        : lastKfDays;
      if (endDays <= launchDays) return null;

      // Build adaptive sorted timestamps: exact keyframes + fine sampling (<=14d in <=35 AU flyby zone,
      // <=90d in steady outer coast, <=2d for Parker's inner-system historic cruise)
      var sampleDays = [];
      var isParker = sp.id === 'parker_solar_probe';

      function pushSpan(t0, t1, maxStep) {
        if (t1 <= t0) {
          sampleDays.push(t0);
          return;
        }
        var n = Math.max(1, Math.ceil((t1 - t0) / maxStep));
        for (var i = 0; i < n; i++) {
          sampleDays.push(t0 + (i / n) * (t1 - t0));
        }
      }

      if (kfList.length > 0) {
        if (launchDays < kfList[0].days - 0.5) {
          pushSpan(launchDays, kfList[0].days, isParker ? 2 : 12);
        }
        for (var j = 0; j < kfList.length - 1; j++) {
          var a = kfList[j];
          var b = kfList[j + 1];
          var span = b.days - a.days;
          var stepSize = isParker
            ? 2
            : (Math.max(a.rAU, b.rAU) <= 35 ? Math.min(14, Math.max(5, span / 8)) : 90);
          pushSpan(a.days, b.days, stepSize);
        }
        if (isEscape && endDays > lastKfDays + 0.5) {
          pushSpan(lastKfDays, endDays, 90);
          sampleDays.push(endDays);
        } else {
          // Nudge non-escape arrival endpoint slightly before boundStartJD/l2StartJD
          sampleDays.push(endDays - 0.001);
        }
      } else {
        pushSpan(launchDays, endDays, isEscape ? 90 : 14);
        sampleDays.push(isEscape ? endDays : (endDays - 0.001));
      }

      // Deduplicate & evaluate via DATA.computeSpacecraftPositionAU
      sampleDays.sort(function (a, b) { return a - b; });
      var samples = [];
      var prevDay = -Infinity;
      for (var si = 0; si < sampleDays.length; si++) {
        var tDay = sampleDays[si];
        if (tDay - prevDay < 0.0005) continue;
        prevDay = tDay;
        var res = data.computeSpacecraftPositionAU(sp, tDay);
        if (!res || res.active === false || res.hostId !== null) continue;
        samples.push({
          days: tDay,
          posAU: { x: res.x, y: res.y, z: res.z },
          hostId: res.hostId,
          rAU: res.rAU
        });
      }

      return { endDays: endDays, lastKfDays: lastKfDays, isEscape: isEscape, samples: samples };
    }

    function getProbeWorldTrail(probe, mode) {
      if (probeWorldTrailCache[mode][probe.id]) return probeWorldTrailCache[mode][probe.id];
      var meta = probeTrailMeta[probe.id];
      if (!meta || !meta.samples.length) {
        probeWorldTrailCache[mode][probe.id] = [];
        return [];
      }
      var mapped = new Array(meta.samples.length);
      for (var i = 0; i < meta.samples.length; i++) {
        var s = meta.samples[i];
        var wp = mapAUToWorld(s.posAU, mode);
        mapped[i] = {
          days: s.days,
          x: wp.x,
          y: wp.y,
          z: wp.z,
          posAU: s.posAU,
          hostId: s.hostId,
          rAU: s.rAU
        };
      }
      probeWorldTrailCache[mode][probe.id] = mapped;
      return mapped;
    }

    for (var pi = 0; pi < spacecraftList.length; pi++) {
      var p = spacecraftList[pi];
      if (p && p.id) {
        probeById[p.id] = { kind: 'spacecraft', id: p.id, data: p };
        probeTrailMeta[p.id] = buildProbeTrailSamples(p);
      }
    }

    // Seeded 3D background starfield pre-bucketed into 4 fill styles
    var STAR_BUCKETS = [
      'rgba(180,210,255,0.48)',
      'rgba(240,245,255,0.42)',
      'rgba(240,245,255,0.78)',
      'rgba(255,228,195,0.58)'
    ];
    var stars = (function () {
      var rng = mulberry32(90210);
      var arr = [];
      for (var i = 0; i < 820; i++) {
        var inBand = i < 300;
        var lon = rng() * TWO_PI;
        var lat = inBand
          ? (rng() + rng() - 1) * 0.24
          : Math.asin(rng() * 2 - 1);
        var x = Math.cos(lat) * Math.cos(lon);
        var y = Math.sin(lat);
        var z = Math.cos(lat) * Math.sin(lon);
        if (inBand) {
          var tilt = 58 * DEG2RAD;
          var y2 = y * Math.cos(tilt) - z * Math.sin(tilt);
          var z2 = y * Math.sin(tilt) + z * Math.cos(tilt);
          y = y2;
          z = z2;
        }
        var temp = rng();
        var bucket = temp < 0.25 ? 0 : (temp < 0.55 ? 1 : (temp < 0.80 ? 2 : 3));
        arr.push({
          x: x, y: y, z: z,
          size: inBand ? (0.7 + rng() * 0.9) : (0.8 + rng() * 1.3),
          bucket: bucket
        });
      }
      return arr;
    })();

    // Seeded 3D Kuiper Belt particles pre-bucketed & pre-scaled for zero-pow hot loop
    var KUIPER_BUCKETS = [
      'rgba(135, 205, 245, 0.36)',
      'rgba(135, 205, 245, 0.66)',
      'rgba(185, 222, 255, 0.36)',
      'rgba(185, 222, 255, 0.68)',
      'rgba(205, 190, 240, 0.38)',
      'rgba(205, 190, 240, 0.66)'
    ];

    function mapRtoWorld(rAU, mode) {
      if (rAU <= 1e-7) return 0;
      if (mode === 'true_au') {
        return rAU * TRUE_AU_SCALE;
      }
      return 4.8 + 11.5 * Math.pow(rAU, 0.50);
    }

    var kuiperParticles = (function () {
      var count = kuiperMeta.particleCount || 1800;
      var innerAU = kuiperMeta.innerAU || 30;
      var outerAU = kuiperMeta.outerAU || 50;
      var scatteredAU = kuiperMeta.scatteredOuterAU || 56;
      var spreadRad = (kuiperMeta.inclinationSpreadDeg || 18) * DEG2RAD;
      var rng = mulberry32(424242);
      var arr = [];
      for (var i = 0; i < count; i++) {
        var u = rng();
        var rAU;
        if (u < 0.78) {
          rAU = innerAU + (outerAU - innerAU) * (0.25 + 0.75 * Math.pow(rng(), 0.75));
        } else if (u < 0.92) {
          rAU = innerAU + (outerAU - innerAU) * rng();
        } else {
          rAU = outerAU + (scatteredAU - outerAU) * rng();
        }
        var incl = ((rng() + rng() + rng()) / 3 - 0.5) * 2 * spreadRad;
        var baseLon = rng() * TWO_PI;
        var nodeLon = rng() * TWO_PI;
        var meanMotion = TWO_PI / (365.25 * Math.pow(rAU, 1.5));
        var shade = rng();
        var bright = rng() > 0.48 ? 1 : 0;
        var hueIdx = shade < 0.45 ? 0 : (shade < 0.80 ? 2 : 4);
        arr.push({
          wComp: mapRtoWorld(rAU, 'compressed'),
          wTrue: mapRtoWorld(rAU, 'true_au'),
          baseLon: baseLon,
          nodeLon: nodeLon,
          cosI: Math.cos(incl),
          sinI: Math.sin(incl),
          cosN: Math.cos(nodeLon),
          sinN: Math.sin(nodeLon),
          meanMotion: meanMotion,
          size: 1.0 + rng() * 1.2,
          bucket: hueIdx + bright
        });
      }
      return arr;
    })();

    // ---------------------------------------------------------------------------
    // AU <-> World Mapping & Fallback Orbital Math
    // ---------------------------------------------------------------------------
    function mapAUToWorld(posAU, mode) {
      if (!posAU) return { x: 0, y: 0, z: 0 };
      var r = Math.hypot(posAU.x, posAU.y, posAU.z);
      if (r < 1e-7) return { x: 0, y: 0, z: 0 };
      var wr = mapRtoWorld(r, mode);
      var s = wr / r;
      return { x: posAU.x * s, y: posAU.y * s, z: posAU.z * s };
    }

    function fallbackBodyPositionAU(body, days) {
      var a = body.semiMajorAxisAU || 1;
      var T = body.orbitalPeriodDays || (365.25 * Math.pow(a, 1.5));
      var inc = (body.inclinationDeg || 0) * DEG2RAD;
      var node = (body.longitudeOfAscendingNodeDeg || 0) * DEG2RAD;
      var lon0 = (body.meanLongitudeJ2000Deg || 0) * DEG2RAD;
      var theta = lon0 + (days / T) * TWO_PI;
      var u = theta - node;
      var xOrb = a * Math.cos(u);
      var zOrb = a * Math.sin(u);
      var x = xOrb * Math.cos(node) - zOrb * Math.cos(inc) * Math.sin(node);
      var z = xOrb * Math.sin(node) + zOrb * Math.cos(inc) * Math.cos(node);
      var y = zOrb * Math.sin(inc);
      return { x: x, y: y, z: z, rAU: a, lonDeg: (theta / DEG2RAD) % 360, latDeg: Math.asin(y / a) / DEG2RAD };
    }

    function getBodyPosAU(body, days) {
      if (typeof data.computeBodyPositionAU === 'function') {
        return data.computeBodyPositionAU(body, days);
      }
      return fallbackBodyPositionAU(body, days);
    }

    var orbitAUCache = {};
    var orbitWorldCache = { compressed: {}, true_au: {} };

    function getOrbitWorldSamples(body, mode) {
      if (!body || !body.id) return [];
      if (orbitWorldCache[mode][body.id]) return orbitWorldCache[mode][body.id];

      if (!orbitAUCache[body.id]) {
        if (typeof data.computeOrbitSamplesAU === 'function') {
          orbitAUCache[body.id] = data.computeOrbitSamplesAU(body, 144) || [];
        } else {
          var pts = [];
          var T = body.orbitalPeriodDays || 365.25;
          for (var i = 0; i < 120; i++) {
            pts.push(fallbackBodyPositionAU(body, (i / 120) * T));
          }
          orbitAUCache[body.id] = pts;
        }
      }

      var raw = orbitAUCache[body.id];
      var mapped = new Array(raw.length);
      for (var j = 0; j < raw.length; j++) {
        mapped[j] = mapAUToWorld(raw[j], mode);
      }
      orbitWorldCache[mode][body.id] = mapped;
      return mapped;
    }

    // ---------------------------------------------------------------------------
    // Camera Math & Projection
    // ---------------------------------------------------------------------------
    function getCameraBasis() {
      var cosP = Math.cos(cam.pitch);
      var sinP = Math.sin(cam.pitch);
      var cosY = Math.cos(cam.yaw);
      var sinY = Math.sin(cam.yaw);

      var offset = {
        x: cam.distance * cosP * cosY,
        y: cam.distance * sinP,
        z: cam.distance * cosP * sinY
      };
      var pos = {
        x: cam.target.x + offset.x,
        y: cam.target.y + offset.y,
        z: cam.target.z + offset.z
      };

      var forward = vecNorm(-offset.x, -offset.y, -offset.z);
      var worldUp = { x: 0, y: 1, z: 0 };
      var right = vecNorm(
        forward.y * worldUp.z - forward.z * worldUp.y,
        forward.z * worldUp.x - forward.x * worldUp.z,
        forward.x * worldUp.y - forward.y * worldUp.x
      );
      var up = vecCross(right, forward);
      var focal = (height * 0.5) / Math.tan(cam.fovRad * 0.5);

      return { pos: pos, forward: forward, right: right, up: up, focal: focal };
    }

    function projectPoint(wx, wy, wz, basis) {
      var dx = wx - basis.pos.x;
      var dy = wy - basis.pos.y;
      var dz = wz - basis.pos.z;
      var cz = dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z;
      if (cz <= 0.15) return null;
      var cx = dx * basis.right.x + dy * basis.right.y + dz * basis.right.z;
      var cy = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;
      var s = basis.focal / cz;
      return {
        x: width * 0.5 + cx * s,
        y: height * 0.5 - cy * s,
        z: cz,
        scale: s
      };
    }

    // ---------------------------------------------------------------------------
    // Simulation Date & State Sync
    // ---------------------------------------------------------------------------
    function formatSimDate(days) {
      var ms = epochMs + days * 86400000;
      if (!isFinite(ms)) return '2026-12-05';
      if (ms > 8.6e15 || ms < -8.6e15) return '----';
      var d = new Date(ms);
      var y = d.getUTCFullYear();
      var m = String(d.getUTCMonth() + 1).padStart(2, '0');
      var day = String(d.getUTCDate()).padStart(2, '0');
      return y + '-' + m + '-' + day;
    }

    function getSimState() {
      return {
        playing: sim.playing,
        speedDaysPerSec: sim.speedDaysPerSec,
        daysSinceEpoch: sim.daysSinceEpoch,
        dateISO: formatSimDate(sim.daysSinceEpoch),
        focusedId: sim.focusedId,
        scaleMode: sim.scaleMode,
        showISS: !!opts.showISS,
        eclipticAligned: !!sim.eclipticAligned
      };
    }

    function emitTimeUpdate() {
      if (typeof callbacks.onTimeUpdate === 'function') {
        callbacks.onTimeUpdate(getSimState());
      }
    }

    // ---------------------------------------------------------------------------
    // World Position Evaluation for All Entities (Bodies, Moons, Spacecraft)
    // ---------------------------------------------------------------------------
    function getDisplayRadius(body) {
      if (!body) return 0.5;
      if (body.id === 'sun') {
        return sim.scaleMode === 'true_au' ? 3.2 : (body.displayRadius || 4.2);
      }
      return body.displayRadius || 0.6;
    }

    function computeScenePositions() {
      var bodyPosAU = {};
      var bodyWorldPos = {};

      bodyPosAU.sun = { x: 0, y: 0, z: 0, rAU: 0 };
      bodyWorldPos.sun = { x: 0, y: 0, z: 0 };

      for (var i = 0; i < allPrimaryBodies.length; i++) {
        var b = allPrimaryBodies[i];
        if (!b || !b.id) continue;
        var posAU = getBodyPosAU(b, sim.daysSinceEpoch);
        bodyPosAU[b.id] = posAU;
        bodyWorldPos[b.id] = mapAUToWorld(posAU, sim.scaleMode);
      }

      var moonWorldPos = {};
      for (var mi = 0; mi < moonIndex.length; mi++) {
        var mItem = moonIndex[mi];
        var m = mItem.data;
        var parent = mItem.parentData;
        var pPos = bodyWorldPos[parent.id];
        if (!pPos) continue;

        var parentRadius = getDisplayRadius(parent);
        var minClear = parentRadius * (parent.hasRings ? 2.45 : 1.55) + (m.displayRadius || 0.14);
        var orbitR = Math.max(m.orbitRadiusDisplay || (parentRadius * 2.3), minClear);
        var period = m.orbitalPeriodDays || 10;
        var dir = m.retrograde ? -1 : 1;
        var phase0 = (hashString(m.id) % 360) * DEG2RAD;
        var angle = phase0 + dir * (sim.daysSinceEpoch / period) * TWO_PI;
        var inc = (m.inclinationDeg || 0) * DEG2RAD;

        var lx = orbitR * Math.cos(angle);
        var lz = orbitR * Math.sin(angle);
        var ly = lz * Math.sin(inc);
        lz = lz * Math.cos(inc);

        moonWorldPos[m.id] = {
          x: pPos.x + lx,
          y: pPos.y + ly,
          z: pPos.z + lz,
          orbitR: orbitR,
          inc: inc
        };
      }

      var probeWorldPos = {};
      var probePosAU = {};
      var probeBoundOrbits = {};
      for (var pi = 0; pi < spacecraftList.length; pi++) {
        var sp = spacecraftList[pi];
        if (!sp || !sp.id) continue;

        var spAU = null;
        if (typeof data.computeSpacecraftPositionAU === 'function') {
          spAU = data.computeSpacecraftPositionAU(sp, sim.daysSinceEpoch, bodyPosAU);
        }
        if (!spAU) {
          var lon = (sp.eclipticLonDeg || 0) * DEG2RAD;
          var lat = (sp.eclipticLatDeg || 0) * DEG2RAD;
          var dist = sp.distanceSunAU || 1;
          spAU = {
            active: true,
            x: dist * Math.cos(lat) * Math.cos(lon),
            y: dist * Math.sin(lat),
            z: dist * Math.cos(lat) * Math.sin(lon),
            rAU: dist,
            hostId: sp.hostId || null,
            boundRadiusDisplay: sp.boundRadiusDisplay || null
          };
        }
        probePosAU[sp.id] = spAU;

        if (spAU.active === false) {
          continue;
        }

        // L2 probes (JWST when stationed at Earth-Sun L2)
        if (spAU.hostId === 'earth' && sp.id === 'jwst' && bodyWorldPos.earth) {
          var ePos = bodyWorldPos.earth;
          var dirOut = vecNorm(ePos.x, ePos.y, ePos.z);
          var l2Off = Math.max(spAU.boundRadiusDisplay || sp.boundRadiusDisplay || 2.15, getDisplayRadius(bodyById.earth.data) * 2.5);
          probeWorldPos[sp.id] = {
            x: ePos.x + dirOut.x * l2Off,
            y: ePos.y + dirOut.y * l2Off,
            z: ePos.z + dirOut.z * l2Off
          };
        } else if (spAU.hostId && bodyWorldPos[spAU.hostId]) {
          // Host-bound orbit (ISS, Juno post-2016, Europa Clipper post-2030, JUICE post-2031)
          var hPos = bodyWorldPos[spAU.hostId];
          var hBody = bodyById[spAU.hostId].data;
          var hRad = getDisplayRadius(hBody);
          var boundR = Math.max(spAU.boundRadiusDisplay || sp.boundRadiusDisplay || (hRad * 1.45), hRad * 1.32);
          var spPeriod = sp.orbitalPeriodDays || (sp.id === 'iss' ? 0.064 : 14);
          var spAngle = (hashString(sp.id) % 360) * DEG2RAD + (sim.daysSinceEpoch / spPeriod) * TWO_PI;
          var spInc = (sp.inclinationDeg || 51.6) * DEG2RAD;
          var rx = boundR * Math.cos(spAngle);
          var rz = boundR * Math.sin(spAngle);
          var ry = rz * Math.sin(spInc);
          rz *= Math.cos(spInc);
          probeWorldPos[sp.id] = { x: hPos.x + rx, y: hPos.y + ry, z: hPos.z + rz };
          probeBoundOrbits[sp.id] = { hostId: spAU.hostId, hostPos: hPos, orbitR: boundR, inc: spInc };
        } else {
          probeWorldPos[sp.id] = mapAUToWorld(spAU, sim.scaleMode);
        }
      }

      return {
        bodyPosAU: bodyPosAU,
        bodyWorldPos: bodyWorldPos,
        moonWorldPos: moonWorldPos,
        probePosAU: probePosAU,
        probeWorldPos: probeWorldPos,
        probeBoundOrbits: probeBoundOrbits
      };
    }

    // ---------------------------------------------------------------------------
    // Rendering Subroutines
    // ---------------------------------------------------------------------------
    function drawStarfield(basis) {
      var bx = basis.forward.x, by = basis.forward.y, bz = basis.forward.z;
      var rx = basis.right.x, ry = basis.right.y, rz = basis.right.z;
      var ux = basis.up.x, uy = basis.up.y, uz = basis.up.z;
      var hw = width * 0.5;
      var hh = height * 0.5;
      var foc = basis.focal;

      for (var b = 0; b < STAR_BUCKETS.length; b++) {
        ctx.fillStyle = STAR_BUCKETS[b];
        ctx.beginPath();
        for (var i = 0; i < stars.length; i++) {
          var st = stars[i];
          if (st.bucket !== b) continue;
          var cz = st.x * bx + st.y * by + st.z * bz;
          if (cz <= 0.05) continue;
          var s = foc / cz;
          var sx = hw + (st.x * rx + st.y * ry + st.z * rz) * s;
          var sy = hh - (st.x * ux + st.y * uy + st.z * uz) * s;
          if (sx < -3 || sx > width + 3 || sy < -3 || sy > height + 3) continue;
          ctx.rect(sx, sy, st.size, st.size);
        }
        ctx.fill();
      }
    }

    function drawEclipticGrid(basis) {
      var ringAUs = sim.scaleMode === 'true_au'
        ? [1, 5, 10, 20, 30, 50, 100, 150]
        : [1, 5, 10, 30, 50, 100, 150];

      ctx.save();
      ctx.lineWidth = 1;

      for (var ri = 0; ri < ringAUs.length; ri++) {
        var rW = mapRtoWorld(ringAUs[ri], sim.scaleMode);
        var segs = 64;
        ctx.beginPath();
        var started = false;
        for (var s = 0; s <= segs; s++) {
          var a = (s / segs) * TWO_PI;
          var p = projectPoint(rW * Math.cos(a), 0, rW * Math.sin(a), basis);
          if (!p) { started = false; continue; }
          if (!started) { ctx.moveTo(p.x, p.y); started = true; }
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = (ringAUs[ri] === 30 || ringAUs[ri] === 50)
          ? 'rgba(95, 175, 235, 0.10)'
          : 'rgba(110, 155, 225, 0.065)';
        ctx.stroke();
      }

      var maxR = mapRtoWorld(160, sim.scaleMode);
      ctx.strokeStyle = 'rgba(110, 155, 225, 0.055)';
      for (var sp = 0; sp < 8; sp++) {
        var ang = (sp / 8) * TWO_PI;
        var p0 = projectPoint(0, 0, 0, basis);
        var p1 = projectPoint(maxR * Math.cos(ang), 0, maxR * Math.sin(ang), basis);
        if (p0 && p1) {
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }

      if (opts.showOrbitalPlanes || sim.focusedId === 'edge-on' || sim.eclipticAligned || Math.abs(cam.pitch) < 0.25) {
        var lblR = mapRtoWorld(10, sim.scaleMode);
        var lblP = projectPoint(lblR, 0, 0, basis);
        if (lblP) {
          ctx.font = '11px system-ui, -apple-system, "Microsoft JhengHei", sans-serif';
          ctx.fillStyle = 'rgba(130, 190, 255, 0.62)';
          ctx.fillText('黃道基準面 (0°)', lblP.x + 6, lblP.y - 4);
        }
      }
      ctx.restore();
    }

    function drawOrbitsAndPlanes(basis) {
      if (!opts.showOrbits && !opts.showOrbitalPlanes) return;

      for (var i = 0; i < allPrimaryBodies.length; i++) {
        var b = allPrimaryBodies[i];
        if (!b || !b.id) continue;
        var isDwarf = planets.indexOf(b) === -1;
        var isFocused = sim.focusedId === b.id;
        var samples = getOrbitWorldSamples(b, sim.scaleMode);
        if (samples.length < 3) continue;

        if (opts.showOrbitalPlanes && (!isDwarf || isFocused || Math.abs(b.inclinationDeg || 0) > 2.5)) {
          ctx.save();
          ctx.beginPath();
          var fpStart = false;
          for (var k = 0; k <= samples.length; k++) {
            var pt = samples[k % samples.length];
            var fp = projectPoint(pt.x, 0, pt.z, basis);
            if (!fp) { fpStart = false; continue; }
            if (!fpStart) { ctx.moveTo(fp.x, fp.y); fpStart = true; }
            else ctx.lineTo(fp.x, fp.y);
          }
          ctx.strokeStyle = isFocused ? 'rgba(255,255,255,0.22)' : 'rgba(150,180,220,0.12)';
          ctx.setLineDash([3, 4]);
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.setLineDash([]);

          var step = 2;
          for (var s = 0; s < samples.length; s += step) {
            var pA = samples[s];
            var pB = samples[(s + step) % samples.length];
            var sA = projectPoint(pA.x, pA.y, pA.z, basis);
            var sB = projectPoint(pB.x, pB.y, pB.z, basis);
            var eA = projectPoint(pA.x, 0, pA.z, basis);
            var eB = projectPoint(pB.x, 0, pB.z, basis);
            if (!sA || !sB || !eA || !eB) continue;

            var above = (pA.y + pB.y) >= 0;
            var alpha = isFocused ? 0.24 : 0.11;
            ctx.fillStyle = above
              ? 'rgba(255, 184, 92, ' + alpha + ')'
              : 'rgba(86, 188, 255, ' + alpha + ')';
            ctx.beginPath();
            ctx.moveTo(sA.x, sA.y);
            ctx.lineTo(sB.x, sB.y);
            ctx.lineTo(eB.x, eB.y);
            ctx.lineTo(eA.x, eA.y);
            ctx.closePath();
            ctx.fill();

            if (s % 12 === 0) {
              ctx.strokeStyle = above
                ? 'rgba(255, 198, 120, ' + (alpha + 0.12) + ')'
                : 'rgba(110, 200, 255, ' + (alpha + 0.12) + ')';
              ctx.lineWidth = 0.8;
              ctx.beginPath();
              ctx.moveTo(sA.x, sA.y);
              ctx.lineTo(eA.x, eA.y);
              ctx.stroke();
            }
          }

          for (var n = 0; n < samples.length; n++) {
            var q0 = samples[n];
            var q1 = samples[(n + 1) % samples.length];
            if ((q0.y <= 0 && q1.y > 0) || (q0.y >= 0 && q1.y < 0)) {
              var tCross = Math.abs(q0.y) / (Math.abs(q0.y) + Math.abs(q1.y) + 1e-9);
              var nx = lerp(q0.x, q1.x, tCross);
              var nz = lerp(q0.z, q1.z, tCross);
              var np = projectPoint(nx, 0, nz, basis);
              if (np) {
                var isAsc = q1.y > q0.y;
                ctx.fillStyle = isAsc ? '#ffbe5c' : '#5cd6ff';
                ctx.beginPath();
                ctx.arc(np.x, np.y, isFocused ? 3.5 : 2.2, 0, TWO_PI);
                ctx.fill();
                if (isFocused && opts.showLabels) {
                  ctx.font = '11px system-ui, sans-serif';
                  ctx.fillText(isAsc ? '☊ 升交點' : '☋ 降交點', np.x + 6, np.y - 4);
                }
              }
            }
          }
          ctx.restore();
        }

        if (opts.showOrbits) {
          ctx.save();
          ctx.beginPath();
          var started = false;
          for (var j = 0; j <= samples.length; j++) {
            var sp = samples[j % samples.length];
            var pr = projectPoint(sp.x, sp.y, sp.z, basis);
            if (!pr) { started = false; continue; }
            if (!started) { ctx.moveTo(pr.x, pr.y); started = true; }
            else ctx.lineTo(pr.x, pr.y);
          }
          var rgb = hexToRgb(b.color || '#88aaff');
          var orbAlpha = isFocused ? 0.78 : (isDwarf ? 0.22 : 0.34);
          ctx.strokeStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + orbAlpha + ')';
          ctx.lineWidth = isFocused ? 1.8 : 1.05;
          if (isDwarf && !isFocused) ctx.setLineDash([4, 5]);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    function drawKuiperBelt(basis) {
      if (!opts.showKuiperBelt) return;

      var innerW = mapRtoWorld(kuiperMeta.innerAU || 30, sim.scaleMode);
      var outerW = mapRtoWorld(kuiperMeta.outerAU || 50, sim.scaleMode);
      var bounds = [innerW, outerW];

      ctx.save();
      ctx.setLineDash([5, 6]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = sim.focusedId === 'kuiper'
        ? 'rgba(120, 215, 255, 0.42)'
        : 'rgba(110, 195, 245, 0.16)';

      for (var bi = 0; bi < bounds.length; bi++) {
        var rw = bounds[bi];
        ctx.beginPath();
        var started = false;
        for (var s = 0; s <= 64; s++) {
          var a = (s / 64) * TWO_PI;
          var p = projectPoint(rw * Math.cos(a), 0, rw * Math.sin(a), basis);
          if (!p) { started = false; continue; }
          if (!started) { ctx.moveTo(p.x, p.y); started = true; }
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Halve particle count on mobile/small viewports or when adaptive quality steps down
      var step = (width <= 640 || isCoarsePointer || qualityTier < 2) ? 2 : 1;
      var isTrue = sim.scaleMode === 'true_au';
      var days = sim.daysSinceEpoch;
      var px0 = basis.pos.x, py0 = basis.pos.y, pz0 = basis.pos.z;
      var fx = basis.forward.x, fy = basis.forward.y, fz = basis.forward.z;
      var rx = basis.right.x, ry = basis.right.y, rz = basis.right.z;
      var ux = basis.up.x, uy = basis.up.y, uz = basis.up.z;
      var hw = width * 0.5;
      var hh = height * 0.5;
      var foc = basis.focal;

      for (var b = 0; b < KUIPER_BUCKETS.length; b++) {
        ctx.fillStyle = KUIPER_BUCKETS[b];
        ctx.beginPath();
        for (var i = 0; i < kuiperParticles.length; i += step) {
          var kp = kuiperParticles[i];
          if (kp.bucket !== b) continue;

          var u = kp.baseLon + kp.meanMotion * days - kp.nodeLon;
          var cu = Math.cos(u);
          var su = Math.sin(u);
          var wr = isTrue ? kp.wTrue : kp.wComp;
          var zOrb = su * kp.cosI;
          var wx = wr * (cu * kp.cosN - zOrb * kp.sinN);
          var wz = wr * (cu * kp.sinN + zOrb * kp.cosN);
          var wy = wr * (su * kp.sinI);

          var dx = wx - px0;
          var dy = wy - py0;
          var dz = wz - pz0;
          var cz = dx * fx + dy * fy + dz * fz;
          if (cz <= 0.2) continue;
          var sc = foc / cz;
          var sx = hw + (dx * rx + dy * ry + dz * rz) * sc;
          var sy = hh - (dx * ux + dy * uy + dz * uz) * sc;
          if (sx < -3 || sx > width + 3 || sy < -3 || sy > height + 3) continue;
          ctx.rect(sx, sy, kp.size, kp.size);
        }
        ctx.fill();
      }

      if (opts.showLabels && (cam.distance > 65 || sim.focusedId === 'kuiper')) {
        var lblP = projectPoint(0, 2.2, -outerW * 0.88, basis);
        if (lblP) {
          ctx.font = '600 12px system-ui, -apple-system, "Microsoft JhengHei", sans-serif';
          ctx.fillStyle = 'rgba(145, 220, 255, 0.82)';
          ctx.textAlign = 'center';
          ctx.fillText('庫伯帶 Kuiper Belt (30–50 AU)', lblP.x, lblP.y);
          ctx.textAlign = 'left';
        }
      }
      ctx.restore();
    }

    // Draw 3D Lit Textured Sphere with reduced internal res, offscreen caching & throttling
    function drawTexturedSphere(body, worldPos, screenPos, screenRadius, basis, isSun) {
      var id = body.id;
      var tex = textureMap[id];
      if (!tex) return;

      if (screenRadius < 4.0) {
        var rgb = hexToRgb(body.color || '#aac4ff');
        ctx.save();
        ctx.beginPath();
        ctx.arc(screenPos.x, screenPos.y, Math.max(2.2, screenRadius), 0, TWO_PI);
        ctx.fillStyle = 'rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')';
        ctx.fill();
        ctx.restore();
        return;
      }

      var sBasis = spinBasisMap[id] || buildSpinBasis(0, 1);
      var spin = spinAngleMap[id] || 0;
      var sunDir = isSun ? { x: 0, y: 1, z: 0 } : vecNorm(-worldPos.x, -worldPos.y, -worldPos.z);

      var qScale = qualityTier === 2 ? 0.74 : (qualityTier === 1 ? 0.62 : 0.48);
      var maxRPx = qualityTier === 2 ? 48 : (qualityTier === 1 ? 38 : 28);
      var rPx = clamp(Math.ceil(screenRadius * qScale), 5, maxRPx);
      var size = rPx * 2;

      var cache = getSphereCache(id);
      var canReuse = false;
      if (cache.lastRPx === rPx && cache.lastFrame >= 0) {
        var dSpin = Math.abs(spin - cache.lastSpin);
        var sunDot = sunDir.x * cache.lastSunX + sunDir.y * cache.lastSunY + sunDir.z * cache.lastSunZ;
        var fwdDot = basis.forward.x * cache.lastFwdX + basis.forward.y * cache.lastFwdY + basis.forward.z * cache.lastFwdZ;
        if (dSpin < 0.004 && sunDot > 0.9994 && fwdDot > 0.9994) {
          canReuse = true;
        } else if (screenRadius < 24 && ((frameCount + (bodyOrderIndex[id] || 0)) % 2 !== 0)) {
          // Throttle per-body rasterization to every 2nd frame for small spheres (< 24px)
          canReuse = true;
        }
      }

      if (!canReuse) {
        if (cache.canvas.width !== size) {
          cache.canvas.width = size;
          cache.canvas.height = size;
        }
        var imgData = cache.imgCache[size];
        if (!imgData) {
          imgData = cache.sctx.createImageData(size, size);
          cache.imgCache[size] = imgData;
        }
        var dataBuf = imgData.data;

        var cosSpin = Math.cos(spin);
        var sinSpin = Math.sin(spin);
        var atmColor = (body.palette && body.palette.atmosphere) ? hexToRgb(body.palette.atmosphere) : null;

        var rX = basis.right.x, rY = basis.right.y, rZ = basis.right.z;
        var uX = basis.up.x, uY = basis.up.y, uZ = basis.up.z;
        var fX = basis.forward.x, fY = basis.forward.y, fZ = basis.forward.z;

        var pX = sBasis.pole.x, pY = sBasis.pole.y, pZ = sBasis.pole.z;
        var e1X = sBasis.e1.x, e1Y = sBasis.e1.y, e1Z = sBasis.e1.z;
        var e2X = sBasis.e2.x, e2Y = sBasis.e2.y, e2Z = sBasis.e2.z;

        var sX = sunDir.x, sY = sunDir.y, sZ = sunDir.z;
        var invR = 1 / rPx;

        for (var py = 0; py < size; py++) {
          var ny = (rPx - (py + 0.5)) * invR;
          var ny2 = ny * ny;
          var rowOff = py * size * 4;

          for (var px = 0; px < size; px++) {
            var nx = ((px + 0.5) - rPx) * invR;
            var r2 = nx * nx + ny2;
            var idx = rowOff + px * 4;

            if (r2 >= 1.0) {
              dataBuf[idx + 3] = 0;
              continue;
            }

            var nz = Math.sqrt(1.0 - r2);
            var edgeAlpha = r2 > 0.86 ? ((smoothstep(1.0, 0.86, r2) * 255) | 0) : 255;

            var wx = nx * rX + ny * uX - nz * fX;
            var wy = nx * rY + ny * uY - nz * fY;
            var wz = nx * rZ + ny * uZ - nz * fZ;

            var ly = clamp(wx * pX + wy * pY + wz * pZ, -1, 1);
            var lx = wx * e1X + wy * e1Y + wz * e1Z;
            var lz = wx * e2X + wy * e2Y + wz * e2Z;

            var rx = lx * cosSpin - lz * sinSpin;
            var rz = lx * sinSpin + lz * cosSpin;

            var uTex = (Math.atan2(rz, rx) / TWO_PI + 0.5);
            if (uTex < 0) uTex += 1;
            if (uTex >= 1) uTex -= 1;
            var vTex = 0.5 - Math.asin(ly) / Math.PI;

            var tx = Math.min(TEX_W - 1, Math.max(0, (uTex * TEX_W) | 0));
            var ty = Math.min(TEX_H - 1, Math.max(0, (vTex * TEX_H) | 0));
            var tIdx = (ty * TEX_W + tx) * 4;

            var cr = tex[tIdx];
            var cg = tex[tIdx + 1];
            var cb = tex[tIdx + 2];

            if (isSun) {
              var limb = 0.68 + 0.32 * Math.sqrt(nz);
              dataBuf[idx] = Math.min(255, (cr * limb) | 0);
              dataBuf[idx + 1] = Math.min(255, (cg * limb) | 0);
              dataBuf[idx + 2] = Math.min(255, (cb * limb) | 0);
              dataBuf[idx + 3] = edgeAlpha;
            } else {
              var ndotl = wx * sX + wy * sY + wz * sZ;
              var diff = smoothstep(-0.08, 0.22, ndotl) * (0.35 + 0.65 * (ndotl > 0 ? ndotl : 0));
              var lit = 0.11 + 0.94 * diff;

              var outR = cr * lit;
              var outG = cg * lit;
              var outB = cb * lit;

              if (atmColor) {
                var rim = 1.0 - nz;
                var fresnel = rim * rim * smoothstep(-0.25, 0.5, ndotl) * 0.55;
                outR = lerp(outR, atmColor[0], fresnel);
                outG = lerp(outG, atmColor[1], fresnel);
                outB = lerp(outB, atmColor[2], fresnel);
              }

              dataBuf[idx] = clamp(outR | 0, 0, 255);
              dataBuf[idx + 1] = clamp(outG | 0, 0, 255);
              dataBuf[idx + 2] = clamp(outB | 0, 0, 255);
              dataBuf[idx + 3] = edgeAlpha;
            }
          }
        }

        cache.sctx.putImageData(imgData, 0, 0);
        cache.lastFrame = frameCount;
        cache.lastRPx = rPx;
        cache.lastSpin = spin;
        cache.lastSunX = sunDir.x; cache.lastSunY = sunDir.y; cache.lastSunZ = sunDir.z;
        cache.lastFwdX = basis.forward.x; cache.lastFwdY = basis.forward.y; cache.lastFwdZ = basis.forward.z;
      }

      ctx.drawImage(
        cache.canvas,
        0, 0, size, size,
        screenPos.x - screenRadius, screenPos.y - screenRadius,
        screenRadius * 2, screenRadius * 2
      );
    }

    function drawRingsHalf(body, worldPos, screenRadius, basis, backHalf) {
      if (!body.hasRings) return;
      var sBasis = spinBasisMap[body.id];
      if (!sBasis) return;

      var bodyR = getDisplayRadius(body);
      var innerMult = (body.palette && body.palette.ringInner) || (body.id === 'saturn' ? 1.28 : 1.55);
      var outerMult = (body.palette && body.palette.ringOuter) || (body.id === 'saturn' ? 2.35 : 1.95);
      var ringRgb = hexToRgb((body.palette && body.palette.ringColor) || (body.id === 'saturn' ? '#d9c59a' : '#8fd8e8'));

      if (screenRadius * outerMult < 3.5) return;

      var bands = body.id === 'saturn'
        ? [
          { r0: innerMult, r1: lerp(innerMult, outerMult, 0.25), alpha: 0.35 },
          { r0: lerp(innerMult, outerMult, 0.27), r1: lerp(innerMult, outerMult, 0.68), alpha: 0.72 },
          { r0: lerp(innerMult, outerMult, 0.74), r1: outerMult, alpha: 0.52 }
        ]
        : [{ r0: innerMult, r1: outerMult, alpha: 0.30 }];

      var segs = screenRadius > 18 ? 60 : 36;
      var e1 = sBasis.e1;
      var e2 = sBasis.e2;

      ctx.save();
      for (var bi = 0; bi < bands.length; bi++) {
        var band = bands[bi];
        var rIn = bodyR * band.r0;
        var rOut = bodyR * band.r1;
        ctx.fillStyle = 'rgba(' + ringRgb[0] + ',' + ringRgb[1] + ',' + ringRgb[2] + ',' + band.alpha + ')';
        ctx.beginPath();

        for (var s = 0; s < segs; s++) {
          var a0 = (s / segs) * TWO_PI;
          var a1 = ((s + 1.05) / segs) * TWO_PI;
          var aMid = (a0 + ((s + 1) / segs) * TWO_PI) * 0.5;

          var mx = (e1.x * Math.cos(aMid) + e2.x * Math.sin(aMid)) * ((rIn + rOut) * 0.5);
          var my = (e1.y * Math.cos(aMid) + e2.y * Math.sin(aMid)) * ((rIn + rOut) * 0.5);
          var mz = (e1.z * Math.cos(aMid) + e2.z * Math.sin(aMid)) * ((rIn + rOut) * 0.5);

          var depthOffset = mx * basis.forward.x + my * basis.forward.y + mz * basis.forward.z;
          if (backHalf ? (depthOffset <= 0) : (depthOffset > 0)) continue;

          var c0 = Math.cos(a0), s0 = Math.sin(a0);
          var c1 = Math.cos(a1), s1 = Math.sin(a1);

          var d0x = e1.x * c0 + e2.x * s0, d0y = e1.y * c0 + e2.y * s0, d0z = e1.z * c0 + e2.z * s0;
          var d1x = e1.x * c1 + e2.x * s1, d1y = e1.y * c1 + e2.y * s1, d1z = e1.z * c1 + e2.z * s1;

          var p0 = projectPoint(worldPos.x + d0x * rIn, worldPos.y + d0y * rIn, worldPos.z + d0z * rIn, basis);
          var p1 = projectPoint(worldPos.x + d0x * rOut, worldPos.y + d0y * rOut, worldPos.z + d0z * rOut, basis);
          var p2 = projectPoint(worldPos.x + d1x * rOut, worldPos.y + d1y * rOut, worldPos.z + d1z * rOut, basis);
          var p3 = projectPoint(worldPos.x + d1x * rIn, worldPos.y + d1y * rIn, worldPos.z + d1z * rIn, basis);
          if (!p0 || !p1 || !p2 || !p3) continue;

          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.lineTo(p3.x, p3.y);
          ctx.closePath();
        }
        ctx.fill();
      }
      ctx.restore();
    }

    function drawAxisAndEquator(body, worldPos, screenRadius, basis) {
      var isFocusedBody = sim.focusedId === body.id;
      var showForThis = opts.showAxes || isFocusedBody;
      if (!showForThis || screenRadius < 4.5) return;

      var sBasis = spinBasisMap[body.id];
      if (!sBasis) return;
      var bodyR = getDisplayRadius(body);
      var axisLen = bodyR * 1.72;
      var eqR = bodyR * 1.24;

      var pole = sBasis.pole;
      var e1 = sBasis.e1;
      var e2 = sBasis.e2;

      var pNorth = projectPoint(worldPos.x + pole.x * axisLen, worldPos.y + pole.y * axisLen, worldPos.z + pole.z * axisLen, basis);
      var pSouth = projectPoint(worldPos.x - pole.x * axisLen, worldPos.y - pole.y * axisLen, worldPos.z - pole.z * axisLen, basis);

      ctx.save();
      if (pNorth && pSouth) {
        ctx.strokeStyle = 'rgba(110, 235, 255, 0.88)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(pSouth.x, pSouth.y);
        ctx.lineTo(pNorth.x, pNorth.y);
        ctx.stroke();

        ctx.font = '700 10px system-ui, sans-serif';
        ctx.fillStyle = '#7ef2ff';
        ctx.fillText('N', pNorth.x + 4, pNorth.y + 3);
        ctx.fillStyle = 'rgba(160, 210, 240, 0.78)';
        ctx.fillText('S', pSouth.x + 4, pSouth.y + 3);
      }

      ctx.beginPath();
      var started = false;
      var eqSegs = 44;
      for (var s = 0; s <= eqSegs; s++) {
        var a = (s / eqSegs) * TWO_PI;
        var ex = worldPos.x + (e1.x * Math.cos(a) + e2.x * Math.sin(a)) * eqR;
        var ey = worldPos.y + (e1.y * Math.cos(a) + e2.y * Math.sin(a)) * eqR;
        var ez = worldPos.z + (e1.z * Math.cos(a) + e2.z * Math.sin(a)) * eqR;
        var ep = projectPoint(ex, ey, ez, basis);
        if (!ep) { started = false; continue; }
        if (!started) { ctx.moveTo(ep.x, ep.y); started = true; }
        else ctx.lineTo(ep.x, ep.y);
      }
      ctx.strokeStyle = 'rgba(255, 214, 102, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      var rotHours = body.rotationPeriodHours || 24;
      var dir = rotHours < 0 ? -1 : 1;
      var arrowAng = (spinAngleMap[body.id] || 0) + 0.6;
      var aTip = arrowAng + dir * 0.25;
      var pBase = projectPoint(
        worldPos.x + (e1.x * Math.cos(arrowAng) + e2.x * Math.sin(arrowAng)) * eqR,
        worldPos.y + (e1.y * Math.cos(arrowAng) + e2.y * Math.sin(arrowAng)) * eqR,
        worldPos.z + (e1.z * Math.cos(arrowAng) + e2.z * Math.sin(arrowAng)) * eqR,
        basis
      );
      var pTip = projectPoint(
        worldPos.x + (e1.x * Math.cos(aTip) + e2.x * Math.sin(aTip)) * eqR,
        worldPos.y + (e1.y * Math.cos(aTip) + e2.y * Math.sin(aTip)) * eqR,
        worldPos.z + (e1.z * Math.cos(aTip) + e2.z * Math.sin(aTip)) * eqR,
        basis
      );
      if (pBase && pTip) {
        var ang2d = Math.atan2(pTip.y - pBase.y, pTip.x - pBase.x);
        ctx.strokeStyle = rotHours < 0 ? '#ff8e72' : '#ffe074';
        ctx.fillStyle = rotHours < 0 ? '#ff8e72' : '#ffe074';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(pBase.x, pBase.y);
        ctx.lineTo(pTip.x, pTip.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(pTip.x, pTip.y);
        ctx.lineTo(pTip.x - 6 * Math.cos(ang2d - 0.45), pTip.y - 6 * Math.sin(ang2d - 0.45));
        ctx.lineTo(pTip.x - 6 * Math.cos(ang2d + 0.45), pTip.y - 6 * Math.sin(ang2d + 0.45));
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Draw Ecliptic Alignment Reference Overlay (horizontal ecliptic line, vertical normal, tilt angle arc)
    function drawEclipticAlignmentOverlay(body, worldPos, basis) {
      if (!sim.eclipticAligned || sim.focusedId !== body.id) return;
      var sBasis = spinBasisMap[body.id];
      if (!sBasis) return;

      var bodyR = getDisplayRadius(body);
      var refSpan = bodyR * 2.35;
      var normLen = bodyR * 1.9;
      var arcR = bodyR * 1.38;

      ctx.save();
      // 1. Horizontal ecliptic plane line through body center
      var pLeft = projectPoint(
        worldPos.x - basis.right.x * refSpan,
        worldPos.y,
        worldPos.z - basis.right.z * refSpan,
        basis
      );
      var pRight = projectPoint(
        worldPos.x + basis.right.x * refSpan,
        worldPos.y,
        worldPos.z + basis.right.z * refSpan,
        basis
      );
      if (pLeft && pRight) {
        ctx.strokeStyle = 'rgba(110, 195, 255, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(pLeft.x, pLeft.y);
        ctx.lineTo(pRight.x, pRight.y);
        ctx.stroke();
        ctx.font = '11px system-ui, -apple-system, "Microsoft JhengHei", sans-serif';
        ctx.fillStyle = 'rgba(135, 210, 255, 0.9)';
        ctx.fillText('黃道面 0°', pLeft.x + 2, pLeft.y - 5);
      }

      // 2. Vertical Ecliptic Normal ("黃道法線")
      var pNormBot = projectPoint(worldPos.x, worldPos.y - normLen, worldPos.z, basis);
      var pNormTop = projectPoint(worldPos.x, worldPos.y + normLen, worldPos.z, basis);
      if (pNormBot && pNormTop) {
        ctx.strokeStyle = 'rgba(180, 215, 255, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(pNormBot.x, pNormBot.y);
        ctx.lineTo(pNormTop.x, pNormTop.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '11px system-ui, -apple-system, "Microsoft JhengHei", sans-serif';
        ctx.fillStyle = 'rgba(205, 230, 255, 0.92)';
        ctx.fillText('黃道法線', pNormTop.x - 22, pNormTop.y - 6);
      }

      // 3. Angle Arc between Ecliptic Normal (0, 1, 0) and Spin Pole
      var tiltDeg = body.axialTiltDeg || 0;
      var tiltRad = clamp(Math.abs(tiltDeg) * DEG2RAD, 0.005, Math.PI - 0.005);
      var pHoriz = Math.hypot(sBasis.pole.x, sBasis.pole.z);
      var hDir = pHoriz > 1e-6
        ? { x: sBasis.pole.x / pHoriz, z: sBasis.pole.z / pHoriz }
        : { x: basis.right.x, z: basis.right.z };

      var centerP = projectPoint(worldPos.x, worldPos.y, worldPos.z, basis);
      if (centerP) {
        var steps = Math.max(10, Math.ceil(tiltRad / 0.12));
        var arcPts = [];
        for (var i = 0; i <= steps; i++) {
          var th = (i / steps) * tiltRad;
          var ax = worldPos.x + hDir.x * Math.sin(th) * arcR;
          var ay = worldPos.y + Math.cos(th) * arcR;
          var az = worldPos.z + hDir.z * Math.sin(th) * arcR;
          var ap = projectPoint(ax, ay, az, basis);
          if (ap) arcPts.push(ap);
        }

        if (arcPts.length >= 2) {
          // Translucent sector wedge
          ctx.beginPath();
          ctx.moveTo(centerP.x, centerP.y);
          for (var j = 0; j < arcPts.length; j++) {
            ctx.lineTo(arcPts[j].x, arcPts[j].y);
          }
          ctx.closePath();
          ctx.fillStyle = 'rgba(255, 208, 92, 0.16)';
          ctx.fill();

          // Arc stroke
          ctx.beginPath();
          ctx.moveTo(arcPts[0].x, arcPts[0].y);
          for (var k = 1; k < arcPts.length; k++) {
            ctx.lineTo(arcPts[k].x, arcPts[k].y);
          }
          ctx.strokeStyle = '#ffd466';
          ctx.lineWidth = 2.0;
          ctx.stroke();

          var midPt = arcPts[Math.floor(arcPts.length * 0.55)];
          ctx.font = '600 12px system-ui, -apple-system, "Microsoft JhengHei", sans-serif';
          ctx.fillStyle = '#ffe082';
          ctx.fillText('自轉軸傾角 ' + tiltDeg.toFixed(2).replace(/\.00$/, '') + '°', midPt.x + 8, midPt.y - 4);
        }
      }
      ctx.restore();
    }

    function drawSunCorona(screenPos, screenRadius) {
      var glowR = screenRadius * 3.1;
      ctx.drawImage(
        coronaSprite,
        screenPos.x - glowR,
        screenPos.y - glowR,
        glowR * 2,
        glowR * 2
      );
    }

    function drawMoonOrbit(parentPos, moonInfo, basis, isFocused) {
      ctx.save();
      ctx.beginPath();
      var segs = 36;
      var started = false;
      for (var s = 0; s <= segs; s++) {
        var a = (s / segs) * TWO_PI;
        var lx = moonInfo.orbitR * Math.cos(a);
        var lz = moonInfo.orbitR * Math.sin(a);
        var ly = lz * Math.sin(moonInfo.inc);
        lz *= Math.cos(moonInfo.inc);
        var p = projectPoint(parentPos.x + lx, parentPos.y + ly, parentPos.z + lz, basis);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = isFocused ? 'rgba(155, 225, 255, 0.65)' : 'rgba(155, 195, 235, 0.25)';
      ctx.lineWidth = isFocused ? 1.3 : 0.85;
      ctx.stroke();
      ctx.restore();
    }

    function isDiscontinuousAU(a, b) {
      if (!a || !b) return true;
      if (a.hostId !== b.hostId) return true;
      var d = Math.hypot(b.posAU.x - a.posAU.x, b.posAU.y - a.posAU.y, b.posAU.z - a.posAU.z);
      var meanR = (a.rAU + b.rAU) * 0.5;
      return d > (0.25 * meanR + 0.5);
    }

    function drawSampleRange(samples, startIdx, endIdx, basis, prependLive) {
      ctx.beginPath();
      var prev = null;
      var hasSeg = false;
      var lastProjected = null;

      if (prependLive) {
        var lp = projectPoint(prependLive.x, prependLive.y, prependLive.z, basis);
        if (lp) {
          ctx.moveTo(lp.x, lp.y);
          prev = prependLive;
        }
      }

      for (var i = startIdx; i <= endIdx; i++) {
        var s = samples[i];
        var pr = projectPoint(s.x, s.y, s.z, basis);
        if (!pr) {
          prev = null;
          continue;
        }
        if (!prev || isDiscontinuousAU(prev, s)) {
          ctx.moveTo(pr.x, pr.y);
        } else {
          ctx.lineTo(pr.x, pr.y);
          hasSeg = true;
        }
        prev = s;
        lastProjected = pr;
      }
      return { hasSeg: hasSeg, lastSample: prev, lastProjected: lastProjected };
    }

    function getParkerOrbitWorldPoints(probe, curDays, mode) {
      if (parkerOrbitWorldCache[mode]) {
        return parkerOrbitWorldCache[mode];
      }
      if (typeof data.computeOrbitSamplesAU !== 'function') return [];
      var auPts = data.computeOrbitSamplesAU(probe, 144) || [];
      var pts = new Array(auPts.length + (auPts.length ? 1 : 0));
      for (var i = 0; i < auPts.length; i++) {
        var p = auPts[i];
        var wp = mapAUToWorld(p, mode);
        pts[i] = {
          x: wp.x, y: wp.y, z: wp.z,
          posAU: { x: p.x, y: p.y, z: p.z },
          hostId: null,
          rAU: Math.hypot(p.x, p.y, p.z)
        };
      }
      if (auPts.length) {
        pts[auPts.length] = pts[0];
      }
      parkerOrbitWorldCache[mode] = pts;
      return pts;
    }

    function drawSpacecraftTrajectory(probe, liveWorldPos, spAU, boundInfo, basis, isFocused) {
      var curDays = sim.daysSinceEpoch;
      var meta = probeTrailMeta[probe.id];
      var isEscape = probe.mode === 'heliocentric_escape';
      var liveSample = spAU ? {
        x: liveWorldPos.x,
        y: liveWorldPos.y,
        z: liveWorldPos.z,
        posAU: { x: spAU.x, y: spAU.y, z: spAU.z },
        hostId: spAU.hostId,
        rAU: spAU.rAU
      } : null;
      var liveP = projectPoint(liveWorldPos.x, liveWorldPos.y, liveWorldPos.z, basis);

      var inCruiseOrEscape = spAU && !spAU.hostId && (isEscape || (meta && curDays <= meta.endDays));

      if (inCruiseOrEscape && meta) {
        var samples = getProbeWorldTrail(probe, sim.scaleMode);
        if (!samples.length) return;

        // Binary/linear split at curDays
        var splitIdx = -1;
        for (var i = 0; i < samples.length; i++) {
          if (samples[i].days <= curDays) splitIdx = i;
          else break;
        }

        ctx.save();
        // 1. Solid past trail up to live marker
        if (splitIdx >= 0) {
          var pastRes = drawSampleRange(samples, 0, splitIdx, basis, null);
          var drewToLive = false;
          if (liveP && pastRes.lastSample && liveSample && !isDiscontinuousAU(pastRes.lastSample, liveSample)) {
            ctx.lineTo(liveP.x, liveP.y);
            drewToLive = true;
          }
          if (pastRes.hasSeg || drewToLive) {
            ctx.strokeStyle = isFocused ? 'rgba(64, 246, 214, 0.72)' : 'rgba(56, 242, 210, 0.28)';
            ctx.lineWidth = isFocused ? 1.6 : 0.95;
            ctx.stroke();
          }
        }

        // 2. Dashed future trail (cruisers up to arrival; escape probes up to +5 years)
        var futStart = splitIdx + 1;
        if (futStart < samples.length) {
          var futLimit = isEscape ? (curDays + 5 * 365.25) : meta.endDays;
          var futEnd = futStart - 1;
          for (var j = futStart; j < samples.length; j++) {
            if (samples[j].days <= futLimit) futEnd = j;
            else break;
          }
          if (futEnd >= futStart) {
            var futRes = drawSampleRange(samples, futStart, futEnd, basis, liveSample);
            if (futRes.hasSeg) {
              ctx.strokeStyle = isFocused ? 'rgba(130, 235, 225, 0.45)' : 'rgba(90, 215, 200, 0.16)';
              ctx.lineWidth = isFocused ? 1.2 : 0.8;
              ctx.setLineDash([4, 5]);
              ctx.stroke();
            }
          }
        }
        ctx.restore();
        return;
      }

      // Final-phase probes: NEVER connect old cruise trail to live marker!
      // 1. Historic cruise trail (ONLY when focused, faded, with arrival end dot; JWST has no trail)
      if (isFocused && probe.id !== 'jwst' && meta) {
        var histSamples = getProbeWorldTrail(probe, sim.scaleMode);
        if (histSamples.length >= 2) {
          ctx.save();
          var histRes = drawSampleRange(histSamples, 0, histSamples.length - 1, basis, null);
          if (histRes.hasSeg) {
            ctx.strokeStyle = 'rgba(56, 242, 210, 0.28)';
            ctx.lineWidth = 1.15;
            ctx.stroke();
          }
          if (histRes.lastProjected) {
            ctx.fillStyle = 'rgba(111, 255, 233, 0.85)';
            ctx.beginPath();
            ctx.arc(histRes.lastProjected.x, histRes.lastProjected.y, 3.0, 0, TWO_PI);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // 2. Current final-phase closed orbit
      if (probe.id === 'parker_solar_probe' && spAU && !spAU.hostId) {
        var pPts = getParkerOrbitWorldPoints(probe, curDays, sim.scaleMode);
        if (pPts.length >= 3) {
          ctx.save();
          var pRes = drawSampleRange(pPts, 0, pPts.length - 1, basis, null);
          if (pRes.hasSeg) {
            ctx.strokeStyle = isFocused ? 'rgba(64, 246, 214, 0.72)' : 'rgba(56, 242, 210, 0.34)';
            ctx.lineWidth = isFocused ? 1.5 : 1.0;
            ctx.stroke();
          }
          ctx.restore();
        }
      } else if (boundInfo && probe.id !== 'jwst') {
        var hostP = projectPoint(boundInfo.hostPos.x, boundInfo.hostPos.y, boundInfo.hostPos.z, basis);
        if (hostP) {
          var boundPx = boundInfo.orbitR * hostP.scale;
          if (isFocused || sim.focusedId === boundInfo.hostId || boundPx >= 10) {
            drawMoonOrbit(boundInfo.hostPos, boundInfo, basis, isFocused);
          }
        }
      }
    }

    function drawSpacecraftMarker(probe, worldPos, spAU, boundInfo, screenPos, basis, timeSec, hitTargets, labelQueue) {
      var isFocused = sim.focusedId === probe.id;
      var isHovered = hoveredItem && hoveredItem.id === probe.id;

      drawSpacecraftTrajectory(probe, worldPos, spAU, boundInfo, basis, isFocused);

      var pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.2 + hashString(probe.id));
      var ringR = (isFocused ? 11 : 7.5) + pulse * 4;

      ctx.save();
      ctx.beginPath();
      ctx.arc(screenPos.x, screenPos.y, ringR, 0, TWO_PI);
      ctx.strokeStyle = 'rgba(46, 238, 198, ' + ((0.55 - pulse * 0.35) * (isFocused ? 1.2 : 0.85)).toFixed(2) + ')';
      ctx.lineWidth = isFocused ? 1.6 : 1.0;
      ctx.stroke();

      var d = isFocused || isHovered ? 6 : 4.5;
      ctx.beginPath();
      ctx.moveTo(screenPos.x, screenPos.y - d);
      ctx.lineTo(screenPos.x + d, screenPos.y);
      ctx.lineTo(screenPos.x, screenPos.y + d);
      ctx.lineTo(screenPos.x - d, screenPos.y);
      ctx.closePath();
      ctx.fillStyle = isFocused ? '#6fffe9' : '#2eeec6';
      ctx.fill();
      ctx.strokeStyle = '#062026';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      if (opts.showLabels) {
        var isEarthLocalProbe = (probe.id === 'iss' || probe.id === 'jwst');
        var hideLocalAtDist = isEarthLocalProbe && cam.distance > 36 && !isFocused && !isHovered;
        var hideOnSmallScreen = (width <= 640) && cam.distance > 40 && !isFocused && !isHovered;
        if (!hideLocalAtDist && !hideOnSmallScreen) {
          var rAU = (spAU && typeof spAU.rAU === 'number') ? spAU.rAU : (probe.distanceSunAU || 1);
          var auText = rAU >= 10 ? rAU.toFixed(1) + ' AU' : rAU.toFixed(2) + ' AU';
          labelQueue.push({
            text: probe.name + ' · ' + auText,
            ax: screenPos.x,
            ay: screenPos.y,
            offX: d + 5,
            depth: screenPos.z,
            font: (isFocused ? '600 ' : '') + '11px system-ui, -apple-system, "Microsoft JhengHei", sans-serif',
            fillStyle: isFocused ? '#9bfff0' : 'rgba(130, 245, 220, 0.90)',
            priority: (isFocused || isHovered) ? 100 : 25,
            force: isFocused || isHovered
          });
        }
      }

      hitTargets.push({
        item: probeById[probe.id],
        sx: screenPos.x,
        sy: screenPos.y,
        hitRadius: isCoarsePointer ? 18 : 13,
        priority: 3
      });
    }

    function boxesOverlap(a, b, pad) {
      return (a.x0 - pad) < b.x1 && (a.x1 + pad) > b.x0 && (a.y0 - pad) < b.y1 && (a.y1 + pad) > b.y0;
    }

    function drawDeclutteredLabels(labelQueue) {
      if (!opts.showLabels || !labelQueue.length) return;
      labelQueue.sort(function (a, b) {
        if (b.priority !== a.priority) return b.priority - a.priority;
        return a.depth - b.depth;
      });

      var isNarrow = width <= 640;
      var pad = isNarrow ? 6 : 2;
      var maxUnfocused = isNarrow ? 9 : 40;
      var unfocusedCount = 0;

      var placedBoxes = [];
      var minY = 56;
      var maxY = Math.max(minY + 40, height - (isNarrow ? 112 : 98));
      var minX = 8;
      var maxX = Math.max(minX + 80, width - 8);

      ctx.save();
      for (var i = 0; i < labelQueue.length; i++) {
        var lbl = labelQueue[i];
        if (!lbl.force && unfocusedCount >= maxUnfocused) continue;

        ctx.font = lbl.font;
        var textW = Math.ceil(ctx.measureText(lbl.text).width);
        var boxW = textW + 8;
        var boxH = 15;

        var candidates = [
          { tx: lbl.ax + lbl.offX, ty: lbl.ay + 4 },
          { tx: lbl.ax + lbl.offX, ty: lbl.ay - 11 },
          { tx: lbl.ax + lbl.offX, ty: lbl.ay + 19 },
          { tx: lbl.ax - lbl.offX - textW, ty: lbl.ay + 4 }
        ];

        var chosen = null;
        for (var c = 0; c < candidates.length; c++) {
          var cand = candidates[c];
          var box = {
            x0: cand.tx - 3,
            y0: cand.ty - 12,
            x1: cand.tx - 3 + boxW,
            y1: cand.ty - 12 + boxH
          };
          if (box.x0 < minX || box.x1 > maxX || box.y0 < minY || box.y1 > maxY) {
            continue;
          }
          var hits = false;
          for (var j = 0; j < placedBoxes.length; j++) {
            if (boxesOverlap(box, placedBoxes[j], pad)) {
              hits = true;
              break;
            }
          }
          if (!hits) {
            chosen = { tx: cand.tx, ty: cand.ty, box: box };
            break;
          }
        }

        if (!chosen && lbl.force) {
          var def = candidates[0];
          chosen = {
            tx: clamp(def.tx, minX, maxX - textW),
            ty: clamp(def.ty, minY + 12, maxY),
            box: { x0: def.tx - 3, y0: def.ty - 12, x1: def.tx - 3 + boxW, y1: def.ty - 12 + boxH }
          };
        }

        if (chosen) {
          placedBoxes.push(chosen.box);
          if (!lbl.force) unfocusedCount++;
          ctx.fillStyle = lbl.fillStyle;
          ctx.fillText(lbl.text, chosen.tx, chosen.ty);
        }
      }
      ctx.restore();
    }

    // ---------------------------------------------------------------------------
    // Main Frame Render Pipeline
    // ---------------------------------------------------------------------------
    var lastHitTargets = [];
    var hoveredItem = null;
    var lastPointerPos = null;
    var rafId = 0;
    var lastTimestamp = 0;
    var lastTimeEmitMs = 0;
    var realTimeSec = 0;

    function getFocusTargetPosition(scene) {
      var id = sim.focusedId;
      if (!id || id === 'overview' || id === 'inner' || id === 'kuiper' || id === 'edge-on' || id === 'ecliptic') {
        return { x: 0, y: 0, z: 0 };
      }
      if (scene.bodyWorldPos[id]) return scene.bodyWorldPos[id];
      if (scene.moonWorldPos[id]) return scene.moonWorldPos[id];
      if (scene.probeWorldPos[id]) return scene.probeWorldPos[id];
      return { x: 0, y: 0, z: 0 };
    }

    function updateAdaptiveQuality(workMs) {
      avgFrameMs = avgFrameMs * 0.9 + workMs * 0.1;
      if (avgFrameMs > 22) {
        highFrameStreak++;
        lowFrameStreak = 0;
        if (highFrameStreak >= 24 && qualityTier > 0) {
          qualityTier--;
          highFrameStreak = 0;
          resize();
        }
      } else if (avgFrameMs < 12) {
        lowFrameStreak++;
        highFrameStreak = 0;
        var maxTier = isCoarsePointer ? 1 : 2;
        if (lowFrameStreak >= 48 && qualityTier < maxTier) {
          qualityTier++;
          lowFrameStreak = 0;
          resize();
        }
      } else {
        highFrameStreak = Math.max(0, highFrameStreak - 1);
        lowFrameStreak = Math.max(0, lowFrameStreak - 1);
      }
    }

    function renderFrame(timestamp) {
      rafId = global.requestAnimationFrame(renderFrame);
      var tFrameStart = performance.now();
      frameCount++;

      if (!lastTimestamp) lastTimestamp = timestamp;
      var dt = Math.min(0.05, Math.max(0.0001, (timestamp - lastTimestamp) / 1000));
      lastTimestamp = timestamp;
      realTimeSec += dt;

      // 1. Advance simulation time & axial spin
      if (sim.playing) {
        sim.daysSinceEpoch += sim.speedDaysPerSec * dt;

        var absSpd = Math.abs(sim.speedDaysPerSec);
        var spinDays = absSpd <= 1.5
          ? sim.speedDaysPerSec
          : Math.sign(sim.speedDaysPerSec) * (1.5 + Math.log10(absSpd / 1.5) * 0.75);

        for (var spinId in spinAngleMap) {
          if (!Object.prototype.hasOwnProperty.call(spinAngleMap, spinId)) continue;
          var info = bodyById[spinId];
          var rotH = (info && info.data && info.data.rotationPeriodHours) ? info.data.rotationPeriodHours : 24;
          var omega = (spinDays * 24 / rotH) * TWO_PI;
          spinAngleMap[spinId] = (spinAngleMap[spinId] + omega * dt) % TWO_PI;
        }

        if (timestamp - lastTimeEmitMs >= 100) {
          lastTimeEmitMs = timestamp;
          emitTimeUpdate();
        }
      }

      // 2. Compute 3D scene positions
      var scene = computeScenePositions();

      // 3. Smooth camera tracking & log-space zoom damping
      cam.goalTarget = getFocusTargetPosition(scene);
      var damp = 1 - Math.exp(-8.5 * dt);
      var zoomDamp = 1 - Math.exp(-11.0 * dt);
      cam.target.x = lerp(cam.target.x, cam.goalTarget.x, damp);
      cam.target.y = lerp(cam.target.y, cam.goalTarget.y, damp);
      cam.target.z = lerp(cam.target.z, cam.goalTarget.z, damp);
      cam.yaw = lerp(cam.yaw, cam.goalYaw, damp);
      cam.pitch = lerp(cam.pitch, cam.goalPitch, damp);

      var curLogDist = Math.log(Math.max(0.1, cam.distance));
      cam.distance = Math.exp(lerp(curLogDist, cam.goalLogDist, zoomDamp));
      cam.goalDistance = Math.exp(cam.goalLogDist);

      var basis = getCameraBasis();

      // 4. Clear & Deep Space Backdrop
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = bgGradient || '#050914';
      ctx.fillRect(0, 0, width, height);

      // 5. Background starfield, Ecliptic grid, Orbits, Kuiper Belt
      drawStarfield(basis);
      drawEclipticGrid(basis);
      drawOrbitsAndPlanes(basis);
      drawKuiperBelt(basis);

      // 6. Collect visible 3D entities (culling off-screen bodies before rasterizing)
      var drawQueue = [];
      var hitTargets = [];
      var labelQueue = [];

      var sunP = projectPoint(0, 0, 0, basis);
      if (sunP) {
        var sunSr = getDisplayRadius(sunData) * sunP.scale;
        var sunMargin = sunSr * 3.2 + 12;
        if (sunP.x + sunMargin >= 0 && sunP.x - sunMargin <= width && sunP.y + sunMargin >= 0 && sunP.y - sunMargin <= height) {
          drawQueue.push({
            kind: 'sun',
            body: sunData,
            worldPos: scene.bodyWorldPos.sun,
            screenPos: sunP,
            screenRadius: sunSr,
            depth: sunP.z
          });
        }
      }

      for (var i = 0; i < allPrimaryBodies.length; i++) {
        var b = allPrimaryBodies[i];
        if (!b || !b.id) continue;
        var wp = scene.bodyWorldPos[b.id];
        var sp = projectPoint(wp.x, wp.y, wp.z, basis);
        if (!sp) continue;
        var sr = getDisplayRadius(b) * sp.scale;
        var margin = sr * (b.hasRings ? 2.6 : 1.4) + 16;
        if (sp.x + margin < 0 || sp.x - margin > width || sp.y + margin < 0 || sp.y - margin > height) {
          continue;
        }
        var isDwarf = planets.indexOf(b) === -1;
        drawQueue.push({
          kind: isDwarf ? 'dwarf' : 'planet',
          body: b,
          worldPos: wp,
          screenPos: sp,
          screenRadius: sr,
          depth: sp.z
        });
      }

      if (opts.showMoons) {
        for (var mi = 0; mi < moonIndex.length; mi++) {
          var mItem = moonIndex[mi];
          var m = mItem.data;
          var parent = mItem.parentData;
          var mPos = scene.moonWorldPos[m.id];
          var pPos = scene.bodyWorldPos[parent.id];
          if (!mPos || !pPos) continue;
          var pProj = projectPoint(pPos.x, pPos.y, pPos.z, basis);
          var mProj = projectPoint(mPos.x, mPos.y, mPos.z, basis);
          if (!mProj || !pProj) continue;

          var orbitScreenPx = mPos.orbitR * pProj.scale;
          var isRelatedFocus = (sim.focusedId === parent.id || sim.focusedId === m.id);
          if (!isRelatedFocus && orbitScreenPx < 10) continue;

          drawMoonOrbit(pPos, mPos, basis, sim.focusedId === m.id);

          var mSr = Math.max(2.2, (m.displayRadius || 0.14) * mProj.scale);
          if (mProj.x + mSr + 12 < 0 || mProj.x - mSr - 12 > width || mProj.y + mSr + 12 < 0 || mProj.y - mSr - 12 > height) {
            continue;
          }

          drawQueue.push({
            kind: 'moon',
            item: mItem,
            body: m,
            worldPos: mPos,
            screenPos: mProj,
            screenRadius: mSr,
            depth: mProj.z
          });
        }
      }

      drawQueue.sort(function (a, b) { return b.depth - a.depth; });

      // 7. Render sorted spheres, rings, axes, ecliptic overlay, labels
      for (var qi = 0; qi < drawQueue.length; qi++) {
        var q = drawQueue[qi];
        var body = q.body;
        var sr = q.screenRadius;

        if (q.kind === 'sun') {
          drawSunCorona(q.screenPos, sr);
          drawTexturedSphere(body, q.worldPos, q.screenPos, sr, basis, true);
          drawAxisAndEquator(body, q.worldPos, sr, basis);
        } else {
          if (body.hasRings) {
            drawRingsHalf(body, q.worldPos, sr, basis, true);
          }
          drawTexturedSphere(body, q.worldPos, q.screenPos, sr, basis, false);
          if (body.hasRings) {
            drawRingsHalf(body, q.worldPos, sr, basis, false);
          }
          drawAxisAndEquator(body, q.worldPos, sr, basis);
        }

        drawEclipticAlignmentOverlay(body, q.worldPos, basis);

        var isSel = sim.focusedId === body.id;
        var isHov = hoveredItem && hoveredItem.id === body.id;
        if (isSel || isHov) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(q.screenPos.x, q.screenPos.y, Math.max(8, sr + 5), 0, TWO_PI);
          ctx.strokeStyle = isSel ? 'rgba(110, 232, 255, 0.85)' : 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = isSel ? 1.6 : 1.1;
          ctx.stroke();
          ctx.restore();
        }

        if (opts.showLabels) {
          var showLabel = true;
          if (q.kind === 'moon' && sr < 2.8 && sim.focusedId !== body.id && sim.focusedId !== q.item.parentData.id) {
            showLabel = false;
          }
          if (q.kind === 'dwarf' && cam.distance < 35 && sim.focusedId !== body.id) {
            showLabel = false;
          }
          if (q.kind === 'dwarf' && width <= 640 && cam.distance > 50 && sim.focusedId !== body.id) {
            showLabel = false;
          }
          if (showLabel) {
            var lblPri = 80;
            if (isSel || isHov) lblPri = 100;
            else if (q.kind === 'moon') lblPri = (sim.focusedId === q.item.parentData.id) ? 65 : 38;
            else if (q.kind === 'dwarf') lblPri = 48;

            labelQueue.push({
              text: body.name || body.id,
              ax: q.screenPos.x,
              ay: q.screenPos.y,
              offX: Math.max(8, sr + 5),
              depth: q.depth,
              font: (isSel ? '600 12px' : '11px') + ' system-ui, -apple-system, "Microsoft JhengHei", sans-serif',
              fillStyle: isSel
                ? '#9cf3ff'
                : (q.kind === 'moon' ? 'rgba(195, 222, 250, 0.88)' : 'rgba(228, 236, 250, 0.90)'),
              priority: lblPri,
              force: isSel || isHov || q.kind === 'sun'
            });
          }
        }

        hitTargets.push({
          item: q.item || bodyById[body.id],
          sx: q.screenPos.x,
          sy: q.screenPos.y,
          hitRadius: Math.max(isCoarsePointer ? 18 : 12, sr + 5),
          priority: q.kind === 'moon' ? 2 : 1
        });
      }

      // 8. Spacecraft (respecting active === false and showISS default-off rule)
      for (var pi = 0; pi < spacecraftList.length; pi++) {
        var spItem = spacecraftList[pi];
        if (!spItem || !spItem.id) continue;
        var spAU = scene.probePosAU[spItem.id];
        if (spAU && spAU.active === false) continue;
        if (spItem.id === 'iss' && !opts.showISS && sim.focusedId !== 'iss') continue;
        if (!opts.showProbes && sim.focusedId !== spItem.id) continue;

        var spW = scene.probeWorldPos[spItem.id];
        if (!spW) continue;
        var spP = projectPoint(spW.x, spW.y, spW.z, basis);
        if (!spP) continue;
        drawSpacecraftMarker(spItem, spW, spAU, scene.probeBoundOrbits[spItem.id], spP, basis, realTimeSec, hitTargets, labelQueue);
      }

      drawDeclutteredLabels(labelQueue);

      lastHitTargets = hitTargets;

      if (lastPointerPos && !pointerState.dragging) {
        updateHoverAt(lastPointerPos.x, lastPointerPos.y, false);
      }

      ctx.restore();
      updateAdaptiveQuality(performance.now() - tFrameStart);
    }

    // ---------------------------------------------------------------------------
    // Hit Testing & Pointer / Wheel / Touch Controls
    // ---------------------------------------------------------------------------
    function pickTargetAt(mx, my) {
      var best = null;
      var bestScore = Infinity;
      for (var i = 0; i < lastHitTargets.length; i++) {
        var t = lastHitTargets[i];
        var d = Math.hypot(mx - t.sx, my - t.sy);
        if (d <= t.hitRadius) {
          var score = d - (t.priority || 1) * 2.5;
          if (score < bestScore) {
            bestScore = score;
            best = t;
          }
        }
      }
      return best ? best.item : null;
    }

    function updateHoverAt(mx, my, alwaysNotify) {
      var found = pickTargetAt(mx, my);
      var changed = (found && found.id) !== (hoveredItem && hoveredItem.id);
      hoveredItem = found;
      canvas.style.cursor = found ? 'pointer' : (pointerState.dragging ? 'grabbing' : 'grab');
      if (typeof callbacks.onHoverBody === 'function' && (changed || found || alwaysNotify)) {
        callbacks.onHoverBody(found || null, found ? { x: mx, y: my } : null);
      }
    }

    var pointerState = {
      dragging: false,
      downX: 0,
      downY: 0,
      lastX: 0,
      lastY: 0,
      moved: 0,
      activePointers: {},
      pinchDist: 0
    };

    function getCanvasXY(e) {
      var rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    function onPointerDown(e) {
      if (e.button !== undefined && e.button !== 0) return;
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      var pt = getCanvasXY(e);
      pointerState.activePointers[e.pointerId] = pt;
      var keys = Object.keys(pointerState.activePointers);
      if (keys.length === 1) {
        pointerState.dragging = true;
        pointerState.downX = pt.x;
        pointerState.downY = pt.y;
        pointerState.lastX = pt.x;
        pointerState.lastY = pt.y;
        pointerState.moved = 0;
        canvas.style.cursor = 'grabbing';
      } else if (keys.length === 2) {
        var pA = pointerState.activePointers[keys[0]];
        var pB = pointerState.activePointers[keys[1]];
        pointerState.pinchDist = Math.hypot(pA.x - pB.x, pA.y - pB.y);
      }
    }

    function onPointerMove(e) {
      var pt = getCanvasXY(e);
      lastPointerPos = pt;
      if (pointerState.activePointers[e.pointerId]) {
        pointerState.activePointers[e.pointerId] = pt;
      }

      var keys = Object.keys(pointerState.activePointers);
      if (keys.length === 2) {
        var pA = pointerState.activePointers[keys[0]];
        var pB = pointerState.activePointers[keys[1]];
        var newDist = Math.hypot(pA.x - pB.x, pA.y - pB.y);
        if (pointerState.pinchDist > 5 && newDist > 5) {
          var factor = pointerState.pinchDist / newDist;
          cam.goalLogDist = clamp(cam.goalLogDist + Math.log(factor), LOG_MIN_DIST, LOG_MAX_DIST);
          cam.goalDistance = Math.exp(cam.goalLogDist);
        }
        pointerState.pinchDist = newDist;
        pointerState.moved += 10;
        return;
      }

      if (pointerState.dragging) {
        var dx = pt.x - pointerState.lastX;
        var dy = pt.y - pointerState.lastY;
        pointerState.lastX = pt.x;
        pointerState.lastY = pt.y;
        pointerState.moved += Math.hypot(dx, dy);

        if (sim.eclipticAligned && pointerState.moved > 4) {
          sim.eclipticAligned = false;
          emitTimeUpdate();
        }

        cam.goalYaw += dx * 0.0062;
        cam.goalPitch = clamp(cam.goalPitch + dy * 0.0062, -1.52, 1.52);
      } else {
        updateHoverAt(pt.x, pt.y, false);
      }
    }

    function onPointerUp(e) {
      delete pointerState.activePointers[e.pointerId];
      var keys = Object.keys(pointerState.activePointers);
      if (keys.length === 0) {
        var tapThreshold = e.pointerType === 'touch' ? 10 : 6;
        var wasClick = pointerState.dragging && pointerState.moved < tapThreshold;
        pointerState.dragging = false;
        var pt = getCanvasXY(e);
        if (wasClick) {
          var hit = pickTargetAt(pt.x, pt.y);
          if (hit) {
            focusBody(hit.id);
            if (typeof callbacks.onSelectBody === 'function') {
              callbacks.onSelectBody(hit);
            }
          }
        }
        updateHoverAt(pt.x, pt.y, true);
      } else if (keys.length === 1) {
        var rem = pointerState.activePointers[keys[0]];
        pointerState.lastX = rem.x;
        pointerState.lastY = rem.y;
      }
    }

    function onPointerLeave() {
      lastPointerPos = null;
      if (hoveredItem) {
        hoveredItem = null;
        if (typeof callbacks.onHoverBody === 'function') {
          callbacks.onHoverBody(null, null);
        }
      }
    }

    function onWheel(e) {
      e.preventDefault();
      var delta = e.deltaY;
      if (e.deltaMode === 1) delta *= 16;
      else if (e.deltaMode === 2) delta *= (global.innerHeight || height || 800);
      delta = clamp(delta, -320, 320);

      cam.goalLogDist = clamp(cam.goalLogDist + delta * 0.00125, LOG_MIN_DIST, LOG_MAX_DIST);
      cam.goalDistance = Math.exp(cam.goalLogDist);
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    global.addEventListener('pointerup', onPointerUp);
    global.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    // ---------------------------------------------------------------------------
    // Public API Methods
    // ---------------------------------------------------------------------------
    function setGoalDistance(d) {
      cam.goalLogDist = clamp(Math.log(Math.max(MIN_DIST, d)), LOG_MIN_DIST, LOG_MAX_DIST);
      cam.goalDistance = Math.exp(cam.goalLogDist);
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      var w = Math.max(1, Math.floor(rect.width || canvas.clientWidth || global.innerWidth || 1280));
      var h = Math.max(1, Math.floor(rect.height || canvas.clientHeight || global.innerHeight || 720));
      var maxDpr = isCoarsePointer ? 1.25 : 1.5;
      if (qualityTier === 0) maxDpr = 1.0;
      else if (qualityTier === 1 && !isCoarsePointer) maxDpr = 1.25;

      dpr = Math.min(maxDpr, global.devicePixelRatio || 1);
      width = w;
      height = h;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);

      bgGradient = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
      bgGradient.addColorStop(0, '#091124');
      bgGradient.addColorStop(0.55, '#050914');
      bgGradient.addColorStop(1, '#02040a');
    }

    function activateEclipticAlignment() {
      if (sim.eclipticAligned) {
        sim.eclipticAligned = false;
        cam.goalPitch = preEclipticPitch;
        if (sim.focusedId === 'ecliptic') {
          sim.focusedId = 'overview';
        }
        emitTimeUpdate();
        return;
      }

      preEclipticPitch = Math.abs(cam.goalPitch) > 0.05 ? cam.goalPitch : 0.34;
      sim.eclipticAligned = true;
      cam.goalPitch = 0;

      var isSystemLevel = !sim.focusedId || sim.focusedId === 'overview' || sim.focusedId === 'inner' ||
        sim.focusedId === 'kuiper' || sim.focusedId === 'edge-on' || sim.focusedId === 'ecliptic';

      if (isSystemLevel) {
        sim.focusedId = 'ecliptic';
        setGoalDistance(sim.scaleMode === 'true_au' ? 620 : 114);
      } else if (bodyById[sim.focusedId]) {
        // Keep focused body & zoom distance; orient yaw perpendicular to spin pole + ecliptic normal plane
        var sBasis = spinBasisMap[sim.focusedId];
        if (sBasis) {
          var pHoriz = Math.hypot(sBasis.pole.x, sBasis.pole.z);
          var poleAz = pHoriz > 1e-6 ? Math.atan2(sBasis.pole.z, sBasis.pole.x) : 0;
          var targetYaw = poleAz + Math.PI * 0.5;
          var deltaYaw = Math.atan2(Math.sin(targetYaw - cam.yaw), Math.cos(targetYaw - cam.yaw));
          cam.goalYaw = cam.yaw + deltaYaw;
        }
      }
      emitTimeUpdate();
    }

    function setViewPreset(presetName) {
      var p = presetName || 'overview';
      if (p === 'ecliptic') {
        activateEclipticAlignment();
        return;
      }

      sim.eclipticAligned = false;
      sim.focusedId = p;
      var isTrue = sim.scaleMode === 'true_au';

      if (p === 'inner') {
        cam.goalYaw = 0.72;
        cam.goalPitch = 0.48;
        setGoalDistance(isTrue ? 52 : 42);
      } else if (p === 'kuiper') {
        cam.goalYaw = 0.55;
        cam.goalPitch = 0.56;
        setGoalDistance(isTrue ? 1500 : 172);
      } else if (p === 'edge-on') {
        cam.goalYaw = 0.45;
        cam.goalPitch = 0.105;
        setGoalDistance(isTrue ? 620 : 114);
      } else {
        sim.focusedId = 'overview';
        cam.goalYaw = 0.68;
        cam.goalPitch = 0.50;
        setGoalDistance(isTrue ? 720 : 122);
      }
      emitTimeUpdate();
    }

    function focusBody(id) {
      if (!id || id === 'overview' || id === 'inner' || id === 'kuiper' || id === 'edge-on' || id === 'ecliptic') {
        setViewPreset(id || 'overview');
        return;
      }

      sim.eclipticAligned = false;

      if (bodyById[id]) {
        var entry = bodyById[id];
        sim.focusedId = id;
        if (entry.kind === 'sun') {
          setGoalDistance(getDisplayRadius(entry.data) * 4.2);
          cam.goalPitch = 0.34;
        } else if (entry.kind === 'moon') {
          setGoalDistance(Math.max((entry.data.displayRadius || 0.14) * 10.5, 1.5));
          cam.goalPitch = 0.32;
        } else {
          var rad = getDisplayRadius(entry.data);
          var mult = entry.data.hasRings ? 6.6 : 5.4;
          setGoalDistance(Math.max(rad * mult, 3.8));
          cam.goalPitch = 0.30;
        }
        emitTimeUpdate();
        return;
      }

      if (probeById[id]) {
        var pEntry = probeById[id];
        sim.focusedId = id;
        var sp = pEntry.data;
        var curSpAU = typeof data.computeSpacecraftPositionAU === 'function'
          ? data.computeSpacecraftPositionAU(sp, sim.daysSinceEpoch)
          : null;
        var isHostBound = curSpAU ? !!curSpAU.hostId : (sp.mode === 'bound_orbit' || sp.mode === 'l2_earth');
        if (isHostBound) {
          setGoalDistance(3.6);
        } else {
          setGoalDistance(sim.scaleMode === 'true_au' ? 75 : 20);
        }
        cam.goalPitch = 0.36;
        emitTimeUpdate();
      }
    }

    function play() {
      sim.playing = true;
      emitTimeUpdate();
    }

    function pause() {
      sim.playing = false;
      emitTimeUpdate();
    }

    function togglePlay() {
      sim.playing = !sim.playing;
      emitTimeUpdate();
      return sim.playing;
    }

    function isPlaying() {
      return sim.playing;
    }

    function setSpeed(daysPerSec) {
      if (typeof daysPerSec === 'number' && isFinite(daysPerSec)) {
        sim.speedDaysPerSec = daysPerSec;
        emitTimeUpdate();
      }
    }

    function resetToNow() {
      sim.daysSinceEpoch = 0;
      emitTimeUpdate();
    }

    function setOptions(partialOpts) {
      if (!partialOpts || typeof partialOpts !== 'object') return;
      var prevScale = sim.scaleMode;
      var keys = ['showOrbits', 'showOrbitalPlanes', 'showAxes', 'showMoons', 'showProbes', 'showISS', 'showKuiperBelt', 'showLabels', 'scaleMode'];
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (partialOpts[k] !== undefined) {
          opts[k] = partialOpts[k];
        }
      }
      if (opts.scaleMode === 'true_au' || opts.scaleMode === 'compressed') {
        sim.scaleMode = opts.scaleMode;
      }
      if (prevScale !== sim.scaleMode) {
        if (sim.focusedId === 'overview' || sim.focusedId === 'inner' || sim.focusedId === 'kuiper' || sim.focusedId === 'edge-on' || sim.focusedId === 'ecliptic') {
          if (sim.focusedId === 'ecliptic') {
            setGoalDistance(sim.scaleMode === 'true_au' ? 620 : 114);
          } else {
            setViewPreset(sim.focusedId);
          }
        }
      }
      emitTimeUpdate();
    }

    function destroy() {
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      global.removeEventListener('pointerup', onPointerUp);
      global.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      global.removeEventListener('resize', resize);
    }

    global.addEventListener('resize', resize);
    resize();
    emitTimeUpdate();
    rafId = global.requestAnimationFrame(renderFrame);

    return {
      play: play,
      pause: pause,
      togglePlay: togglePlay,
      isPlaying: isPlaying,
      setSpeed: setSpeed,
      resetToNow: resetToNow,
      focusBody: focusBody,
      setViewPreset: setViewPreset,
      setOptions: setOptions,
      getSimState: getSimState,
      resize: resize,
      destroy: destroy
    };
  }

  SolarApp.Engine = {
    create: create
  };
})(window);
