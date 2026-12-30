/* 데이지 AI 회사 본부 웹 에디션 — 순수 로직 엔진 (브라우저 로컬 전용) */
(function (global) {
  "use strict";

  /* ============================================================
   * 0. 공통 유틸
   * ============================================================ */
  function normText(s) {
    return String(s == null ? "" : s).replace(/[\[\]]/g, "").replace(/[\s\-_]+/g, "").toLowerCase();
  }
  function escHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v, d) {
    if (v === null || v === undefined || v === "") return d === undefined ? 0 : d;
    var n = Number(String(v).replace(/[,\s₩원¥]/g, ""));
    return isFinite(n) ? n : (d === undefined ? 0 : d);
  }
  function won(n) { return Math.round(n).toLocaleString("ko-KR") + "원"; }
  function ceilUnit(x, unit) {
    var u = unit || 100;
    return Math.ceil((x - 1e-9) / u) * u;
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function todayStamp() {
    var d = new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + "-" + pad2(d.getHours()) + pad2(d.getMinutes());
  }
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 600);
  }
  function downloadText(text, filename, mime) {
    downloadBlob(new Blob([text], { type: mime || "text/plain;charset=utf-8" }), filename);
  }
  function downloadWorkbook(wb, filename) {
    var out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    downloadBlob(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename);
  }

  /* ============================================================
   * 1. 금지어 검사 (기본 DB + 사용자 추가/허용어)
   * ============================================================ */
  var HANGUL_RE = /[가-힣]/;
  function wordBoundaryOk(text, start, end, key) {
    if (HANGUL_RE.test(key)) {
      var before = start > 0 ? text[start - 1] : "";
      var after = end < text.length ? text[end] : "";
      if (before && HANGUL_RE.test(before)) return false;
      if (after && HANGUL_RE.test(after)) return false;
      return true;
    }
    var b = start > 0 ? text[start - 1].toLowerCase() : "";
    var a = end < text.length ? text[end].toLowerCase() : "";
    if (b && /[a-z0-9]/.test(b)) return false;
    if (a && /[a-z0-9]/.test(a)) return false;
    return true;
  }
  function buildForbiddenEntries(fbDoc, custom) {
    custom = custom || { hard: [], allow: [] };
    var allowKeys = {};
    (custom.allow || []).forEach(function (t) { var k = normText(t); if (k) allowKeys[k] = true; });
    var entries = [];
    (fbDoc.entries || []).forEach(function (e) {
      var k = e.key || normText(e.term);
      if (allowKeys[k]) return;
      entries.push({ term: e.term, key: k, tier: e.tier, category: e.category || "", mode: e.match_mode || "substring" });
    });
    (custom.hard || []).forEach(function (t) {
      var k = normText(t);
      if (!k || allowKeys[k]) return;
      var mode = (/^[A-Za-z0-9 .&\-]{1,12}$/.test(t) && k.length <= 5) ? "word" : "substring";
      entries.push({ term: t, key: k, tier: "HARD_BLOCK", category: "custom", mode: mode });
    });
    return entries;
  }
  function checkForbidden(text, entries, snippetContext) {
    if (text == null || !String(text).trim()) return [];
    var s = String(text);
    var compact = "", posMap = [];
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === "[" || ch === "]") continue;
      if (/\s/.test(ch) || ch === "-" || ch === "_") continue;
      var lc = ch.toLowerCase();
      for (var j = 0; j < lc.length; j++) { compact += lc[j]; posMap.push(i); }
    }
    if (!compact) return [];
    var hits = [];
    var ctx = snippetContext == null ? 24 : snippetContext;
    for (var e = 0; e < entries.length; e++) {
      var en = entries[e];
      if (en.tier === "ALLOW_SAFE") continue;
      var key = en.key;
      if (!key || key.length > compact.length) continue;
      var from = 0;
      while (true) {
        var pos = compact.indexOf(key, from);
        if (pos < 0) break;
        from = pos + 1;
        if (pos + key.length - 1 >= posMap.length) continue;
        var start = posMap[pos];
        var end = posMap[pos + key.length - 1] + 1;
        if (en.mode === "word" && !wordBoundaryOk(s, start, end, key)) continue;
        var aa = Math.max(0, start - ctx), bb = Math.min(s.length, end + ctx);
        var snip = s.slice(aa, bb).replace(/[\r\n]+/g, " ");
        hits.push({ term: en.term, tier: en.tier, category: en.category, matched: s.slice(start, end), snippet: snip });
        break; // 같은 단어는 한 번만
      }
    }
    return hits;
  }

  /* ============================================================
   * 2. 하드 컷 자동 분류
   * ============================================================ */
  function compileRules(rules) {
    var comp = { hard: [], hold: [] };
    (rules.hard_cut || []).forEach(function (h) {
      try { comp.hard.push({ name: h.name, rx: new RegExp(h.pattern, "i"), neg: h.exclude ? new RegExp(h.exclude, "i") : null }); } catch (e) {}
    });
    (rules.hold || []).forEach(function (h) {
      try { comp.hold.push({ name: h.name, rx: new RegExp(h.pattern, "i") }); } catch (e) {}
    });
    var le = rules.led_exception || {};
    comp.led = {
      electric: le.electric_pattern ? new RegExp(le.electric_pattern, "i") : null,
      led: le.led_pattern ? new RegExp(le.led_pattern, "i") : /LED|무드등|조명|램프/i,
      decor: le.decor_pattern ? new RegExp(le.decor_pattern, "i") : null,
      highRisk: le.high_risk_pattern ? new RegExp(le.high_risk_pattern, "i") : null,
      label: le.label || "개인 자가사용 LED 소품(경고)",
      note: le.note || "소형 LED 장식·소품 — 개인 자가사용 1개 통관 예외(경고 후 진행 가능)"
    };
    comp.riskyCats = {};
    (rules.forbidden_risky_categories || []).forEach(function (c) { comp.riskyCats[c] = true; });
    return comp;
  }
  // 완화 기준(2026-12-30 사용자 확정): 명백한 글로벌 브랜드·캐릭터 IP·의료/화장품/생활화학·화기(용접 포함)·방탄/위법(레이저)만 A-1 삭제
  var RELAXED_A1_CUT = { "캐릭터 IP": 1, "화장품·의료·생활화학": 1, "화기·연소·난방": 1, "레이저": 1, "방어장비·위험": 1, "지재권(차종)": 1 };
  var RELAXED_KEEP_FORBIDDEN = { brand_character_ip: 1, brand_luxury_fashion: 1, brand_other: 1, medical_efficacy: 1, chemical_hazard: 1, illegal_device: 1, weapon: 1, gambling_tobacco: 1, adult: 1 };
  function classifyItem(name, tags, hits, comp, mode) {
    var relaxed = (mode === "relaxed");
    var text = (name || "") + " " + (tags || "");
    if (hits && hits.length) {
      var risky = hits.filter(function (h) { return h.tier === "HARD_BLOCK" && comp.riskyCats[h.category] && (!relaxed || RELAXED_KEEP_FORBIDDEN[h.category]); });
      if (risky.length) {
        var terms = [];
        risky.forEach(function (h) { if (terms.indexOf(h.term) < 0) terms.push(h.term); });
        return { grade: "A-1", cat: "금지어 HARD(브랜드·위험)", reason: "금지어 HARD 검출: " + terms.slice(0, 4).join(", ") + (relaxed ? " — 완화 기준에서도 삭제" : " — 무관용 하드 컷") };
      }
    }
    for (var i = 0; i < comp.hard.length; i++) {
      var r = comp.hard[i];
      var m = r.rx.exec(text);
      if (!m) continue;
      if (r.neg && r.neg.test(text)) continue;
      // 개인 자가사용 1개 소형 LED 장식·소품 예외 → 경고(B)
      // (상품명에 LED·조명·무드등 + 장식·소품·오브제가 함께 있고 고위험 전기 단어가 없을 때만)
      if (comp.led.electric && r.name === "전기·전자·조명·배터리" && comp.led.led.test(name || "") && comp.led.decor.test(name || "") && comp.led.highRisk && !comp.led.highRisk.test(text)) {
        return { grade: "B", cat: comp.led.label, reason: comp.led.note + " (검출: '" + m[0] + "')" };
      }
      if (relaxed) {
        var keepA1 = !!RELAXED_A1_CUT[r.name] || ((r.name === "산업안전 보호구" || r.name === "전동공구·전동기계") && /용접|토치|히팅건|열풍기|버너/.test(m[0]));
        if (keepA1) return { grade: "A-1", cat: r.name, reason: "키워드 '" + m[0] + "' — " + r.name + " (완화 기준에서도 삭제)" };
        return { grade: "B", cat: r.name + " (완화 보류)", reason: "완화 기준: 키워드 '" + m[0] + "' — " + r.name + " → 바로 삭제하지 않고 B 보류(직접 살릴지 결정)" };
      }
      return { grade: "A-1", cat: r.name, reason: "키워드 '" + m[0] + "' — " + r.name + " 하드 컷" };
    }
    for (var k = 0; k < comp.hold.length; k++) {
      var h = comp.hold[k];
      var hm = h.rx.exec(text);
      if (hm) return { grade: "B", cat: h.name, reason: "확인 필요 '" + hm[0] + "' — " + h.name };
    }
    if (hits && hits.length) {
      var hard = hits.filter(function (x) { return x.tier === "HARD_BLOCK"; });
      if (hard.length) {
        var ts = [];
        hard.forEach(function (x) { if (ts.indexOf(x.term) < 0) ts.push(x.term); });
        return { grade: "B", cat: "금지어 HARD", reason: "금지어 HARD 검출: " + ts.slice(0, 5).join(", ") + " — 문구 수정 필요" };
      }
    }
    return { grade: "C", cat: "C 안전", reason: "" };
  }

  /* ============================================================
   * 3. 올리업 엑셀 파싱 · 내보내기
   * ============================================================ */
  function extractTaobaoId(url) {
    var m = /[?&]id=(\d+)/.exec(String(url || ""));
    return m ? m[1] : "";
  }
  function readWorkbookFile(arrayBuffer) {
    return XLSX.read(new Uint8Array(arrayBuffer), { type: "array", cellDates: false });
  }
  function sheetToRows(ws) {
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });
  }
  function parseOliupWorkbook(wb, fileName) {
    var sheetName = wb.SheetNames.indexOf("수집 목록(v0.01)") >= 0 ? "수집 목록(v0.01)" : wb.SheetNames[0];
    var rows = sheetToRows(wb.Sheets[sheetName]);
    var headIdx = -1;
    for (var i = 0; i < Math.min(rows.length, 20); i++) {
      var r = rows[i].map(function (c) { return String(c || ""); });
      if (r.some(function (c) { return /^번호$/.test(c.trim()); }) && r.some(function (c) { return /URL/i.test(c); })) { headIdx = i; break; }
    }
    if (headIdx < 0) throw new Error("'" + fileName + "' 에서 헤더 행(번호 / 수집 상품 URL)을 찾지 못했습니다. 올리업 수집 목록 양식인지 확인하세요.");
    var head = rows[headIdx].map(function (c) { return String(c || "").trim(); });
    function colOf(rx) { for (var j = 0; j < head.length; j++) if (rx.test(head[j])) return j; return -1; }
    var cNo = colOf(/^번호$/), cUrl = colOf(/URL/i), cName = colOf(/상품명/), cTags = colOf(/^태그/),
      cCap = colOf(/쿠팡/), cCss = colOf(/스마트스토어/), cBase = colOf(/배대지/), cMargin = colOf(/추가 마진/),
      cTarget = colOf(/목표/), cMemo = colOf(/메모/);
    var out = [];
    for (var k = headIdx + 1; k < rows.length; k++) {
      var row = rows[k];
      var url = cUrl >= 0 ? String(row[cUrl] || "").trim() : "";
      // 설명 행·예시 URL 행 제외 (실제 상품 URL 은 공백 없이 http로 시작)
      if (!/^https?:\/\/\S+$/i.test(url)) continue;
      if (cNo >= 0 && /^설명$/.test(String(row[cNo] || "").trim())) continue;
      if (/^※/.test(String(row[cName >= 0 ? cName : 0] || "").trim())) continue;
      out.push({
        file: fileName, no: cNo >= 0 ? (String(row[cNo] || "").trim() || String(out.length + 1)) : String(out.length + 1),
        url: url, name: String(cName >= 0 ? row[cName] || "" : "").trim(), tags: String(cTags >= 0 ? row[cTags] || "" : "").trim(),
        cap: cCap >= 0 ? String(row[cCap] || "").trim() : "", css: cCss >= 0 ? String(row[cCss] || "").trim() : "",
        base: cBase >= 0 ? String(row[cBase] || "").trim() : "", margin: cMargin >= 0 ? String(row[cMargin] || "").trim() : "",
        target: cTarget >= 0 ? String(row[cTarget] || "").trim() : "", memo: cMemo >= 0 ? String(row[cMemo] || "").trim() : ""
      });
    }
    return out;
  }
  /* rows: classified items; template: {headerRows:[[...],[...],[...]], guide:[[...]], colWidths:[...]} */
  function buildOliupWorkbook(keepRows, template) {
    template = template || {};
    var aoa = [];
    var hdr = template.sheetRows || [
      ["※ '수집 상품 URL'만 넣으면 수집할 수 있어요. 4행부터 한 줄에 상품 하나씩, 한 파일에 100개까지 입력해주세요. 2행(열 이름)은 지우지 말아주세요. 3행(설명)은 그대로 둬도 수집되지 않아요. 자세한 내용은 [작성 안내] 시트에 있어요."],
      ["번호", "수집 상품 URL(필수)", "상품명(선택)", "태그(선택)", "카테고리 코드[쿠팡](선택)", "카테고리 코드[스마트스토어](선택)", "배대지 비용(선택)", "추가 마진(선택)", "목표대표가(선택)", "메모(선택)"],
      ["설명"]
    ];
    hdr.forEach(function (r) { aoa.push(r.slice()); });
    keepRows.forEach(function (o, i) {
      aoa.push([i + 1, o.url, o.name, o.tags || "", o.cap || "", o.css || "", o.base || "", o.margin || "", o.target || "", o.memo || ""]);
    });
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = (template.colWidths || [{ wch: 6 }, { wch: 60 }, { wch: 42 }, { wch: 30 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 18 }]).map(function (w) { return { wch: (w && w.wch) || w || 12 }; });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "수집 목록(v0.01)");
    if (template.guide && template.guide.length) {
      var wg = XLSX.utils.aoa_to_sheet(template.guide);
      XLSX.utils.book_append_sheet(wb, wg, "작성 안내");
    }
    return wb;
  }
  function buildAuditCsv(rows) {
    var head = ["파일", "원본번호", "상품ID", "상품명", "태그", "스마트스토어카테고리", "배대지비용_올리업기본", "등급", "위험유형", "사유", "금지어_HARD", "금지어_CONTEXT", "중복(원본참조)", "통합본_번호", "URL"];
    var lines = [head.join(",")];
    rows.forEach(function (o) {
      var hard = (o.hits || []).filter(function (h) { return h.tier === "HARD_BLOCK"; }).map(function (h) { return h.term; });
      var ctx = (o.hits || []).filter(function (h) { return h.tier === "CONTEXT_CHECK"; }).map(function (h) { return h.term; });
      var vals = [o.file, o.no, o.tid, o.name, o.tags, o.css, o.base, o.grade, o.cat, o.reason, hard.join("; "), ctx.join("; "), o.dupOf || "", o.mergedNo || "", o.url];
      lines.push(vals.map(function (v) {
        var s = String(v == null ? "" : v);
        return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(","));
    });
    return "\uFEFF" + lines.join("\r\n");
  }

  /* ============================================================
   * 4. 배대지 · 마진 계산 엔진
   * ============================================================ */
  var FREIGHT_LABEL_MAP = [
    [/기본\s*0\.5\s*kg|0\.5\s*kg\s*기본|weight_base/i, "weight_base_0_5kg"],
    [/0\.5\s*kg\s*당|weight_per/i, "weight_per_0_5kg"],
    [/최소\s*(과금\s*)?무게|weight_min/i, "weight_min_kg"],
    [/확인\s*상한|weight_max/i, "weight_max_kg"],
    [/기본요금|1kg\s*까지|sea_base/i, "sea_base_1kg"],
    [/초과\s*단가|1kg당|추가\s*단가|per_kg/i, "sea_per_kg_over_1"],
    [/나눔|부피무게|vol_divisor|6000/i, "vol_divisor"],
    [/절상|weight_step/i, "weight_step_kg"],
    [/한\s*변|kd_max_dim/i, "kd_max_dim_cm"],
    [/세\s*변|kd_max_dimsum/i, "kd_max_dimsum_cm"],
    [/무게\s*기준|kd_max_weight/i, "kd_max_weight_kg"],
    [/LCL/i, "lcl_per_0_1cbm"],
    [/기본\s*안전\s*할증|safety_buffer|buffer/i, "default_safety_buffer"],
    [/최소\s*배대지|min_freight/i, "min_freight"],
    [/올림|round_up/i, "round_up"]
  ];
  var MARGIN_LABEL_MAP = [
    [/환율|fx/i, "fx"],
    [/카드|card/i, "card_pct"],
    [/목표\s*마진|margin_pct/i, "margin_pct"],
    [/추가\s*마진|add_margin/i, "add_margin"],
    [/안전\s*할증|buffer/i, "buffer"],
    [/올림|ceil/i, "ceil_unit"],
    [/최소\s*배대지|min_freight/i, "min_freight"],
    [/스마트스토어|smartstore|ss/i, "fee.smartstore"],
    [/쿠팡|coupang/i, "fee.coupang"],
    [/11번가|eleven|11st/i, "fee.eleven"],
    [/지마켓|gmarket|gm/i, "fee.gmarket"]
  ];
  function setDeep(obj, path, val) {
    var parts = path.split(".");
    var cur = obj;
    for (var i = 0; i < parts.length - 1; i++) { if (typeof cur[parts[i]] !== "object" || cur[parts[i]] == null) cur[parts[i]] = {}; cur = cur[parts[i]]; }
    cur[parts[parts.length - 1]] = val;
  }
  function buildWeightTableFromBasic(b) {
    var step = num(b && b.weight_step_kg, 0.5) || 0.5;
    var base = num(b && b.weight_base_0_5kg, 5400);
    var per = num(b && b.weight_per_0_5kg, 800);
    var maxKg = num(b && b.weight_max_kg, 30.5) || 30.5;
    var out = [];
    for (var i = 0; i < 400; i++) {
      var kg = Math.round(step * (i + 1) * 1000) / 1000;
      if (kg > maxKg + 1e-9) break;
      out.push([kg, base + i * per]);
    }
    return out;
  }
  function weightOnlyFee(billKg, b, freightCfg) {
    var step = num(b && b.weight_step_kg, 0.5) || 0.5;
    var base = num(b && b.weight_base_0_5kg, 5400);
    var per = num(b && b.weight_per_0_5kg, 800);
    var tbl = (freightCfg && freightCfg.weight_table) || [];
    if (tbl.length) {
      for (var i = 0; i < tbl.length; i++) {
        if (tbl[i][0] >= billKg - 1e-9) return tbl[i][1];
      }
      var last = tbl[tbl.length - 1];
      var prev = tbl.length >= 2 ? tbl[tbl.length - 2] : null;
      var delta = prev ? (last[1] - prev[1]) : per;
      var stepsOver = Math.max(1, Math.ceil((billKg - last[0]) / step - 1e-9));
      return last[1] + stepsOver * delta;
    }
    return base + Math.max(0, Math.round((billKg - 0.5) / step)) * per;
  }
  function parseFreightRows(sheets) {
    // sheets: [{name, rows:[[...]]}]
    var cfg = JSON.parse(JSON.stringify(global.__freightDefault || {}));
    var updated = {}, warnings = [];
    var weightBasicUpdated = false, weightTableUpdated = false, legacyUpdated = false;
    var basic = cfg.basic || (cfg.basic = {});
    sheets.forEach(function (sh) {
      var nm = String(sh.name || "");
      var rows = sh.rows || [];
      if (/무게별|weight[\s_]*table|kg별/i.test(nm)) {
        var wt = [];
        for (var wi = 0; wi < rows.length; wi++) {
          var wr = rows[wi] || [];
          var wkg = num(wr[0], NaN), wfee = num(wr[1], NaN);
          if (isFinite(wkg) && isFinite(wfee) && wkg > 0) wt.push([wkg, wfee]);
        }
        if (wt.length) { wt.sort(function (x, y) { return x[0] - y[0]; }); cfg.weight_table = wt; weightTableUpdated = true; updated.weight_table = wt.length; }
        return;
      }
      if (/부피\s*할증|surcharge/i.test(nm)) {
        var out = [], hi = -1;
        for (var i = 0; i < rows.length; i++) {
          var r = rows[i];
          if (r.some(function (c) { return /할증/.test(String(c)); })) { hi = i; continue; }
          if (hi < 0) { if (r.length >= 3 && isFinite(Number(r[0])) && isFinite(Number(r[2]))) hi = i - 1; else continue; }
          var a = num(r[0], NaN), b = num(r[1], NaN), f = num(r[2], NaN);
          if (isFinite(a) && isFinite(f) && (r[0] !== "" || r[2] !== "")) out.push({ from: a, to: isFinite(b) ? b : 99999, fee: f });
        }
        if (out.length) { cfg.volume_surcharge = out; updated.volume_surcharge = out.length; }
        return;
      }
      if (/경동|kd|운임표/i.test(nm)) {
        var kd = [], hk = -1;
        for (var k = 0; k < rows.length; k++) {
          var kr = rows[k];
          if (kr.some(function (c) { return /운임/.test(String(c)); })) { hk = k; continue; }
          if (hk < 0) { if (kr.length >= 2 && isFinite(Number(kr[0])) && isFinite(Number(kr[1]))) hk = k - 1; else continue; }
          var v = num(kr[0], NaN), fee = num(kr[1], NaN);
          if (isFinite(v) && isFinite(fee)) kd.push([v, fee]);
        }
        if (kd.length) { kd.sort(function (x, y) { return x[0] - y[0]; }); cfg.kd_table = kd; updated.kd_table = kd.length; }
        return;
      }
      // 기본요율 key/value (시트 이름 무관)
      for (var m = 0; m < rows.length; m++) {
        var row = rows[m];
        if (!row || row.length < 2) continue;
        var label = String(row[0] == null ? "" : row[0]).trim();
        var rawVal = row[1];
        if (!label || rawVal === "" || rawVal == null) continue;
        var val = num(rawVal, NaN);
        if (!isFinite(val)) continue;
        var key = null;
        if (basic[label] !== undefined) key = label;
        else if (/^\s*(weight_base_0_5kg|weight_per_0_5kg|weight_min_kg|weight_max_kg|sea_base_1kg|sea_per_kg_over_1|vol_divisor|weight_step_kg|kd_max_dim_cm|kd_max_dimsum_cm|kd_max_weight_kg|lcl_per_0_1cbm|default_safety_buffer|min_freight|round_up)\s*$/i.test(label)) key = label.trim();
        else { for (var p = 0; p < FREIGHT_LABEL_MAP.length; p++) { if (FREIGHT_LABEL_MAP[p][0].test(label)) { key = FREIGHT_LABEL_MAP[p][1]; break; } } }
        if (!key) { if (m > 0 && !/항목|구분|이름/.test(label)) warnings.push("알 수 없는 항목: " + label); continue; }
        if (key === "default_safety_buffer" && val < 0) { warnings.push("안전 할증이 음수라 무시: " + label); continue; }
        if ((key === "vol_divisor" || key === "weight_step_kg") && val <= 0) { warnings.push("0 이하 값 무시: " + label); continue; }
        if ((key === "weight_base_0_5kg" || key === "weight_per_0_5kg" || key === "weight_min_kg" || key === "weight_max_kg") && val < 0) { warnings.push("음수 값 무시: " + label); continue; }
        if (key === "weight_base_0_5kg" || key === "weight_per_0_5kg" || key === "weight_min_kg" || key === "weight_max_kg") weightBasicUpdated = true;
        if (key === "sea_base_1kg" || key === "sea_per_kg_over_1" || key === "lcl_per_0_1cbm" || key === "kd_max_dim_cm" || key === "kd_max_dimsum_cm" || key === "kd_max_weight_kg") legacyUpdated = true;
        basic[key] = val; updated[key] = val;
      }
    });
    if (!Object.keys(updated).length) throw new Error("요율표에서 읽을 수 있는 항목이 없습니다. 샘플 요율표 .xlsx의 시트 이름과 열 구성을 확인하세요.");
    if (weightBasicUpdated && !weightTableUpdated) cfg.weight_table = buildWeightTableFromBasic(basic);
    if (weightBasicUpdated || weightTableUpdated) cfg.mode = "weight_only";
    else if (legacyUpdated) cfg.mode = "sea";
    cfg.updated_at = new Date().toISOString().slice(0, 10);
    return { cfg: cfg, updated: updated, warnings: warnings };
  }
  function parseMarginRows(sheets) {
    var cfg = JSON.parse(JSON.stringify(global.__marginDefault || {}));
    if (!cfg.fees) cfg.fees = {};
    var updated = {}, warnings = [];
    sheets.forEach(function (sh) {
      (sh.rows || []).forEach(function (row, idx) {
        if (!row || row.length < 2) return;
        var label = String(row[0] == null ? "" : row[0]).trim();
        var val = num(row[1], NaN);
        if (!label || !isFinite(val)) return;
        var key = null;
        if (label === "fx" || label === "card_pct" || label === "margin_pct" || label === "add_margin" || label === "buffer" || label === "ceil_unit" || label === "min_freight") key = label;
        else if (/^(fees\.)?(smartstore|coupang|eleven|gmarket)$/i.test(label)) key = label.indexOf("fees.") === 0 ? label : "fee." + label.toLowerCase();
        else if (/수수료율\(%\)|수수료율/.test(label)) {
          if (/스마트스토어/.test(label)) key = "fee.smartstore";
          else if (/쿠팡/.test(label)) key = "fee.coupang";
          else if (/11번가/.test(label)) key = "fee.eleven";
          else if (/지마켓/.test(label)) key = "fee.gmarket";
        } else {
          for (var p = 0; p < MARGIN_LABEL_MAP.length; p++) { if (MARGIN_LABEL_MAP[p][0].test(label)) { key = MARGIN_LABEL_MAP[p][1]; break; } }
        }
        if (!key) return;
        if (key === "fx" && val <= 0) { warnings.push("환율 0 이하 무시"); return; }
        if (key.indexOf("fee.") === 0) { var f = val; if (f < 0 || f >= 100) { warnings.push("수수료율 범위 오류 무시: " + label); return; } cfg.fees[key.slice(4)] = f; }
        else { if (key === "margin_pct" && val < 0) { warnings.push("마진율 음수 무시"); return; } cfg[key] = val; }
        updated[key] = val;
      });
    });
    if (!Object.keys(updated).length) throw new Error("마진설정표에서 읽을 수 있는 항목이 없습니다. 샘플 마진설정표 .xlsx를 참고하세요.");
    cfg.updated_at = new Date().toISOString().slice(0, 10);
    return { cfg: cfg, updated: updated, warnings: warnings };
  }
  function calcFreight(sh, freightCfg, marginCfg) {
    var b = freightCfg.basic || {};
    var L = num(sh.L), W = num(sh.W), H = num(sh.H), kg = num(sh.kg);
    var vol = L * W * H;
    var cbm = vol / 1e6;
    var volKg = vol / (b.vol_divisor || 6000);
    var step = b.weight_step_kg || 0.5;
    var dimMax = Math.max(L, W, H), dimSum = L + W + H;
    var buffer = (sh.buffer === "" || sh.buffer == null || !isFinite(Number(sh.buffer))) ? (b.default_safety_buffer != null ? b.default_safety_buffer : ((marginCfg && marginCfg.buffer) != null ? marginCfg.buffer : 0)) : num(sh.buffer);
    var unit = b.round_up || 100;
    if (freightCfg.mode === "weight_only") {
      // 실버 등급 무게 기준 전용 (2026-12-30 확정): 0.5kg 단위 올림 · 기본 0.5kg 5,400원 + 0.5kg당 800원 · 부피/부피할증/경동/LCL 미적용
      var minKg = b.weight_min_kg || step;
      var billKgW = Math.max(minKg, Math.ceil(kg / step - 1e-9) * step);
      billKgW = Math.round(billKgW * 1000) / 1000;
      var feeW = weightOnlyFee(billKgW, b, freightCfg);
      var tblW = freightCfg.weight_table || [];
      var baseFee = tblW.length ? tblW[0][1] : (b.weight_base_0_5kg != null ? b.weight_base_0_5kg : 5400);
      var extraSteps = Math.max(0, Math.round((billKgW - 0.5) / step));
      var perStep = extraSteps > 0 ? Math.round((feeW - baseFee) / extraSteps) : (b.weight_per_0_5kg != null ? b.weight_per_0_5kg : 800);
      var rawW = feeW + buffer;
      var freightW = Math.max(b.min_freight || 0, ceilUnit(rawW, unit));
      return {
        vol: vol, cbm: cbm, volKg: volKg, billKg: billKgW, weightKg: kg, dimMax: dimMax, dimSum: dimSum, kd: false, kdFee: 0,
        mode: "weight_only", lclUnits: 0, transport: feeW, surcharge: 0, buffer: buffer, raw: rawW, freight: freightW,
        baseFee: baseFee, extraSteps: extraSteps, perStep: perStep, stepKg: step, minKg: minKg
      };
    }
    var rawW = Math.max(kg, volKg);
    var billKg = Math.ceil(rawW / step - 1e-9) * step;
    var kd = (dimMax > (b.kd_max_dim_cm || 100)) || (dimSum > (b.kd_max_dimsum_cm || 160)) || (kg >= (b.kd_max_weight_kg || 20));
    var kdFee = 0;
    if (kd) {
      var tbl = freightCfg.kd_table || [];
      for (var i = 0; i < tbl.length; i++) { if (vol <= tbl[i][0]) { kdFee = tbl[i][1]; break; } }
      if (!kdFee && tbl.length) kdFee = tbl[tbl.length - 1][1];
    }
    var mode = sh.mode || "auto";
    var autoLcl = cbm >= 0.15;
    if (mode === "auto") mode = autoLcl ? "lcl" : "special";
    var surcharge = 0, transport = 0, lclUnits = 0;
    if (mode === "lcl") {
      lclUnits = Math.max(1, Math.ceil(cbm / 0.1 - 1e-9));
      transport = lclUnits * (b.lcl_per_0_1cbm || 11480);
    } else {
      transport = (b.sea_base_1kg || 6765) + Math.max(0, billKg - 1) * (b.sea_per_kg_over_1 || 1650);
      var vs = freightCfg.volume_surcharge || [];
      for (var j = 0; j < vs.length; j++) { if (dimSum >= vs[j].from && dimSum < vs[j].to) { surcharge = vs[j].fee; break; } }
    }
    var raw = transport + kdFee + surcharge + buffer;
    var freight = Math.max(b.min_freight || 0, ceilUnit(raw, unit));
    return {
      vol: vol, cbm: cbm, volKg: volKg, billKg: billKg, weightKg: kg, dimMax: dimMax, dimSum: dimSum, kd: kd, kdFee: kdFee,
      mode: mode, lclUnits: lclUnits, transport: transport, surcharge: surcharge, buffer: buffer, raw: raw, freight: freight
    };
  }
  function calcPricing(cny, freight, marginCfg) {
    var fx = num(marginCfg.fx, 200);
    var cost = Math.round(num(cny) * fx);
    var card = Math.round(cost * num(marginCfg.card_pct, 3) / 100);
    var total = cost + card + freight;
    var base = ceilUnit(total * (1 + num(marginCfg.margin_pct, 20) / 100) + num(marginCfg.add_margin, 7000), marginCfg.ceil_unit || 100);
    var fees = marginCfg.fees || {};
    var labels = marginCfg.fee_labels || {};
    var markets = {};
    ["smartstore", "coupang", "eleven", "gmarket"].forEach(function (mk) {
      var fee = num(fees[mk], 0);
      var price = ceilUnit(base / (1 - fee / 100), marginCfg.ceil_unit || 100);
      var margin = Math.round(price * (1 - fee / 100) - total);
      markets[mk] = { label: labels[mk] || mk, fee: fee, price: price, margin: margin, marginPct: price ? (margin / price * 100) : 0 };
    });
    return { fx: fx, cost: cost, card: card, total: total, base: base, markets: markets };
  }
  function reverseWarning(price, lowest) {
    if (!(lowest > 0)) return null;
    if (price > lowest) return { level: "danger", diff: price - lowest, text: "⚠️ 역전! 판매가가 국내 최저가보다 " + won(price - lowest) + " 높음" };
    return { level: "ok", diff: lowest - price, text: "✅ 여유 " + won(lowest - price) + " (최저가 이하)" };
  }

  /* ============================================================
   * 5. 샘플 파일 생성 (다운로드용)
   * ============================================================ */
  function buildFreightSampleWorkbook(cfg, labels) {
    var b = cfg.basic || {};
    var wb = XLSX.utils.book_new();
    var lab = labels || {};
    if (cfg.mode === "weight_only") {
      var aoaW = [["항목", "값", "설명"],
        [lab.weight_base_0_5kg || "기본 0.5kg 요금(원)", b.weight_base_0_5kg, "실버 등급 기본 0.5kg = 5,400원"],
        [lab.weight_per_0_5kg || "0.5kg당 추가 단가(원)", b.weight_per_0_5kg, "0.5kg 추가마다 +800원 (1kg당 +1,600원)"],
        [lab.weight_step_kg || "무게 절상 단위(kg)", b.weight_step_kg, "0.5kg 단위 올림"],
        [lab.weight_min_kg || "최소 과금 무게(kg)", b.weight_min_kg, "0.3kg도 0.5kg로 과금"],
        [lab.weight_max_kg || "요율표 확인 상한(kg)", b.weight_max_kg, "0.5~30.5kg 사진 대조 완료(초과분은 0.5kg당 같은 단가로 연장)"],
        [lab.default_safety_buffer || "기본 안전 할증(원)", b.default_safety_buffer, "기본 0원(미적용) — 값을 넣으면 그만큼 더합니다"],
        [lab.min_freight || "최소 배대지비(원)", b.min_freight, "보통 0"],
        [lab.round_up || "배대지비 올림 단위(원)", b.round_up, "100원 올림"]
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoaW), "기본요율");
      var a2W = [["무게(kg)", "배대지비(원)"]];
      (cfg.weight_table || []).forEach(function (r) { a2W.push([r[0], r[1]]); });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a2W), "무게별요율");
      return wb;
    }
    var aoa = [["항목", "값", "설명"]];
    var keys = ["sea_base_1kg", "sea_per_kg_over_1", "vol_divisor", "weight_step_kg", "kd_max_dim_cm", "kd_max_dimsum_cm", "kd_max_weight_kg", "lcl_per_0_1cbm", "default_safety_buffer", "min_freight", "round_up"];
    keys.forEach(function (k) { aoa.push([lab[k] || k, b[k], "숫자만 바꿔 다시 업로드하세요"]); });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "기본요율");
    var a2 = [["세 변 합 이상(cm)", "세 변 합 미만(cm)", "할증(원)"]];
    (cfg.volume_surcharge || []).forEach(function (r) { a2.push([r.from, r.to, r.fee]); });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a2), "부피할증");
    var a3 = [["부피 상한(㎤)", "운임(원)"]];
    (cfg.kd_table || []).forEach(function (r) { a3.push([r[0], r[1]]); });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a3), "경동택배운임표");
    return wb;
  }
  function buildMarginSampleWorkbook(cfg) {
    var wb = XLSX.utils.book_new();
    var f = cfg.fees || {};
    var aoa = [["항목", "값", "설명"],
      ["기준 환율(¥→₩)", cfg.fx, "¥1당 원화. 올리업 live 환율 참고값"],
      ["카드 수수료율(%)", cfg.card_pct, "위안 결제 카드 수수료"],
      ["목표 마진율(%)", cfg.margin_pct, "기준가 = 총구매 × (1+마진율) + 추가 마진"],
      ["추가 마진(원)", cfg.add_margin, "기준가에 더할 금액"],
      ["기본 안전 할증(원)", cfg.buffer, "배대지 요율표에 별도 값이 없을 때 기본 적용"],
      ["기본값 올림 단위(원)", cfg.ceil_unit, "판매가·기준가 100원 올림"],
      ["최소 배대지비(원)", cfg.min_freight, "보통 0"],
      ["스마트스토어 수수료율(%)", f.smartstore != null ? f.smartstore : 6, ""],
      ["쿠팡 수수료율(%)", f.coupang != null ? f.coupang : 14, ""],
      ["11번가 수수료율(%)", f.eleven != null ? f.eleven : 14, ""],
      ["지마켓 수수료율(%)", f.gmarket != null ? f.gmarket : 9, ""]
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "설정");
    return wb;
  }
  function buildBatchSampleWorkbook() {
    var wb = XLSX.utils.book_new();
    var aoa = [["상품명", "상품가(¥)", "가로(cm)", "세로(cm)", "높이(cm)", "무게(kg)", "운송방식(특송/LCL, 비우면 자동)", "안전할증(원, 선택)", "국내 최저가(원, 선택)"],
      ["예시) 접이식 캠핑 의자", 59.9, 40, 30, 15, 2.5, "", "", 29900],
      ["예시) 대형 수납 선반", 128.0, 90, 45, 30, 8.2, "", 10000, 59900]];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "상품목록");
    return wb;
  }

  /* ============================================================
   * 6. 업로드 파일 → 시트 배열 (xlsx/csv)
   * ============================================================ */
  function fileToSheets(arrayBuffer, fileName) {
    var lower = String(fileName || "").toLowerCase();
    if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
      var text = new TextDecoder("utf-8").decode(new Uint8Array(arrayBuffer));
      if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
      var wb = XLSX.read(text, { type: "string" });
      return wb.SheetNames.map(function (n) { return { name: n, rows: sheetToRows(wb.Sheets[n]) }; });
    }
    var wb2 = readWorkbookFile(arrayBuffer);
    return wb2.SheetNames.map(function (n) { return { name: n, rows: sheetToRows(wb2.Sheets[n]) }; });
  }
  function parseBatchRows(sheets) {
    var rows = sheets[0].rows || [];
    var hi = -1, header = [];
    for (var i = 0; i < Math.min(rows.length, 15); i++) {
      var r = rows[i].map(function (c) { return String(c == null ? "" : c).trim(); });
      if (r.some(function (c) { return /상품가|단가|¥|위안/.test(c); })) { hi = i; header = r; break; }
    }
    if (hi < 0) throw new Error("상품 목록에서 헤더 행(상품가(¥) 등)을 찾지 못했습니다.");
    function col(rx) { for (var j = 0; j < header.length; j++) if (rx.test(header[j])) return j; return -1; }
    var cName = col(/상품명|이름/), cCny = col(/상품가|단가|¥|위안|가격/), cL = col(/가로|길이/), cW = col(/세로|폭/), cH = col(/높이|높/),
      cKg = col(/무게|중량/), cMode = col(/운송|방식/), cBuf = col(/안전\s*할증/), cLow = col(/최저가|국내/);
    if (cCny < 0) throw new Error("'상품가(¥)' 열을 찾지 못했습니다.");
    var out = [];
    for (var k = hi + 1; k < rows.length; k++) {
      var row = rows[k];
      if (!row || String(row[cCny] == null ? "" : row[cCny]).trim() === "") continue;
      var modeRaw = String(cMode >= 0 ? row[cMode] || "" : "").trim();
      var mode = /lcl|통합/i.test(modeRaw) ? "lcl" : (/특송|해운/i.test(modeRaw) ? "special" : "auto");
      out.push({
        name: String(cName >= 0 ? row[cName] || "" : "").trim() || ("상품 " + (out.length + 1)),
        cny: num(row[cCny]), L: num(cL >= 0 ? row[cL] : 0), W: num(cW >= 0 ? row[cW] : 0), H: num(cH >= 0 ? row[cH] : 0),
        kg: num(cKg >= 0 ? row[cKg] : 0), mode: mode,
        buffer: (cBuf >= 0 && String(row[cBuf] || "").trim() !== "") ? num(row[cBuf]) : "",
        lowest: (cLow >= 0 && String(row[cLow] || "").trim() !== "") ? num(row[cLow]) : 0
      });
    }
    return out;
  }
  function calcBatchResult(items, freightCfg, marginCfg) {
    return items.map(function (it) {
      var fg = calcFreight(it, freightCfg, marginCfg);
      var pr = calcPricing(it.cny, fg.freight, marginCfg);
      var warn = reverseWarning(pr.markets.smartstore.price, it.lowest);
      return { item: it, fg: fg, pr: pr, warn: warn };
    });
  }
  function buildBatchResultWorkbook(results, marginCfg) {
    var labels = marginCfg.fee_labels || {};
    var wOnly = !!(results.length && results[0].fg && results[0].fg.mode === "weight_only");
    var head = wOnly
      ? ["상품명", "상품가(¥)", "실무게(kg)", "과금무게(kg)", "운송방식", "배대지비(원)", "총구매(원)", "기준가(원)",
        (labels.smartstore || "스마트스토어") + " 판매가", "SS 순마진", (labels.coupang || "쿠팡") + " 판매가", "쿠팡 순마진",
        (labels.eleven || "11번가") + " 판매가", (labels.gmarket || "지마켓") + " 판매가", "국내 최저가", "역전 경고"]
      : ["상품명", "상품가(¥)", "포장(cm)", "부피무게(kg)", "과금무게(kg)", "운송방식", "배대지비(원)", "총구매(원)", "기준가(원)",
        (labels.smartstore || "스마트스토어") + " 판매가", "SS 순마진", (labels.coupang || "쿠팡") + " 판매가", "쿠팡 순마진",
        (labels.eleven || "11번가") + " 판매가", (labels.gmarket || "지마켓") + " 판매가", "국내 최저가", "역전 경고"];
    var aoa = [head];
    results.forEach(function (r) {
      var m = r.pr.markets;
      if (wOnly) {
        aoa.push([r.item.name, r.item.cny, r.item.kg, r.fg.billKg, "무게 기준(실버)", r.fg.freight, r.pr.total, r.pr.base, m.smartstore.price, m.smartstore.margin,
          m.coupang.price, m.coupang.margin, m.eleven.price, m.gmarket.price, r.item.lowest || "", r.warn ? r.warn.text : ""]);
      } else {
        aoa.push([r.item.name, r.item.cny, r.item.L + "×" + r.item.W + "×" + r.item.H, Math.round(r.fg.volKg * 10) / 10, r.fg.billKg,
          r.fg.mode === "lcl" ? "LCL" : "특송", r.fg.freight, r.pr.total, r.pr.base, m.smartstore.price, m.smartstore.margin,
          m.coupang.price, m.coupang.margin, m.eleven.price, m.gmarket.price, r.item.lowest || "", r.warn ? r.warn.text : ""]);
      }
    });
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = head.map(function (_, i) { return { wch: i === 0 ? 28 : (i === head.length - 1 ? 34 : 12) }; });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "일괄계산결과");
    return wb;
  }

  /* ============================================================
   * 7. 마켓 도구
   * ============================================================ */
  function splitList(text, sepRx) {
    return String(text || "").split(sepRx || /[\n,]+/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 0; });
  }
  function analyzeOptions(text, maxLen) {
    maxLen = maxLen || 25;
    var raw = splitList(text, /[\n]+/);
    // 한 줄에 쉼표가 여러 개면 옵션값 하나로 보고 공백만 정리. 단, 줄 자체에 쉼표로 구분된 여러 값이 있으면 분리하지 않음(옵션명에 쉼표 가능).
    return raw.map(function (v, i) {
      var cleaned = v.replace(/\s+/g, " ").trim();
      var len = cleaned.length;
      return { idx: i + 1, raw: v, cleaned: cleaned, len: len, over: len > maxLen, exceed: Math.max(0, len - maxLen) };
    });
  }
  function fixUnitValue(v, unit) {
    var s = String(v == null ? "" : v).trim();
    if (!s) return s;
    if (/^\d+(\.\d+)?$/.test(s)) return s + (unit || "개");
    return s;
  }
  function validateTagSet(name, options, keywords, ssTags, entries) {
    var kw = splitList(keywords, /[\/\n]+/);
    var seen = {}, dup = 0, kwClean = [];
    kw.forEach(function (k) { var t = k.replace(/\s+/g, " ").trim(); if (!t) return; if (seen[t]) { dup++; return; } seen[t] = 1; kwClean.push(t); });
    var tags = splitList(ssTags, /[,\n]+/);
    var seenT = {}, tDup = 0, tagClean = [];
    tags.forEach(function (k) { var t = k.replace(/\s+/g, " ").trim(); if (!t) return; if (seenT[t]) { tDup++; return; } seenT[t] = 1; tagClean.push(t); });
    var fields = [["상품명", name]];
    options.forEach(function (o, i) { fields.push(["옵션" + (i + 1), o]); });
    fields.push(["쿠팡 검색어", kwClean.join("/")]);
    fields.push(["스마트스토어 태그", tagClean.join(",")]);
    var allHits = [];
    fields.forEach(function (f) {
      checkForbidden(f[1], entries).forEach(function (h) { allHits.push({ field: f[0], term: h.term, tier: h.tier, category: h.category }); });
    });
    var hard = allHits.filter(function (h) { return h.tier === "HARD_BLOCK"; });
    var ctx = allHits.filter(function (h) { return h.tier === "CONTEXT_CHECK"; });
    return {
      kw: kwClean, kwDup: dup, kwOver: kwClean.filter(function (k) { return k.length > 20; }), kwCount: kwClean.length,
      tags: tagClean, tagDup: tDup, tagOver: tagClean.filter(function (k) { return k.length > 10; }), tagCount: tagClean.length,
      hits: allHits, hard: hard, ctx: ctx
    };
  }
  function buildCoupangRows(opt) {
    // opt: {name, cpCat, price, optType, unit, single, repOpt, options:[{name, add}], keywords, tags, code}
    var rows = [];
    var baseCode = opt.code || ("DS-" + todayStamp().replace(/[^0-9]/g, "").slice(0, 8));
    var opts = (opt.options || []).slice();
    if (!opts.length && opt.repOpt) opts = [{ name: opt.repOpt, add: 0 }];
    if (opt.single) {
      var rep = null;
      if (opt.repOpt) rep = { name: opt.repOpt, add: 0 };
      else { for (var i = 0; i < opts.length; i++) if (!opts[i].add) { rep = opts[i]; break; } }
      if (!rep) rep = opts[0] || { name: "1", add: 0 };
      opts = [rep];
    }
    opts.forEach(function (o, i) {
      var val = fixUnitValue(o.name, opt.unit);
      var isUnitOpt = /^\d+(\.\d+)?/.test(String(o.name).trim());
      rows.push({
        code: baseCode + "-" + pad2(i + 1),
        cpCat: opt.cpCat || "", name: opt.name || "",
        price: opt.price ? (num(opt.price) + (o.add || 0)) : "",
        optType: opt.optType || "수량", optVal: isUnitOpt ? val : val.replace(/\s+/g, " ").trim(),
        keywords: (opt.keywords || []).join("/"), tags: (opt.tags || []).join(", "), note: o.add ? ("추가금 " + o.add + "원") : ""
      });
    });
    return rows;
  }
  function buildCoupangWorkbook(rows) {
    var head = ["노출상품코드(참고)", "카테고리코드", "상품명", "판매가(원)", "구매옵션1 유형", "구매옵션1 값", "쿠팡 검색어(20개, '/' 구분 — I열)", "스마트스토어 태그(10개)", "비고"];
    var aoa = [head];
    rows.forEach(function (r) { aoa.push([r.code, r.cpCat, r.name, r.price, r.optType, r.optVal, r.keywords, r.tags, r.note]); });
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 16 }, { wch: 10 }, { wch: 46 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 60 }, { wch: 44 }, { wch: 16 }];
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "쿠팡_업로드_도우미");
    var note = XLSX.utils.aoa_to_sheet([
      ["안내"],
      ["· 이 파일은 쿠팡 업로드 '도우미'입니다. 실제 Wing 업로드용 .xlsm은 채팅으로 상품/엑셀을 보내 주시면 마스터 DB로 바로 빌드해 드립니다."],
      ["· 구매옵션 단위형은 반드시 숫자+단위(예: 1개)로 입력 — 숫자만 넣으면 쿠팡이 유효하지 않은 옵션값으로 거부합니다."],
      ["· 쿠팡 일괄등록은 기본 '단일 품목(대표 옵션 1개)' 권장(2026-12-30 확정)."],
      ["· 검색어는 상품당 20개 꽉 채움, 금지어 HARD 0건을 확인하세요."]
    ]);
    note["!cols"] = [{ wch: 110 }];
    XLSX.utils.book_append_sheet(wb, note, "안내");
    return wb;
  }
  function buildCoupangCsv(rows) {
    var head = ["노출상품코드(참고)", "카테고리코드", "상품명", "판매가(원)", "구매옵션1 유형", "구매옵션1 값", "쿠팡 검색어(20개, '/' 구분)", "스마트스토어 태그(10개)", "비고"];
    var lines = [head.join(",")];
    rows.forEach(function (r) {
      lines.push([r.code, r.cpCat, r.name, r.price, r.optType, r.optVal, r.keywords, r.tags, r.note].map(function (v) {
        var s = String(v == null ? "" : v);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(","));
    });
    return "\uFEFF" + lines.join("\r\n");
  }
  function parseTaobaoMapping(text, commonName) {
    var out = [];
    var lines = String(text || "").split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean);
    var perProduct = {}, prodNo = {};
    lines.forEach(function (line) {
      var p = line.split("|").map(function (s) { return s.trim(); });
      if (p.length < 2) return;
      var rawId = p[0], tid = extractTaobaoId(rawId) || (/\d{6,}/.exec(rawId) || [""])[0];
      var name = p[1] || "", cn = p[2] || "", sku = p[3] || "", cny = p[4] && isFinite(Number(p[4])) ? Number(p[4]) : "";
      if (!prodNo[tid]) prodNo[tid] = Object.keys(prodNo).length + 1;
      var no = perProduct[tid] = (perProduct[tid] || 0) + 1;
      out.push({
        no: out.length + 1, tid: tid, url: /^https?:/i.test(rawId) ? rawId : ("https://item.taobao.com/item.htm?id=" + tid),
        name: commonName || "", koOpt: name, cnOpt: cn, sku: sku, cny: cny,
        code: "DS-" + pad2(prodNo[tid]) + "-T" + (tid || "000") + "-" + pad2(no)
      });
    });
    return out;
  }
  function buildTaobaoWorkbook(rows) {
    var head = ["#", "추적코드", "상품명", "타오바오 ID", "타오바오 URL", "한글 옵션명", "중국어 원본 옵션명", "SKU ID", "할인 전 ¥"];
    var aoa = [head];
    rows.forEach(function (r) { aoa.push([r.no, r.code, r.name, r.tid, r.url, r.koOpt, r.cnOpt, r.sku, r.cny]); });
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 5 }, { wch: 22 }, { wch: 36 }, { wch: 15 }, { wch: 40 }, { wch: 28 }, { wch: 30 }, { wch: 16 }, { wch: 10 }];
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "타오바오_발주매칭");
    return wb;
  }

  /* ============================================================
   * 8. 마크다운 → 간단 HTML (규칙 원문 표시용)
   * ============================================================ */
  function mdToHtml(md) {
    var lines = String(md || "").split(/\r?\n/);
    var html = [], inUl = false;
    function inline(s) {
      return escHtml(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
    }
    lines.forEach(function (ln) {
      var t = ln.trim();
      if (/^#{1,4}\s/.test(t)) {
        if (inUl) { html.push("</ul>"); inUl = false; }
        var lvl = t.match(/^#+/)[0].length;
        html.push("<h" + Math.min(lvl, 3) + ">" + inline(t.replace(/^#+\s*/, "")) + "</h" + Math.min(lvl, 3) + ">");
      } else if (/^[-*]\s+/.test(t)) {
        if (!inUl) { html.push("<ul>"); inUl = true; }
        html.push("<li>" + inline(t.replace(/^[-*]\s+/, "")) + "</li>");
      } else if (/^---/.test(t)) {
        if (inUl) { html.push("</ul>"); inUl = false; }
      } else if (t === "") {
        if (inUl) { html.push("</ul>"); inUl = false; }
      } else {
        if (inUl) { html.push("</ul>"); inUl = false; }
        html.push("<p>" + inline(t) + "</p>");
      }
    });
    if (inUl) html.push("</ul>");
    return html.join("\n");
  }

  /* ============================================================
   * 9. 쿠팡 카테고리 스펙 + 초안 .xlsx
   * ============================================================ */
  function unitExample(po) {
    if (!po.unit) return "(자유 입력)";
    if (/^(ml|g|kg|m|l)$/i.test(po.unit)) return "500" + po.unit;
    return "1" + po.unit;
  }
  function buildCategoryDraftWorkbook(cat, opt) {
    opt = opt || {};
    var wb = XLSX.utils.book_new();
    var code = cat.code || opt.cpCat || "";
    // 1) 카테고리 스펙
    var s1 = [["항목", "값"],
      ["카테고리 코드", code], ["카테고리", cat.category || ""], ["판매대행수수료(%)", cat.fee != null ? cat.fee : ""]];
    s1.push(["", ""]);
    s1.push(["구매옵션 유형", "필수구분", "단위형(기본단위)", "입력 예시", "원문 안내"]);
    (cat.purchase_options || []).forEach(function (po) {
      s1.push([po.name, po.required || "", po.unit ? ("단위형 · " + po.unit) : "일반", po.unit ? unitExample(po) : "", String(po.raw || "").replace(/\n/g, " / ")]);
    });
    s1.push(["", ""]);
    s1.push(["검색옵션 유형", "필수구분", "허용값 개수", "허용값 예시", "원문 안내"]);
    (cat.search_options || []).forEach(function (so) {
      s1.push([so.name, so.required || "", so.allowed_count || (so.allowed ? so.allowed.length : 0), (so.allowed || []).slice(0, 8).join(" / "), String(so.raw || "").replace(/\n/g, " / ")]);
    });
    if (cat.notices && cat.notices.length) {
      s1.push(["", ""]);
      s1.push(["상품정보제공고시(고시정보) 항목", "", "", "", ""]);
      cat.notices.forEach(function (n) { s1.push([n.category || "", (n.items || []).join(" / "), "", "", ""]); });
    }
    var ws1 = XLSX.utils.aoa_to_sheet(s1);
    ws1["!cols"] = [{ wch: 26 }, { wch: 16 }, { wch: 18 }, { wch: 26 }, { wch: 70 }];
    XLSX.utils.book_append_sheet(wb, ws1, "카테고리_스펙");

    // 2) 쿠팡 업로드 초안 (현재 입력값 + 구매옵션 값)
    var poVals = opt.poValues || [];
    var pos = (cat.purchase_options || []);
    var head = ["노출상품코드(참고)", "카테고리코드", "카테고리", "상품명", "판매가(원)"];
    var nPo = Math.max(pos.length, 2);
    for (var i = 0; i < nPo; i++) { head.push("구매옵션" + (i + 1) + " 유형"); head.push("구매옵션" + (i + 1) + " 값"); }
    head = head.concat(["쿠팡 검색어(20개, '/' 구분)", "스마트스토어 태그(10개)", "수수료율(%)", "비고"]);
    var notes = [];
    var row = [opt.code || ("DS-" + todayStamp().replace(/[^0-9]/g, "").slice(0, 8) + "-01"), code, cat.category || "", opt.name || "", opt.price ? num(opt.price) : ""];
    for (var k = 0; k < nPo; k++) {
      var po = pos[k];
      var raw = poVals[k] != null ? String(poVals[k]).trim() : "";
      if (!po) { row.push("", ""); continue; }
      var val = raw;
      if (po.unit) {
        if (!val) val = unitExample(po);
        else if (/^\d+(\.\d+)?$/.test(val)) val = val + po.unit;
        if (!new RegExp("^\\d+(\\.\\d+)?" + po.unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i").test(val)) notes.push(po.name + " 단위형은 숫자+" + po.unit + " 형식(예: " + unitExample(po) + ")으로 입력하세요");
      }
      if (!val && po.required === "필수") notes.push("필수 구매옵션 '" + po.name + "' 값이 비어 있습니다");
      row.push(po.name, val);
    }
    row = row.concat([(opt.keywords || []).join("/"), (opt.tags || []).join(", "), cat.fee != null ? cat.fee : "", notes.join(" / ")]);
    var ws2 = XLSX.utils.aoa_to_sheet([head, row]);
    ws2["!cols"] = head.map(function (h, i) { return { wch: (i === 3 ? 44 : (i === head.length - 4 ? 56 : (i === head.length - 3 ? 40 : (i === head.length - 1 ? 40 : 14)))) }; });
    XLSX.utils.book_append_sheet(wb, ws2, "쿠팡_업로드_초안");

    // 3) 검색옵션 허용값 (복붙용)
    var s3 = [["#", "검색옵션 유형", "필수구분", "단위형", "허용값 개수", "허용값 전체( / 구분 )"]];
    (cat.search_options || []).forEach(function (so, i) {
      s3.push([i + 1, so.name, so.required || "", so.unit ? ("단위형 · " + so.unit) : "", so.allowed_count || (so.allowed ? so.allowed.length : 0), (so.allowed || []).join(" / ")]);
    });
    var ws3 = XLSX.utils.aoa_to_sheet(s3);
    ws3["!cols"] = [{ wch: 5 }, { wch: 22 }, { wch: 8 }, { wch: 14 }, { wch: 9 }, { wch: 110 }];
    XLSX.utils.book_append_sheet(wb, ws3, "검색옵션_허용값");

    // 4) 안내
    var s4 = [["안내"], [""],
      ["· 이 파일은 필수 구매옵션·단위형·검색옵션 안내와 입력 초안입니다. 실제 Wing 업로드용 .xlsm(117열·매크로·data/hidden/env/DV 포함)은 64MB 카테고리 마스터 DB로 빌드해야 하므로 채팅으로 요청해 주세요."],
      ["· 구매옵션 단위형 값은 반드시 숫자+단위 붙여쓰기(예: 1개, 500ml) — 숫자만 넣으면 쿠팡에서 '유효하지 않은 구매 옵션 값 혹은 단위가 존재합니다' 오류로 100% 실패합니다."],
      ["· 쿠팡 일괄등록은 기본 '단일 품목(대표 옵션 1개)' 권장(2026-12-30 사용자 확정)."],
      ["· Wing 템플릿은 다운로드할 때 선택한 카테고리 전용입니다(구매옵션·검색옵션 목록이 카테고리마다 다름). 다른 카테고리 양식에 코드만 바꿔 넣지 마세요."],
      ["· 검색옵션은 허용목록 값이 있으면 그 값 그대로, 검색옵션 단위형은 숫자만으로 통과됩니다(구매옵션 단위형만 숫자+단위 필수)."]];
    var ws4 = XLSX.utils.aoa_to_sheet(s4);
    ws4["!cols"] = [{ wch: 130 }];
    XLSX.utils.book_append_sheet(wb, ws4, "안내");
    return wb;
  }

  global.HQ = {
    normText: normText, escHtml: escHtml, num: num, won: won, ceilUnit: ceilUnit, pad2: pad2, todayStamp: todayStamp,
    downloadBlob: downloadBlob, downloadText: downloadText, downloadWorkbook: downloadWorkbook,
    buildForbiddenEntries: buildForbiddenEntries, checkForbidden: checkForbidden,
    compileRules: compileRules, classifyItem: classifyItem,
    extractTaobaoId: extractTaobaoId, readWorkbookFile: readWorkbookFile, sheetToRows: sheetToRows, parseOliupWorkbook: parseOliupWorkbook,
    buildOliupWorkbook: buildOliupWorkbook, buildAuditCsv: buildAuditCsv,
    parseFreightRows: parseFreightRows, parseMarginRows: parseMarginRows, calcFreight: calcFreight, calcPricing: calcPricing, reverseWarning: reverseWarning,
    buildFreightSampleWorkbook: buildFreightSampleWorkbook, buildMarginSampleWorkbook: buildMarginSampleWorkbook, buildBatchSampleWorkbook: buildBatchSampleWorkbook,
    fileToSheets: fileToSheets, parseBatchRows: parseBatchRows, calcBatchResult: calcBatchResult, buildBatchResultWorkbook: buildBatchResultWorkbook,
    splitList: splitList, analyzeOptions: analyzeOptions, fixUnitValue: fixUnitValue, validateTagSet: validateTagSet,
    buildCoupangRows: buildCoupangRows, buildCoupangWorkbook: buildCoupangWorkbook, buildCoupangCsv: buildCoupangCsv,
    parseTaobaoMapping: parseTaobaoMapping, buildTaobaoWorkbook: buildTaobaoWorkbook, mdToHtml: mdToHtml,
    buildCategoryDraftWorkbook: buildCategoryDraftWorkbook, unitExample: unitExample
  };
})(window);
