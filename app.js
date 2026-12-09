/* =========================================================
   Sourcing Studio — app
   정적 웹앱. 서버 없음. 모든 수정은 localStorage 에만 저장됩니다.
   ========================================================= */
(function () {
  'use strict';

  /* ---------------------------------------------------------
     상수
     --------------------------------------------------------- */
  var LS_PRODUCTS = 'ss.products.v2';
  var LS_CALC = 'ss.calc.v2';

  var STATUS = {
    review: { label: '번역 검수대기', cls: 'st-review' },
    image:  { label: '이미지 작업',   cls: 'st-image' },
    ready:  { label: '등록준비',      cls: 'st-ready' }
  };
  var STATUS_ORDER = ['review', 'image', 'ready'];

  // 배대지 무게 구간 (원)
  var TIERS = [
    { max: 10, price: 22000 },
    { max: 20, price: 35000 },
    { max: 30, price: 51000 },
    { max: 40, price: 65000 }
  ];
  var TIER_STEP_OVER = 15000; // 40kg 초과 10kg당

  var MARKETS = [
    { name: '쿠팡',           fee: 10.9 },
    { name: '스마트스토어',   fee: 3.4 },
    { name: '11번가',         fee: 12 },
    { name: '지마켓',         fee: 13 },
    { name: '옥션',           fee: 13 }
  ];

  var RISK_TAGS = ['전원·배터리(KC)', '아동용', '브랜드 의심', '식품 접촉', '디자인 IP'];

  var wonFmt = new Intl.NumberFormat('ko-KR');
  var numFmt = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });

  function won(n) {
    if (!isFinite(n)) return '—';
    return wonFmt.format(Math.round(n)) + '원';
  }
  function pct(n) {
    if (!isFinite(n)) return '—';
    return (Math.round(n * 10) / 10) + '%';
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function roundTo(n, unit) {
    if (!unit) return Math.round(n);
    return Math.ceil(n / unit) * unit;
  }
  function uid(prefix) {
    return (prefix || 'ITEM') + '-' + Math.random().toString(36).slice(2, 7).toUpperCase();
  }

  /* ---------------------------------------------------------
     데모 데이터 (전부 가상 샘플, 실제 거래·계정 정보 없음)
     --------------------------------------------------------- */
  function demoProducts() {
    return [
      {
        id: 'DEMO-1001', collectedAt: '2026-12-09 22:14', sourceSite: '타오바오',
        url: 'https://example.com/item/1001',
        cnTitle: '冬季加厚骑行保暖手套 触屏防风防水 加绒摩托车手套',
        priceCny: 19.9, weightKg: 0.35,
        koTitle: '겨울 라이딩 방한 장갑 터치·방수 (기모 안감)',
        category: '스포츠/레저 > 자전거 > 장갑',
        tags: ['방한장갑', '라이딩장갑', '터치장갑', '오토바이', '겨울용품'],
        options: [
          { cn: '黑色/加绒款', ko: '블랙 / 기모 안감', priceCny: 19.9 },
          { cn: '藏青/加绒款', ko: '네이비 / 기모 안감', priceCny: 21.5 },
          { cn: '灰色/常规款', ko: '그레이 / 기본형', priceCny: 17.9 }
        ],
        risk: [], status: 'review'
      },
      {
        id: 'DEMO-1002', collectedAt: '2026-12-09 21:58', sourceSite: '타오바오',
        url: 'https://example.com/item/1002',
        cnTitle: '厨房水槽过滤网 硅胶洗碗池沥水篮 防堵大容量',
        priceCny: 8.8, weightKg: 0.12,
        koTitle: '주방 싱크대 거름망 실리콘 대용량 물빠짐 바구니',
        category: '주방용품 > 싱크대용품 > 거름망',
        tags: ['싱크대거름망', '주방정리', '실리콘', '물빠짐'],
        options: [
          { cn: '灰色大号', ko: '그레이 대형', priceCny: 8.8 },
          { cn: '灰色中号', ko: '그레이 중형', priceCny: 7.2 }
        ],
        risk: [], status: 'review'
      },
      {
        id: 'DEMO-1003', collectedAt: '2026-12-09 21:31', sourceSite: '알리익스프레스',
        url: 'https://example.com/item/1003',
        cnTitle: '汽车除雪铲 伸缩除冰刮雪刷 车用冬季清洁工具',
        priceCny: 26.5, weightKg: 0.7,
        koTitle: '차량용 눈 제거 스크레이퍼 겸 브러시 (길이 조절)',
        category: '자동차용품 > 세차/관리 > 스크레이퍼',
        tags: ['제설브러시', '차량 눈제거', '성에제거', '겨울차량'],
        options: [
          { cn: '黑色', ko: '블랙', priceCny: 26.5 },
          { cn: '红色', ko: '레드', priceCny: 26.5 }
        ],
        risk: [], status: 'image'
      },
      {
        id: 'DEMO-1004', collectedAt: '2026-12-09 20:47', sourceSite: '타오바오',
        url: 'https://example.com/item/1004',
        cnTitle: '桌面理线夹 数据线收纳固定夹 硅胶免打孔',
        priceCny: 3.6, weightKg: 0.05,
        koTitle: '데스크 케이블 정리 클립 6P (실리콘·접착식)',
        category: '생활/건강 > 수납/정리 > 케이블정리',
        tags: ['케이블정리', '데스크정리', '선정리', '실리콘'],
        options: [
          { cn: '白色6个装', ko: '화이트 6개입', priceCny: 3.6 },
          { cn: '黑色6个装', ko: '블랙 6개입', priceCny: 3.6 }
        ],
        risk: [], status: 'ready'
      },
      {
        id: 'DEMO-1005', collectedAt: '2026-12-09 20:12', sourceSite: '타오바오',
        url: 'https://example.com/item/1005',
        cnTitle: '户外露营折叠小桌 铝合金便携野餐桌 轻量化',
        priceCny: 34.9, weightKg: 1.4,
        koTitle: '캠핑 접이식 미니 테이블 알루미늄 경량 (가방 포함)',
        category: '스포츠/레저 > 캠핑 > 테이블',
        tags: ['캠핑테이블', '접이식테이블', '경량', '야외'],
        options: [
          { cn: '银色', ko: '실버', priceCny: 34.9 },
          { cn: '黑色', ko: '블랙', priceCny: 36.9 }
        ],
        risk: [], status: 'image'
      },
      {
        id: 'DEMO-1006', collectedAt: '2026-12-09 19:40', sourceSite: '알리익스프레스',
        url: 'https://example.com/item/1006',
        cnTitle: 'USB充电氛围灯 LED小夜灯 触摸调光桌面灯',
        priceCny: 12.9, weightKg: 0.3,
        koTitle: 'USB 충전 무드등 LED 무선 스탠드 (터치 3단 밝기)',
        category: '가전/디지털 > 조명 > 무드등',
        tags: ['무드등', 'LED'],
        options: [
          { cn: '白色 充电款', ko: '화이트 / 충전식', priceCny: 12.9 },
          { cn: '黑色 电池款', ko: '블랙 / 건전지식', priceCny: 11.5 }
        ],
        risk: ['전원·배터리(KC)'], status: 'review'
      },
      {
        id: 'DEMO-1007', collectedAt: '2026-12-09 18:55', sourceSite: '타오바오',
        url: 'https://example.com/item/1007',
        cnTitle: '厨房置物架免打孔调料收纳架 台面多层整理',
        priceCny: 15.6, weightKg: 0.9,
        koTitle: '주방 조미료 양념 선반 2단 (무타공·부착식)',
        category: '주방용품 > 선반/정리 > 양념선반',
        tags: ['주방선반', '양념정리', '무타공', '2단'],
        options: [
          { cn: '白色两层', ko: '화이트 2단', priceCny: 15.6 },
          { cn: '白色三层', ko: '화이트 3단', priceCny: 19.8 }
        ],
        risk: [], status: 'ready'
      },
      {
        id: 'DEMO-1008', collectedAt: '2026-12-09 17:22', sourceSite: '타오바오',
        url: 'https://example.com/item/1008',
        cnTitle: '宠物粘毛器 可撕式滚筒 猫狗毛清理神器',
        priceCny: 9.9, weightKg: 0.2,
        koTitle: '반려동물 털 제거 롤러 점착식 (교체 테이프 포함)',
        category: '',
        tags: ['반려동물', '털제거', '롤클리너', '점착'],
        options: [
          { cn: '1个滚筒+3卷纸', ko: '롤러 1개 + 테이프 3롤', priceCny: 9.9 }
        ],
        risk: [], status: 'review'
      },
      {
        id: 'DEMO-1009', collectedAt: '2026-12-09 16:08', sourceSite: '알리익스프레스',
        url: 'https://example.com/item/1009',
        cnTitle: '儿童围巾 秋冬保暖针织毛线围脖 男女童',
        priceCny: 11.2, weightKg: 0.15,
        koTitle: '아동용 겨울 니트 목도리 (남아·여아)',
        category: '패션의류 > 아동 > 목도리',
        tags: ['아동목도리', '니트목도리', '겨울', '키즈'],
        options: [
          { cn: '红色', ko: '레드', priceCny: 11.2 },
          { cn: '蓝色', ko: '블루', priceCny: 11.2 }
        ],
        risk: ['아동용'], status: 'review'
      },
      {
        id: 'DEMO-1010', collectedAt: '2026-12-09 15:35', sourceSite: '타오바오',
        url: 'https://example.com/item/1010',
        cnTitle: '旅行收纳袋套装 压缩整理袋 衣物分装 防水',
        priceCny: 22.4, weightKg: 0.45,
        koTitle: '여행용 압축 수납 파우치 세트 7종 (방수)',
        category: '가방/잡화 > 여행용품 > 수납파우치',
        tags: ['여행파우치', '압축수납', '여행용품', '방수'],
        options: [
          { cn: '灰色7件套', ko: '그레이 7종 세트', priceCny: 22.4 },
          { cn: '藏青7件套', ko: '네이비 7종 세트', priceCny: 22.4 }
        ],
        risk: [], status: 'image'
      }
    ];
  }

  /* ---------------------------------------------------------
     상태
     --------------------------------------------------------- */
  var state = {
    products: [],
    selectedId: null,
    fromStorage: false,
    imgMode: 'side',
    view: 'inbox',
    filter: { q: '', status: 'all' },
    sort: 'recent',
    detailTab: 'translate',
    savedAt: null,
    uploads: {} // session only: id -> { cn, ko } dataURL
  };

  var calc = {
    cost: 19.9, rate: 195, weight: 0.35, extra: 1500,
    manualShip: false, ship: 22000, fee: 10.9, margin: 25, round: 100
  };

  /* ---------------------------------------------------------
     저장 / 불러오기
     --------------------------------------------------------- */
  function loadAll() {
    var raw = null;
    try { raw = localStorage.getItem(LS_PRODUCTS); } catch (e) { raw = null; }
    if (raw) {
      try {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length) {
          state.products = arr.map(normalize).filter(Boolean);
          state.savedAt = null;
          state.fromStorage = true;
          return;
        }
      } catch (e) { /* 손상된 값은 무시하고 데모로 시작 */ }
    }
    state.products = demoProducts();
  }

  function persist() {
    try {
      localStorage.setItem(LS_PRODUCTS, JSON.stringify(state.products));
      state.savedAt = new Date();
      renderSaveState();
      var hint = document.getElementById('savedHint');
      if (hint) hint.textContent = '자동 저장됨';
    } catch (e) {
      toast('저장 공간이 부족합니다. 내보내기로 백업해 두세요.', 'err');
    }
  }

  var persistTimer = null;
  function persistSoon() {
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(persist, 350);
  }

  function loadCalc() {
    var raw = null;
    try { raw = localStorage.getItem(LS_CALC); } catch (e) { raw = null; }
    if (!raw) return;
    try {
      var c = JSON.parse(raw);
      ['cost', 'rate', 'weight', 'extra', 'ship', 'fee', 'margin'].forEach(function (k) {
        if (typeof c[k] === 'number' && isFinite(c[k])) calc[k] = c[k];
      });
      if (typeof c.manualShip === 'boolean') calc.manualShip = c.manualShip;
      if (typeof c.round === 'number') calc.round = c.round;
    } catch (e) { /* 무시 */ }
  }
  function saveCalc() {
    try { localStorage.setItem(LS_CALC, JSON.stringify(calc)); } catch (e) { /* 무시 */ }
  }

  /* ---------------------------------------------------------
     정규화 (여러 입력 형식 허용)
     --------------------------------------------------------- */
  function toNum(v, d) {
    if (v === null || v === undefined || v === '') return d;
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : d;
  }
  function toList(v) {
    if (Array.isArray(v)) return v.map(function (x) { return String(x).trim(); }).filter(Boolean);
    if (typeof v === 'string' && v.trim()) {
      return v.split(/[|,]/).map(function (x) { return x.trim(); }).filter(Boolean);
    }
    return [];
  }
  function normalizeStatus(s) {
    s = String(s || '').toLowerCase().trim();
    if (/ready|등록준비|등록|done/.test(s)) return 'ready';
    if (/image|이미지/.test(s)) return 'image';
    return 'review';
  }
  function normalize(p) {
    if (!p || typeof p !== 'object') return null;
    var src = p.source || {};
    var ko = p.ko || {};
    var out = {
      id: String(p.id || uid()),
      collectedAt: p.collectedAt || p.collected_at || '',
      sourceSite: p.sourceSite || p.site || src.site || '',
      url: p.url || src.url || '',
      cnTitle: p.cnTitle || p.titleCn || p.title_cn || src.titleCn || src.title_cn || '',
      priceCny: toNum(p.priceCny != null ? p.priceCny : (p.price_cny != null ? p.price_cny : src.priceCny), 0),
      weightKg: toNum(p.weightKg != null ? p.weightKg : p.weight_kg, 0),
      koTitle: p.koTitle || p.titleKo || p.title_ko || ko.title || '',
      category: p.category || ko.category || '',
      tags: toList(p.tags || ko.tags),
      options: [],
      risk: toList(p.risk),
      status: normalizeStatus(p.status)
    };

    var cnList = toList(p.optionsCn || p.options_cn);
    var koList = toList(p.optionsKo || p.options_ko);
    var srcOpts = Array.isArray(src.options) ? src.options : null;
    var koOpts = Array.isArray(ko.options) ? ko.options : null;
    var flat = Array.isArray(p.options) ? p.options : null;

    if (flat && flat.length) {
      out.options = flat.map(function (o) {
        if (typeof o === 'string') return { cn: o, ko: '', priceCny: null };
        return {
          cn: o.cn || o.name_cn || o.nameCn || '',
          ko: o.ko || o.name_ko || o.nameKo || '',
          priceCny: o.priceCny != null ? toNum(o.priceCny, null) : null
        };
      });
    } else if ((srcOpts && srcOpts.length) || (koOpts && koOpts.length)) {
      // 내보낸 형식: source.options(원문·가격) + ko.options(번역) 를 cn 기준으로 맞춘다
      var usedIdx = [];
      out.options = (srcOpts || []).map(function (s) {
        var match = null, matchIdx = -1;
        (koOpts || []).forEach(function (k, idx) {
          if (usedIdx.indexOf(idx) !== -1) return;
          if (s && s.cn && k && k.cn === s.cn) { match = k; matchIdx = idx; }
        });
        if (!match) {
          (koOpts || []).forEach(function (k, idx) {
            if (matchIdx === -1 && usedIdx.indexOf(idx) === -1) { match = k; matchIdx = idx; }
          });
        }
        if (matchIdx !== -1) usedIdx.push(matchIdx);
        return {
          cn: (s && s.cn) || '',
          ko: (match && match.ko) || '',
          priceCny: s && s.priceCny != null ? toNum(s.priceCny, null) : null
        };
      });
      (koOpts || []).forEach(function (k, idx) {
        if (usedIdx.indexOf(idx) === -1) {
          out.options.push({ cn: (k && k.cn) || '', ko: (k && k.ko) || '', priceCny: null });
        }
      });
    } else {
      var n = Math.max(cnList.length, koList.length);
      for (var i = 0; i < n; i++) {
        out.options.push({ cn: cnList[i] || '', ko: koList[i] || '', priceCny: null });
      }
    }
    if (!out.options.length) out.options.push({ cn: '', ko: '', priceCny: null });

    if (!out.cnTitle && !out.koTitle) return null;
    return out;
  }

  /* ---------------------------------------------------------
     유틸: 배대지 / 가격
     --------------------------------------------------------- */
  function shipCost(kg) {
    kg = toNum(kg, 0);
    if (kg <= 0) return 0;
    for (var i = 0; i < TIERS.length; i++) {
      if (kg <= TIERS[i].max) return TIERS[i].price;
    }
    var over = Math.ceil((kg - TIERS[TIERS.length - 1].max) / 10);
    return TIERS[TIERS.length - 1].price + over * TIER_STEP_OVER;
  }
  function activeTierIndex(kg) {
    kg = toNum(kg, 0);
    for (var i = 0; i < TIERS.length; i++) if (kg <= TIERS[i].max) return i;
    return TIERS.length - 1;
  }
  function calcShip() {
    return calc.manualShip ? toNum(calc.ship, 0) : shipCost(calc.weight);
  }
  function priceBreakdown(opts) {
    var goods = toNum(opts.cost, 0) * toNum(opts.rate, 1);
    var ship = opts.ship;
    var etc = toNum(opts.extra, 0);
    var cost = goods + ship + etc;
    var feeRate = clamp(toNum(opts.fee, 0), 0, 95) / 100;
    var marginRate = clamp(toNum(opts.margin, 0), 0, 95) / 100;
    var denom = 1 - feeRate - marginRate;
    var raw = denom > 0.02 ? cost / denom : NaN;
    var price = isFinite(raw) ? roundTo(raw, opts.round) : NaN;
    var feeAmt = isFinite(price) ? price * feeRate : NaN;
    var profit = isFinite(price) ? price - feeAmt - cost : NaN;
    var actualMargin = isFinite(price) && price > 0 ? (profit / price) * 100 : NaN;
    return {
      goods: goods, ship: ship, etc: etc, cost: cost,
      price: price, feeAmt: feeAmt, profit: profit,
      margin: actualMargin, impossible: !isFinite(raw)
    };
  }
  function markupPrice(b) {
    // 기본 마크업 참고식: (상품 + 배대지) × 1.2 + 6,000 → 100원 올림
    return roundTo((b.goods + b.ship) * 1.2 + 6000, 100);
  }

  function productPrice(p) {
    var b = priceBreakdown({
      cost: p.priceCny, rate: calc.rate,
      ship: shipCost(p.weightKg), extra: calc.extra,
      fee: calc.fee, margin: calc.margin, round: calc.round
    });
    return b;
  }

  /* ---------------------------------------------------------
     목록 필터 / 정렬
     --------------------------------------------------------- */
  function filtered() {
    var q = state.filter.q.trim().toLowerCase();
    var st = state.filter.status;
    var arr = state.products.filter(function (p) {
      if (st !== 'all' && p.status !== st) return false;
      if (!q) return true;
      var hay = [p.id, p.cnTitle, p.koTitle, p.category, p.sourceSite]
        .concat(p.tags || []).join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    arr.sort(function (a, b) {
      if (state.sort === 'name') return (a.koTitle || a.cnTitle).localeCompare(b.koTitle || b.cnTitle, 'ko');
      if (state.sort === 'risk') {
        var d = (b.risk ? b.risk.length : 0) - (a.risk ? a.risk.length : 0);
        if (d) return d;
      }
      return String(b.collectedAt).localeCompare(String(a.collectedAt));
    });
    return arr;
  }
  function byId(id) {
    for (var i = 0; i < state.products.length; i++) if (state.products[i].id === id) return state.products[i];
    return null;
  }

  /* ---------------------------------------------------------
     이미지 목업 (외부 요청 없이 SVG 데이터 URI)
     --------------------------------------------------------- */
  var PALETTES = [
    ['#4f46e5', '#a5b4fc'], ['#0f766e', '#5eead4'], ['#b45309', '#fcd34d'],
    ['#9d174d', '#f9a8d4'], ['#1e40af', '#93c5fd'], ['#4d7c0f', '#bef264']
  ];
  function hash(str) {
    var h = 0;
    for (var i = 0; i < String(str).length; i++) h = (h * 31 + String(str).charCodeAt(i)) % 9973;
    return h;
  }
  function palette(id) { return PALETTES[hash(id) % PALETTES.length]; }

  function svgURI(svg) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function textWidth(s, size) {
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      w += (c > 0x2e80) ? 1 : 0.55;
    }
    return w * size;
  }
  function wrap(s, size, maxW, maxLines) {
    s = String(s || '');
    var lines = [], line = '';
    for (var i = 0; i < s.length; i++) {
      var next = line + s[i];
      if (textWidth(next, size) > maxW && line) {
        lines.push(line);
        line = s[i];
        if (lines.length === maxLines - 1) break;
      } else {
        line = next;
      }
    }
    if (line && lines.length < maxLines) lines.push(line);
    if (lines.length === maxLines && (lines.join('').length < s.length)) {
      lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
    }
    return lines;
  }

  function mockThumb(p, size) {
    var pal = palette(p.id);
    var ch = (p.koTitle || p.cnTitle || '?').trim().charAt(0);
    var s = size || 80;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="' + s + '" height="' + s + '">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + pal[1] + '"/><stop offset="1" stop-color="' + pal[0] + '"/></linearGradient></defs>' +
      '<rect width="80" height="80" rx="10" fill="url(#g)"/>' +
      '<circle cx="40" cy="34" r="15" fill="rgba(255,255,255,.34)"/>' +
      '<text x="40" y="68" text-anchor="middle" font-size="18" font-weight="700" fill="#fff" ' +
      'font-family="system-ui,-apple-system,sans-serif">' + esc(ch) + '</text>' +
      '</svg>';
    return svgURI(svg);
  }

  function mockDetail(p, lang) {
    var pal = palette(p.id);
    var isKo = lang === 'ko';
    var title = isKo ? p.koTitle : p.cnTitle;
    var tags = (p.tags || []).slice(0, 3);
    var W = 640, H = 900;
    var t = {
      badge: isKo ? '상품 상세' : '商品详情',
      feat: isKo ? '제품 특징' : '产品特点',
      spec: isKo ? '상세 정보' : '商品参数',
      buy: isKo ? '구매하기' : '立即购买',
      note: isKo ? '실물과 이미지의 색상이 다를 수 있습니다.' : '实物颜色与图片可能存在色差。',
      opt: isKo ? '옵션' : '选项',
      price: isKo ? '판매가' : '价格'
    };
    var titleLines = wrap(title || '—', 30, 540, 3);
    var fontTitle = 'font-family="PingFang SC, Hiragino Sans GB, Microsoft YaHei, Apple SD Gothic Neo, system-ui, sans-serif"';
    var fontKo = 'font-family="Apple SD Gothic Neo, Malgun Gothic, system-ui, sans-serif"';
    var font = isKo ? fontKo : fontTitle;

    var out = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '">' +
      '<defs><linearGradient id="h" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + pal[0] + '"/><stop offset="1" stop-color="' + pal[1] + '"/></linearGradient></defs>' +
      '<rect width="' + W + '" height="' + H + '" fill="#ffffff"/>' +
      '<rect width="' + W + '" height="240" fill="url(#h)"/>' +
      '<rect x="36" y="34" width="' + Math.round(textWidth(t.badge, 18) + 28) + '" height="34" rx="17" fill="rgba(255,255,255,.26)"/>' +
      '<text x="' + (36 + 14) + '" y="57" font-size="18" font-weight="700" fill="#fff" ' + font + '>' + esc(t.badge) + '</text>';

    titleLines.forEach(function (ln, i) {
      out += '<text x="36" y="' + (110 + i * 38) + '" font-size="30" font-weight="700" fill="#ffffff" ' + font + '>' + esc(ln) + '</text>';
    });

    out += '<rect x="36" y="272" width="' + (W - 72) + '" height="270" rx="18" fill="#f1f5f9"/>' +
      '<circle cx="' + (W / 2) + '" cy="392" r="86" fill="' + pal[1] + '" opacity=".55"/>' +
      '<rect x="' + (W / 2 - 56) + '" y="352" width="112" height="112" rx="26" fill="' + pal[0] + '" opacity=".85"/>' +
      '<circle cx="' + (W / 2 + 26) + '" cy="366" r="14" fill="rgba(255,255,255,.75)"/>' +
      '<text x="' + (W / 2) + '" y="520" text-anchor="middle" font-size="15" fill="#94a3b8" ' + font + '>' +
      (isKo ? '상세 컷 이미지 (샘플)' : '详情页图片 (示例)') + '</text>';

    out += '<text x="36" y="592" font-size="21" font-weight="700" fill="#0f172a" ' + font + '>' + esc(t.feat) + '</text>';
    var bullets = tags.length ? tags : (isKo ? ['가성비', '실용성', '선물용'] : ['性价比', '实用', '送礼']);
    bullets.forEach(function (b, i) {
      var y = 632 + i * 44;
      out += '<circle cx="45" cy="' + (y - 6) + '" r="9" fill="' + pal[0] + '" opacity=".14"/>' +
        '<path d="M40.5 ' + (y - 6) + ' l3.2 3.4 l5.4 -6" fill="none" stroke="' + pal[0] + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<text x="66" y="' + y + '" font-size="19" fill="#334155" ' + font + '>' + esc(b) + '</text>';
    });

    out += '<rect x="36" y="778" width="' + (W - 72) + '" height="1" fill="#e5e9f0"/>' +
      '<text x="36" y="812" font-size="14" fill="#94a3b8" ' + font + '>' + esc(t.note) + '</text>' +
      '<rect x="36" y="836" width="' + (W - 72) + '" height="44" rx="10" fill="' + pal[0] + '"/>';

    var price = p.priceCny ? ('￥' + numFmt.format(p.priceCny)) : t.price;
    out += '<text x="56" y="865" font-size="17" font-weight="700" fill="#ffffff" ' + font + '>' + esc(price) + '</text>' +
      '<text x="' + (W - 56) + '" y="865" text-anchor="end" font-size="17" font-weight="700" fill="#ffffff" ' + font + '>' +
      esc(t.buy) + '</text>' +
      '</svg>';
    return svgURI(out);
  }

  /* ---------------------------------------------------------
     토스트
     --------------------------------------------------------- */
  function toast(msg, kind) {
    var wrap = document.getElementById('toastWrap');
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .2s, transform .2s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      setTimeout(function () { el.remove(); }, 220);
    }, 2200);
  }

  /* ---------------------------------------------------------
     렌더: 공통
     --------------------------------------------------------- */
  function renderSaveState() {
    var el = document.getElementById('saveState');
    if (!el) return;
    if (state.savedAt) {
      var d = state.savedAt;
      var hh = String(d.getHours()).padStart(2, '0');
      var mm = String(d.getMinutes()).padStart(2, '0');
      el.innerHTML = '자동 저장됨 · <b>' + hh + ':' + mm + '</b>';
    } else if (state.fromStorage) {
      el.textContent = '이전 저장본 불러옴';
    } else {
      el.textContent = '데모 데이터';
    }
  }

  function renderNavCounts() {
    var inbox = state.products.filter(function (p) { return p.status !== 'ready'; }).length;
    var missing = state.products.filter(function (p) { return reqsOf(p).some(function (r) { return !r.ok; }); }).length;
    document.getElementById('navCountInbox').textContent = inbox;
    var m = document.getElementById('navCountMarket');
    m.textContent = missing;
    m.hidden = missing === 0;
  }

  function renderStats() {
    var counts = { all: state.products.length, review: 0, image: 0, ready: 0 };
    state.products.forEach(function (p) { counts[p.status] = (counts[p.status] || 0) + 1; });

    var defs = [
      { key: 'all', label: '전체', color: 'var(--ink)' },
      { key: 'review', label: STATUS.review.label, color: '#f59e0b' },
      { key: 'image', label: STATUS.image.label, color: '#8b5cf6' },
      { key: 'ready', label: STATUS.ready.label, color: '#10b981' }
    ];
    var box = document.getElementById('stats');
    box.innerHTML = defs.map(function (d) {
      var active = state.filter.status === d.key ? ' is-active' : '';
      var dot = d.key === 'all' ? '' : '<i class="dot" style="background:' + d.color + '"></i>';
      return '<button type="button" class="stat' + active + '" data-status="' + d.key + '">' +
        '<i class="stat-bar"></i>' +
        '<span class="stat-k">' + dot + d.label + '</span>' +
        '<span class="stat-v">' + (counts[d.key] || 0) + '</span>' +
        '</button>';
    }).join('');
  }

  function renderList() {
    var arr = filtered();
    var list = document.getElementById('productList');
    document.getElementById('listCount').textContent = arr.length + '건';
    document.getElementById('listEmpty').hidden = arr.length > 0;

    list.innerHTML = arr.map(function (p) {
      var st = STATUS[p.status] || STATUS.review;
      var active = p.id === state.selectedId ? ' is-active' : '';
      var risk = (p.risk && p.risk.length)
        ? '<span class="badge risk">' + esc(p.risk[0]) + (p.risk.length > 1 ? ' +' + (p.risk.length - 1) : '') + '</span>'
        : '';
      return '<li><button type="button" class="pitem' + active + '" data-id="' + esc(p.id) + '">' +
        '<span class="pitem-thumb"><img src="' + mockThumb(p) + '" alt="" loading="lazy"></span>' +
        '<span class="pitem-main">' +
          '<span class="pitem-title">' + esc(p.koTitle || p.cnTitle) + '</span>' +
          '<span class="pitem-meta">' +
            '<span class="badge ' + st.cls + '">' + st.label + '</span>' + risk +
          '</span>' +
          '<span class="pitem-cn">' + esc(p.cnTitle || '—') + '</span>' +
        '</span></button></li>';
    }).join('');
  }

  /* ---------------------------------------------------------
     렌더: 상세
     --------------------------------------------------------- */
  function currentProduct() {
    return state.selectedId ? byId(state.selectedId) : null;
  }

  function reqsOf(p) {
    var koImg = state.uploads[p.id] && state.uploads[p.id].ko;
    var b = productPrice(p);
    return [
      { key: 'name', label: '상품명', ok: !!(p.koTitle && p.koTitle.trim().length > 1) },
      { key: 'cat', label: '카테고리', ok: !!(p.category && p.category.indexOf('>') !== -1) },
      { key: 'tags', label: '태그 3개', ok: (p.tags || []).length >= 3 },
      { key: 'weight', label: '무게', ok: toNum(p.weightKg, 0) > 0 },
      { key: 'price', label: '판매가', ok: isFinite(b.price) && b.price > 0 },
      { key: 'img', label: '이미지', ok: !!(koImg || p.koTitle) }
    ];
  }

  function renderDetail() {
    var p = currentProduct();
    var empty = document.getElementById('detailEmpty');
    var body = document.getElementById('detailBody');
    var inbox = document.getElementById('inbox');

    if (!p) {
      empty.hidden = false;
      body.hidden = true;
      setDetailOpen(false);
      return;
    }
    empty.hidden = true;
    body.hidden = false;

    var st = STATUS[p.status] || STATUS.review;
    var b = productPrice(p);
    var riskChips = (p.risk || []).map(function (r) {
      return '<span class="badge risk">' + esc(r) + '</span>';
    }).join(' ');

    var head =
      '<div class="detail-head">' +
        '<button class="back-btn" type="button" id="btnBack" aria-label="목록으로">' +
          '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>뒤로' +
        '</button>' +
        '<div class="detail-titles">' +
          '<div class="detail-id">' + esc(p.id) +
            (p.sourceSite ? ' <span class="badge">' + esc(p.sourceSite) + '</span>' : '') +
            (p.collectedAt ? ' <span>' + esc(p.collectedAt) + '</span>' : '') +
            (riskChips ? ' ' + riskChips : '') +
          '</div>' +
          '<h2 class="detail-title">' + esc(p.koTitle || p.cnTitle || '(제목 없음)') + '</h2>' +
          '<div class="detail-sub">' + esc(p.cnTitle || '—') + '</div>' +
        '</div>' +
        '<div class="detail-actions">' +
          '<span class="status-select"><select id="statusSelect" aria-label="상태 변경">' +
            STATUS_ORDER.map(function (k) {
              return '<option value="' + k + '"' + (k === p.status ? ' selected' : '') + '>' + STATUS[k].label + '</option>';
            }).join('') +
          '</select></span>' +
        '</div>' +
      '</div>' +
      '<div class="tabs" role="tablist">' +
        tabBtn('translate', '번역 검수') +
        tabBtn('images', '이미지 비교', (state.uploads[p.id] ? '!' : null)) +
        tabBtn('market', '가격·마켓') +
      '</div>';

    var panel = state.detailTab === 'images' ? panelImages(p, b)
      : state.detailTab === 'market' ? panelMarket(p, b)
      : panelTranslate(p);

    body.innerHTML = head + panel;

    // 상태 셀렉트 색
    var sel = document.getElementById('statusSelect');
    if (sel) {
      sel.style.color = p.status === 'review' ? '#92400e' : p.status === 'image' ? '#5b21b6' : '#065f46';
      sel.style.background = p.status === 'review' ? 'var(--review-soft)' : p.status === 'image' ? 'var(--image-soft)' : 'var(--ready-soft)';
      sel.style.borderColor = 'transparent';
    }

    bindDetailEvents(p);
  }

  function tabBtn(key, label, pill) {
    var active = state.detailTab === key ? ' is-active' : '';
    return '<button type="button" role="tab" class="tab' + active + '" data-tab="' + key + '" ' +
      'aria-selected="' + (state.detailTab === key) + '">' + label +
      (pill ? '<span class="pill">' + esc(pill) + '</span>' : '') + '</button>';
  }

  function panelTranslate(p) {
    var optRows = p.options.map(function (o, i) {
      return '<tr>' +
        '<td lang="zh-CN">' + esc(o.cn || '—') + '</td>' +
        '<td><input type="text" data-opt="' + i + '" value="' + esc(o.ko) + '" ' +
          'placeholder="한국어 옵션명" aria-label="옵션 ' + (i + 1) + ' 번역"></td>' +
        '<td class="num">' + (o.priceCny != null ? '￥' + numFmt.format(o.priceCny) : '—') + '</td>' +
      '</tr>';
    }).join('');

    var tags = (p.tags || []).map(function (t, i) {
      return '<span class="tag">' + esc(t) + '<button type="button" data-deltag="' + i + '" aria-label="태그 삭제">×</button></span>';
    }).join('');

    return '<div class="tabpanel">' +
      '<div class="compare">' +
        '<div class="cmp-col">' +
          '<div class="cmp-head"><span class="lang">ZH</span>원문 <span class="tiny">수집 그대로</span></div>' +
          '<div class="cmp-body" lang="zh-CN">' +
            '<div class="kv"><span class="k">상품명</span><div class="v big">' + esc(p.cnTitle || '—') + '</div></div>' +
            '<div class="kv"><span class="k">원가</span><div class="v">' +
              (p.priceCny ? '￥' + numFmt.format(p.priceCny) + ' <span class="tiny">≈ ' + won(p.priceCny * calc.rate) + '</span>' : '—') +
            '</div></div>' +
            '<div class="kv"><span class="k">옵션</span><div class="v">' +
              (p.options.filter(function (o) { return o.cn; }).map(function (o) { return esc(o.cn); }).join(' · ') || '—') +
            '</div></div>' +
            '<div class="kv"><span class="k">출처</span><div class="v tiny">' +
              (p.url ? '<a href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer">' + esc(p.sourceSite || '원문 링크') + ' ↗</a>' : esc(p.sourceSite || '—')) +
            '</div></div>' +
          '</div>' +
        '</div>' +
        '<div class="cmp-col is-ko">' +
          '<div class="cmp-head"><span class="lang">KO</span>AI 번역 · 수정 가능</div>' +
          '<div class="cmp-body">' +
            '<div class="kv"><label for="koTitle">상품명</label>' +
              '<input class="inp" id="koTitle" type="text" data-field="koTitle" value="' + esc(p.koTitle) + '" placeholder="한국어 상품명"></div>' +
            '<div class="kv"><label for="koCat">카테고리</label>' +
              '<input class="inp" id="koCat" type="text" data-field="category" value="' + esc(p.category) + '" placeholder="예: 주방용품 > 수납 > 선반"></div>' +
            '<div class="kv"><span class="k">옵션 매핑</span>' +
              '<table class="opt-table"><thead><tr><th>원문</th><th>번역</th><th class="num">가격</th></tr></thead>' +
              '<tbody>' + optRows + '</tbody></table></div>' +
            '<div class="kv"><span class="k">태그</span><div class="tag-edit" id="tagEdit">' + (tags || '<span class="tiny">아직 없음</span>') + '</div>' +
              '<div class="tag-add"><input type="text" id="tagInput" placeholder="태그 추가 후 Enter" aria-label="태그 추가">' +
              '<button class="mini-btn" type="button" id="tagAddBtn">추가</button></div></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '</div>' +
      '<div class="panel-foot">' +
        '<button class="btn ghost" type="button" data-move="-1"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>이전</button>' +
        '<button class="btn ghost" type="button" data-move="1">다음<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>' +
        '<span class="spacer"></span>' +
        '<span class="saved-hint" id="savedHint">수정하면 자동 저장됩니다</span>' +
        '<button class="btn" type="button" id="btnSave">저장</button>' +
        '<button class="btn primary" type="button" id="btnNextStep">' + nextStepLabel(p.status) + '</button>' +
      '</div>';
  }

  function nextStepLabel(status) {
    if (status === 'review') return '검수 완료 → 이미지';
    if (status === 'image') return '이미지 완료 → 등록준비';
    return '등록준비 완료';
  }

  function panelImages(p) {
    var up = state.uploads[p.id] || {};
    var cnSrc = up.cn || mockDetail(p, 'cn');
    var koSrc = up.ko || mockDetail(p, 'ko');
    var mode = state.imgMode || 'side';

    var side =
      '<div class="img-stage">' +
        imgSlot(p, 'cn', cnSrc, up.cn) +
        imgSlot(p, 'ko', koSrc, up.ko) +
      '</div>';

    var overlay =
      '<div class="overlay-stage" id="ovStage">' +
        '<img src="' + cnSrc + '" alt="원문 상세 이미지">' +
        '<img class="ov-top" id="ovTop" src="' + koSrc + '" alt="번역 상세 이미지">' +
        '<span class="overlay-tag cn">원문</span><span class="overlay-tag ko">번역</span>' +
        '<div class="overlay-handle" id="ovHandle"></div>' +
      '</div>' +
      '<input type="range" class="overlay-range" id="ovRange" min="0" max="100" value="50" aria-label="겹쳐 보기 비율">';

    return '<div class="tabpanel img-wrap">' +
      '<div class="img-toolbar">' +
        '<div class="seg" role="group" aria-label="보기 방식">' +
          '<button type="button" class="' + (mode === 'side' ? 'is-active' : '') + '" data-imgmode="side">나란히</button>' +
          '<button type="button" class="' + (mode === 'overlay' ? 'is-active' : '') + '" data-imgmode="overlay">겹쳐 보기</button>' +
        '</div>' +
        '<span class="spacer" style="flex:1"></span>' +
        '<span class="tiny">샘플 컷 · 내 이미지로 바꿔 비교할 수 있습니다 (세션 내에서만 유지)</span>' +
      '</div>' +
      (mode === 'overlay' ? overlay : side) +
      '<div class="kv" style="margin-top:6px">' +
        '<label for="imgNote">수정 요청 메모</label>' +
        '<textarea class="txt" id="imgNote" data-field="imgNote" placeholder="예: 상단 배너의 중국어 문구를 한국어로 교체, 사이즈 표 다시 만들기">' + esc(p.imgNote || '') + '</textarea>' +
      '</div>' +
      '</div>';
  }

  function imgSlot(p, lang, src, uploaded) {
    var isKo = lang === 'ko';
    return '<div class="img-slot' + (isKo ? ' is-ko' : '') + '" data-slot="' + lang + '">' +
      '<header><span class="lang">' + (isKo ? 'KO' : 'ZH') + '</span>' +
        '<span>' + (isKo ? '번역 상세 컷' : '원문 상세 컷') + '</span>' +
        '<span class="tiny">' + (uploaded ? '직접 업로드' : '샘플') + '</span></header>' +
      '<div class="img-frame"><img src="' + src + '" alt="' + (isKo ? '번역' : '원문') + ' 상세 이미지"></div>' +
      '<footer>' +
        '<button class="mini-btn" type="button" data-upload="' + lang + '">이미지 바꾸기</button>' +
        (uploaded ? '<button class="mini-btn" type="button" data-clearupload="' + lang + '">샘플로</button>' : '') +
        '<span class="tiny" style="margin-left:auto;align-self:center">' + (isKo ? '번역 결과' : '소스 원본') + '</span>' +
      '</footer>' +
    '</div>';
  }

  function panelMarket(p, b) {
    var reqs = reqsOf(p);
    var reqHtml = reqs.map(function (r) {
      return '<div class="req ' + (r.ok ? 'ok' : 'miss') + '">' +
        '<span class="ck">' + (r.ok ? '✓' : '!') + '</span><span>' + esc(r.label) + '</span></div>';
    }).join('');

    var ship = shipCost(p.weightKg);
    var manual = '';
    manual += '<div class="rrow"><span>상품 원가</span><b>' + (p.priceCny ? '￥' + numFmt.format(p.priceCny) + ' · ' + won(p.priceCny * calc.rate) : '—') + '</b></div>';
    manual += '<div class="rrow"><span>무게</span><b>' + (p.weightKg ? numFmt.format(p.weightKg) + ' kg' : '—') + '</b></div>';
    manual += '<div class="rrow"><span>배대지 (구간)</span><b>' + won(ship) + '</b></div>';
    manual += '<div class="rrow"><span>기타 비용</span><b>' + won(calc.extra) + '</b></div>';
    manual += '<div class="rrow"><span>총 원가</span><b>' + won(b.cost) + '</b></div>';
    manual += '<div class="rrow"><span>권장 판매가 <span class="tiny">(마진 ' + calc.margin + '% · 수수료 ' + calc.fee + '%)</span></span><b>' + won(b.price) + '</b></div>';
    manual += '<div class="rrow"><span>예상 순수익</span><b>' + won(b.profit) + '</b></div>';

    return '<div class="tabpanel">' +
      '<div class="kv"><span class="k">등록 필수 항목</span><div class="req-grid">' + reqHtml + '</div></div>' +
      '<div class="kv" style="margin-top:16px"><span class="k">가격 계산 (계산기 설정 기준)</span>' +
        '<div>' + manual + '</div>' +
        '<p class="tiny" style="margin-top:8px">마켓 수수료·목표 마진을 바꾸면 모든 상품 판매가가 함께 바뀝니다. <a href="#" data-goto="calc">계산기 열기</a></p>' +
      '</div>' +
      '<div class="rrich"><span>쿠팡 · 스마트스토어 업로드</span><b class="tiny">API 연동 예정</b></div>' +
      '</div>';
  }

  /* ---------------------------------------------------------
     상세 이벤트
     --------------------------------------------------------- */
  function bindDetailEvents(p) {
    var body = document.getElementById('detailBody');

    body.querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.detailTab = btn.getAttribute('data-tab');
        renderDetail();
      });
    });

    var back = document.getElementById('btnBack');
    if (back) back.addEventListener('click', function () {
      setDetailOpen(false);
    });

    var sel = document.getElementById('statusSelect');
    if (sel) sel.addEventListener('change', function () {
      p.status = normalizeStatus(sel.value);
      persist();
      renderList();
      renderStats();
      renderNavCounts();
      renderDetail();
      toast('상태를 "' + STATUS[p.status].label + '"(으)로 바꿨습니다', 'ok');
    });

    // 텍스트 필드
    body.querySelectorAll('[data-field]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        p[inp.getAttribute('data-field')] = inp.value;
        inp.classList.add('changed');
        var hint = document.getElementById('savedHint');
        if (hint) hint.textContent = '저장 중…';
        persistSoon();
        // 목록 제목 즉시 갱신
        var item = document.querySelector('.pitem[data-id="' + cssEsc(p.id) + '"] .pitem-title');
        if (item && (inp.getAttribute('data-field') === 'koTitle')) item.textContent = inp.value;
      });
    });

    // 옵션 번역
    body.querySelectorAll('[data-opt]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var i = parseInt(inp.getAttribute('data-opt'), 10);
        if (p.options[i]) {
          p.options[i].ko = inp.value;
          inp.classList.add('changed');
          persistSoon();
        }
      });
    });

    // 태그 삭제
    body.querySelectorAll('[data-deltag]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        p.tags.splice(parseInt(btn.getAttribute('data-deltag'), 10), 1);
        persist();
        renderDetail();
        renderList();
      });
    });

    // 태그 추가
    var tagInput = document.getElementById('tagInput');
    function addTag() {
      if (!tagInput) return;
      var v = tagInput.value.trim();
      if (!v) return;
      if (p.tags.indexOf(v) === -1) p.tags.push(v);
      tagInput.value = '';
      persist();
      renderDetail();
      renderList();
    }
    if (tagInput) {
      tagInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); addTag(); }
      });
      var addBtn = document.getElementById('tagAddBtn');
      if (addBtn) addBtn.addEventListener('click', addTag);
    }

    // 이전 / 다음
    body.querySelectorAll('[data-move]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        moveSelection(parseInt(btn.getAttribute('data-move'), 10));
      });
    });

    // 저장
    var save = document.getElementById('btnSave');
    if (save) save.addEventListener('click', function () {
      persist();
      toast('저장했습니다', 'ok');
    });

    // 다음 단계
    var next = document.getElementById('btnNextStep');
    if (next) next.addEventListener('click', function () {
      var i = STATUS_ORDER.indexOf(p.status);
      if (i < STATUS_ORDER.length - 1) {
        p.status = STATUS_ORDER[i + 1];
        persist();
        renderList(); renderStats(); renderNavCounts(); renderDetail();
        toast('"' + STATUS[p.status].label + '"(으)로 넘겼습니다', 'ok');
      } else {
        toast('이미 등록준비 단계입니다', 'ok');
      }
    });

    // 이미지 모드
    body.querySelectorAll('[data-imgmode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.imgMode = btn.getAttribute('data-imgmode');
        persistSoon();
        renderDetail();
      });
    });

    // 겹쳐 보기
    var range = document.getElementById('ovRange');
    if (range) {
      var top = document.getElementById('ovTop');
      var handle = document.getElementById('ovHandle');
      var apply = function (v) {
        if (top) top.style.clipPath = 'inset(0 0 0 ' + v + '%)';
        if (handle) handle.style.left = v + '%';
      };
      range.addEventListener('input', function () { apply(range.value); });
      apply(range.value);
      var stage = document.getElementById('ovStage');
      if (stage) {
        stage.addEventListener('pointerdown', function (e) {
          var move = function (ev) {
            var r = stage.getBoundingClientRect();
            var v = clamp(((ev.clientX - r.left) / r.width) * 100, 0, 100);
            range.value = v;
            apply(v);
          };
          move(e);
          var up = function () {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        });
      }
    }

    // 이미지 업로드
    body.querySelectorAll('[data-upload]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var lang = btn.getAttribute('data-upload');
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.addEventListener('change', function () {
          var f = input.files && input.files[0];
          if (!f) return;
          var reader = new FileReader();
          reader.onload = function () {
            state.uploads[p.id] = state.uploads[p.id] || {};
            state.uploads[p.id][lang] = reader.result;
            renderDetail();
            toast('이미지를 바꿨습니다 (세션 내에서만 유지)', 'ok');
          };
          reader.readAsDataURL(f);
        });
        input.click();
      });
    });
    body.querySelectorAll('[data-clearupload]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var lang = btn.getAttribute('data-clearupload');
        if (state.uploads[p.id]) delete state.uploads[p.id][lang];
        renderDetail();
      });
    });

    var goto = body.querySelector('[data-goto]');
    if (goto) goto.addEventListener('click', function (e) {
      e.preventDefault();
      setView('calc');
    });
  }

  function cssEsc(s) {
    return String(s).replace(/["\\]/g, '\\$&');
  }

  function setDetailOpen(open) {
    var inbox = document.getElementById('inbox');
    var view = document.getElementById('view-inbox');
    if (inbox) inbox.classList.toggle('detail-open', open);
    if (view) view.classList.toggle('detail-open', open);
    if (open) window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function moveSelection(delta) {
    var arr = filtered();
    if (!arr.length) return;
    var idx = arr.findIndex(function (x) { return x.id === state.selectedId; });
    var next = clamp(idx + delta, 0, arr.length - 1);
    if (arr[next].id !== state.selectedId) {
      selectProduct(arr[next].id);
    }
  }

  function selectProduct(id) {
    state.selectedId = id;
    renderList();
    renderDetail();
    setDetailOpen(true);
    if (window.innerWidth > 899) {
      var el = document.querySelector('.pitem[data-id="' + cssEsc(id) + '"]');
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }
  }

  /* ---------------------------------------------------------
     계산기
     --------------------------------------------------------- */
  function syncCalcInputs() {
    document.getElementById('c-cost').value = calc.cost;
    document.getElementById('c-rate').value = calc.rate;
    document.getElementById('c-weight').value = calc.weight;
    document.getElementById('c-extra').value = calc.extra;
    document.getElementById('c-fee').value = calc.fee;
    document.getElementById('c-margin').value = calc.margin;
    document.getElementById('c-round').value = String(calc.round);
    document.getElementById('c-ship-manual').checked = calc.manualShip;
    document.getElementById('c-ship').value = calc.ship;
    document.getElementById('c-ship-manual-wrap').hidden = !calc.manualShip;
  }

  function renderCalc() {
    var ship = calcShip();
    var b = priceBreakdown({
      cost: calc.cost, rate: calc.rate, ship: ship, extra: calc.extra,
      fee: calc.fee, margin: calc.margin, round: calc.round
    });

    var shipHint = document.getElementById('c-ship-hint');
    var tier = activeTierIndex(calc.weight);
    if (calc.manualShip) {
      shipHint.textContent = '직접 입력한 배대지 비용을 씁니다';
    } else {
      shipHint.textContent = '구간 요금 자동 적용 · ' +
        (calc.weight > 0 ? (calc.weight + 'kg → ' + won(ship)) : '무게를 입력하세요') +
        (calc.weight > 40 ? ' (40kg 초과분 10kg당 15,000원)' : '');
    }
    if (tier < 0) tier = 0;

    document.getElementById('r-price').textContent = isFinite(b.price) ? won(b.price) : '계산 불가';
    document.getElementById('r-price-sub').textContent =
      '목표 마진 ' + calc.margin + '% · 수수료 ' + calc.fee + '% 기준';
    document.getElementById('r-profit').textContent = isFinite(b.profit) ? won(b.profit) : '—';
    document.getElementById('r-margin').textContent = isFinite(b.margin) ? pct(b.margin) : '—';
    document.getElementById('r-feeamt').textContent = isFinite(b.feeAmt) ? won(b.feeAmt) : '—';
    document.getElementById('r-cost').textContent = won(b.cost);

    var warn = document.getElementById('r-warn');
    if (b.impossible) {
      warn.hidden = false;
      warn.textContent = '수수료율과 목표 마진율의 합이 100%에 가까워 판매가를 계산할 수 없습니다. 값을 낮춰 주세요.';
    } else if (b.profit < 0) {
      warn.hidden = false;
      warn.textContent = '예상 순수익이 마이너스입니다. 원가·무게·수수료를 다시 확인하세요.';
    } else if (b.price < b.cost * 1.2) {
      warn.hidden = false;
      warn.textContent = '판매가가 총 원가의 1.2배보다 낮습니다. 기본 마크업(' + won(markupPrice(b)) + ')과 비교해 보세요.';
    } else {
      warn.hidden = true;
    }

    // 구성 바
    var parts = [
      { el: '.bar-goods', v: b.goods },
      { el: '.bar-ship', v: b.ship },
      { el: '.bar-etc', v: b.etc },
      { el: '.bar-fee', v: b.feeAmt },
      { el: '.bar-profit', v: b.profit > 0 ? b.profit : 0 }
    ];
    var total = parts.reduce(function (s, x) { return s + (isFinite(x.v) ? x.v : 0); }, 0) || 1;
    parts.forEach(function (x) {
      var node = document.querySelector(x.el);
      if (node) node.style.width = (isFinite(x.v) ? (x.v / total) * 100 : 0) + '%';
    });

    // 구간 표
    var tb = document.querySelector('#tierTable tbody');
    tb.innerHTML = TIERS.map(function (t, i) {
      var kgPer = t.price / t.max;
      return '<tr' + (i === tier && !calc.manualShip ? ' class="is-current"' : '') + '>' +
        '<td>' + (i === 0 ? '~10kg' : (TIERS[i - 1].max + 1) + '~' + t.max + 'kg') + '</td>' +
        '<td class="num">' + won(t.price) + '</td>' +
        '<td class="num">' + won(kgPer) + '</td>' +
        '</tr>';
    }).join('') +
      '<tr' + (calc.weight > 40 ? ' class="is-current"' : '') + '><td>40kg 초과</td><td class="num">+15,000원 / 10kg</td><td class="num">—</td></tr>';

    // 마켓 비교
    var mt = document.querySelector('#marketTable tbody');
    mt.innerHTML = MARKETS.map(function (m) {
      var mb = priceBreakdown({
        cost: calc.cost, rate: calc.rate, ship: ship, extra: calc.extra,
        fee: m.fee, margin: calc.margin, round: calc.round
      });
      return '<tr><td>' + m.name + '</td><td class="num">' + m.fee + '%</td>' +
        '<td class="num">' + (isFinite(mb.price) ? won(mb.price) : '—') + '</td>' +
        '<td class="num">' + (isFinite(mb.profit) ? won(mb.profit) : '—') + '</td></tr>';
    }).join('');

    // 기본 마크업
    var mp = markupPrice(b);
    document.getElementById('r-markup').textContent = won(mp);
    var diff = mp - b.price;
    document.getElementById('r-markup-diff').textContent = isFinite(b.price)
      ? '권장 판매가보다 ' + (diff >= 0 ? '높음 ' + won(diff) : '낮음 ' + won(-diff))
      : '판매가를 계산할 수 없습니다.';
  }

  function bindCalc() {
    var form = document.getElementById('calcForm');
    var map = {
      'c-cost': ['cost', 'number'],
      'c-rate': ['rate', 'number'],
      'c-weight': ['weight', 'number'],
      'c-extra': ['extra', 'number'],
      'c-ship': ['ship', 'number'],
      'c-fee': ['fee', 'number'],
      'c-margin': ['margin', 'number']
    };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      el.addEventListener('input', function () {
        var k = map[id][0];
        calc[k] = toNum(el.value, 0);
        saveCalc();
        renderCalc();
      });
    });

    document.getElementById('c-round').addEventListener('change', function (e) {
      calc.round = parseInt(e.target.value, 10) || 0;
      saveCalc(); renderCalc();
    });

    document.getElementById('c-ship-manual').addEventListener('change', function (e) {
      calc.manualShip = e.target.checked;
      document.getElementById('c-ship-manual-wrap').hidden = !calc.manualShip;
      if (calc.manualShip) document.getElementById('c-ship').value = calcShip();
      saveCalc(); renderCalc();
    });

    document.getElementById('feePresets').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-fee]');
      if (!btn) return;
      calc.fee = parseFloat(btn.getAttribute('data-fee'));
      document.getElementById('c-fee').value = calc.fee;
      saveCalc(); renderCalc();
    });

    form.addEventListener('submit', function (e) { e.preventDefault(); });
  }

  /* ---------------------------------------------------------
     마켓 등록 준비
     --------------------------------------------------------- */
  function renderMarket() {
    var total = state.products.length;
    var ready = 0, missing = 0;
    state.products.forEach(function (p) {
      var reqs = reqsOf(p);
      if (reqs.every(function (r) { return r.ok; })) ready++; else missing++;
    });

    document.getElementById('marketSummary').innerHTML =
      '<div class="msum"><div class="k">전체 상품</div><div class="v">' + total + '</div></div>' +
      '<div class="msum"><div class="k">필수 항목 완료</div><div class="v" style="color:#047857">' + ready + '</div></div>' +
      '<div class="msum"><div class="k">보완 필요</div><div class="v" style="color:#b42318">' + missing + '</div></div>' +
      '<div class="msum"><div class="k">연동 예정 마켓</div><div class="v" style="font-size:15px">쿠팡 · 스마트스토어</div></div>';

    var rows = state.products.slice().sort(function (a, b) {
      return STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
    }).map(function (p) {
      var reqs = reqsOf(p);
      var st = STATUS[p.status];
      var b = productPrice(p);
      var mini = reqs.map(function (r) {
        return '<i class="' + (r.ok ? 'ok' : 'miss') + '" title="' + esc(r.label) + '">' +
          (r.ok ? '✓' : '!') + '</i>';
      }).join('');
      return '<tr>' +
        '<td class="col-id">' + esc(p.id) + '</td>' +
        '<td><a href="#" data-open="' + esc(p.id) + '">' + esc(p.koTitle || p.cnTitle) + '</a></td>' +
        '<td class="col-status"><span class="badge ' + st.cls + '">' + st.label + '</span></td>' +
        '<td><div class="req-mini">' + mini + '</div></td>' +
        '<td class="col-price num">' + (isFinite(b.price) ? won(b.price) : '—') + '</td>' +
        '</tr>';
    }).join('');

    document.getElementById('marketRows').innerHTML = rows || '<tr><td colspan="5" class="tiny">상품이 없습니다.</td></tr>';
  }

  /* ---------------------------------------------------------
     가져오기 / 내보내기
     --------------------------------------------------------- */
  function parseCSV(text) {
    var rows = [], row = [], cur = '', q = false;
    text = text.replace(/^\uFEFF/, '');
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { cur += '"'; i++; }
          else q = false;
        } else cur += c;
      } else if (c === '"') {
        q = true;
      } else if (c === ',') {
        row.push(cur); cur = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); cur = '';
        if (row.some(function (x) { return String(x).trim() !== ''; })) rows.push(row);
        row = [];
      } else cur += c;
    }
    row.push(cur);
    if (row.some(function (x) { return String(x).trim() !== ''; })) rows.push(row);
    return rows;
  }

  function csvToProducts(text) {
    var rows = parseCSV(text);
    if (!rows.length) throw new Error('빈 CSV');
    var head = rows[0].map(function (h) { return h.trim(); });
    var out = [];
    for (var i = 1; i < rows.length; i++) {
      var obj = {};
      head.forEach(function (h, j) { if (h) obj[h] = rows[i][j] !== undefined ? rows[i][j] : ''; });
      var p = normalize({ id: obj.id, source: { titleCn: obj.titleCn, priceCny: obj.priceCny }, titleCn: obj.titleCn,
        priceCny: obj.priceCny, titleKo: obj.titleKo, category: obj.category, tags: obj.tags,
        optionsCn: obj.optionsCn, optionsKo: obj.optionsKo, weightKg: obj.weightKg,
        status: obj.status, risk: obj.risk, sourceSite: obj.sourceSite, url: obj.url, collectedAt: obj.collectedAt });
      if (p) out.push(p);
    }
    return out;
  }

  function importText(text, name) {
    var list = [];
    var trimmed = text.trim();
    if (trimmed.charAt(0) === '[' || trimmed.charAt(0) === '{') {
      var data = JSON.parse(trimmed);
      var arr = Array.isArray(data) ? data : (data.products || data.items || []);
      list = arr.map(normalize).filter(Boolean);
    } else {
      list = csvToProducts(text);
    }
    return list;
  }

  function mergeProducts(list) {
    var added = 0, updated = 0;
    list.forEach(function (p) {
      var found = byId(p.id);
      if (found) {
        Object.keys(p).forEach(function (k) { found[k] = p[k]; });
        updated++;
      } else {
        if (!p.collectedAt) p.collectedAt = '가져옴 · ' + new Date().toISOString().slice(0, 16).replace('T', ' ');
        state.products.unshift(p);
        added++;
      }
    });
    persist();
    renderAll();
    return { added: added, updated: updated };
  }

  function handleFiles(files) {
    var log = document.getElementById('importLog');
    var msgs = [];
    var chain = Promise.resolve();
    Array.prototype.forEach.call(files, function (f) {
      chain = chain.then(function () {
        return f.text().then(function (text) {
          try {
            var list = importText(text, f.name);
            if (!list.length) { msgs.push('<div class="err">' + esc(f.name) + ' · 인식된 상품이 없습니다</div>'); return; }
            var r = mergeProducts(list);
            msgs.push('<div class="ok">' + esc(f.name) + ' · 추가 ' + r.added + '건, 갱신 ' + r.updated + '건</div>');
          } catch (e) {
            msgs.push('<div class="err">' + esc(f.name) + ' · ' + esc(e.message) + '</div>');
          }
        });
      });
    });
    chain.then(function () {
      log.hidden = false;
      log.innerHTML = msgs.join('') || '<div>가져온 파일이 없습니다.</div>';
      toast('가져오기 완료', 'ok');
    });
  }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function toExportObject(p) {
    return {
      id: p.id,
      collectedAt: p.collectedAt,
      sourceSite: p.sourceSite,
      url: p.url,
      source: {
        titleCn: p.cnTitle,
        priceCny: p.priceCny,
        options: p.options.map(function (o) { return { cn: o.cn, priceCny: o.priceCny }; })
      },
      ko: {
        title: p.koTitle,
        category: p.category,
        tags: p.tags,
        options: p.options.map(function (o) { return { cn: o.cn, ko: o.ko }; })
      },
      weightKg: p.weightKg,
      status: p.status,
      risk: p.risk,
      imgNote: p.imgNote || ''
    };
  }

  function exportJSON() {
    var data = state.products.map(toExportObject);
    download('sourcing-studio-' + stamp() + '.json', JSON.stringify(data, null, 2), 'application/json');
    toast('JSON 내보내기 완료 (' + data.length + '건)', 'ok');
  }

  function csvCell(v) {
    var s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function exportCSV() {
    var head = ['id', 'titleCn', 'priceCny', 'titleKo', 'category', 'tags', 'optionsCn', 'optionsKo', 'weightKg', 'status', 'risk', 'sourceSite', 'url', 'collectedAt'];
    var lines = [head.join(',')];
    state.products.forEach(function (p) {
      lines.push([
        p.id, p.cnTitle, p.priceCny, p.koTitle, p.category,
        p.tags.join('|'),
        p.options.map(function (o) { return o.cn; }).filter(Boolean).join('|'),
        p.options.map(function (o) { return o.ko; }).filter(Boolean).join('|'),
        p.weightKg, p.status, p.risk.join('|'), p.sourceSite, p.url, p.collectedAt
      ].map(csvCell).join(','));
    });
    download('sourcing-studio-' + stamp() + '.csv', '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
    toast('CSV 내보내기 완료 (' + state.products.length + '건)', 'ok');
  }

  function stamp() {
    var d = new Date();
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') +
      '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
  }

  /* ---------------------------------------------------------
     뷰 전환
     --------------------------------------------------------- */
  var VIEW_TITLES = { inbox: '검수 인박스', calc: '마진 계산기', market: '마켓 등록 준비', data: '가져오기·내보내기' };

  function setView(view) {
    state.view = view;
    ['inbox', 'calc', 'market', 'data'].forEach(function (v) {
      document.getElementById('view-' + v).hidden = (v !== view);
    });
    document.querySelectorAll('.nav-item').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-view') === view);
    });
    document.getElementById('crumb').textContent = VIEW_TITLES[view] || '';
    document.getElementById('app').classList.remove('nav-open');
    document.getElementById('scrim').hidden = true;
    if (view === 'calc') renderCalc();
    if (view === 'market') renderMarket();
    if (view === 'data') {
      document.getElementById('exportCount').textContent = state.products.length;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function renderAll() {
    renderStats();
    renderList();
    renderDetail();
    renderNavCounts();
    renderMarket();
    renderSaveState();
    document.getElementById('exportCount').textContent = state.products.length;
  }

  /* ---------------------------------------------------------
     초기화
     --------------------------------------------------------- */
  function init() {
    loadAll();
    loadCalc();
    state.selectedId = state.products.length ? state.products[0].id : null;

    // nav
    document.querySelectorAll('.nav-item').forEach(function (b) {
      b.addEventListener('click', function () { setView(b.getAttribute('data-view')); });
    });

    // 모바일 사이드바
    document.getElementById('burger').addEventListener('click', function () {
      var app = document.getElementById('app');
      app.classList.add('nav-open');
      document.getElementById('scrim').hidden = false;
    });
    document.getElementById('scrim').addEventListener('click', function () {
      document.getElementById('app').classList.remove('nav-open');
      this.hidden = true;
    });

    // 통계 클릭 = 필터
    document.getElementById('stats').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-status]');
      if (!btn) return;
      state.filter.status = btn.getAttribute('data-status');
      renderStats();
      renderList();
    });

    // 검색
    var search = document.getElementById('search');
    search.addEventListener('input', function () {
      state.filter.q = search.value;
      renderList();
    });
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
      if (e.key === '/' && !typing) {
        e.preventDefault();
        setView('inbox');
        search.focus();
      } else if (!typing && (e.key === 'j' || e.key === 'k') && state.view === 'inbox') {
        moveSelection(e.key === 'j' ? 1 : -1);
      } else if (e.key === 'Escape') {
        document.getElementById('app').classList.remove('nav-open');
        document.getElementById('scrim').hidden = true;
      }
    });

    // 정렬
    document.getElementById('sortSeg').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-sort]');
      if (!btn) return;
      state.sort = btn.getAttribute('data-sort');
      this.querySelectorAll('button').forEach(function (b) { b.classList.remove('is-active'); });
      btn.classList.add('is-active');
      renderList();
    });

    // 목록 선택
    document.getElementById('productList').addEventListener('click', function (e) {
      var btn = e.target.closest('.pitem');
      if (!btn) return;
      selectProduct(btn.getAttribute('data-id'));
    });

    // 마켓 표에서 열기
    document.getElementById('marketRows').addEventListener('click', function (e) {
      var a = e.target.closest('[data-open]');
      if (!a) return;
      e.preventDefault();
      setView('inbox');
      selectProduct(a.getAttribute('data-open'));
    });

    // 계산기
    syncCalcInputs();
    bindCalc();
    renderCalc();

    // 데이터 화면
    var dropzone = document.getElementById('dropzone');
    var fileInput = document.getElementById('fileInput');
    dropzone.addEventListener('click', function () { fileInput.click(); });
    dropzone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
    });
    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files.length) handleFiles(fileInput.files);
      fileInput.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      dropzone.addEventListener(ev, function (e) {
        e.preventDefault();
        dropzone.classList.add('is-over');
      });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dropzone.addEventListener(ev, function (e) {
        e.preventDefault();
        dropzone.classList.remove('is-over');
      });
    });
    dropzone.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
    });

    document.getElementById('btnExportJson').addEventListener('click', exportJSON);
    document.getElementById('btnExportJson2').addEventListener('click', exportJSON);
    document.getElementById('btnExportCsv').addEventListener('click', exportCSV);
    document.getElementById('btnGoImport').addEventListener('click', function () { setView('data'); });

    document.getElementById('btnSampleJson').addEventListener('click', function () {
      download('sample-import.json', JSON.stringify([toExportObject(state.products[0])], null, 2), 'application/json');
    });
    document.getElementById('btnSampleCsv').addEventListener('click', function () {
      var p = state.products[0];
      var head = 'id,titleCn,priceCny,titleKo,category,tags,optionsCn,optionsKo,weightKg,status,risk\n';
      var row = [p.id, p.cnTitle, p.priceCny, p.koTitle, p.category, p.tags.join('|'),
        p.options.map(function (o) { return o.cn; }).join('|'),
        p.options.map(function (o) { return o.ko; }).join('|'),
        p.weightKg, p.status, p.risk.join('|')].map(csvCell).join(',');
      download('sample-import.csv', '\uFEFF' + head + row, 'text/csv;charset=utf-8');
    });

    document.getElementById('btnReset').addEventListener('click', function () {
      if (!confirm('수정한 내용을 모두 지우고 데모 데이터로 되돌릴까요?')) return;
      try { localStorage.removeItem(LS_PRODUCTS); } catch (e) { /* 무시 */ }
      state.products = demoProducts();
      state.selectedId = state.products[0].id;
      state.savedAt = null;
      var log = document.getElementById('importLog');
      if (log) { log.hidden = true; log.innerHTML = ''; }
      renderAll();
      toast('데모 데이터로 초기화했습니다', 'ok');
    });

    // 스티키 헤더 그림자
    var mark = function () {
      var t = document.querySelector('.topbar');
      t.classList.toggle('stuck', window.scrollY > 4);
    };
    window.addEventListener('scroll', mark, { passive: true });
    mark();

    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
