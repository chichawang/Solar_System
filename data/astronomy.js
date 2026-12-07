(function (globalScope) {
  "use strict";

  var EPOCH_ISO = "2026-12-05";
  var EPOCH_JD = 2461379.5; // 2026-12-05 00:00:00 UTC
  var J2000_JD = 2451545.0; // 2000-01-01 12:00:00 UTC
  var DEG_TO_RAD = Math.PI / 180;
  var RAD_TO_DEG = 180 / Math.PI;
  var AU_KM = 149597870.7;
  var SECONDS_PER_DAY = 86400;
  var MU_SOLAR_KM3_S2 = 1.32712e11;

  function isoToJD(iso) {
    if (!iso || typeof iso !== "string") {
      return null;
    }
    var parts = iso.split("-");
    if (parts.length !== 3) {
      return null;
    }
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    var d = parseInt(parts[2], 10);
    if (!isFinite(y) || !isFinite(m) || !isFinite(d)) {
      return null;
    }
    return Math.floor(Date.UTC(y, m - 1, d) / 86400000) + 2440587.5;
  }

  function normalizeDeg(deg) {
    var r = deg % 360;
    return r < 0 ? r + 360 : r;
  }

  function normalizeRad(rad) {
    var twoPi = Math.PI * 2;
    var r = rad % twoPi;
    return r < 0 ? r + twoPi : r;
  }

  /**
   * Convert perifocal orbital plane coordinates (xOrb, yOrb) in AU
   * to 3D ecliptic coordinates where (x, z) is the ecliptic plane
   * and +y is ecliptic north (+Y).
   *
   * Standard ecliptic components:
   *   X_ecl = Vernal Equinox (0 deg longitude)
   *   Y_ecl = 90 deg ecliptic longitude
   *   Z_ecl = Ecliptic North
   * Mapped to right-handed 3D view frame: x = X_ecl, y = Z_ecl, z = -Y_ecl.
   */
  function perifocalToEcliptic3D(xOrb, yOrb, body) {
    var i = (body.inclinationDeg || 0) * DEG_TO_RAD;
    var omega = (body.longitudeOfAscendingNodeDeg || 0) * DEG_TO_RAD;
    var w = (body.argumentOfPerihelionDeg || 0) * DEG_TO_RAD;

    var cosO = Math.cos(omega);
    var sinO = Math.sin(omega);
    var cosW = Math.cos(w);
    var sinW = Math.sin(w);
    var cosI = Math.cos(i);
    var sinI = Math.sin(i);

    var px = cosO * cosW - sinO * sinW * cosI;
    var py = sinO * cosW + cosO * sinW * cosI;
    var pz = sinW * sinI;

    var qx = -cosO * sinW - sinO * cosW * cosI;
    var qy = -sinO * sinW + cosO * cosW * cosI;
    var qz = cosW * sinI;

    var xEcl = px * xOrb + qx * yOrb;
    var yEcl = py * xOrb + qy * yOrb;
    var zEcl = pz * xOrb + qz * yOrb;

    return {
      x: xEcl,
      y: zEcl,
      z: -yEcl,
      xEcl: xEcl,
      yEcl: yEcl,
      zEcl: zEcl
    };
  }

  /**
   * Solve Kepler's equation M = E - e * sin(E) using Newton-Raphson iteration.
   */
  function solveKepler(meanAnomalyRad, eccentricity) {
    var M = normalizeRad(meanAnomalyRad);
    var e = eccentricity || 0;
    if (e === 0) {
      return M;
    }
    var E = e < 0.8 ? M + e * Math.sin(M) : Math.PI;
    for (var iter = 0; iter < 12; iter++) {
      var f = E - e * Math.sin(E) - M;
      var fp = 1 - e * Math.cos(E);
      var delta = f / fp;
      E -= delta;
      if (Math.abs(delta) < 1e-11) {
        break;
      }
    }
    return E;
  }

  function sphericalToEcliptic3D(rAU, lonDeg, latDeg) {
    var lon = lonDeg * DEG_TO_RAD;
    var lat = latDeg * DEG_TO_RAD;
    var cosLat = Math.cos(lat);
    var xEcl = rAU * cosLat * Math.cos(lon);
    var yEcl = rAU * cosLat * Math.sin(lon);
    var zEcl = rAU * Math.sin(lat);
    return {
      x: xEcl,
      y: zEcl,
      z: -yEcl,
      rAU: rAU,
      lonDeg: normalizeDeg(lonDeg),
      latDeg: latDeg
    };
  }

  var sun = {
    id: "sun",
    name: "太陽",
    enName: "Sun",
    category: "star",
    type: "恆星 (G2V 主序星)",
    radiusKm: 696340,
    displayRadius: 4.2,
    rotationPeriodHours: 609.12,
    axialTiltDeg: 7.25,
    color: "#ffae34",
    palette: {
      primary: "#ffbe3b",
      secondary: "#ff7714",
      glow: "#ff8c1a"
    },
    summary:
      "太陽是太陽系的中心恆星，屬於 G2V 型黃矮星，透過核心的氫核融合每秒將約 6 億噸氫轉化為氦並釋放巨大能量，佔據整個太陽系約 99.86% 的總質量。",
    highlights: [
      "表面存在米粒組織與磁場驅動的太陽黑子，赤道自轉較快（約 25.38 天）、極區較慢（約 35 天）。",
      "太陽風與日冕物質拋射形成包覆整個太陽系至海王星與庫伯帶之外的日球層。",
      "太陽自轉軸相對於地球公轉軌道面（黃道面）傾斜約 7.25°。"
    ],
    stats: {
      diameterKm: "1,392,684 km",
      massEarths: "332,946 地球質量",
      distanceAU: "0 AU",
      orbitalPeriodText: "約 2.3 億年 (繞銀河中心)",
      rotationPeriodText: "25.38 天 (赤道)",
      axialTiltText: "7.25° (相對黃道面)",
      orbitalInclinationText: "—",
      temperatureC: "表面 5,500 °C / 核心 1,500萬 °C",
      gravityMs2: "274.0 m/s²",
      atmosphere: "氫 73.5%、氦 24.9%",
      moonsCount: "8 顆行星"
    },
    links: [
      { label: "NASA Science — Sun", url: "https://science.nasa.gov/sun/" },
      { label: "維基百科 — 太陽", url: "https://zh.wikipedia.org/wiki/太陽" }
    ],
    moons: []
  };

  var planets = [
    {
      id: "mercury",
      name: "水星",
      enName: "Mercury",
      category: "terrestrial",
      type: "類地行星",
      inKuiperBelt: false,
      semiMajorAxisAU: 0.38709927,
      eccentricity: 0.20563593,
      inclinationDeg: 7.00497902,
      longitudeOfAscendingNodeDeg: 48.33076593,
      argumentOfPerihelionDeg: 29.12703035,
      meanLongitudeJ2000Deg: 252.2503235,
      orbitalPeriodDays: 87.9691,
      rotationPeriodHours: 1407.6,
      axialTiltDeg: 0.03,
      radiusKm: 2439.7,
      displayRadius: 0.48,
      color: "#a7a19a",
      palette: {
        primary: "#b4aea6",
        secondary: "#7a736b",
        bandColors: ["#9d968e", "#878078", "#bdb6ad"],
        atmosphere: null,
        ringColor: null,
        ringInner: null,
        ringOuter: null
      },
      hasRings: false,
      summary:
        "水星是距離太陽最近、體積也最小的岩質行星，幾乎沒有大氣層保留熱量，因此日夜溫差極為劇烈；它的軌道在八大行星中偏心率最大且傾角高達 7°。",
      highlights: [
        "呈現 3:2 自轉公轉軌道共振：每公轉 2 圈剛好自轉 3 圈。",
        "自轉軸幾乎完全垂直於軌道面（僅傾斜 0.03°），極區隕石坑陰影處永久保存水冰。",
        "擁有佔據行星半徑約 85% 的巨大鐵質核心。"
      ],
      stats: {
        diameterKm: "4,879 km",
        massEarths: "0.055 地球質量",
        distanceAU: "0.39 AU (平均)",
        orbitalPeriodText: "87.97 地球日",
        rotationPeriodText: "58.65 地球日 (順行)",
        axialTiltText: "0.03°",
        orbitalInclinationText: "7.00° (相對黃道面)",
        temperatureC: "-180 °C 至 430 °C",
        gravityMs2: "3.70 m/s²",
        atmosphere: "極稀薄外逸層 (氧、鈉、氫、氦)",
        moonsCount: "0 顆衛星"
      },
      links: [
        { label: "NASA Science — Mercury", url: "https://science.nasa.gov/mercury/" },
        { label: "維基百科 — 水星", url: "https://zh.wikipedia.org/wiki/水星" }
      ],
      moons: []
    },
    {
      id: "venus",
      name: "金星",
      enName: "Venus",
      category: "terrestrial",
      type: "類地行星",
      inKuiperBelt: false,
      semiMajorAxisAU: 0.72333566,
      eccentricity: 0.00677672,
      inclinationDeg: 3.39467605,
      longitudeOfAscendingNodeDeg: 76.67984255,
      argumentOfPerihelionDeg: 54.92262463,
      meanLongitudeJ2000Deg: 181.9790995,
      orbitalPeriodDays: 224.7008,
      rotationPeriodHours: -5832.5,
      axialTiltDeg: 177.36,
      radiusKm: 6051.8,
      displayRadius: 0.78,
      color: "#e2be7d",
      palette: {
        primary: "#e6c68a",
        secondary: "#c4934d",
        bandColors: ["#eed49f", "#d7ae6a", "#b88441"],
        atmosphere: "#f3d8a0",
        ringColor: null,
        ringInner: null,
        ringOuter: null
      },
      hasRings: false,
      summary:
        "金星在體積與質量上與地球最接近，但濃密的二氧化碳大氣與硫酸雲層造成失控的溫室效應，使其成為太陽系表面最炙熱的行星，且以極緩慢的逆行方式自轉。",
      highlights: [
        "自轉軸傾角達 177.36°，因此呈逆向自轉（太陽從西邊升起、東邊落下）。",
        "一個恆星日（243 地球日）甚至比繞太陽公轉一圈（224.7 地球日）還長。",
        "軌道接近完美圓形，偏心率僅 0.0068，為八大行星最小。"
      ],
      stats: {
        diameterKm: "12,104 km",
        massEarths: "0.815 地球質量",
        distanceAU: "0.72 AU (平均)",
        orbitalPeriodText: "224.70 地球日",
        rotationPeriodText: "243.02 地球日 (逆行)",
        axialTiltText: "177.36°",
        orbitalInclinationText: "3.39° (相對黃道面)",
        temperatureC: "平均 464 °C",
        gravityMs2: "8.87 m/s²",
        atmosphere: "二氧化碳 96.5%、氮 3.5% (92 bar)",
        moonsCount: "0 顆衛星"
      },
      links: [
        { label: "NASA Science — Venus", url: "https://science.nasa.gov/venus/" },
        { label: "維基百科 — 金星", url: "https://zh.wikipedia.org/wiki/金星" }
      ],
      moons: []
    },
    {
      id: "earth",
      name: "地球",
      enName: "Earth",
      category: "terrestrial",
      type: "類地行星",
      inKuiperBelt: false,
      semiMajorAxisAU: 1.00000261,
      eccentricity: 0.01671123,
      inclinationDeg: 0.00005,
      longitudeOfAscendingNodeDeg: 348.73936,
      argumentOfPerihelionDeg: 114.20783,
      meanLongitudeJ2000Deg: 100.46457166,
      orbitalPeriodDays: 365.25636,
      rotationPeriodHours: 23.9345,
      axialTiltDeg: 23.44,
      radiusKm: 6371.0,
      displayRadius: 0.82,
      color: "#3f88e8",
      palette: {
        primary: "#2d74da",
        secondary: "#3ca05a",
        bandColors: ["#2563c2", "#47a861", "#eef4fb"],
        atmosphere: "#78b8ff",
        ringColor: null,
        ringInner: null,
        ringOuter: null
      },
      hasRings: false,
      summary:
        "地球是太陽系第三顆行星，公轉軌道定義了天文單位（1 AU）與黃道基準面；適中的自轉軸傾角（23.44°）、液態海洋、板塊運動與強磁場共同孕育了豐富生命。",
      highlights: [
        "軌道傾角 0° 作為太陽系黃道座標系統的參考平面。",
        "23.44° 的黃赤交角帶來穩定的四季更迭。",
        "擁有一顆相對體積龐大的天然衛星「月球」，穩定了地球自轉軸與海洋潮汐。"
      ],
      stats: {
        diameterKm: "12,742 km",
        massEarths: "1.000 地球質量",
        distanceAU: "1.00 AU (定義基準)",
        orbitalPeriodText: "365.26 地球日 (1 年)",
        rotationPeriodText: "23 小時 56 分 (恆星日)",
        axialTiltText: "23.44°",
        orbitalInclinationText: "0.00° (黃道基準面)",
        temperatureC: "平均 15 °C (-89 至 56 °C)",
        gravityMs2: "9.81 m/s²",
        atmosphere: "氮 78.1%、氧 20.9%、氬 0.9%",
        moonsCount: "1 顆主要衛星"
      },
      links: [
        { label: "NASA Science — Earth", url: "https://science.nasa.gov/earth/" },
        { label: "維基百科 — 地球", url: "https://zh.wikipedia.org/wiki/地球" }
      ],
      moons: [
        {
          id: "moon",
          name: "月球",
          enName: "Moon",
          parentId: "earth",
          orbitRadiusDisplay: 1.85,
          distanceKm: 384400,
          orbitalPeriodDays: 27.3217,
          rotationPeriodHours: 655.72,
          inclinationDeg: 5.145,
          radiusKm: 1737.4,
          displayRadius: 0.24,
          color: "#cfd2d6",
          retrograde: false,
          summary:
            "地球唯一的天然衛星，受潮汐鎖定影響永遠以同一面朝向地球；其引力驅動地球潮汐並協助維持地球自轉軸傾角的長期穩定。",
          links: [
            { label: "NASA Science — Moon", url: "https://science.nasa.gov/moon/" },
            { label: "維基百科 — 月球", url: "https://zh.wikipedia.org/wiki/月球" }
          ]
        }
      ]
    },
    {
      id: "mars",
      name: "火星",
      enName: "Mars",
      category: "terrestrial",
      type: "類地行星",
      inKuiperBelt: false,
      semiMajorAxisAU: 1.52371034,
      eccentricity: 0.0933941,
      inclinationDeg: 1.84969142,
      longitudeOfAscendingNodeDeg: 49.55953891,
      argumentOfPerihelionDeg: 286.4968315,
      meanLongitudeJ2000Deg: 355.44656795,
      orbitalPeriodDays: 686.9796,
      rotationPeriodHours: 24.6229,
      axialTiltDeg: 25.19,
      radiusKm: 3389.5,
      displayRadius: 0.56,
      color: "#d4653f",
      palette: {
        primary: "#d76942",
        secondary: "#943b22",
        bandColors: ["#df7c52", "#b34d2d", "#f0eae4"],
        atmosphere: "#e39c79",
        ringColor: null,
        ringInner: null,
        ringOuter: null
      },
      hasRings: false,
      summary:
        "火星因其表土富含氧化鐵而呈現紅色光輝，自轉週期（24.6 小時）與自轉軸傾角（25.19°）皆與地球相近，擁有太陽系最高的奧林帕斯山與極區乾冰/水冰冠。",
      highlights: [
        "自轉週期約 24 小時 37 分，季節週期約為地球兩倍長。",
        "軌道偏心率達 0.0934，使得南半球與北半球季節長短與冷暖明顯不對稱。",
        "擁有兩顆形狀不規則的小型衛星：火衛一與火衛二。"
      ],
      stats: {
        diameterKm: "6,779 km",
        massEarths: "0.107 地球質量",
        distanceAU: "1.52 AU (平均)",
        orbitalPeriodText: "686.98 地球日 (1.88 年)",
        rotationPeriodText: "24 小時 37 分 (順行)",
        axialTiltText: "25.19°",
        orbitalInclinationText: "1.85° (相對黃道面)",
        temperatureC: "平均 -63 °C (-140 至 20 °C)",
        gravityMs2: "3.72 m/s²",
        atmosphere: "二氧化碳 95.3%、氮 2.6% (0.006 bar)",
        moonsCount: "2 顆衛星"
      },
      links: [
        { label: "NASA Science — Mars", url: "https://science.nasa.gov/mars/" },
        { label: "維基百科 — 火星", url: "https://zh.wikipedia.org/wiki/火星" }
      ],
      moons: [
        {
          id: "phobos",
          name: "火衛一 弗伯斯",
          enName: "Phobos",
          parentId: "mars",
          orbitRadiusDisplay: 1.0,
          distanceKm: 9376,
          orbitalPeriodDays: 0.3189,
          rotationPeriodHours: 7.65,
          inclinationDeg: 1.09,
          radiusKm: 11.27,
          displayRadius: 0.08,
          color: "#a8988a",
          retrograde: false,
          summary:
            "距離火星極近的內側衛星，公轉一圈僅約 7.7 小時，比火星自轉還快，因此在火星地面上會看見它從西邊升起、東邊落下。",
          links: [
            { label: "NASA Science — Phobos", url: "https://science.nasa.gov/mars/moons/phobos/" },
            { label: "維基百科 — 火衛一", url: "https://zh.wikipedia.org/wiki/火卫一" }
          ]
        },
        {
          id: "deimos",
          name: "火衛二 戴摩斯",
          enName: "Deimos",
          parentId: "mars",
          orbitRadiusDisplay: 1.45,
          distanceKm: 23463,
          orbitalPeriodDays: 1.263,
          rotationPeriodHours: 30.31,
          inclinationDeg: 0.93,
          radiusKm: 6.2,
          displayRadius: 0.06,
          color: "#b8a898",
          retrograde: false,
          summary:
            "火星較小且軌道較遠的外側衛星，公轉週期約 30.3 小時，表面覆蓋厚層細緻風化層，撞擊坑較為平坦。",
          links: [
            { label: "NASA Science — Deimos", url: "https://science.nasa.gov/mars/moons/deimos/" },
            { label: "維基百科 — 火衛二", url: "https://zh.wikipedia.org/wiki/火卫二" }
          ]
        }
      ]
    },
    {
      id: "jupiter",
      name: "木星",
      enName: "Jupiter",
      category: "gas_giant",
      type: "氣體巨行星",
      inKuiperBelt: false,
      semiMajorAxisAU: 5.202887,
      eccentricity: 0.04838624,
      inclinationDeg: 1.30439695,
      longitudeOfAscendingNodeDeg: 100.47390909,
      argumentOfPerihelionDeg: 274.25457074,
      meanLongitudeJ2000Deg: 34.39644051,
      orbitalPeriodDays: 4332.589,
      rotationPeriodHours: 9.925,
      axialTiltDeg: 3.13,
      radiusKm: 69911,
      displayRadius: 2.1,
      color: "#d8a875",
      palette: {
        primary: "#dfb787",
        secondary: "#b96e43",
        bandColors: ["#e9d6b8", "#c88758", "#d7b085", "#9f5938"],
        atmosphere: "#ebd0aa",
        ringColor: "rgba(180, 155, 125, 0.22)",
        ringInner: 1.25,
        ringOuter: 1.75
      },
      hasRings: true,
      summary:
        "木星是太陽系體積與質量最大的行星，質量超過其他所有行星總和的兩倍；其快速的自轉（不到 10 小時一圈）塑造出鮮明的雲帶與持續數百年的大紅斑風暴。",
      highlights: [
        "太陽系自轉最快的行星，每 9 小時 55 分完成一圈，導致明顯的赤道隆起。",
        "自轉軸僅傾斜 3.13°，幾乎沒有季節變化，且擁有極為稀薄的塵埃微弱光環。",
        "伽利略於 1610 年發現的四顆大型衛星（伊奧、歐羅巴、加尼美德、卡利斯托）宛如微型太陽系。"
      ],
      stats: {
        diameterKm: "139,820 km",
        massEarths: "317.8 地球質量",
        distanceAU: "5.20 AU (平均)",
        orbitalPeriodText: "11.86 地球年",
        rotationPeriodText: "9 小時 55 分 (順行)",
        axialTiltText: "3.13°",
        orbitalInclinationText: "1.30° (相對黃道面)",
        temperatureC: "雲頂 -110 °C",
        gravityMs2: "24.79 m/s²",
        atmosphere: "氫 89.8%、氦 10.2%",
        moonsCount: "95 顆已知衛星 (收錄 4 顆伽利略衛星)"
      },
      links: [
        { label: "NASA Science — Jupiter", url: "https://science.nasa.gov/jupiter/" },
        { label: "維基百科 — 木星", url: "https://zh.wikipedia.org/wiki/木星" }
      ],
      moons: [
        {
          id: "io",
          name: "木衛一 伊奧",
          enName: "Io",
          parentId: "jupiter",
          orbitRadiusDisplay: 2.9,
          distanceKm: 421700,
          orbitalPeriodDays: 1.769,
          rotationPeriodHours: 42.46,
          inclinationDeg: 0.05,
          radiusKm: 1821.6,
          displayRadius: 0.22,
          color: "#f2d16b",
          retrograde: false,
          summary:
            "太陽系火山活動最劇烈的天體，受到木星與歐羅巴、加尼美德的潮汐拉扯產生強烈潮汐加熱，表面遍布硫磺火山與熔岩湖。",
          links: [
            { label: "NASA Science — Io", url: "https://science.nasa.gov/jupiter/jupiter-moons/io/" },
            { label: "維基百科 — 木衛一", url: "https://zh.wikipedia.org/wiki/木卫一" }
          ]
        },
        {
          id: "europa",
          name: "木衛二 歐羅巴",
          enName: "Europa",
          parentId: "jupiter",
          orbitRadiusDisplay: 3.55,
          distanceKm: 671034,
          orbitalPeriodDays: 3.551,
          rotationPeriodHours: 85.23,
          inclinationDeg: 0.47,
          radiusKm: 1560.8,
          displayRadius: 0.2,
          color: "#dfd4be",
          retrograde: false,
          summary:
            "表面覆蓋平滑且佈滿裂紋的厚實水冰殼，冰殼下方極可能蘊藏著全球性的鹹水地下海洋，是尋找地外生命的重要目標。",
          links: [
            { label: "NASA Science — Europa", url: "https://science.nasa.gov/jupiter/jupiter-moons/europa/" },
            { label: "維基百科 — 木衛二", url: "https://zh.wikipedia.org/wiki/木卫二" }
          ]
        },
        {
          id: "ganymede",
          name: "木衛三 加尼美德",
          enName: "Ganymede",
          parentId: "jupiter",
          orbitRadiusDisplay: 4.35,
          distanceKm: 1070412,
          orbitalPeriodDays: 7.155,
          rotationPeriodHours: 171.71,
          inclinationDeg: 0.2,
          radiusKm: 2634.1,
          displayRadius: 0.3,
          color: "#b8ad9f",
          retrograde: false,
          summary:
            "太陽系體積最大的衛星（直徑甚至大於水星），也是唯一已知擁有自身內禀偶極磁場的衛星。",
          links: [
            { label: "NASA Science — Ganymede", url: "https://science.nasa.gov/jupiter/jupiter-moons/ganymede/" },
            { label: "維基百科 — 木衛三", url: "https://zh.wikipedia.org/wiki/木卫三" }
          ]
        },
        {
          id: "callisto",
          name: "木衛四 卡利斯托",
          enName: "Callisto",
          parentId: "jupiter",
          orbitRadiusDisplay: 5.25,
          distanceKm: 1882709,
          orbitalPeriodDays: 16.689,
          rotationPeriodHours: 400.54,
          inclinationDeg: 0.19,
          radiusKm: 2410.3,
          displayRadius: 0.27,
          color: "#8b8178",
          retrograde: false,
          summary:
            "四顆伽利略衛星中最外側的一顆，保留太陽系最古老、隕石坑最密集的冰岩混合地殼，幾乎未受潮汐加熱重塑。",
          links: [
            { label: "NASA Science — Callisto", url: "https://science.nasa.gov/jupiter/jupiter-moons/callisto/" },
            { label: "維基百科 — 木衛四", url: "https://zh.wikipedia.org/wiki/木卫四" }
          ]
        }
      ]
    },
    {
      id: "saturn",
      name: "土星",
      enName: "Saturn",
      category: "gas_giant",
      type: "氣體巨行星",
      inKuiperBelt: false,
      semiMajorAxisAU: 9.53667594,
      eccentricity: 0.05386179,
      inclinationDeg: 2.48599187,
      longitudeOfAscendingNodeDeg: 113.66242448,
      argumentOfPerihelionDeg: 338.93645383,
      meanLongitudeJ2000Deg: 49.95424423,
      orbitalPeriodDays: 10759.22,
      rotationPeriodHours: 10.656,
      axialTiltDeg: 26.73,
      radiusKm: 58232,
      displayRadius: 1.8,
      color: "#e6cb93",
      palette: {
        primary: "#e7ce99",
        secondary: "#bfa26a",
        bandColors: ["#f0deb4", "#d8bc84", "#b89962", "#e3c992"],
        atmosphere: "#f2dfB4",
        ringColor: "#d9c297",
        ringInner: 1.32,
        ringOuter: 2.28
      },
      hasRings: true,
      summary:
        "土星以壯麗、結構精細的冰岩行星環聞名於世，平均密度僅 0.687 g/cm³（低於液態水），是太陽系唯一平均密度小於水的行星，且北極存在特殊的六邊形噴流。",
      highlights: [
        "行星環跨越數十萬公里卻極其薄（主環厚度多僅數十公尺），與赤道面共同傾斜 26.73°。",
        "最大衛星泰坦擁有濃密氮氣大氣與液態甲烷湖泊；恩克拉多斯則會噴發地下海洋冰羽。",
        "約每 29.46 地球年繞太陽一週，從地球觀察其光環傾角會週期性變化。"
      ],
      stats: {
        diameterKm: "116,460 km",
        massEarths: "95.16 地球質量",
        distanceAU: "9.54 AU (平均)",
        orbitalPeriodText: "29.46 地球年",
        rotationPeriodText: "10 小時 39 分 (順行)",
        axialTiltText: "26.73°",
        orbitalInclinationText: "2.49° (相對黃道面)",
        temperatureC: "雲頂 -140 °C",
        gravityMs2: "10.44 m/s²",
        atmosphere: "氫 96.3%、氦 3.25%",
        moonsCount: "146 顆已知衛星 (收錄 5 顆主要衛星)"
      },
      links: [
        { label: "NASA Science — Saturn", url: "https://science.nasa.gov/saturn/" },
        { label: "維基百科 — 土星", url: "https://zh.wikipedia.org/wiki/土星" }
      ],
      moons: [
        {
          id: "mimas",
          name: "土衛一 米瑪斯",
          enName: "Mimas",
          parentId: "saturn",
          orbitRadiusDisplay: 4.45,
          distanceKm: 185539,
          orbitalPeriodDays: 0.942,
          rotationPeriodHours: 22.62,
          inclinationDeg: 1.57,
          radiusKm: 198.2,
          displayRadius: 0.09,
          color: "#d4d4d8",
          retrograde: false,
          summary:
            "擁有巨大「赫歇爾撞擊坑」而形似死星的冰質衛星，其軌道共振亦是塑造土星環卡西尼縫的主因。",
          links: [
            { label: "NASA Science — Mimas", url: "https://science.nasa.gov/saturn/moons/mimas/" },
            { label: "維基百科 — 土衛一", url: "https://zh.wikipedia.org/wiki/土卫一" }
          ]
        },
        {
          id: "enceladus",
          name: "土衛二 恩克拉多斯",
          enName: "Enceladus",
          parentId: "saturn",
          orbitRadiusDisplay: 4.9,
          distanceKm: 237948,
          orbitalPeriodDays: 1.37,
          rotationPeriodHours: 32.88,
          inclinationDeg: 0.02,
          radiusKm: 252.1,
          displayRadius: 0.12,
          color: "#eef5fc",
          retrograde: false,
          summary:
            "太陽系反照率最高的天體之一，南極「虎斑紋」裂隙不斷噴發含水冰與有機分子的羽流，直接補給土星 E 環。",
          links: [
            { label: "NASA Science — Enceladus", url: "https://science.nasa.gov/saturn/moons/enceladus/" },
            { label: "維基百科 — 土衛二", url: "https://zh.wikipedia.org/wiki/土卫二" }
          ]
        },
        {
          id: "rhea",
          name: "土衛五 瑞亞",
          enName: "Rhea",
          parentId: "saturn",
          orbitRadiusDisplay: 5.5,
          distanceKm: 527108,
          orbitalPeriodDays: 4.518,
          rotationPeriodHours: 108.43,
          inclinationDeg: 0.35,
          radiusKm: 763.8,
          displayRadius: 0.16,
          color: "#cac7c2",
          retrograde: false,
          summary:
            "土星第二大衛星，為高度冰化的低密度天體，表面佈滿明亮的冰崖斷層與密集撞擊坑。",
          links: [
            { label: "NASA Science — Rhea", url: "https://science.nasa.gov/saturn/moons/rhea/" },
            { label: "維基百科 — 土衛五", url: "https://zh.wikipedia.org/wiki/土卫五" }
          ]
        },
        {
          id: "titan",
          name: "土衛六 泰坦",
          enName: "Titan",
          parentId: "saturn",
          orbitRadiusDisplay: 6.3,
          distanceKm: 1221870,
          orbitalPeriodDays: 15.945,
          rotationPeriodHours: 382.69,
          inclinationDeg: 0.35,
          radiusKm: 2574.7,
          displayRadius: 0.3,
          color: "#e4a853",
          retrograde: false,
          summary:
            "土星最大衛星、太陽系第二大衛星，也是唯一擁有濃厚氮氣與甲烷大氣層及穩定地表液態烴類湖海的衛星。",
          links: [
            { label: "NASA Science — Titan", url: "https://science.nasa.gov/saturn/moons/titan/" },
            { label: "維基百科 — 土衛六", url: "https://zh.wikipedia.org/wiki/土卫六" }
          ]
        },
        {
          id: "iapetus",
          name: "土衛八 伊阿珀托斯",
          enName: "Iapetus",
          parentId: "saturn",
          orbitRadiusDisplay: 7.35,
          distanceKm: 3560820,
          orbitalPeriodDays: 79.321,
          rotationPeriodHours: 1903.7,
          inclinationDeg: 15.47,
          radiusKm: 734.5,
          displayRadius: 0.15,
          color: "#a7998c",
          retrograde: false,
          summary:
            "以「陰陽雙色半球」與赤道環繞的 20 公里高脊線著稱，且公轉軌道相對於土星赤道傾角高達 15.47°。",
          links: [
            { label: "NASA Science — Iapetus", url: "https://science.nasa.gov/saturn/moons/iapetus/" },
            { label: "維基百科 — 土衛八", url: "https://zh.wikipedia.org/wiki/土卫八" }
          ]
        }
      ]
    },
    {
      id: "uranus",
      name: "天王星",
      enName: "Uranus",
      category: "ice_giant",
      type: "冰巨行星",
      inKuiperBelt: false,
      semiMajorAxisAU: 19.18916464,
      eccentricity: 0.04725744,
      inclinationDeg: 0.77263783,
      longitudeOfAscendingNodeDeg: 74.01692503,
      argumentOfPerihelionDeg: 96.93735127,
      meanLongitudeJ2000Deg: 313.23810451,
      orbitalPeriodDays: 30685.4,
      rotationPeriodHours: -17.24,
      axialTiltDeg: 97.77,
      radiusKm: 25362,
      displayRadius: 1.25,
      color: "#7be0ea",
      palette: {
        primary: "#84e3ed",
        secondary: "#54b5c4",
        bandColors: ["#9aebf2", "#75d5e0", "#5ab8c7"],
        atmosphere: "#a5f0f7",
        ringColor: "rgba(170, 215, 225, 0.45)",
        ringInner: 1.45,
        ringOuter: 1.95
      },
      hasRings: true,
      summary:
        "天王星是第一顆使用望遠鏡發現的現代行星，內部主要由水、氨與甲烷「冰」組成；最獨特的是其高達 97.77° 的極端自轉軸傾角，宛如橫躺著繞太陽公轉。",
      highlights: [
        "極端側傾 97.77° 且逆向自轉（-17.24 小時），每個極點會輪流經歷長達 42 年的連續極晝與極夜。",
        "大氣中的甲烷吸收紅光並散射青藍色光，賦予天王星獨特的淡青色外觀。",
        "擁有 13 條暗淡垂直環帶與 28 顆以莎士比亞和波普作品角色命名的衛星。"
      ],
      stats: {
        diameterKm: "50,724 km",
        massEarths: "14.54 地球質量",
        distanceAU: "19.19 AU (平均)",
        orbitalPeriodText: "84.01 地球年",
        rotationPeriodText: "17 小時 14 分 (逆行)",
        axialTiltText: "97.77° (側躺自轉)",
        orbitalInclinationText: "0.77° (相對黃道面)",
        temperatureC: "雲頂 -195 °C (最低可達 -224 °C)",
        gravityMs2: "8.69 m/s²",
        atmosphere: "氫 82.5%、氦 15.2%、甲烷 2.3%",
        moonsCount: "28 顆已知衛星 (收錄 5 顆主要衛星)"
      },
      links: [
        { label: "NASA Science — Uranus", url: "https://science.nasa.gov/uranus/" },
        { label: "維基百科 — 天王星", url: "https://zh.wikipedia.org/wiki/天王星" }
      ],
      moons: [
        {
          id: "miranda",
          name: "天衛五 米蘭達",
          enName: "Miranda",
          parentId: "uranus",
          orbitRadiusDisplay: 2.6,
          distanceKm: 129390,
          orbitalPeriodDays: 1.413,
          rotationPeriodHours: 33.92,
          inclinationDeg: 4.23,
          radiusKm: 235.8,
          displayRadius: 0.09,
          color: "#c5c9cf",
          retrograde: false,
          summary:
            "五顆主要衛星中最內側且最小的一顆，擁有高達 20 公里的維羅納斷崖，地貌彷彿歷經巨大撞擊後重新拼湊而成。",
          links: [
            { label: "NASA Science — Miranda", url: "https://science.nasa.gov/uranus/moons/miranda/" },
            { label: "維基百科 — 天衛五", url: "https://zh.wikipedia.org/wiki/天卫五" }
          ]
        },
        {
          id: "ariel",
          name: "天衛一 艾瑞爾",
          enName: "Ariel",
          parentId: "uranus",
          orbitRadiusDisplay: 3.0,
          distanceKm: 191020,
          orbitalPeriodDays: 2.52,
          rotationPeriodHours: 60.49,
          inclinationDeg: 0.26,
          radiusKm: 578.9,
          displayRadius: 0.12,
          color: "#d4d9df",
          retrograde: false,
          summary:
            "天王星最明亮的主要衛星，表面縱橫交錯著深邃的張裂峽谷與相對年輕的冰火山平原。",
          links: [
            { label: "NASA Science — Ariel", url: "https://science.nasa.gov/uranus/moons/ariel/" },
            { label: "維基百科 — 天衛一", url: "https://zh.wikipedia.org/wiki/天卫一" }
          ]
        },
        {
          id: "umbriel",
          name: "天衛二 烏姆柏里厄爾",
          enName: "Umbriel",
          parentId: "uranus",
          orbitRadiusDisplay: 3.45,
          distanceKm: 266000,
          orbitalPeriodDays: 4.144,
          rotationPeriodHours: 99.46,
          inclinationDeg: 0.13,
          radiusKm: 584.7,
          displayRadius: 0.12,
          color: "#8f9499",
          retrograde: false,
          summary:
            "天王星五大衛星中地表最陰暗、地質活動最古老的一顆，赤道附近有一圈顯著的明亮撞擊環「旺達坑」。",
          links: [
            { label: "NASA Science — Umbriel", url: "https://science.nasa.gov/uranus/moons/umbriel/" },
            { label: "維基百科 — 天衛二", url: "https://zh.wikipedia.org/wiki/天卫二" }
          ]
        },
        {
          id: "titania",
          name: "天衛三 泰坦妮亞",
          enName: "Titania",
          parentId: "uranus",
          orbitRadiusDisplay: 3.95,
          distanceKm: 435910,
          orbitalPeriodDays: 8.706,
          rotationPeriodHours: 208.95,
          inclinationDeg: 0.34,
          radiusKm: 788.4,
          displayRadius: 0.15,
          color: "#c9c1bc",
          retrograde: false,
          summary:
            "天王星系統最大衛星，岩石與水冰比例接近對半，表面分佈綿延超過 1,500 公里的梅西納大峽谷。",
          links: [
            { label: "NASA Science — Titania", url: "https://science.nasa.gov/uranus/moons/titania/" },
            { label: "維基百科 — 天衛三", url: "https://zh.wikipedia.org/wiki/天卫三" }
          ]
        },
        {
          id: "oberon",
          name: "天衛四 奧伯隆",
          enName: "Oberon",
          parentId: "uranus",
          orbitRadiusDisplay: 4.45,
          distanceKm: 583520,
          orbitalPeriodDays: 13.463,
          rotationPeriodHours: 323.12,
          inclinationDeg: 0.06,
          radiusKm: 761.4,
          displayRadius: 0.14,
          color: "#b4aaa4",
          retrograde: false,
          summary:
            "五大衛星中最外側的一顆，撞擊坑底部常有深色富碳物質沉積，反映古老的內部冰岩演化歷史。",
          links: [
            { label: "NASA Science — Oberon", url: "https://science.nasa.gov/uranus/moons/oberon/" },
            { label: "維基百科 — 天衛四", url: "https://zh.wikipedia.org/wiki/天卫四" }
          ]
        }
      ]
    },
    {
      id: "neptune",
      name: "海王星",
      enName: "Neptune",
      category: "ice_giant",
      type: "冰巨行星",
      inKuiperBelt: false,
      semiMajorAxisAU: 30.06992276,
      eccentricity: 0.00859048,
      inclinationDeg: 1.77004347,
      longitudeOfAscendingNodeDeg: 131.78422574,
      argumentOfPerihelionDeg: 273.18053653,
      meanLongitudeJ2000Deg: 304.87997031,
      orbitalPeriodDays: 60189.0,
      rotationPeriodHours: 16.11,
      axialTiltDeg: 28.32,
      radiusKm: 24622,
      displayRadius: 1.2,
      color: "#3f6df2",
      palette: {
        primary: "#4370f0",
        secondary: "#2447b8",
        bandColors: ["#5380f8", "#3158d1", "#203b9c", "#85abff"],
        atmosphere: "#6c97ff",
        ringColor: "rgba(120, 155, 235, 0.22)",
        ringInner: 1.4,
        ringOuter: 1.8
      },
      hasRings: true,
      summary:
        "海王星是太陽系最外側的已知大行星，位處 30.07 AU 的庫伯帶內緣；它靠著數學引力攝動預測而被發現，並以高達每小時 2,100 公里的太陽系最強超音速風暴聞名。",
      highlights: [
        "以引力邊界主導庫伯帶內側結構，與冥王星等「冥族小天體」保持穩定的 3:2 軌道共振。",
        "最大衛星「海衛一 崔頓」呈逆行軌道繞行，極可能是從庫伯帶被捕獲的矮行星。",
        "公轉一圈長達 164.8 年，直到 2011 年才完成自 1846 年發現以來的首次完整公轉。"
      ],
      stats: {
        diameterKm: "49,244 km",
        massEarths: "17.15 地球質量",
        distanceAU: "30.07 AU (平均)",
        orbitalPeriodText: "164.79 地球年",
        rotationPeriodText: "16 小時 07 分 (順行)",
        axialTiltText: "28.32°",
        orbitalInclinationText: "1.77° (相對黃道面)",
        temperatureC: "雲頂 -201 °C",
        gravityMs2: "11.15 m/s²",
        atmosphere: "氫 80%、氦 19%、甲烷 1.5%",
        moonsCount: "16 顆已知衛星 (收錄 2 顆代表衛星)"
      },
      links: [
        { label: "NASA Science — Neptune", url: "https://science.nasa.gov/neptune/" },
        { label: "維基百科 — 海王星", url: "https://zh.wikipedia.org/wiki/海王星" }
      ],
      moons: [
        {
          id: "proteus",
          name: "海衛八 普羅修斯",
          enName: "Proteus",
          parentId: "neptune",
          orbitRadiusDisplay: 1.9,
          distanceKm: 117647,
          orbitalPeriodDays: 1.122,
          rotationPeriodHours: 26.93,
          inclinationDeg: 0.52,
          radiusKm: 210,
          displayRadius: 0.09,
          color: "#9aa0a8",
          retrograde: false,
          summary:
            "海王星最大的規則內衛星，形狀呈現略帶多面體稜角的塊狀外觀，幾乎到達自身重力可塑成球體的極限。",
          links: [
            { label: "NASA Science — Proteus", url: "https://science.nasa.gov/neptune/moons/proteus/" },
            { label: "維基百科 — 海衛八", url: "https://zh.wikipedia.org/wiki/海卫八" }
          ]
        },
        {
          id: "triton",
          name: "海衛一 崔頓",
          enName: "Triton",
          parentId: "neptune",
          orbitRadiusDisplay: 2.65,
          distanceKm: 354759,
          orbitalPeriodDays: 5.877,
          rotationPeriodHours: -141.04,
          inclinationDeg: 156.88,
          radiusKm: 1353.4,
          displayRadius: 0.22,
          color: "#d8c4c0",
          retrograde: true,
          summary:
            "太陽系大型衛星中唯一呈逆行軌道繞行母行星的天體，傾角高達 156.9°；地表存在氮冰間歇噴泉，證實其來自早期庫伯帶捕獲事件。",
          links: [
            { label: "NASA Science — Triton", url: "https://science.nasa.gov/neptune/moons/triton/" },
            { label: "維基百科 — 海衛一", url: "https://zh.wikipedia.org/wiki/海卫一" }
          ]
        }
      ]
    }
  ];

  var dwarfPlanets = [
    {
      id: "pluto",
      name: "冥王星",
      enName: "Pluto",
      category: "dwarf_planet",
      type: "庫伯帶矮行星",
      inKuiperBelt: true,
      semiMajorAxisAU: 39.48211675,
      eccentricity: 0.2488273,
      inclinationDeg: 17.14001206,
      longitudeOfAscendingNodeDeg: 110.30393684,
      argumentOfPerihelionDeg: 113.76497945,
      meanLongitudeJ2000Deg: 238.92903833,
      orbitalPeriodDays: 90560.0,
      rotationPeriodHours: -153.29,
      axialTiltDeg: 122.53,
      radiusKm: 1188.3,
      displayRadius: 0.44,
      color: "#d4beaa",
      palette: {
        primary: "#dac5b2",
        secondary: "#9e775c",
        bandColors: ["#efe2d5", "#c69e80", "#8d634a"],
        atmosphere: "#b6cff2",
        ringColor: null,
        ringInner: null,
        ringOuter: null
      },
      hasRings: false,
      summary:
        "冥王星是庫伯帶中最著名的矮行星，與最大衛星卡戎構成雙星般的質心共舞；新視野號於 2015 年揭露了其表面標誌性的心形氮冰平原「湯博區」。",
      highlights: [
        "軌道傾角達 17.14° 且偏心率高達 0.249，近日點（29.7 AU）甚至比海王星更靠近太陽。",
        "與海王星鎖定在 2:3 軌道共振，使兩者軌道雖看似交錯卻永遠不會相撞。",
        "自轉軸傾角 122.53°，呈逆行自轉（週期 6.39 地球日），與卡戎互相潮汐鎖定。"
      ],
      stats: {
        diameterKm: "2,377 km",
        massEarths: "0.0022 地球質量",
        distanceAU: "39.48 AU (29.7–49.3 AU)",
        orbitalPeriodText: "247.94 地球年",
        rotationPeriodText: "6.39 地球日 (逆行)",
        axialTiltText: "122.53°",
        orbitalInclinationText: "17.14° (相對黃道面)",
        temperatureC: "平均 -229 °C",
        gravityMs2: "0.62 m/s²",
        atmosphere: "稀薄氮氣、甲烷、一氧化碳",
        moonsCount: "5 顆衛星 (收錄卡戎)"
      },
      links: [
        { label: "NASA Science — Pluto", url: "https://science.nasa.gov/dwarf-planets/pluto/" },
        { label: "維基百科 — 冥王星", url: "https://zh.wikipedia.org/wiki/冥王星" }
      ],
      moons: [
        {
          id: "charon",
          name: "冥衛一 卡戎",
          enName: "Charon",
          parentId: "pluto",
          orbitRadiusDisplay: 1.05,
          distanceKm: 19591,
          orbitalPeriodDays: 6.387,
          rotationPeriodHours: -153.29,
          inclinationDeg: 0.08,
          radiusKm: 606,
          displayRadius: 0.2,
          color: "#b6aea8",
          retrograde: false,
          summary:
            "直徑超過冥王星一半的巨大衛星，兩者質心位於冥王星本體之外，形成太陽系最顯著的雙矮行星互繞系統。",
          links: [
            { label: "NASA Science — Charon", url: "https://science.nasa.gov/dwarf-planets/pluto/moons/charon/" },
            { label: "維基百科 — 冥衛一", url: "https://zh.wikipedia.org/wiki/冥卫一" }
          ]
        }
      ]
    },
    {
      id: "haumea",
      name: "妊神星",
      enName: "Haumea",
      category: "dwarf_planet",
      type: "庫伯帶矮行星",
      inKuiperBelt: true,
      semiMajorAxisAU: 43.116,
      eccentricity: 0.195,
      inclinationDeg: 28.21,
      longitudeOfAscendingNodeDeg: 122.17,
      argumentOfPerihelionDeg: 239.04,
      meanLongitudeJ2000Deg: 219.41,
      orbitalPeriodDays: 103468.0,
      rotationPeriodHours: 3.9154,
      axialTiltDeg: 126.0,
      radiusKm: 780,
      displayRadius: 0.38,
      color: "#d9dfe5",
      palette: {
        primary: "#e1e7ec",
        secondary: "#a9b3bd",
        bandColors: ["#eef3f7", "#cbd3dc", "#9fa8b2"],
        atmosphere: null,
        ringColor: "rgba(210, 225, 240, 0.35)",
        ringInner: 1.5,
        ringOuter: 1.75
      },
      hasRings: true,
      summary:
        "妊神星位於主庫伯帶內，因每 3.9 小時就極速自轉一圈而被離心力拉成三軸橢球體，表面覆蓋高反照率結晶水冰，且擁有罕見的矮行星光環與兩顆衛星。",
      highlights: [
        "太陽系已知大型天體中自轉最快者，僅 3.92 小時自轉一圈。",
        "軌道傾角高達 28.21°，與其碰撞家族成員一同沿高傾角軌道運行。",
        "2017 年透過掩星觀測確認其赤道周圍存在一條狹窄環帶。"
      ],
      stats: {
        diameterKm: "約 1,560 km (等效球徑)",
        massEarths: "0.00067 地球質量",
        distanceAU: "43.12 AU (34.7–51.5 AU)",
        orbitalPeriodText: "283.28 地球年",
        rotationPeriodText: "3 小時 55 分 (極速順行)",
        axialTiltText: "約 126°",
        orbitalInclinationText: "28.21° (相對黃道面)",
        temperatureC: "約 -241 °C",
        gravityMs2: "0.40 m/s²",
        atmosphere: "未測得顯著大氣",
        moonsCount: "2 顆衛星 (希亞卡、納馬卡)"
      },
      links: [
        { label: "NASA Science — Haumea", url: "https://science.nasa.gov/dwarf-planets/haumea/" },
        { label: "維基百科 — 妊神星", url: "https://zh.wikipedia.org/wiki/妊神星" }
      ],
      moons: []
    },
    {
      id: "makemake",
      name: "鳥神星",
      enName: "Makemake",
      category: "dwarf_planet",
      type: "庫伯帶矮行星",
      inKuiperBelt: true,
      semiMajorAxisAU: 45.43,
      eccentricity: 0.1612,
      inclinationDeg: 28.98,
      longitudeOfAscendingNodeDeg: 79.62,
      argumentOfPerihelionDeg: 294.83,
      meanLongitudeJ2000Deg: 177.95,
      orbitalPeriodDays: 111845.0,
      rotationPeriodHours: 22.83,
      axialTiltDeg: 29.0,
      radiusKm: 715,
      displayRadius: 0.37,
      color: "#d49a7e",
      palette: {
        primary: "#da9e82",
        secondary: "#a4664b",
        bandColors: ["#e5b299", "#c17f62", "#96583f"],
        atmosphere: null,
        ringColor: null,
        ringInner: null,
        ringOuter: null
      },
      hasRings: false,
      summary:
        "鳥神星是傳統庫伯帶（「熱庫伯帶」高傾角族群）中最明亮的天體之一，僅次於冥王星，表面富含冷凍甲烷、乙烷與紅褐色的托林有機化合物。",
      highlights: [
        "半長軸約 45.4 AU，整段公轉軌道皆位於 38–53 AU 的庫伯帶核心與外緣之間。",
        "軌道傾角達 28.98°，充分展現經典庫伯帶天體的三維分佈特性。",
        "擁有一顆暗色衛星 MK2 (S/2015 (136472) 1)。"
      ],
      stats: {
        diameterKm: "約 1,430 km",
        massEarths: "0.00052 地球質量",
        distanceAU: "45.43 AU (38.1–52.8 AU)",
        orbitalPeriodText: "306.21 地球年",
        rotationPeriodText: "22 小時 50 分",
        axialTiltText: "約 29°",
        orbitalInclinationText: "28.98° (相對黃道面)",
        temperatureC: "約 -239 °C",
        gravityMs2: "0.50 m/s²",
        atmosphere: "極微弱或無穩定大氣",
        moonsCount: "1 顆衛星 (MK2)"
      },
      links: [
        { label: "NASA Science — Makemake", url: "https://science.nasa.gov/dwarf-planets/makemake/" },
        { label: "維基百科 — 鳥神星", url: "https://zh.wikipedia.org/wiki/鸟神星" }
      ],
      moons: []
    },
    {
      id: "eris",
      name: "鬩神星",
      enName: "Eris",
      category: "dwarf_planet",
      type: "離散盤 / 外庫伯帶矮行星",
      inKuiperBelt: true,
      semiMajorAxisAU: 67.864,
      eccentricity: 0.436,
      inclinationDeg: 44.04,
      longitudeOfAscendingNodeDeg: 35.95,
      argumentOfPerihelionDeg: 151.64,
      meanLongitudeJ2000Deg: 33.09,
      orbitalPeriodDays: 204199.0,
      rotationPeriodHours: 25.9,
      axialTiltDeg: 78.0,
      radiusKm: 1163,
      displayRadius: 0.42,
      color: "#e6e9ef",
      palette: {
        primary: "#eceff5",
        secondary: "#b8c0cc",
        bandColors: ["#f7f9fc", "#d4dbe6", "#aeb8c6"],
        atmosphere: null,
        ringColor: null,
        ringInner: null,
        ringOuter: null
      },
      hasRings: false,
      summary:
        "鬩神星是已知質量最大的矮行星（比冥王星重約 27%），2005 年的發現直接促使國際天文聯合會重新定義行星與矮行星；其高度拉長與 44° 傾角的軌道深入外庫伯帶離散盤。",
      highlights: [
        "軌道傾角高達 44.04° 且偏心率 0.436，遠日點可達 97.5 AU、近日點深入 38.3 AU。",
        "表面覆蓋極高反照率的冷凍氮冰與甲烷冰，在遠離太陽處幾乎全面凍結。",
        "目前正接近遠日點區域（約 95.5 AU），帶有一顆衛星鬩衛一（Dysnomia）。"
      ],
      stats: {
        diameterKm: "2,326 km",
        massEarths: "0.0028 地球質量",
        distanceAU: "67.86 AU (38.3–97.5 AU)",
        orbitalPeriodText: "559.07 地球年",
        rotationPeriodText: "25 小時 54 分",
        axialTiltText: "約 78°",
        orbitalInclinationText: "44.04° (相對黃道面)",
        temperatureC: "約 -243 °C",
        gravityMs2: "0.82 m/s²",
        atmosphere: "遠日點處凍結為霜層",
        moonsCount: "1 顆衛星 (鬩衛一 Dysnomia)"
      },
      links: [
        { label: "NASA Science — Eris", url: "https://science.nasa.gov/dwarf-planets/eris/" },
        { label: "維基百科 — 鬩神星", url: "https://zh.wikipedia.org/wiki/阋神星" }
      ],
      moons: []
    }
  ];

  var kuiperBelt = {
    id: "kuiper",
    name: "庫伯帶",
    enName: "Kuiper Belt",
    category: "belt",
    type: "外太陽系冰凍小天體帶",
    innerAU: 30,
    outerAU: 50,
    cliffAU: 50,
    scatteredOuterAU: 55,
    particleCount: 1800,
    inclinationSpreadDeg: 18,
    summary:
      "庫伯帶是海王星軌道（30 AU）外側延伸至約 50 AU 的龐大圓環狀冰凍天體帶，與小行星帶相似但規模寬廣約 20 倍、總質量高出數十至上百倍，孕育了冥王星、妊神星、鳥神星等矮行星與短週期彗星。",
    highlights: [
      "內緣受海王星（30.07 AU）引力雕塑，外緣在約 48–50 AU 處出現明顯的「庫伯懸崖（Kuiper Cliff）」密度驟降。",
      "天體軌道傾角分佈廣闊（常見 ±18° 以上），形成立體厚盤與外圍延伸至 55+ AU 的離散盤結構。",
      "新視野號探測器於 2015 年飛掠冥王星、2019 年飛掠「天涯海角（Arrokoth）」後，目前仍持續穿越外庫伯帶。"
    ],
    stats: {
      diameterKm: "寬度約 20 AU (主帶 30–50 AU)",
      massEarths: "約 0.01–0.1 地球質量",
      distanceAU: "30 AU – 50 AU (離散盤延伸至 55+ AU)",
      orbitalPeriodText: "約 165 – 350+ 地球年",
      rotationPeriodText: "各天體不等",
      axialTiltText: "各天體不等",
      orbitalInclinationText: "主帶分散約 ±18° (離散盤更高)",
      temperatureC: "-220 °C 至 -245 °C",
      gravityMs2: "微重力群體區域",
      atmosphere: "主要為水冰、甲烷冰、氮冰與氨冰固體",
      moonsCount: "已發現數千顆以上天體 (含 4 顆代表矮行星)"
    },
    notableObjects: ["pluto", "haumea", "makemake", "eris"],
    links: [
      { label: "NASA Science — Kuiper Belt", url: "https://science.nasa.gov/solar-system/kuiper-belt/" },
      { label: "維基百科 — 庫伯帶", url: "https://zh.wikipedia.org/wiki/柯伊伯带" }
    ]
  };

  function makeHeliocentricWaypoints(pointsSpherical) {
    var out = [];
    for (var i = 0; i < pointsSpherical.length; i++) {
      var p = pointsSpherical[i];
      var pos = sphericalToEcliptic3D(p[0], p[1], p[2]);
      out.push({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        rAU: pos.rAU,
        lonDeg: pos.lonDeg,
        latDeg: pos.latDeg
      });
    }
    return out;
  }

  var spacecraft = [
    {
      id: "voyager1",
      name: "航海家1號",
      enName: "Voyager 1",
      agency: "NASA / JPL",
      launchDate: "1977-09-05",
      status: "星際空間運行中",
      mode: "heliocentric_escape",
      hostId: null,
      distanceSunAU: 172.0,
      eclipticLonDeg: 257.0,
      eclipticLatDeg: 35.0,
      speedKms: 16.92,
      semiMajorAxisAU: null,
      eccentricity: null,
      inclinationDeg: 35.0,
      orbitalPeriodDays: null,
      boundRadiusDisplay: null,
      targetSummary: "木星、土星飛掠後進入星際介質",
      currentLocationText: "距太陽約 172.0 AU（星際空間・蛇夫座方向・已突破距地 1 光日）",
      summary:
        "人類目前距離地球最遙遠的人造物體，1979–1980 年飛掠木星與土星後轉向高北黃緯，於 2012 年 8 月跨越日球層頂進入星際空間，2026 年 11 月更突破距地球「1 光日」里程碑。",
      trajectoryTimeline: [
        { date: "1977-09-05", rAU: 1.008, lonDeg: 342.64, latDeg: 0.0, speedKms: 39.0, event: "地球發射升空", intervalPhase: "內太陽系巡航前往木星" },
        { date: "1979-03-05", rAU: 5.29, lonDeg: 127.46, latDeg: 0.59, speedKms: 20.5, event: "木星重力助推飛掠", intervalPhase: "木星飛掠後前往土星" },
        { date: "1980-11-12", rAU: 9.506, lonDeg: 182.24, latDeg: 2.31, speedKms: 18.2, event: "土星飛掠轉向高北黃緯", intervalPhase: "土星飛掠後邁向太陽圈邊界" },
        { date: "1990-02-14", rAU: 40.5, lonDeg: 240.0, latDeg: 28.0, speedKms: 17.55, event: "拍攝《暗淡藍點》太陽系全家福", intervalPhase: "外太陽系向終端震波推進" },
        { date: "2004-12-16", rAU: 94.0, lonDeg: 252.0, latDeg: 33.8, speedKms: 17.16, event: "穿越太陽風終端震波", intervalPhase: "日鞘區域航行前往日球層頂" },
        { date: "2012-08-25", rAU: 121.6, lonDeg: 254.2, latDeg: 34.5, speedKms: 17.02, event: "跨越日球層頂進入星際空間", intervalPhase: "星際介質初期巡航" },
        { date: "2020-01-01", rAU: 148.0, lonDeg: 255.8, latDeg: 34.8, speedKms: 16.96, event: "星際介質持續巡航", intervalPhase: "星際空間持續航行" },
        { date: "2026-12-05", rAU: 172.0, lonDeg: 257.0, latDeg: 35.0, speedKms: 16.92, event: "星際空間運行中（距地逾 1 光日）", intervalPhase: "星際空間・太陽引力減速滑行中" }
      ],
      trajectoryWaypointsAU: makeHeliocentricWaypoints([
        [1.008, 342.64, 0.0],
        [5.29, 127.46, 0.59],
        [9.506, 182.24, 2.31],
        [40.5, 240.0, 28.0],
        [121.6, 254.2, 34.5],
        [172.0, 257.0, 35.0]
      ]),
      links: [
        { label: "NASA Science — Voyager", url: "https://science.nasa.gov/mission/voyager/" },
        { label: "維基百科 — 旅行者1号", url: "https://zh.wikipedia.org/wiki/旅行者1号" }
      ]
    },
    {
      id: "voyager2",
      name: "航海家2號",
      enName: "Voyager 2",
      agency: "NASA / JPL",
      launchDate: "1977-08-20",
      status: "星際空間運行中",
      mode: "heliocentric_escape",
      hostId: null,
      distanceSunAU: 144.65,
      eclipticLonDeg: 301.0,
      eclipticLatDeg: -39.0,
      speedKms: 15.26,
      semiMajorAxisAU: null,
      eccentricity: null,
      inclinationDeg: -39.0,
      orbitalPeriodDays: null,
      boundRadiusDisplay: null,
      targetSummary: "唯一飛掠過四顆巨行星的探測器",
      currentLocationText: "距太陽約 144.65 AU（星際空間・孔雀座方向，南黃緯）",
      summary:
        "唯一曾近距離飛掠木星、土星、天王星與海王星的太空探測器，1989 年飛掠海王星後大幅轉向黃道面南方，並於 2018 年 11 月跨越日球層頂進入星際空間。",
      trajectoryTimeline: [
        { date: "1977-08-20", rAU: 1.012, lonDeg: 327.18, latDeg: 0.0, speedKms: 38.0, event: "地球發射升空", intervalPhase: "內太陽系巡航前往木星" },
        { date: "1979-07-09", rAU: 5.33, lonDeg: 137.5, latDeg: 0.79, speedKms: 19.5, event: "木星重力助推飛掠", intervalPhase: "木星飛掠後前往土星" },
        { date: "1981-08-25", rAU: 9.591, lonDeg: 191.78, latDeg: 2.43, speedKms: 16.2, event: "土星飛掠與重力加速", intervalPhase: "土星飛掠後前往天王星" },
        { date: "1986-01-24", rAU: 19.114, lonDeg: 258.92, latDeg: -0.07, speedKms: 15.0, event: "首次天王星近距飛掠", intervalPhase: "天王星飛掠後前往海王星" },
        { date: "1989-08-25", rAU: 30.211, lonDeg: 281.45, latDeg: 0.89, speedKms: 16.5, event: "海王星飛掠（轉向南黃緯）", intervalPhase: "海王星飛掠後向南黃緯深空前進" },
        { date: "1990-01-01", rAU: 31.3, lonDeg: 283.0, latDeg: -3.0, speedKms: 16.1, event: "離別海王星朝南黃緯巡航", intervalPhase: "外太陽系南向深空巡航" },
        { date: "2007-08-30", rAU: 83.7, lonDeg: 297.5, latDeg: -32.0, speedKms: 15.5, event: "穿越終端震波進入日鞘", intervalPhase: "日鞘區域巡航前往日球層頂" },
        { date: "2018-11-05", rAU: 119.0, lonDeg: 299.6, latDeg: -37.5, speedKms: 15.32, event: "跨越日球層頂進入星際空間", intervalPhase: "星際空間巡航中（南黃緯）" },
        { date: "2026-12-05", rAU: 144.65, lonDeg: 301.0, latDeg: -39.0, speedKms: 15.26, event: "星際空間運行中（南黃緯）", intervalPhase: "星際空間・太陽引力減速滑行中" }
      ],
      trajectoryWaypointsAU: makeHeliocentricWaypoints([
        [1.012, 327.18, 0.0],
        [5.33, 137.5, 0.79],
        [9.591, 191.78, 2.43],
        [19.114, 258.92, -0.07],
        [30.211, 281.45, 0.89],
        [119.0, 299.6, -37.5],
        [144.65, 301.0, -39.0]
      ]),
      links: [
        { label: "NASA Science — Voyager", url: "https://science.nasa.gov/mission/voyager/" },
        { label: "維基百科 — 旅行者2号", url: "https://zh.wikipedia.org/wiki/旅行者2号" }
      ]
    },
    {
      id: "new_horizons",
      name: "新視野號",
      enName: "New Horizons",
      agency: "NASA / APL",
      launchDate: "2006-01-19",
      status: "外庫伯帶擴展任務中",
      mode: "heliocentric_escape",
      hostId: null,
      distanceSunAU: 66.2,
      eclipticLonDeg: 289.5,
      eclipticLatDeg: 2.1,
      speedKms: 13.6,
      semiMajorAxisAU: null,
      eccentricity: null,
      inclinationDeg: 2.1,
      orbitalPeriodDays: null,
      boundRadiusDisplay: null,
      targetSummary: "冥王星系統與庫伯帶天體 Arrokoth",
      currentLocationText: "距太陽約 66.2 AU（外庫伯帶與日鞘過渡區）",
      summary:
        "2006 年直接以創紀錄逃逸速度發射，2015 年完成人類首次冥王星近距飛掠、2019 年元旦飛掠 Arrokoth，目前正穿越外庫伯帶進行深空日球層與宇宙背景光觀測。",
      trajectoryTimeline: [
        { date: "2006-01-19", rAU: 0.984, lonDeg: 118.68, latDeg: 0.0, speedKms: 45.0, event: "地球高速發射升空", intervalPhase: "內太陽系巡航前往木星" },
        { date: "2007-02-28", rAU: 5.349, lonDeg: 247.15, latDeg: 0.72, speedKms: 21.2, event: "木星重力助推加速", intervalPhase: "木星飛掠後前往冥王星" },
        { date: "2015-07-14", rAU: 32.909, lonDeg: 284.08, latDeg: 1.92, speedKms: 14.5, event: "冥王星與卡戎系統近距飛掠", intervalPhase: "庫伯帶巡航前往 Arrokoth" },
        { date: "2019-01-01", rAU: 43.4, lonDeg: 287.2, latDeg: 2.05, speedKms: 13.95, event: "飛掠庫伯帶天體 Arrokoth", intervalPhase: "外庫伯帶擴展任務中" },
        { date: "2026-12-05", rAU: 66.2, lonDeg: 289.5, latDeg: 2.1, speedKms: 13.6, event: "外庫伯帶擴展任務中", intervalPhase: "外庫伯帶深空・太陽引力減速滑行中" }
      ],
      trajectoryWaypointsAU: makeHeliocentricWaypoints([
        [0.984, 118.68, 0.0],
        [5.349, 247.15, 0.72],
        [32.909, 284.08, 1.92],
        [43.4, 287.2, 2.05],
        [66.2, 289.5, 2.1]
      ]),
      links: [
        { label: "NASA Science — New Horizons", url: "https://science.nasa.gov/mission/new-horizons/" },
        { label: "維基百科 — 新视野号", url: "https://zh.wikipedia.org/wiki/新视野号" }
      ]
    },
    {
      id: "pioneer10",
      name: "先鋒10號",
      enName: "Pioneer 10",
      agency: "NASA / Ames",
      launchDate: "1972-03-03",
      status: "休眠失聯・深空滑行中",
      mode: "heliocentric_escape",
      hostId: null,
      distanceSunAU: 141.0,
      eclipticLonDeg: 79.0,
      eclipticLatDeg: 3.1,
      speedKms: 11.86,
      semiMajorAxisAU: null,
      eccentricity: null,
      inclinationDeg: 3.1,
      orbitalPeriodDays: null,
      boundRadiusDisplay: null,
      targetSummary: "首個飛越木星與小行星帶的探測器",
      currentLocationText: "距太陽約 141.0 AU（朝向金牛座畢宿五方向）",
      summary:
        "1972 年發射、率先穿越小行星帶並首次近距離拍攝木星的先驅探測器，2003 年 1 月接收到最後微弱訊號，現正沿太陽系逃逸軌道靜默飛向金牛座方向。",
      trajectoryTimeline: [
        { date: "1972-03-03", rAU: 0.991, lonDeg: 162.9, latDeg: 0.0, speedKms: 39.0, event: "地球發射升空", intervalPhase: "航向主小行星帶" },
        { date: "1973-01-15", rAU: 2.9, lonDeg: 245.0, latDeg: -0.45, speedKms: 23.0, event: "率先穿越主小行星帶", intervalPhase: "小行星帶後前往木星" },
        { date: "1973-12-04", rAU: 5.055, lonDeg: 318.47, latDeg: -0.8, speedKms: 21.0, event: "首個飛掠木星的探測器", intervalPhase: "木星飛掠後向太陽系外圍滑行" },
        { date: "1978-06-01", rAU: 16.5, lonDeg: 25.0, latDeg: 1.1, speedKms: 14.5, event: "深空星際先驅巡航", intervalPhase: "太陽系外行星際巡航" },
        { date: "1983-06-13", rAU: 30.1, lonDeg: 55.0, latDeg: 2.2, speedKms: 13.2, event: "超越海王星軌道進入外太陽系", intervalPhase: "外太陽系與庫伯帶區域巡航" },
        { date: "1990-01-01", rAU: 48.4, lonDeg: 69.0, latDeg: 2.75, speedKms: 12.6, event: "穿越庫伯帶外緣巡航", intervalPhase: "外太陽系深空巡航" },
        { date: "2003-01-23", rAU: 82.1, lonDeg: 76.5, latDeg: 3.0, speedKms: 12.24, event: "接收到最後一次遙測訊號", intervalPhase: "休眠失聯・深空滑行中" },
        { date: "2026-12-05", rAU: 141.0, lonDeg: 79.0, latDeg: 3.1, speedKms: 11.86, event: "休眠失聯・深空滑行中", intervalPhase: "星際邊界・太陽引力減速滑行中" }
      ],
      trajectoryWaypointsAU: makeHeliocentricWaypoints([
        [0.991, 162.9, 0.0],
        [2.9, 245.0, -0.45],
        [5.055, 318.47, -0.8],
        [30.1, 55.0, 2.2],
        [82.1, 76.5, 3.0],
        [141.0, 79.0, 3.1]
      ]),
      links: [
        { label: "NASA Science — Pioneer 10", url: "https://science.nasa.gov/mission/pioneer-10/" },
        { label: "維基百科 — 先驱者10号", url: "https://zh.wikipedia.org/wiki/先驱者10号" }
      ]
    },
    {
      id: "juno",
      name: "朱諾號",
      enName: "Juno",
      agency: "NASA / JPL",
      launchDate: "2011-08-05",
      status: "第二次延伸任務中（至 2028 年）",
      mode: "bound_orbit",
      hostId: "jupiter",
      boundStartDate: "2016-07-04",
      distanceSunAU: 5.326,
      eclipticLonDeg: 136.4,
      eclipticLatDeg: 0.76,
      speedKms: 57.8,
      semiMajorAxisAU: null,
      eccentricity: 0.94,
      inclinationDeg: 90.0,
      orbitalPeriodDays: 33.0,
      boundRadiusDisplay: 2.65,
      targetSummary: "木星深層大氣、磁場與內側微光環/衛星探測",
      currentLocationText: "環繞木星高傾角極軌道運行中（第二次延伸任務期）",
      summary:
        "2016 年 7 月進入木星極軌道，完成主任務（2016–2021）與首次延伸任務（2021–2025 年 9 月飛掠甘尼米德、歐羅巴與伊奧）後，2026 年進入第二次延伸任務（預計運作至 2028 年），深入木星內輻射帶探測微弱光環與內側小衛星。",
      trajectoryTimeline: [
        { date: "2011-08-05", rAU: 1.015, lonDeg: 312.1, latDeg: 0.0, speedKms: 33.5, event: "地球發射升空", intervalPhase: "內太陽系深空機動準備" },
        { date: "2012-09-01", rAU: 2.25, lonDeg: 185.0, latDeg: 1.8, speedKms: 19.0, event: "執行深空軌道機動（DSM）", intervalPhase: "折返內太陽系進行地球重力助推" },
        { date: "2013-10-09", rAU: 0.999, lonDeg: 15.67, latDeg: 0.0, speedKms: 37.0, event: "地球重力助推飛掠", intervalPhase: "加速飛往木星系統" },
        { date: "2016-07-04", rAU: 5.442, lonDeg: 177.05, latDeg: 1.27, speedKms: 57.8, event: "進入木星極軌道", intervalPhase: "第二次延伸任務中（木星極軌道）" }
      ],
      trajectoryWaypointsAU: makeHeliocentricWaypoints([
        [1.015, 312.1, 0.0],
        [2.25, 185.0, 1.8],
        [0.999, 15.67, 0.0],
        [3.4, 98.0, 0.9],
        [5.442, 177.05, 1.27]
      ]),
      links: [
        { label: "NASA Science — Juno", url: "https://science.nasa.gov/mission/juno/" },
        { label: "維基百科 — 朱诺号", url: "https://zh.wikipedia.org/wiki/朱诺号" }
      ]
    },
    {
      id: "europa_clipper",
      name: "歐羅巴快船號",
      enName: "Europa Clipper",
      agency: "NASA / JPL",
      launchDate: "2024-10-14",
      status: "日心轉移軌道航行中",
      mode: "heliocentric_orbit",
      hostId: "jupiter",
      boundStartDate: "2030-04-11",
      distanceSunAU: 0.99,
      eclipticLonDeg: 74.0,
      eclipticLatDeg: 0.05,
      speedKms: 35.8,
      semiMajorAxisAU: 3.08,
      eccentricity: 0.675,
      inclinationDeg: 1.35,
      longitudeOfAscendingNodeDeg: 73.0,
      argumentOfPerihelionDeg: 0.5,
      meanLongitudeJ2000Deg: 83.88,
      orbitalPeriodDays: 1974.0,
      boundRadiusDisplay: 3.15,
      targetSummary: "2030 年 4 月抵達木星系統並研究木衛二冰下海洋",
      currentLocationText: "剛完成地球重力助推（2026-12-03），正加速前往木星",
      summary:
        "NASA 史上最大型的行星科學探測器，2024 年 10 月發射後於 2025 年 3 月飛掠火星、2026 年 12 月完成地球重力助推，預計 2030 年 4 月進入木星軌道並多次近掠木衛二。",
      trajectoryTimeline: [
        { date: "2024-10-14", rAU: 0.997, lonDeg: 20.8, latDeg: 0.0, speedKms: 32.5, event: "地球發射升空", intervalPhase: "前往火星重力助推" },
        { date: "2025-03-01", rAU: 1.655, lonDeg: 135.57, latDeg: 1.85, speedKms: 25.0, event: "火星重力助推飛掠", intervalPhase: "火星飛掠後巡航返回地球" },
        { date: "2025-12-15", rAU: 1.35, lonDeg: 275.0, latDeg: 0.9, speedKms: 28.0, event: "內太陽系巡航弧段", intervalPhase: "折返準備地球重力助推" },
        { date: "2026-12-03", rAU: 0.986, lonDeg: 70.45, latDeg: 0.0, speedKms: 35.8, event: "完成地球重力助推飛掠", intervalPhase: "日心轉移軌道飛往木星" },
        { date: "2028-06-01", rAU: 4.1, lonDeg: 175.0, latDeg: 0.85, speedKms: 17.5, event: "穿越小行星帶飛向木星", intervalPhase: "外太陽系轉移軌道巡航" },
        { date: "2029-10-15", rAU: 5.4, lonDeg: 212.0, latDeg: 1.0, speedKms: 12.8, event: "接近轉移軌道遠日點", intervalPhase: "準備木星捕獲入軌" },
        { date: "2030-04-11", rAU: 5.404, lonDeg: 229.89, latDeg: 1.01, speedKms: 13.5, event: "抵達木星系統並入軌", intervalPhase: "環繞木星與歐羅巴系統觀測中" }
      ],
      trajectoryWaypointsAU: makeHeliocentricWaypoints([
        [0.997, 20.8, 0.0],
        [1.655, 135.57, 1.85],
        [1.35, 275.0, 0.9],
        [0.986, 70.45, 0.0],
        [4.1, 175.0, 0.85],
        [5.404, 229.89, 1.01]
      ]),
      links: [
        { label: "NASA Science — Europa Clipper", url: "https://science.nasa.gov/mission/europa-clipper/" },
        { label: "維基百科 — 欧罗巴快船", url: "https://zh.wikipedia.org/wiki/欧罗巴快船" }
      ]
    },
    {
      id: "juice",
      name: "木星冰月探測器 JUICE",
      enName: "JUICE",
      agency: "ESA (歐洲太空總署)",
      launchDate: "2023-04-14",
      status: "內太陽系巡航中",
      mode: "heliocentric_orbit",
      hostId: "jupiter",
      boundStartDate: "2031-07-21",
      distanceSunAU: 1.12,
      eclipticLonDeg: 62.0,
      eclipticLatDeg: 0.6,
      speedKms: 29.8,
      semiMajorAxisAU: 1.32,
      eccentricity: 0.28,
      inclinationDeg: 2.1,
      longitudeOfAscendingNodeDeg: 204.0,
      argumentOfPerihelionDeg: 170.0,
      meanLongitudeJ2000Deg: 173.02,
      orbitalPeriodDays: 554.0,
      boundRadiusDisplay: 3.85,
      targetSummary: "2031 年 7 月抵達木星並最終繞行木衛三加尼美德",
      currentLocationText: "已完成第二次地球重力助推（2026-09），航向 2029 年第三次地球助推",
      summary:
        "歐洲太空總署旗艦級木星冰月任務，經 2024 年月地雙飛掠、2025 年金星助推及 2026 年 9 月第二次地球飛掠後，將於 2029 年再次借力地球並於 2031 年 7 月進入木星系統。",
      trajectoryTimeline: [
        { date: "2023-04-14", rAU: 1.003, lonDeg: 203.48, latDeg: 0.0, speedKms: 30.2, event: "地球發射升空", intervalPhase: "前往月地重力助推" },
        { date: "2024-08-20", rAU: 1.012, lonDeg: 327.14, latDeg: 0.0, speedKms: 31.0, event: "完成月球－地球雙重重力助推", intervalPhase: "內太陽系降軌前往金星" },
        { date: "2025-08-31", rAU: 0.72, lonDeg: 78.93, latDeg: 0.13, speedKms: 36.5, event: "金星重力助推飛掠", intervalPhase: "金星飛掠後返回地球" },
        { date: "2026-09-29", rAU: 1.002, lonDeg: 5.5, latDeg: 0.0, speedKms: 32.0, event: "完成第二次地球重力助推", intervalPhase: "日心共振軌道（往返地球）" },
        { date: "2027-11-01", rAU: 1.35, lonDeg: 215.0, latDeg: 1.2, speedKms: 25.5, event: "內太陽系巡航遠日弧段", intervalPhase: "折返準備第三次地球助推" },
        { date: "2029-01-18", rAU: 0.984, lonDeg: 117.77, latDeg: 0.0, speedKms: 37.5, event: "第三次（最終）地球重力助推", intervalPhase: "加速飛往木星系統" },
        { date: "2030-05-01", rAU: 3.55, lonDeg: 205.0, latDeg: 0.4, speedKms: 19.2, event: "行星際巡航穿越小行星帶", intervalPhase: "前往木星入軌" },
        { date: "2031-07-21", rAU: 5.27, lonDeg: 266.57, latDeg: 0.31, speedKms: 13.8, event: "抵達木星系統並入軌", intervalPhase: "木星與伽利略冰月觀測中" }
      ],
      trajectoryWaypointsAU: makeHeliocentricWaypoints([
        [1.003, 203.48, 0.0],
        [1.012, 327.14, 0.0],
        [0.72, 78.93, 0.13],
        [1.002, 5.5, 0.0],
        [1.35, 215.0, 1.2],
        [0.984, 117.77, 0.0],
        [5.27, 266.57, 0.31]
      ]),
      links: [
        { label: "ESA — JUICE Mission", url: "https://www.esa.int/Science_Exploration/Space_Science/Juice" },
        { label: "維基百科 — 木星冰月探测器", url: "https://zh.wikipedia.org/wiki/木星冰月探测器" }
      ]
    },
    {
      id: "parker_solar_probe",
      name: "帕克太陽探測器",
      enName: "Parker Solar Probe",
      agency: "NASA / APL",
      launchDate: "2018-08-12",
      status: "近距日冕科學軌道中",
      mode: "heliocentric_orbit",
      orbitStartDate: "2024-11-06",
      hostId: null,
      distanceSunAU: 0.42,
      eclipticLonDeg: 184.0,
      eclipticLatDeg: 2.8,
      speedKms: 192.2,
      semiMajorAxisAU: 0.388,
      eccentricity: 0.881,
      inclinationDeg: 3.39,
      longitudeOfAscendingNodeDeg: 162.0,
      argumentOfPerihelionDeg: 339.94,
      meanLongitudeJ2000Deg: 258.53,
      orbitalPeriodDays: 88.0,
      boundRadiusDisplay: null,
      targetSummary: "反覆穿越太陽外層日冕（近日點僅約 0.046 AU）",
      currentLocationText: "極扁日心科學軌道（0.046–0.73 AU，88 天一週）",
      summary:
        "人類製造速度最快的太空船；歷經七次金星重力助推（最終次於 2024 年 11 月）後進入 88 天最終科學軌道，於 2024 年 12 月創下距太陽僅 0.046 AU、時速近 69 萬公里（192.2 km/s）紀錄。",
      trajectoryTimeline: [
        { date: "2018-08-12", rAU: 1.013, lonDeg: 319.0, latDeg: 0.0, speedKms: 34.0, event: "地球發射升空", intervalPhase: "降軌飛向太陽日冕" },
        { date: "2018-11-05", rAU: 0.166, lonDeg: 85.0, latDeg: -2.1, speedKms: 95.0, event: "首次近日點飛越日冕", intervalPhase: "金星助推逐步壓低近日點" },
        { date: "2020-07-11", rAU: 0.723, lonDeg: 285.0, latDeg: -2.8, speedKms: 42.0, event: "第三次金星重力助推", intervalPhase: "持續縮減日心軌道半長軸" },
        { date: "2023-08-21", rAU: 0.722, lonDeg: 315.0, latDeg: -3.0, speedKms: 40.0, event: "第六次金星重力助推", intervalPhase: "邁向最終日冕近掠軌道" },
        { date: "2024-11-06", rAU: 0.728, lonDeg: 321.94, latDeg: -3.08, speedKms: 36.2, event: "第七次（最終）金星助推完成", intervalPhase: "近距日冕科學軌道（88 天週期）" }
      ],
      trajectoryWaypointsAU: makeHeliocentricWaypoints([
        [0.73, 322, -3.1],
        [0.28, 52, -1.2],
        [0.046, 142, 1.3],
        [0.35, 235, 3.0],
        [0.73, 322, -3.1]
      ]),
      links: [
        { label: "NASA Science — Parker Solar Probe", url: "https://science.nasa.gov/mission/parker-solar-probe/" },
        { label: "維基百科 — 帕克太阳探测器", url: "https://zh.wikipedia.org/wiki/帕克太阳探测器" }
      ]
    },
    {
      id: "jwst",
      name: "韋伯太空望遠鏡",
      enName: "James Webb Space Telescope",
      agency: "NASA / ESA / CSA",
      launchDate: "2021-12-25",
      status: "日地 L2 暈軌道觀測中",
      mode: "l2_earth",
      l2StartDate: "2022-01-24",
      hostId: "earth",
      distanceSunAU: 1.01,
      eclipticLonDeg: 72.5,
      eclipticLatDeg: 0.1,
      speedKms: 30.1,
      semiMajorAxisAU: 1.01,
      eccentricity: 0.0167,
      inclinationDeg: 0.0,
      orbitalPeriodDays: 365.25636,
      boundRadiusDisplay: 1.38,
      targetSummary: "日地拉格朗日 L2 點紅外線深空天文觀測",
      currentLocationText: "距地球外側約 150 萬公里（日地 L2 點，隨地球公轉）",
      summary:
        "迄今口徑最大、靈敏度最高的太空紅外線望遠鏡，2021 年底發射並於 2022 年 1 月抵達距地球背陽側約 150 萬公里的日地 L2 點暈軌道，持續觀測早期宇宙與系外行星大氣。",
      trajectoryTimeline: [
        { date: "2021-12-25", rAU: 0.984, lonDeg: 93.1, latDeg: 0.0, speedKms: 30.8, event: "地球發射升空", intervalPhase: "前往日地 L2 點途中" },
        { date: "2022-01-24", rAU: 0.994, lonDeg: 123.67, latDeg: 0.05, speedKms: 30.1, event: "抵達日地 L2 暈軌道", intervalPhase: "日地 L2 暈軌道觀測中" }
      ],
      trajectoryWaypointsAU: makeHeliocentricWaypoints([
        [0.984, 93.1, 0.0],
        [0.99, 108.0, 0.03],
        [0.994, 123.67, 0.05]
      ]),
      links: [
        { label: "NASA Science — Webb", url: "https://science.nasa.gov/mission/webb/" },
        { label: "維基百科 — 詹姆斯·韦伯太空望远镜", url: "https://zh.wikipedia.org/wiki/詹姆斯·韦伯太空望远镜" }
      ]
    },
    {
      id: "iss",
      name: "國際太空站",
      enName: "International Space Station",
      agency: "NASA / Roscosmos / ESA / JAXA / CSA",
      launchDate: "1998-11-20",
      status: "近地軌道載人運行中",
      mode: "bound_orbit",
      hostId: "earth",
      distanceSunAU: 1.0,
      eclipticLonDeg: 73.0,
      eclipticLatDeg: 0.0,
      speedKms: 7.66,
      semiMajorAxisAU: null,
      eccentricity: 0.0005,
      inclinationDeg: 51.6,
      orbitalPeriodDays: 0.0643,
      boundRadiusDisplay: 1.18,
      targetSummary: "約 408 公里高度近地軌道微重力實驗平台",
      currentLocationText: "環繞地球近地軌道（約 408 km 高度，每 92.6 分鐘繞行一圈）",
      summary:
        "人類在近地軌道營運規模最大的模組化載人太空實驗室，每 24 小時繞行地球約 15.5 圈，為深空載人任務累積微重力醫學與生命維持技術。",
      trajectoryWaypointsAU: makeHeliocentricWaypoints([
        [1.0, 73, 0]
      ]),
      links: [
        { label: "NASA — International Space Station", url: "https://www.nasa.gov/international-space-station/" },
        { label: "維基百科 — 国际空间站", url: "https://zh.wikipedia.org/wiki/国际空间站" }
      ]
    }
  ];

  var bodyIndex = {
    sun: sun
  };
  for (var pi = 0; pi < planets.length; pi++) {
    bodyIndex[planets[pi].id] = planets[pi];
  }
  for (var di = 0; di < dwarfPlanets.length; di++) {
    bodyIndex[dwarfPlanets[di].id] = dwarfPlanets[di];
  }

  /**
   * Compute 3D heliocentric ecliptic position (AU) for a planet, dwarf planet,
   * or heliocentric-orbit spacecraft at `epochJD + daysSinceEpoch`.
   */
  function computeBodyPositionAU(body, daysSinceEpoch) {
    if (!body || body.id === "sun" || !body.semiMajorAxisAU || !body.orbitalPeriodDays) {
      return { x: 0, y: 0, z: 0, rAU: 0, lonDeg: 0, latDeg: 0 };
    }

    var dtEpoch = typeof daysSinceEpoch === "number" && isFinite(daysSinceEpoch) ? daysSinceEpoch : 0;
    var jd = EPOCH_JD + dtEpoch;
    var daysFromJ2000 = jd - J2000_JD;

    var a = body.semiMajorAxisAU;
    var e = body.eccentricity || 0;
    var nDegPerDay = 360.0 / body.orbitalPeriodDays;
    var meanLonDeg = (body.meanLongitudeJ2000Deg || 0) + nDegPerDay * daysFromJ2000;
    var varpiDeg = (body.longitudeOfAscendingNodeDeg || 0) + (body.argumentOfPerihelionDeg || 0);
    var meanAnomalyRad = normalizeDeg(meanLonDeg - varpiDeg) * DEG_TO_RAD;

    var E = solveKepler(meanAnomalyRad, e);
    var xOrb = a * (Math.cos(E) - e);
    var yOrb = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);

    var ecl = perifocalToEcliptic3D(xOrb, yOrb, body);
    var rAU = Math.sqrt(ecl.x * ecl.x + ecl.y * ecl.y + ecl.z * ecl.z);
    var lonDeg = normalizeDeg(Math.atan2(ecl.yEcl, ecl.xEcl) * RAD_TO_DEG);
    var latDeg = rAU > 0 ? Math.asin(Math.max(-1, Math.min(1, ecl.zEcl / rAU))) * RAD_TO_DEG : 0;

    return {
      x: ecl.x,
      y: ecl.y,
      z: ecl.z,
      rAU: rAU,
      lonDeg: lonDeg,
      latDeg: latDeg
    };
  }

  /**
   * Sample full 3D tilted orbital path in AU for a planet, dwarf planet, or
   * heliocentric-orbit spacecraft.
   */
  function computeOrbitSamplesAU(body, segments) {
    if (!body || body.id === "sun" || !body.semiMajorAxisAU) {
      return [];
    }
    var count = typeof segments === "number" && segments >= 16 ? Math.floor(segments) : 160;
    var a = body.semiMajorAxisAU;
    var e = body.eccentricity || 0;
    var bFactor = Math.sqrt(Math.max(0, 1 - e * e));
    var points = [];

    for (var s = 0; s <= count; s++) {
      var E = (s / count) * Math.PI * 2;
      var xOrb = a * (Math.cos(E) - e);
      var yOrb = a * bFactor * Math.sin(E);
      var ecl = perifocalToEcliptic3D(xOrb, yOrb, body);
      points.push({
        x: ecl.x,
        y: ecl.y,
        z: ecl.z
      });
    }
    return points;
  }

  function resolveHostPositionAU(hostId, daysSinceEpoch, bodyPosMap) {
    if (bodyPosMap && hostId && bodyPosMap[hostId]) {
      return bodyPosMap[hostId];
    }
    if (hostId && bodyIndex[hostId]) {
      return computeBodyPositionAU(bodyIndex[hostId], daysSinceEpoch);
    }
    return { x: 0, y: 0, z: 0, rAU: 0, lonDeg: 0, latDeg: 0 };
  }

  // Precompute JD timestamps on spacecraft timelines and configure solar-gravity coast caches
  var probeRuntimeCache = {};
  for (var si = 0; si < spacecraft.length; si++) {
    var pr = spacecraft[si];
    pr.launchJD = isoToJD(pr.launchDate);
    pr.boundStartJD = pr.boundStartDate ? isoToJD(pr.boundStartDate) : null;
    pr.orbitStartJD = pr.orbitStartDate ? isoToJD(pr.orbitStartDate) : null;
    pr.l2StartJD = pr.l2StartDate ? isoToJD(pr.l2StartDate) : null;
    if (pr.trajectoryTimeline && pr.trajectoryTimeline.length > 0) {
      for (var ki = 0; ki < pr.trajectoryTimeline.length; ki++) {
        pr.trajectoryTimeline[ki].jd = isoToJD(pr.trajectoryTimeline[ki].date);
      }
    }
    if (pr.mode === "heliocentric_escape" && pr.trajectoryTimeline && pr.trajectoryTimeline.length > 0) {
      var lastKf = pr.trajectoryTimeline[pr.trajectoryTimeline.length - 1];
      var r0Km = lastKf.rAU * AU_KM;
      var v0 = lastKf.speedKms || pr.speedKms || 0;
      var vInfSq = v0 * v0 - (2 * MU_SOLAR_KM3_S2) / r0Km;
      probeRuntimeCache[pr.id] = {
        lastKf: lastKf,
        vInfSq: vInfSq,
        checkpoints: { 0: lastKf.rAU },
        days: { 0: lastKf.rAU }
      };
    }
  }

  function drdtAUperDay(rAU, vInfSq) {
    var rKm = Math.max(0.1 * AU_KM, rAU * AU_KM);
    var vSq = vInfSq + (2 * MU_SOLAR_KM3_S2) / rKm;
    var vKms = Math.sqrt(Math.max(0, vSq));
    return (vKms * SECONDS_PER_DAY) / AU_KM;
  }

  function rk4StepAU(rAU, dtDays, vInfSq) {
    if (dtDays <= 0) {
      return rAU;
    }
    var k1 = drdtAUperDay(rAU, vInfSq);
    var k2 = drdtAUperDay(rAU + 0.5 * dtDays * k1, vInfSq);
    var k3 = drdtAUperDay(rAU + 0.5 * dtDays * k2, vInfSq);
    var k4 = drdtAUperDay(rAU + dtDays * k3, vInfSq);
    return rAU + (dtDays / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
  }

  /**
   * Integrate solar-gravity hyperbolic coast r(t) with fixed <= 30-day RK4 substeps,
   * caching 30-day milestones and integer days for fast repeated lookups.
   */
  function integrateEscapeCoastAU(probeId, deltaDays) {
    var cache = probeRuntimeCache[probeId];
    if (!cache) {
      return { rAU: 1, speedKms: 0 };
    }
    var clampedDelta = Math.max(0, Math.min(deltaDays, 365250));
    var intDay = Math.floor(clampedDelta);
    var fracDay = clampedDelta - intDay;

    var rInt = cache.days[intDay];
    if (typeof rInt !== "number") {
      var stepSize = 30;
      var checkpointDay = Math.floor(intDay / stepSize) * stepSize;
      // Walk backward to nearest cached 30-day checkpoint
      var cDay = checkpointDay;
      while (cDay > 0 && typeof cache.checkpoints[cDay] !== "number") {
        cDay -= stepSize;
      }
      var rCurr = cache.checkpoints[cDay];
      if (typeof rCurr !== "number") {
        cDay = 0;
        rCurr = cache.lastKf.rAU;
      }
      while (cDay < checkpointDay) {
        rCurr = rk4StepAU(rCurr, stepSize, cache.vInfSq);
        cDay += stepSize;
        cache.checkpoints[cDay] = rCurr;
      }
      var rem = intDay - checkpointDay;
      rInt = rem > 0 ? rk4StepAU(rCurr, rem, cache.vInfSq) : rCurr;
      cache.days[intDay] = rInt;
    }

    var rFinal = fracDay > 0 ? rk4StepAU(rInt, fracDay, cache.vInfSq) : rInt;
    var rKm = Math.max(0.1 * AU_KM, rFinal * AU_KM);
    var speedKms = Math.sqrt(Math.max(0, cache.vInfSq + (2 * MU_SOLAR_KM3_S2) / rKm));
    return { rAU: rFinal, speedKms: speedKms };
  }

  function interpolateTimeline(timeline, jd) {
    var first = timeline[0];
    var last = timeline[timeline.length - 1];
    if (jd <= first.jd) {
      return {
        rAU: first.rAU,
        lonDeg: normalizeDeg(first.lonDeg),
        latDeg: first.latDeg,
        speedKms: first.speedKms || 0,
        phaseText: first.intervalPhase || first.event || ""
      };
    }
    if (jd >= last.jd) {
      return {
        rAU: last.rAU,
        lonDeg: normalizeDeg(last.lonDeg),
        latDeg: last.latDeg,
        speedKms: last.speedKms || 0,
        phaseText: last.intervalPhase || last.event || ""
      };
    }
    var idx = 0;
    for (var i = 0; i < timeline.length - 1; i++) {
      if (jd >= timeline[i].jd && jd <= timeline[i + 1].jd) {
        idx = i;
        break;
      }
    }
    var k0 = timeline[idx];
    var k1 = timeline[idx + 1];
    var span = k1.jd - k0.jd;
    var u = span > 0 ? (jd - k0.jd) / span : 0;

    var rAU = k0.rAU + (k1.rAU - k0.rAU) * u;
    var dLon = ((k1.lonDeg - k0.lonDeg + 540) % 360) - 180;
    var lonDeg = normalizeDeg(k0.lonDeg + dLon * u);
    var latDeg = k0.latDeg + (k1.latDeg - k0.latDeg) * u;
    var speedKms = (k0.speedKms || 0) + ((k1.speedKms || k0.speedKms || 0) - (k0.speedKms || 0)) * u;
    var phaseText = u < 0.04 ? (k0.event || k0.intervalPhase || "") : (k0.intervalPhase || k0.event || "");

    return {
      rAU: rAU,
      lonDeg: lonDeg,
      latDeg: latDeg,
      speedKms: speedKms,
      phaseText: phaseText
    };
  }

  /**
   * Compute 3D AU position, speed, and mission phase for a spacecraft at `epochJD + daysSinceEpoch`.
   * Always returns `{ active, x, y, z, rAU, lonDeg, latDeg, speedKms, phaseText, hostId, boundRadiusDisplay }`.
   */
  function computeSpacecraftPositionAU(probe, daysSinceEpoch, bodyPosMap) {
    var dt = typeof daysSinceEpoch === "number" && isFinite(daysSinceEpoch) ? daysSinceEpoch : 0;

    if (!probe) {
      return {
        active: false,
        x: 0,
        y: 0,
        z: 0,
        rAU: 0,
        lonDeg: 0,
        latDeg: 0,
        speedKms: 0,
        phaseText: "尚未發射",
        hostId: null,
        boundRadiusDisplay: null
      };
    }

    var jd = EPOCH_JD + dt;
    if (probe.launchJD !== null && jd < probe.launchJD) {
      return {
        active: false,
        x: 0,
        y: 0,
        z: 0,
        rAU: 0,
        lonDeg: 0,
        latDeg: 0,
        speedKms: 0,
        phaseText: "尚未發射",
        hostId: null,
        boundRadiusDisplay: null
      };
    }

    var timeline = probe.trajectoryTimeline;
    var hasTimeline = timeline && timeline.length > 0;
    var lastKf = hasTimeline ? timeline[timeline.length - 1] : null;

    // 1. Escaping deep-space probes (Voyager 1/2, New Horizons, Pioneer 10)
    if (probe.mode === "heliocentric_escape" && hasTimeline) {
      if (jd <= lastKf.jd) {
        var tlPos = interpolateTimeline(timeline, jd);
        var eclTl = sphericalToEcliptic3D(tlPos.rAU, tlPos.lonDeg, tlPos.latDeg);
        return {
          active: true,
          x: eclTl.x,
          y: eclTl.y,
          z: eclTl.z,
          rAU: eclTl.rAU,
          lonDeg: eclTl.lonDeg,
          latDeg: eclTl.latDeg,
          speedKms: tlPos.speedKms,
          phaseText: tlPos.phaseText,
          hostId: null,
          boundRadiusDisplay: null
        };
      }
      var coast = integrateEscapeCoastAU(probe.id, jd - lastKf.jd);
      var eclCoast = sphericalToEcliptic3D(coast.rAU, lastKf.lonDeg, lastKf.latDeg);
      return {
        active: true,
        x: eclCoast.x,
        y: eclCoast.y,
        z: eclCoast.z,
        rAU: eclCoast.rAU,
        lonDeg: eclCoast.lonDeg,
        latDeg: eclCoast.latDeg,
        speedKms: coast.speedKms,
        phaseText: lastKf.intervalPhase || probe.status,
        hostId: null,
        boundRadiusDisplay: null
      };
    }

    // 2. Probes that cruise via trajectoryTimeline before entering bound_orbit / l2_earth / final heliocentric_orbit
    if (hasTimeline && jd < lastKf.jd) {
      var cruise = interpolateTimeline(timeline, jd);
      var eclCruise = sphericalToEcliptic3D(cruise.rAU, cruise.lonDeg, cruise.latDeg);
      return {
        active: true,
        x: eclCruise.x,
        y: eclCruise.y,
        z: eclCruise.z,
        rAU: eclCruise.rAU,
        lonDeg: eclCruise.lonDeg,
        latDeg: eclCruise.latDeg,
        speedKms: cruise.speedKms,
        phaseText: cruise.phaseText,
        hostId: null,
        boundRadiusDisplay: null
      };
    }

    // 3. Switch to bound orbit around host planet once boundStartJD is reached (e.g. Juno, Europa Clipper, JUICE)
    if (probe.boundStartJD !== null && jd >= probe.boundStartJD) {
      var jHostId = probe.hostId || "jupiter";
      var jHostPos = resolveHostPositionAU(jHostId, dt, bodyPosMap);
      var jPeriod = probe.orbitalPeriodDays && probe.mode === "bound_orbit" ? probe.orbitalPeriodDays : 14.0;
      var jTheta = ((dt / jPeriod) * Math.PI * 2) % (Math.PI * 2);
      var jIncDeg = probe.id === "juno" ? 90.0 : 2.5;
      var jIncRad = jIncDeg * DEG_TO_RAD;
      var jLocalR_AU = 0.012;
      var jlx = jLocalR_AU * Math.cos(jTheta);
      var jly = jLocalR_AU * Math.sin(jTheta) * Math.sin(jIncRad);
      var jlz = -jLocalR_AU * Math.sin(jTheta) * Math.cos(jIncRad);
      var jbx = jHostPos.x + jlx;
      var jby = jHostPos.y + jly;
      var jbz = jHostPos.z + jlz;
      var jbr = Math.sqrt(jbx * jbx + jby * jby + jbz * jbz);
      return {
        active: true,
        x: jbx,
        y: jby,
        z: jbz,
        rAU: jbr,
        lonDeg: normalizeDeg(Math.atan2(-jbz, jbx) * RAD_TO_DEG),
        latDeg: jbr > 0 ? Math.asin(Math.max(-1, Math.min(1, jby / jbr))) * RAD_TO_DEG : 0,
        speedKms: probe.id === "juno" ? 57.8 : 14.2,
        phaseText: (lastKf && lastKf.intervalPhase) || probe.status,
        hostId: jHostId,
        boundRadiusDisplay: probe.boundRadiusDisplay || 3.2
      };
    }

    // 4. Parker Solar Probe final 88-day heliocentric science orbit (after Nov 2024 Venus #7)
    if (probe.mode === "heliocentric_orbit" && probe.semiMajorAxisAU && probe.orbitalPeriodDays) {
      var orbPos = computeBodyPositionAU(probe, dt);
      var rKm = Math.max(0.02 * AU_KM, orbPos.rAU * AU_KM);
      var aKm = probe.semiMajorAxisAU * AU_KM;
      var visVivaSq = MU_SOLAR_KM3_S2 * (2 / rKm - 1 / aKm);
      var orbSpeed = Math.sqrt(Math.max(0, visVivaSq));
      return {
        active: true,
        x: orbPos.x,
        y: orbPos.y,
        z: orbPos.z,
        rAU: orbPos.rAU,
        lonDeg: orbPos.lonDeg,
        latDeg: orbPos.latDeg,
        speedKms: orbSpeed,
        phaseText: (lastKf && lastKf.intervalPhase) || probe.status,
        hostId: null,
        boundRadiusDisplay: null
      };
    }

    // 4. Sun-Earth L2 (JWST after 2022-01-24)
    if (probe.mode === "l2_earth") {
      var earthPos = resolveHostPositionAU(probe.hostId || "earth", dt, bodyPosMap);
      var earthR = Math.sqrt(earthPos.x * earthPos.x + earthPos.y * earthPos.y + earthPos.z * earthPos.z) || 1;
      var l2OffsetAU = 0.01003; // ~1.5 million km outward along Sun-Earth line
      var scale = (earthR + l2OffsetAU) / earthR;
      var haloPhase = (dt / 180.0) * Math.PI * 2;
      var hx = earthPos.x * scale;
      var hy = earthPos.y * scale + 0.002 * Math.sin(haloPhase);
      var hz = earthPos.z * scale;
      var r = Math.sqrt(hx * hx + hy * hy + hz * hz);
      return {
        active: true,
        x: hx,
        y: hy,
        z: hz,
        rAU: r,
        lonDeg: normalizeDeg(Math.atan2(-hz, hx) * RAD_TO_DEG),
        latDeg: r > 0 ? Math.asin(Math.max(-1, Math.min(1, hy / r))) * RAD_TO_DEG : 0,
        speedKms: probe.speedKms || 30.1,
        phaseText: (lastKf && lastKf.intervalPhase) || probe.status,
        hostId: probe.hostId || "earth",
        boundRadiusDisplay: probe.boundRadiusDisplay || 1.38
      };
    }

    // 5. Bound orbit around host planet (ISS around Earth; Juno, Europa Clipper, JUICE after arrival at Jupiter)
    var hostId = probe.hostId || "earth";
    var hostPos = resolveHostPositionAU(hostId, dt, bodyPosMap);
    var period = probe.orbitalPeriodDays || (hostId === "jupiter" ? 33.0 : 1.0);
    var theta = ((dt / period) * Math.PI * 2) % (Math.PI * 2);
    var incDeg = probe.id === "juno" ? 90.0 : (probe.id === "iss" ? 51.6 : 2.5);
    var incRad = incDeg * DEG_TO_RAD;
    var localR_AU = hostId === "jupiter" ? 0.012 : 0.0015;
    var lx = localR_AU * Math.cos(theta);
    var ly = localR_AU * Math.sin(theta) * Math.sin(incRad);
    var lz = -localR_AU * Math.sin(theta) * Math.cos(incRad);

    var bx = hostPos.x + lx;
    var by = hostPos.y + ly;
    var bz = hostPos.z + lz;
    var br = Math.sqrt(bx * bx + by * by + bz * bz);

    var boundPhase = probe.id === "iss"
      ? "近地軌道載人運行中"
      : ((lastKf && lastKf.intervalPhase) || probe.status);

    return {
      active: true,
      x: bx,
      y: by,
      z: bz,
      rAU: br,
      lonDeg: normalizeDeg(Math.atan2(-bz, bx) * RAD_TO_DEG),
      latDeg: br > 0 ? Math.asin(Math.max(-1, Math.min(1, by / br))) * RAD_TO_DEG : 0,
      speedKms: probe.speedKms || (hostId === "jupiter" ? 45.0 : 7.66),
      phaseText: boundPhase,
      hostId: hostId,
      boundRadiusDisplay: probe.boundRadiusDisplay || (hostId === "jupiter" ? 3.2 : 1.18)
    };
  }

  globalScope.SolarApp = globalScope.SolarApp || {};
  globalScope.SolarApp.DATA = {
    epoch: EPOCH_ISO,
    epochJD: EPOCH_JD,
    sun: sun,
    planets: planets,
    dwarfPlanets: dwarfPlanets,
    kuiperBelt: kuiperBelt,
    spacecraft: spacecraft,
    computeBodyPositionAU: computeBodyPositionAU,
    computeOrbitSamplesAU: computeOrbitSamplesAU,
    computeSpacecraftPositionAU: computeSpacecraftPositionAU
  };
})(typeof window !== "undefined" ? window : globalThis);
