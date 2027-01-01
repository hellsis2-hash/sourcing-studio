/* 데이지 AI 회사 본부 웹 에디션 — UI 글루 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var LS_FREIGHT = "daisy_freight_v1", LS_MARGIN = "daisy_margin_v1", LS_CUSTOM = "daisy_custom_v1";

  var S = {
    rules: null, checklistTpl: null, forbiddenDoc: null, entries: [], comp: null,
    freightDef: null, marginDef: null, freight: null, margin: null,
    custom: { hard: [], allow: [] },
    audit: { files: [], items: [], filter: "all", q: "", mode: "strict" },
    batchResults: null, marketRows: null, tbRows: null,
    cpSpecDoc: null, cpCat: null, cpCatIndex: null,
    archive: { doc: null, batch: "all", status: "all", q: "", modal: null }
  };

  function toast(msg, isErr) {
    var el = document.createElement("div");
    el.textContent = msg;
    el.style.cssText = "position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:" + (isErr ? "#b91c1c" : "#0f172a") +
      ";color:#fff;padding:10px 18px;border-radius:10px;font-weight:600;z-index:9999;box-shadow:0 6px 20px rgba(0,0,0,.2);max-width:90vw";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 2600);
  }

  /* -------------------- 데이터 로드 -------------------- */
  function fetchJson(path) {
    return fetch(path + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(path + " 불러오기 실패 (" + r.status + ")");
      return r.json();
    });
  }
  function loadData() {
    return Promise.all([
      fetchJson("data/rules.json"), fetchJson("data/forbidden.json"),
      fetchJson("data/freight_default.json"), fetchJson("data/margin_default.json"), fetchJson("data/oliup_template.json"),
      fetchJson("data/coupang_categories.json"),
      fetchJson("data/completed_products.json").catch(function () { return null; })
    ]).then(function (arr) {
      S.rules = arr[0]; S.forbiddenDoc = arr[1]; S.freightDef = arr[2]; S.marginDef = arr[3]; S.checklistTpl = arr[4]; S.cpSpecDoc = arr[5];
      S.archive.doc = arr[6] || { products: [], base_url: "" };
      window.__freightDefault = S.freightDef; window.__marginDefault = S.marginDef;
      try { S.freight = JSON.parse(localStorage.getItem(LS_FREIGHT) || "null") || JSON.parse(JSON.stringify(S.freightDef)); } catch (e) { S.freight = JSON.parse(JSON.stringify(S.freightDef)); }
      if (S.freight.schema !== S.freightDef.schema) S.freight = JSON.parse(JSON.stringify(S.freightDef));
      try { S.margin = JSON.parse(localStorage.getItem(LS_MARGIN) || "null") || JSON.parse(JSON.stringify(S.marginDef)); } catch (e) { S.margin = JSON.parse(JSON.stringify(S.marginDef)); }
      // 신규 기본값 키가 추가됐으면 병합
      mergeDefaults(S.freight, S.freightDef, ["basic"]);
      mergeDefaults(S.margin, S.marginDef, ["fees"]);
      try { S.custom = JSON.parse(localStorage.getItem(LS_CUSTOM) || "null") || { hard: [], allow: [] }; } catch (e) { S.custom = { hard: [], allow: [] }; }
      S.custom.hard = S.custom.hard || []; S.custom.allow = S.custom.allow || [];
      S.comp = HQ.compileRules(S.rules);
      rebuildEntries();
      renderArchiveTab();
    });
  }
  function mergeDefaults(target, def, nestedKeys) {
    Object.keys(def).forEach(function (k) {
      if (nestedKeys.indexOf(k) >= 0) { target[k] = Object.assign({}, def[k], target[k] || {}); }
      else if (target[k] === undefined) target[k] = def[k];
    });
  }
  function rebuildEntries() { S.entries = HQ.buildForbiddenEntries(S.forbiddenDoc, S.custom); }

  /* -------------------- 헤더 / 탭 -------------------- */
  function renderHeader() {
    var fc = S.forbiddenDoc.counts || {};
    $("verChip").textContent = "규칙 기준: " + S.rules.updated_at + " 최신 (v" + S.rules.version + ") · 금지어 " + (fc.raw_total || fc.total || S.entries.length) + "개(정규화 " + (fc.total || S.entries.length) + "개)";
  }
  function bindTabs() {
    document.querySelectorAll(".tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll(".tab").forEach(function (b) { b.classList.remove("active"); });
        document.querySelectorAll(".panel").forEach(function (p) { p.classList.remove("active"); });
        btn.classList.add("active");
        $("panel-" + btn.dataset.tab).classList.add("active");
        if (btn.dataset.tab === "rules") renderRulesTab();
        if (btn.dataset.tab === "archive") renderArchiveTab();
      });
    });
  }

  /* ============================================================
   * TAB 1: 검수
   * ============================================================ */
  function bindAudit() {
    var dz = $("auditDrop"), inp = $("auditFiles");
    $("auditPick").addEventListener("click", function (e) { e.stopPropagation(); inp.click(); });
    dz.addEventListener("click", function (e) { if (e.target === dz || e.target.classList.contains("dz-icon")) inp.click(); });
    dz.addEventListener("dragover", function (e) { e.preventDefault(); dz.classList.add("over"); });
    dz.addEventListener("dragleave", function () { dz.classList.remove("over"); });
    dz.addEventListener("drop", function (e) {
      e.preventDefault(); dz.classList.remove("over");
      addAuditFiles(Array.prototype.slice.call(e.dataTransfer.files || []));
    });
    inp.addEventListener("change", function () { addAuditFiles(Array.prototype.slice.call(inp.files || [])); inp.value = ""; });
    $("btnAuditRun").addEventListener("click", runAudit);
    $("btnDlMerged").addEventListener("click", downloadMerged);
    $("btnDlSplit").addEventListener("click", downloadSplitZip);
    $("btnDlCsv").addEventListener("click", downloadAuditCsv);
    document.querySelectorAll('input[name="gradeFilter"]').forEach(function (r) {
      r.addEventListener("change", function () { S.audit.filter = r.value; renderAuditTable(); });
    });
    $("auditSearch").addEventListener("input", function (e) { S.audit.q = e.target.value.trim().toLowerCase(); renderAuditTable(); });
    document.querySelectorAll("#auditModeToggle .seg-btn").forEach(function (b) {
      b.addEventListener("click", function () { setAuditMode(b.dataset.mode); });
    });
    $("btnSelC").addEventListener("click", function () { setAllChecked(function (o) { return !o.dupOf && o.grade === "C"; }); });
    $("btnSelNone").addEventListener("click", function () { setAllChecked(function () { return false; }); });
    $("btnRequestDetail").addEventListener("click", copyDetailRequest);
    $("auditModeDesc").textContent = auditModeDesc(S.audit.mode);
  }
  function auditModeDesc(mode) {
    return mode === "relaxed"
      ? "완화: 글로벌 브랜드·캐릭터 IP·의료/화장품/생활화학·화기/용접·방탄/위법만 A-1 삭제 · 전기/LED·운동기구·식기/유아·애매한 KC·CONTEXT_CHECK는 B 보류"
      : "무관용: 하드 컷 13종 전부 A-1 삭제 (기본)";
  }
  function setAuditMode(mode) {
    S.audit.mode = (mode === "relaxed") ? "relaxed" : "strict";
    document.querySelectorAll("#auditModeToggle .seg-btn").forEach(function (b) { b.classList.toggle("active", b.dataset.mode === S.audit.mode); });
    $("auditModeDesc").textContent = auditModeDesc(S.audit.mode);
    if (!S.audit.items.length) { toast(S.audit.mode === "relaxed" ? "🔓 완화 기준으로 검수합니다" : "🔒 무관용 기준으로 검수합니다"); return; }
    reclassifyAudit();
    toast(S.audit.mode === "relaxed" ? "🔓 완화 기준으로 재분류했습니다" : "🔒 무관용 기준으로 재분류했습니다");
  }
  function reclassifyAudit() {
    S.audit.items.forEach(function (o) {
      if (o.manualOverride) return;
      var cls = HQ.classifyItem(o.name, o.tags, o.hits, S.comp, S.audit.mode);
      o.grade = cls.grade; o.cat = cls.cat; o.reason = cls.reason;
      o.origGrade = cls.grade; o.origCat = cls.cat; o.origReason = cls.reason;
      o.checked = (cls.grade === "C" && !o.dupOf);
    });
    refreshMergedNumbers(); renderAuditStats(); renderAuditTable();
  }
  function setAllChecked(fn) {
    S.audit.items.forEach(function (o) { o.checked = !!fn(o); });
    renderAuditTable(); updateReqCount();
  }
  function selectedAuditItems() { return S.audit.items.filter(function (o) { return o.checked && !o.dupOf; }); }
  function updateReqCount() {
    var el = $("reqCount"); if (el) el.textContent = String(selectedAuditItems().length);
    var pv = $("requestPreview"); if (pv && !pv.classList.contains("hidden")) pv.classList.add("hidden");
  }
  var REQUIRED_RULES = [
    "[필수 제작 규칙 — 위반 시 납품 금지]",
    "1. 패션(의류·신발·가방·모자 등 패션잡화 전반) 제외",
    "2. 원본 상세 이미지 5장 이상 필수 (0~4장 제외)",
    "3. 자체 카드·요약·스펙 템플릿 제작 금지 → 타오바오 원본 상세 이미지의 중국어만 Pretendard 한글로 번역",
    "4. 새로 제작해 넣는 상세 이미지는 옵션표(02_options_table)만",
    "5. 실제 완성 이미지 육안 검수 필수 (글씨 잘림·겹침·잔여 중국어·깨진 글자 0건) + 쿠팡 양식은 마스터 DB(raw/*.xlsx) 전체 검색",
    "6. 썸네일은 배경 제거(누끼) 지양 → 타오바오 원본 연출컷 유지(중국어만 한글 번역) + 대표 1장(00_thumbnail)만 직접 제작"
  ];
  function buildDetailRequestText() {
    var sel = selectedAuditItems();
    var modeTxt = S.audit.mode === "relaxed" ? "🔓 완화 기준" : "🔒 무관용 기준";
    var lines = REQUIRED_RULES.concat([""]);
    lines.push("[데이지마켓 상세페이지 제작 요청]");
    lines.push("아래 " + sel.length + "개 상품을 체크리스트 기준으로 상세페이지·썸네일·마켓 등록물까지 제작해 주세요.");
    lines.push("");
    lines.push("[공통 조건]");
    lines.push("· 검수 모드: " + modeTxt);
    lines.push("· 배대지: 실버 등급 무게 기준(0.5kg 5,400원 + 0.5kg당 800원, 0.5kg 올림 · 부피/안전할증 0원)");
    lines.push("· 쿠팡: 단일 품목(대표 옵션 1개) · 단위형 구매옵션은 숫자+단위(예: 1개)");
    lines.push("· 썸네일: 자연 배경 유지(강제 흰 누끼 금지) 3장 — 3번째는 타오바오 이미지 검색용");
    lines.push("· 체크리스트 QA 7항목 전수 확인");
    lines.push("· SS 태그 10/10 · 쿠팡 검색어 20/20 자동 완비 및 스마트스토어 등록 후 직접 입력·KC 처리 기본");
    lines.push("");
    lines.push("[선택 상품 " + sel.length + "건]");
    sel.forEach(function (o, i) {
      lines.push((i + 1) + ". [" + o.file + " #" + o.no + "] " + (o.name || "(상품명 없음)"));
      lines.push("   - 타오바오 ID: " + (o.tid || "-"));
      lines.push("   - URL: " + o.url);
      lines.push("   - 예상 원가: " + (o.cost || "파일에 상품가 없음 — 타오바오 실시간 가격 기준 자동 산정"));
      if (o.base) lines.push("   - 배대지 비용(파일 입력값): " + o.base);
      if (o.css) lines.push("   - 스마트스토어 카테고리: " + o.css);
      if (o.cap) lines.push("   - 쿠팡 카테고리: " + o.cap);
    });
    return lines.join("\n");
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.left = "-9999px"; ta.style.top = "0";
      document.body.appendChild(ta); ta.focus(); ta.select();
      var ok = document.execCommand("copy"); ta.remove(); return ok;
    } catch (e) { return false; }
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function copyDetailRequest() {
    var sel = selectedAuditItems();
    if (!sel.length) { toast("선택된 상품이 없습니다. 체크박스로 상품을 선택하거나 'C 전체 선택'을 눌러주세요.", true); return; }
    var text = buildDetailRequestText();
    $("requestPreviewText").textContent = text;
    $("requestPreview").classList.remove("hidden");
    copyText(text).then(function (ok) {
      toast(ok ? ("✅ " + sel.length + "건 요청 문구 복사 완료 — 채팅창에 Ctrl+V로 붙여넣으세요!") : "복사 실패 — 미리보기 문구를 직접 복사해 주세요.", !ok);
    });
  }
  function addAuditFiles(files) {
    files = files.filter(function (f) { return /\.(xlsx|xlsm|xls)$/i.test(f.name); });
    if (!files.length) { toast("올리업 .xlsx 파일만 올릴 수 있습니다.", true); return; }
    S.audit.files = S.audit.files.concat(files);
    renderAuditFileList();
  }
  function renderAuditFileList() {
    $("auditFileList").innerHTML = S.audit.files.map(function (f, i) {
      return '<span class="file-chip">📄 ' + HQ.escHtml(f.name) + ' <a href="#" data-i="' + i + '" class="rmfile" style="color:#b91c1c;text-decoration:none">✕</a></span>';
    }).join("");
    document.querySelectorAll(".rmfile").forEach(function (a) {
      a.addEventListener("click", function (e) { e.preventDefault(); S.audit.files.splice(Number(a.dataset.i), 1); renderAuditFileList(); });
    });
    $("btnAuditRun").disabled = S.audit.files.length === 0;
  }
  function readFileBuffer(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(new Error("파일 읽기 실패: " + file.name)); };
      fr.readAsArrayBuffer(file);
    });
  }
  function runAudit() {
    var status = $("auditStatus");
    status.textContent = "엑셀 읽는 중…";
    var jobs = S.audit.files.map(function (f) { return readFileBuffer(f).then(function (buf) { return { file: f.name, buf: buf }; }); });
    Promise.all(jobs).then(function (loaded) {
      var items = [], seen = {}, errors = [];
      loaded.forEach(function (ld) {
        var wb, rows;
        try { wb = HQ.readWorkbookFile(ld.buf); rows = HQ.parseOliupWorkbook(wb, ld.file); }
        catch (e) { errors.push(e.message); return; }
        rows.forEach(function (r) {
          var hits = HQ.checkForbidden((r.name || "") + " " + (r.tags || ""), S.entries);
          var cls = HQ.classifyItem(r.name, r.tags, hits, S.comp, S.audit.mode);
          var tid = HQ.extractTaobaoId(r.url);
          var dupOf = "";
          if (tid && seen[tid]) dupOf = seen[tid]; else if (tid) seen[tid] = r.file + "-" + r.no;
          items.push(Object.assign({}, r, {
            tid: tid, hits: hits, grade: cls.grade, cat: cls.cat, reason: cls.reason, dupOf: dupOf,
            origGrade: cls.grade, origCat: cls.cat, origReason: cls.reason, mergedNo: "",
            checked: (cls.grade === "C" && !dupOf), manualOverride: false,
            key: ld.file + "::" + r.no + "::" + items.length
          }));
        });
      });
      if (errors.length && !items.length) { status.textContent = ""; toast(errors[0], true); return; }
      S.audit.items = items;
      status.textContent = "검수 완료: " + items.length + "건" + (errors.length ? (" (오류 " + errors.length + "건: " + errors[0] + ")") : "");
      $("auditResultCard").classList.remove("hidden");
      refreshMergedNumbers();
      $("requestPreview").classList.add("hidden");
      renderAuditStats(); renderAuditTable();
      toast("검수 완료 — " + items.length + "건 (" + auditModeDesc(S.audit.mode).split(":")[0] + ")");
    }).catch(function (e) { status.textContent = ""; toast(e.message, true); });
  }
  function refreshMergedNumbers() {
    var n = 0;
    S.audit.items.forEach(function (o) { o.mergedNo = (!o.dupOf && o.grade !== "A-1") ? String(++n) : ""; });
    return n;
  }
  function countGrades() {
    var c = { total: S.audit.items.length, A1: 0, B: 0, C: 0, dup: 0, keep: 0 };
    S.audit.items.forEach(function (o) {
      if (o.dupOf) { c.dup++; return; }
      if (o.grade === "A-1") c.A1++; else if (o.grade === "B") c.B++; else c.C++;
      if (o.grade !== "A-1") c.keep++;
    });
    return c;
  }
  function renderAuditStats() {
    var c = countGrades();
    $("auditStats").innerHTML =
      '<div class="stat total"><div class="n">' + c.total + '</div><div class="l">총 수집 건수</div></div>' +
      '<div class="stat a1"><div class="n">' + c.A1 + '</div><div class="l">A-1 삭제</div></div>' +
      '<div class="stat b"><div class="n">' + c.B + '</div><div class="l">B 보류·경고</div></div>' +
      '<div class="stat c"><div class="n">' + c.C + '</div><div class="l">C 안전</div></div>' +
      '<div class="stat dup"><div class="n">' + c.dup + '</div><div class="l">중복 ID 제거</div></div>' +
      '<div class="stat total"><div class="n">' + c.keep + '</div><div class="l">통합본 포함</div></div>';
    updateReqCount();
  }
  function renderAuditTable() {
    var tb = $("auditTable").querySelector("tbody");
    var rows = S.audit.items.filter(function (o) {
      if (S.audit.filter === "dup") { if (!o.dupOf) return false; }
      else if (S.audit.filter !== "all" && (o.grade !== S.audit.filter || o.dupOf)) return false;
      if (S.audit.q) {
        var hay = (o.name + " " + o.tags + " " + o.cat + " " + o.reason + " " + o.file + " " + o.tid).toLowerCase();
        if (hay.indexOf(S.audit.q) < 0) return false;
      }
      return true;
    });
    tb.innerHTML = rows.map(function (o) {
      var hard = o.hits.filter(function (h) { return h.tier === "HARD_BLOCK"; }).map(function (h) { return h.term; });
      var ctx = o.hits.filter(function (h) { return h.tier === "CONTEXT_CHECK"; }).map(function (h) { return h.term; });
      var hitStr = (hard.length ? '<div class="hard-tag">HARD: ' + HQ.escHtml(hard.slice(0, 4).join(", ")) + '</div>' : '') +
        (ctx.length ? '<div class="ctx-tag">CONTEXT: ' + HQ.escHtml(ctx.slice(0, 4).join(", ")) + '</div>' : '');
      var badge = o.dupOf ? '<span class="grade-badge g-dup">중복</span>' : '<span class="grade-badge g-' + o.grade + '">' + o.grade + '</span>';
      var sel = '<select class="small-select grade-sel" data-key="' + HQ.escHtml(o.key) + '">' + ["A-1", "B", "C"].map(function (g) { return '<option value="' + g + '"' + (g === o.grade ? ' selected' : '') + '>' + g + '</option>'; }).join("") + '</select>';
      var idCell = HQ.escHtml(o.tid || "-") + (o.dupOf ? '<div class="muted">↔ ' + HQ.escHtml(o.dupOf) + '</div>' : (o.mergedNo ? '<div class="muted">통합 #' + o.mergedNo + '</div>' : ''));
      return '<tr>' +
        '<td class="cell-check"><input type="checkbox" class="row-check" data-key="' + HQ.escHtml(o.key) + '"' + (o.checked ? " checked" : "") + (o.dupOf ? ' disabled title="중복 ID는 제외"' : '') + '></td>' +
        '<td>' + HQ.escHtml(o.file.length > 14 ? o.file.slice(0, 14) + "…" : o.file) + '<div class="muted">#' + HQ.escHtml(o.no) + '</div></td>' +
        '<td>' + HQ.escHtml(o.no) + '</td>' +
        '<td class="cell-name">' + HQ.escHtml(o.name) + (o.tags ? '<div class="muted">🏷 ' + HQ.escHtml(o.tags) + '</div>' : '') + '</td>' +
        '<td>' + badge + '<div style="margin-top:4px">' + sel + '</div></td>' +
        '<td>' + HQ.escHtml(o.cat) + '</td>' +
        '<td class="cell-reason">' + HQ.escHtml(o.reason) + hitStr + '</td>' +
        '<td>' + idCell + '</td></tr>';
    }).join("") || '<tr><td colspan="8" style="text-align:center;padding:18px;color:#64748b">조건에 맞는 항목이 없습니다.</td></tr>';
    tb.querySelectorAll(".row-check").forEach(function (c) {
      c.addEventListener("change", function () {
        var item = S.audit.items.filter(function (x) { return x.key === c.dataset.key; })[0];
        if (!item) return;
        item.checked = c.checked;
        updateReqCount();
      });
    });
    tb.querySelectorAll(".grade-sel").forEach(function (s) {
      s.addEventListener("change", function () {
        var key = s.dataset.key;
        var item = S.audit.items.filter(function (x) { return x.key === key; })[0];
        if (!item) return;
        item.grade = s.value;
        item.manualOverride = true;
        item.checked = (s.value === "C" && !item.dupOf);
        if (s.value !== item.origGrade) { item.cat = "수동 변경"; item.reason = "사용자가 " + item.origGrade + " → " + s.value + " 로 변경"; }
        else { item.cat = item.origCat; item.reason = item.origReason; }
        refreshMergedNumbers(); renderAuditStats(); renderAuditTable();
      });
    });
  }
  function auditStamp() { var d = new Date(); return d.getFullYear() + HQ.pad2(d.getMonth() + 1) + HQ.pad2(d.getDate()) + "-" + HQ.pad2(d.getHours()) + HQ.pad2(d.getMinutes()); }
  function downloadMerged() {
    var keep = S.audit.items.filter(function (o) { return !o.dupOf && o.grade !== "A-1"; });
    if (!keep.length) { toast("통합본에 넣을 항목이 없습니다.", true); return; }
    var wb = HQ.buildOliupWorkbook(keep, S.checklistTpl);
    HQ.downloadWorkbook(wb, "키워드소싱_올리업_" + auditStamp() + "_통합_삭제완료.xlsx");
    toast("통합본 " + keep.length + "건 다운로드");
  }
  function downloadSplitZip() {
    var keep = S.audit.items.filter(function (o) { return !o.dupOf && o.grade !== "A-1"; });
    if (!keep.length) { toast("분할본에 넣을 항목이 없습니다.", true); return; }
    var zip = new JSZip();
    var stamp = auditStamp();
    var parts = 0;
    for (var i = 0; i < keep.length; i += 100) {
      var chunk = keep.slice(i, i + 100);
      parts++;
      var wb = HQ.buildOliupWorkbook(chunk, S.checklistTpl);
      var out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
      zip.file("올리업_UPLOAD_" + stamp + "_" + parts + ".xlsx", out);
    }
    zip.generateAsync({ type: "blob" }).then(function (blob) {
      HQ.downloadBlob(blob, "올리업_UPLOAD_" + stamp + "_분할_" + parts + "개.zip");
      toast(parts + "개 파일 ZIP 다운로드");
    });
  }
  function downloadAuditCsv() {
    var csv = HQ.buildAuditCsv(S.audit.items);
    HQ.downloadText(csv, "daisy-hq-audit-" + auditStamp() + ".csv", "text/csv;charset=utf-8");
    toast("검수 상세 CSV 다운로드");
  }

  /* ============================================================
   * TAB 2: 계산기
   * ============================================================ */
  function bindCalc() {
    $("freightUpload").addEventListener("change", function (e) {
      var f = e.target.files[0]; if (!f) return; e.target.value = "";
      readFileBuffer(f).then(function (buf) {
        var sheets = HQ.fileToSheets(buf, f.name);
        var res = HQ.parseFreightRows(sheets);
        S.freight = res.cfg;
        localStorage.setItem(LS_FREIGHT, JSON.stringify(S.freight));
        renderFreightSummary();
        var msg = "✅ 요율표 적용 완료 — " + Object.keys(res.updated).join(", ") + " · 모드: " + (res.cfg.mode === "weight_only" ? "실버 무게 기준" : "해운 특송·부피/LCL") + (res.warnings.length ? " / 경고: " + res.warnings.join("; ") : "");
        setMsg("freightMsg", msg, "ok"); recalc();
      }).catch(function (err) { setMsg("freightMsg", "⛔ " + err.message, "err"); });
    });
    $("btnFreightReset").addEventListener("click", function () {
      localStorage.removeItem(LS_FREIGHT);
      S.freight = JSON.parse(JSON.stringify(S.freightDef));
      renderFreightSummary(); setMsg("freightMsg", "기본 요율표로 복원했습니다.", "ok"); recalc();
    });
    $("btnSampleFreight").addEventListener("click", function () {
      HQ.downloadWorkbook(HQ.buildFreightSampleWorkbook(S.freight, S.freightDef.labels), "배대지_요율표_샘플.xlsx");
    });
    $("marginUpload").addEventListener("change", function (e) {
      var f = e.target.files[0]; if (!f) return; e.target.value = "";
      readFileBuffer(f).then(function (buf) {
        var sheets = HQ.fileToSheets(buf, f.name);
        var res = HQ.parseMarginRows(sheets);
        S.margin = res.cfg;
        localStorage.setItem(LS_MARGIN, JSON.stringify(S.margin));
        renderMarginGrid();
        $("cFx").value = S.margin.fx;
        var msg = "✅ 마진설정표 적용 완료 — " + Object.keys(res.updated).join(", ") + (res.warnings.length ? " / 경고: " + res.warnings.join("; ") : "");
        setMsg("marginMsg", msg, "ok"); recalc();
      }).catch(function (err) { setMsg("marginMsg", "⛔ " + err.message, "err"); });
    });
    $("btnMarginReset").addEventListener("click", function () {
      localStorage.removeItem(LS_MARGIN);
      S.margin = JSON.parse(JSON.stringify(S.marginDef));
      renderMarginGrid(); setMsg("marginMsg", "기본 마진 설정으로 복원했습니다.", "ok");
      $("cFx").value = S.margin.fx;
      recalc();
    });
    $("btnSampleMargin").addEventListener("click", function () {
      HQ.downloadWorkbook(HQ.buildMarginSampleWorkbook(S.margin), "마진설정표_샘플.xlsx");
    });
    $("btnSampleBatch").addEventListener("click", function () {
      HQ.downloadWorkbook(HQ.buildBatchSampleWorkbook(), "상품목록_샘플.xlsx");
    });
    $("btnMarginSave").addEventListener("click", function () {
      S.margin.fx = HQ.num($("mgFx").value, S.margin.fx);
      S.margin.card_pct = HQ.num($("mgCard").value, 3);
      S.margin.margin_pct = HQ.num($("mgMargin").value, 20);
      S.margin.add_margin = HQ.num($("mgAdd").value, 7000);
      S.margin.buffer = HQ.num($("mgBuffer").value, 0);
      S.margin.ceil_unit = HQ.num($("mgCeil").value, 100);
      S.margin.min_freight = HQ.num($("mgMinFreight").value, 0);
      ["smartstore", "coupang", "eleven", "gmarket"].forEach(function (mk) { S.margin.fees[mk] = HQ.num($("mgFee_" + mk).value, 0); });
      localStorage.setItem(LS_MARGIN, JSON.stringify(S.margin));
      setMsg("marginMsg", "✅ 설정 저장 완료", "ok");
      $("cFx").value = S.margin.fx;
      recalc();
    });
    ["cCny", "cFx", "cL", "cW", "cH", "cKg", "cMode", "cBuffer", "cLowest"].forEach(function (id) {
      $(id).addEventListener("input", recalc); $(id).addEventListener("change", recalc);
    });
    if ($("freightMode")) $("freightMode").addEventListener("change", function () {
      S.freight.mode = $("freightMode").value;
      localStorage.setItem(LS_FREIGHT, JSON.stringify(S.freight));
      renderFreightSummary(); recalc();
      toast(S.freight.mode === "weight_only" ? "실버 무게 기준 모드로 계산합니다" : "해운 특송·부피/LCL 포함 모드로 계산합니다");
    });
    document.querySelectorAll(".quick-weight").forEach(function (b) {
      b.addEventListener("click", function () { $("cKg").value = b.dataset.kg; recalc(); });
    });
    $("batchUpload").addEventListener("change", function (e) {
      var f = e.target.files[0]; if (!f) return; e.target.value = "";
      readFileBuffer(f).then(function (buf) {
        var sheets = HQ.fileToSheets(buf, f.name);
        var items = HQ.parseBatchRows(sheets);
        if (!items.length) throw new Error("상품 목록에 데이터가 없습니다.");
        S.batchResults = HQ.calcBatchResult(items, S.freight, S.margin);
        renderBatchTable();
        setMsg("batchMsg", "✅ " + items.length + "개 상품 계산 완료 — 아래 결과 .xlsx 다운로드", "ok");
        $("btnBatchDownload").classList.remove("hidden");
      }).catch(function (err) { setMsg("batchMsg", "⛔ " + err.message, "err"); });
    });
    $("btnBatchDownload").addEventListener("click", function () {
      if (!S.batchResults) return;
      HQ.downloadWorkbook(HQ.buildBatchResultWorkbook(S.batchResults, S.margin), "배대지_마진_일괄계산_" + HQ.todayStamp() + ".xlsx");
    });
  }
  function setMsg(id, text, cls) { var el = $(id); el.textContent = text; el.className = "upload-msg " + (cls || ""); }
  function renderFreightSummary() {
    var b = S.freight.basic || {}, lab = S.freight.labels || {};
    var lines;
    if (S.freight.mode === "weight_only") {
      var tbl = S.freight.weight_table || [];
      var per = b.weight_per_0_5kg != null ? b.weight_per_0_5kg : 800, base = b.weight_base_0_5kg != null ? b.weight_base_0_5kg : 5400;
      lines = [
        "버전/기준일: " + (S.freight.updated_at || "-") + " · " + (S.freight.source || ""),
        "• 계산 모드: 실버 등급 무게 기준 전용 (2026-12-30 사용자 요율표 사진 확정)",
        "• 기본 0.5kg: " + HQ.won(base) + " · 추가 0.5kg당 +" + HQ.won(per) + " (1kg당 +1,600원) · " + b.weight_step_kg + "kg 단위 올림",
        "• 예시: 0.3kg→0.5kg " + HQ.won(base) + " / 1.2kg→1.5kg " + HQ.won(base + 2 * per) + " / 5.5kg " + HQ.won(base + 10 * per) + " / 30.5kg " + HQ.won(base + 60 * per),
        "• 부피무게·부피할증·경동 이관·LCL: 미적용(0원) · 기본 안전 할증: " + HQ.won(b.default_safety_buffer) + (b.default_safety_buffer ? "" : " (미적용)"),
        "• 요율표 확인 구간: " + (tbl.length ? (tbl[0][0] + "kg " + HQ.won(tbl[0][1]) + " ~ " + tbl[tbl.length - 1][0] + "kg " + HQ.won(tbl[tbl.length - 1][1]) + " — " + tbl.length + "개 구간 전 구간 일치 확인") : "-")
      ];
    } else {
      lines = [
        "버전/기준일: " + (S.freight.updated_at || "-") + " · " + (S.freight.source || ""),
        "• 계산 모드: 해운 특송 · 부피/LCL 포함 (직접 올린 요율표용)",
        "• " + (lab.sea_base_1kg || "해운 특송 기본요금(1kg까지)") + ": " + HQ.won(b.sea_base_1kg),
        "• " + (lab.sea_per_kg_over_1 || "초과 단가(1kg당)") + ": " + HQ.won(b.sea_per_kg_over_1),
        "• " + (lab.vol_divisor || "부피무게 나눔값") + ": " + b.vol_divisor + "  ·  무게 절상: " + b.weight_step_kg + "kg",
        "• 경동 이관: 한 변 " + b.kd_max_dim_cm + "cm 초과 / 세 변 합 " + b.kd_max_dimsum_cm + "cm 초과 / " + b.kd_max_weight_kg + "kg 이상",
        "• LCL: " + HQ.won(b.lcl_per_0_1cbm) + " / 0.1CBM  ·  기본 안전 할증: " + HQ.won(b.default_safety_buffer),
        "• 부피할증 구간: " + ((S.freight.volume_surcharge || []).length ? (S.freight.volume_surcharge || []).map(function (r) { return r.from + "~" + r.to + "cm " + HQ.won(r.fee); }).join(" / ") : "없음(0원)"),
        "• 경동 운임표: " + (S.freight.kd_table || []).length + "구간"
      ];
    }
    $("freightSummary").textContent = lines.join("\n");
    if ($("freightMode")) $("freightMode").value = S.freight.mode || "weight_only";
  }
  function renderMarginGrid() {
    var m = S.margin, f = m.fees || {};
    $("marginGrid").innerHTML =
      '<label>기준 환율(¥→₩)<input type="number" id="mgFx" step="0.01" value="' + m.fx + '"></label>' +
      '<label>카드 수수료율(%)<input type="number" id="mgCard" step="0.1" value="' + m.card_pct + '"></label>' +
      '<label>목표 마진율(%)<input type="number" id="mgMargin" step="1" value="' + m.margin_pct + '"></label>' +
      '<label>추가 마진(원)<input type="number" id="mgAdd" step="100" value="' + m.add_margin + '"></label>' +
      '<label>기본 안전 할증(원)<input type="number" id="mgBuffer" step="1000" value="' + m.buffer + '"></label>' +
      '<label>올림 단위(원)<input type="number" id="mgCeil" step="100" value="' + m.ceil_unit + '"></label>' +
      '<label>최소 배대지비(원)<input type="number" id="mgMinFreight" step="100" value="' + m.min_freight + '"></label>' +
      '<label>스마트스토어 수수료율(%)<input type="number" id="mgFee_smartstore" step="0.1" value="' + f.smartstore + '"></label>' +
      '<label>쿠팡 수수료율(%)<input type="number" id="mgFee_coupang" step="0.1" value="' + f.coupang + '"></label>' +
      '<label>11번가 수수료율(%)<input type="number" id="mgFee_eleven" step="0.1" value="' + f.eleven + '"></label>' +
      '<label>지마켓 수수료율(%)<input type="number" id="mgFee_gmarket" step="0.1" value="' + f.gmarket + '"></label>';
    $("cFx").value = $("cFx").value || m.fx;
  }
  function recalc() {
    if (!$("calcOut")) return;
    var cny = HQ.num($("cCny").value, 0);
    var fx = HQ.num($("cFx").value, S.margin.fx);
    var mode = $("freightMode") ? $("freightMode").value : (S.freight.mode || "weight_only");
    var fcfg = Object.assign({}, S.freight, { mode: mode });
    var kgNow = HQ.num($("cKg").value, 0);
    var sh = { L: HQ.num($("cL").value, 0), W: HQ.num($("cW").value, 0), H: HQ.num($("cH").value, 0), kg: kgNow, mode: $("cMode").value, buffer: $("cBuffer").value };
    var fg = HQ.calcFreight(sh, fcfg, S.margin);
    var mcfg = Object.assign({}, S.margin, { fx: fx });
    var pr = HQ.calcPricing(cny, fg.freight, mcfg);
    var lowest = HQ.num($("cLowest").value, 0);
    var mkIcons = { smartstore: "🛒", coupang: "🟠", eleven: "🔴", gmarket: "🟢" };
    var marketCards = ["smartstore", "coupang", "eleven", "gmarket"].map(function (mk) {
      var m = pr.markets[mk];
      var w = HQ.reverseWarning(m.price, lowest);
      return '<div class="mcard' + (w && w.level === "danger" ? " danger" : "") + '">' +
        '<div class="l">' + (mkIcons[mk] || "") + ' ' + HQ.escHtml(m.label) + ' · 수수료 ' + m.fee + '%</div>' +
        '<div class="v">' + HQ.won(m.price) + '</div>' +
        '<div class="s">순마진 ' + HQ.won(m.margin) + ' · ' + m.marginPct.toFixed(1) + '%</div>' +
        (w ? '<div class="w ' + (w.level === "danger" ? "warn" : "okv") + '">' + HQ.escHtml(w.text) + '</div>' : '') +
        '</div>';
    }).join("");
    var detail, freightSub;
    if (fg.mode === "weight_only") {
      freightSub = "실버 무게 기준 · " + kgNow + "kg → " + fg.billKg + "kg 과금 (0.5kg 올림)";
      detail = "배대지 내역 — 실버 등급 무게 기준: 무게 <b>" + kgNow + "kg</b> → 0.5kg 올림 <b>" + fg.billKg + "kg</b> · " +
        (fg.extraSteps > 0 ? ("기본 0.5kg " + HQ.won(fg.baseFee) + " + " + fg.extraSteps + "구간 × " + HQ.won(fg.perStep)) : ("기본 0.5kg " + HQ.won(fg.baseFee))) +
        " = " + HQ.won(fg.transport) + " + 안전할증 " + HQ.won(fg.buffer) + (fg.buffer ? "" : "(미적용)") +
        " → <b>" + HQ.won(fg.freight) + "</b>" + (fg.raw !== fg.freight ? " · 100원 올림 전 " + Math.round(fg.raw).toLocaleString() + "원" : "") +
        (fg.volKg > 0 ? " · 입력한 부피무게 " + fg.volKg.toFixed(2) + "kg은 무게 기준 모드라 미적용" : "");
    } else {
      freightSub = fg.mode === "lcl" ? ("LCL " + fg.lclUnits + " × 0.1CBM = " + HQ.won(fg.transport)) : ("해운 특송: " + HQ.won(fg.transport) + " (" + fg.billKg + "kg 과금 · 부피무게 " + fg.volKg.toFixed(1) + "kg)");
      detail = "배대지 내역 — " + freightSub + (fg.surcharge ? " + 부피할증 " + HQ.won(fg.surcharge) : "") + (fg.kd ? " + 경동 이관 " + HQ.won(fg.kdFee) : "") +
        " + 안전할증 " + HQ.won(fg.buffer) + " → <b>" + HQ.won(fg.freight) + "</b> (세 변 합 " + fg.dimSum + "cm, 최대변 " + fg.dimMax + "cm, CBM " + fg.cbm.toFixed(3) + ")" +
        (fg.raw !== fg.freight ? " · 100원 올림 전 " + Math.round(fg.raw).toLocaleString() + "원" : "");
    }
    $("calcOut").innerHTML =
      '<div class="calc-cards">' +
      '<div class="calc-card hl"><div class="l">📦 배대지비</div><div class="v" id="calcFreightVal">' + HQ.won(fg.freight) + '</div><div class="s">' + HQ.escHtml(freightSub) + '</div></div>' +
      card("원가", HQ.won(pr.cost), "¥" + cny + " × " + pr.fx) +
      card("카드 수수료", HQ.won(pr.card), S.margin.card_pct + "%") +
      card("총구매", HQ.won(pr.total), "원가+카드+배대지") +
      card("기준가", HQ.won(pr.base), "마진 " + S.margin.margin_pct + "% + " + HQ.won(S.margin.add_margin)) +
      '</div>' +
      '<div class="mini-summary" style="margin-top:10px">' + detail + '</div>' +
      '<div class="market-cards">' + marketCards + '</div>';
    document.querySelectorAll(".quick-weight").forEach(function (x) { x.classList.toggle("on", String(kgNow) === String(x.dataset.kg)); });
  }
  function card(l, v, s) { return '<div class="calc-card"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + HQ.escHtml(s) + '</div></div>'; }
  function renderBatchTable() {
    if (!S.batchResults) return;
    var labels = S.margin.fee_labels || {};
    var wOnly = !!(S.batchResults.length && S.batchResults[0].fg.mode === "weight_only");
    var thead = $("batchTable").querySelector("thead"), tbody = $("batchTable").querySelector("tbody");
    var tailHead = "</th><th>" + (labels.smartstore || "스마트스토어") + "가</th><th>SS 순마진</th><th>" + (labels.coupang || "쿠팡") + "가</th><th>쿠팡 순마진</th><th>국내 최저가</th><th>역전 경고</th></tr>";
    var tailRow = function (r, m) {
      return "</td><td>" + HQ.won(m.smartstore.price) + "</td><td>" + HQ.won(m.smartstore.margin) + "</td><td>" + HQ.won(m.coupang.price) + "</td><td>" + HQ.won(m.coupang.margin) + "</td><td>" + (r.item.lowest ? HQ.won(r.item.lowest) : "-") + "</td><td>" + (r.warn ? '<span class="' + (r.warn.level === "danger" ? "warn" : "okv") + '">' + HQ.escHtml(r.warn.text) + "</span>" : "-") + "</td></tr>";
    };
    if (wOnly) {
      thead.innerHTML = "<tr><th>상품명</th><th>상품가(¥)</th><th>무게</th><th>과금무게</th><th>배대지비</th><th>총구매</th><th>기준가" + tailHead;
      tbody.innerHTML = S.batchResults.map(function (r) {
        return "<tr><td>" + HQ.escHtml(r.item.name) + "</td><td>" + r.item.cny + "</td><td>" + r.item.kg + "kg</td><td>" + r.fg.billKg + "kg</td><td>" + HQ.won(r.fg.freight) + "</td><td>" + HQ.won(r.pr.total) + "</td><td>" + HQ.won(r.pr.base) + tailRow(r, r.pr.markets);
      }).join("");
      return;
    }
    thead.innerHTML = "<tr><th>상품명</th><th>상품가(¥)</th><th>포장(cm)</th><th>부피무게</th><th>과금무게</th><th>배대지비</th><th>총구매</th><th>기준가" + tailHead;
    tbody.innerHTML = S.batchResults.map(function (r) {
      return "<tr><td>" + HQ.escHtml(r.item.name) + "</td><td>" + r.item.cny + "</td><td>" + r.item.L + "×" + r.item.W + "×" + r.item.H + "</td><td>" + r.fg.volKg.toFixed(1) + "</td><td>" + r.fg.billKg + "</td><td>" + HQ.won(r.fg.freight) + "</td><td>" + HQ.won(r.pr.total) + "</td><td>" + HQ.won(r.pr.base) + tailRow(r, r.pr.markets);
    }).join("");
  }

  /* ============================================================
   * TAB 3: 마켓 도구
   * ============================================================ */
  function catLabel(c) { return String(c.category || "").replace(/^\[\d+\]\s*/, ""); }
  function renderCatSelect() {
    var sel = $("cpCatSelect");
    var cats = Object.keys((S.cpSpecDoc && S.cpSpecDoc.categories) || {}).map(function (k) { return S.cpSpecDoc.categories[k]; });
    sel.innerHTML = '<option value="">— 자주 쓰는 카테고리 선택 (' + cats.length + '종) —</option>' + cats.map(function (c) {
      return '<option value="' + c.code + '">[' + c.code + '] ' + HQ.escHtml(catLabel(c)) + ' · 수수료 ' + c.fee + '%</option>';
    }).join("");
  }
  function selectCuratedCat(code) {
    var cats = (S.cpSpecDoc && S.cpSpecDoc.categories) || {};
    if (!cats[code]) return false;
    S.cpCat = cats[code];
    $("cpCatSelect").value = code;
    $("mCpCat").value = code;
    var pos = S.cpCat.purchase_options || [];
    var upo = pos.filter(function (p) { return p.unit; })[0];
    if (upo) {
      $("mOptType").value = upo.name;
      var unitSel = $("mUnit");
      for (var i = 0; i < unitSel.options.length; i++) if (unitSel.options[i].value === upo.unit) { unitSel.value = upo.unit; break; }
    }
    renderCpSpec();
    return true;
  }
  function renderCpSpec() {
    var c = S.cpCat, box = $("cpSpecView");
    if (!c) { box.innerHTML = ""; return; }
    var pos = c.purchase_options || [], sos = c.search_options || [];
    var html = '<div class="spec-box">';
    html += '<div class="spec-title">[' + HQ.escHtml(c.code) + '] ' + HQ.escHtml(catLabel(c)) + ' <span class="unit-badge">판매대행수수료 ' + (c.fee != null ? c.fee : "-") + '%</span></div>';
    if (!pos.length && !sos.length) html += '<div class="muted">이 카테고리는 정밀 스펙이 아직 내장되어 있지 않습니다 — 초안에는 코드·이름·현재 입력값만 들어갑니다. 필수 구매옵션·검색옵션 허용값은 채팅으로 요청해 주세요.</div>';
    if (pos.length) {
      var upo0 = pos.filter(function (p) { return p.unit; })[0];
      html += '<div style="font-weight:800;margin-top:6px">필수 구매옵션 <span class="muted">' + (upo0 ? ('(단위형은 반드시 숫자+단위 예: ' + HQ.escHtml(HQ.unitExample(upo0)) + ')') : '(단위형 구매옵션이 있는 카테고리는 숫자+단위로 입력)') + '</span></div>';
      html += '<div class="spec-grid">' + pos.map(function (p, i) {
        var req = p.required === "필수" ? '<span class="warn">필수</span>' : '<span class="muted">선택</span>';
        return '<label class="po-field">' + HQ.escHtml(p.name) + ' ' + req + (p.unit ? '<span class="unit-badge">단위형 · ' + HQ.escHtml(p.unit) + ' → 숫자+단위 필수</span>' : '') +
          '<input type="text" id="cpPoVal_' + i + '" placeholder="' + HQ.escHtml(p.unit ? ("예) " + HQ.unitExample(p)) : "예) 블랙 / L / 2개 세트") + '"></label>';
      }).join("") + '</div>';
    }
    if (sos.length) {
      html += '<details style="margin-top:8px"><summary style="cursor:pointer;font-weight:800">검색옵션 ' + sos.length + '개 · 허용값 보기</summary>' +
        '<div class="table-wrap" style="max-height:300px"><table class="market-table"><thead><tr><th>검색옵션 유형</th><th>필수</th><th>허용값 수</th><th>허용값 (일부)</th></tr></thead><tbody>' +
        sos.map(function (s) {
          return '<tr><td>' + HQ.escHtml(s.name) + (s.unit ? ' <span class="unit-badge">단위형·' + HQ.escHtml(s.unit) + '</span>' : '') + '</td><td>' + HQ.escHtml(s.required || "") + '</td><td>' + (s.allowed_count || 0) + '</td><td style="text-align:left">' + HQ.escHtml((s.allowed || []).slice(0, 14).join(" / ")) + ((s.allowed || []).length > 14 ? " …" : "") + '</td></tr>';
        }).join("") + '</tbody></table></div></details>';
    }
    if (c.notices && c.notices.length) {
      html += '<details style="margin-top:8px"><summary style="cursor:pointer;font-weight:800">상품정보제공고시(고시정보) 항목 ' + c.notices.length + '개</summary>' +
        c.notices.map(function (n) { return '<div style="margin-top:6px"><b>' + HQ.escHtml(n.category || "") + '</b><div class="muted">' + HQ.escHtml((n.items || []).join(" / ")) + '</div></div>'; }).join("") + '</details>';
    }
    html += '</div>';
    box.innerHTML = html;
  }
  function ensureCatIndex() {
    if (S.cpCatIndex) return Promise.resolve(S.cpCatIndex);
    return fetchJson("data/coupang_category_index.json").then(function (d) { S.cpCatIndex = d; return d; });
  }
  function bindCatSearch() {
    var timer = null;
    $("cpCatSearch").addEventListener("input", function (e) {
      var q = e.target.value.trim().toLowerCase();
      clearTimeout(timer);
      if (!q) { $("cpCatResults").innerHTML = ""; return; }
      timer = setTimeout(function () {
        ensureCatIndex().then(function (idx) {
          var out = [];
          Object.keys(idx).forEach(function (code) {
            if (out.length >= 40) return;
            var name = idx[code][0];
            if (code.indexOf(q) >= 0 || name.toLowerCase().indexOf(q) >= 0) out.push([code, name]);
          });
          $("cpCatResults").innerHTML = out.length ? out.map(function (p) {
            return '<button class="fb-chip" data-code="' + p[0] + '">[' + p[0] + '] ' + HQ.escHtml(p[1]) + '</button>';
          }).join("") : '<span class="muted">검색 결과가 없습니다.</span>';
          document.querySelectorAll("#cpCatResults .fb-chip").forEach(function (b) {
            b.addEventListener("click", function () {
              var code = b.dataset.code;
              if (!selectCuratedCat(code)) {
                var nm = (S.cpCatIndex[code] || [""])[0];
                S.cpCat = { code: code, category: "[" + code + "] " + nm, fee: (S.cpCatIndex[code] || [])[1], purchase_options: [], search_options: [], notices: [] };
                $("mCpCat").value = code;
                $("cpCatSelect").value = "";
                renderCpSpec();
              }
              $("cpCatResults").innerHTML = "";
              $("cpCatSearch").value = "";
            });
          });
        }).catch(function (err) { toast(err.message, true); });
      }, 180);
    });
    $("cpCatSelect").addEventListener("change", function () { if ($("cpCatSelect").value) selectCuratedCat($("cpCatSelect").value); });
    $("btnCatDraft").addEventListener("click", function () {
      if (!S.cpCat) { toast("먼저 카테고리를 선택하세요.", true); return; }
      var pos = S.cpCat.purchase_options || [];
      var poVals = pos.map(function (p, i) { var el = $("cpPoVal_" + i); return el ? el.value : ""; });
      var kw = HQ.splitList($("mKw").value, /[\/\n]+/);
      var tags = HQ.splitList($("mSsTag").value, /[,\n]+/);
      var wb = HQ.buildCategoryDraftWorkbook(S.cpCat, {
        cpCat: S.cpCat.code, name: $("mName").value.trim(), price: $("mPrice").value, keywords: kw, tags: tags, poValues: poVals,
        code: $("mName").value.trim() ? ("DS-" + S.cpCat.code + "-" + HQ.todayStamp()) : ""
      });
      HQ.downloadWorkbook(wb, "쿠팡_카테고리초안_" + S.cpCat.code + "_" + HQ.todayStamp() + ".xlsx");
      $("cpSpecMsg").textContent = "✅ 초안 .xlsx 생성 — 시트 4개(카테고리_스펙 · 쿠팡_업로드_초안 · 검색옵션_허용값 · 안내)";
    });
  }
  function bindMarket() {
    bindCatSearch();
    $("btnOptCheck").addEventListener("click", function () {
      var rows = HQ.analyzeOptions($("optRaw").value, 25);
      if (!rows.length) { $("optSummary").textContent = "옵션값을 입력하세요."; return; }
      var over = rows.filter(function (r) { return r.over; });
      $("optSummary").textContent = "총 " + rows.length + "개 · 25자 초과 " + over.length + "개";
      $("optTable").querySelector("tbody").innerHTML = rows.map(function (r) {
        var fixed = r.over ? r.cleaned.slice(0, 25) : r.cleaned;
        return "<tr><td>" + r.idx + "</td><td>" + HQ.escHtml(r.raw) + "</td><td>" + HQ.escHtml(fixed) + "</td><td>" + r.len + (r.over ? " ⚠️" : "") + "</td><td>" + (r.over ? '<span class="warn">25자 초과 · ' + r.exceed + "자 자동 정리됨</span>" : '<span class="okv">OK</span>') + "</td></tr>";
      }).join("");
      $("optTable").dataset.fixed = rows.map(function (r) { return r.over ? r.cleaned.slice(0, 25) : r.cleaned; }).join("\n");
    });
    $("btnOptCopy").addEventListener("click", function () {
      var t = $("optTable").dataset.fixed || "";
      if (!t) { toast("먼저 '검사 · 공백 압축'을 눌러주세요.", true); return; }
      navigator.clipboard.writeText(t).then(function () { toast("정리된 옵션값을 복사했습니다."); }).catch(function () { toast("복사 실패", true); });
    });
    $("btnMarketBuild").addEventListener("click", buildMarket);
    $("btnMarketXlsx").addEventListener("click", function () { if (!ensureMarket()) return; HQ.downloadWorkbook(HQ.buildCoupangWorkbook(S.marketRows), "쿠팡_업로드_도우미_" + HQ.todayStamp() + ".xlsx"); });
    $("btnMarketCsv").addEventListener("click", function () { if (!ensureMarket()) return; HQ.downloadText(HQ.buildCoupangCsv(S.marketRows), "쿠팡_업로드_도우미_" + HQ.todayStamp() + ".csv", "text/csv;charset=utf-8"); });
    $("btnMarketSsTxt").addEventListener("click", function () { if (!ensureMarket()) return; HQ.downloadText(S._ssTagsText || "", "스마트스토어_태그_복붙.txt", "text/plain;charset=utf-8"); });
    $("btnTbBuild").addEventListener("click", buildTb);
    $("btnTbXlsx").addEventListener("click", function () {
      if (!S.tbRows || !S.tbRows.length) { buildTb(); }
      if (!S.tbRows || !S.tbRows.length) { toast("매칭표 행을 먼저 입력하세요.", true); return; }
      HQ.downloadWorkbook(HQ.buildTaobaoWorkbook(S.tbRows), "타오바오_발주매칭_" + HQ.todayStamp() + ".xlsx");
    });
  }
  function ensureMarket() { if (!S.marketRows) buildMarket(); return S.marketRows && S.marketRows.length; }
  function buildMarket() {
    var single = $("mSingle").checked;
    var unit = $("mUnit").value;
    var lines = $("mOptList").value.split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean);
    var opts = lines.map(function (l) {
      var parts = l.split(",");
      var add = 0, name = l;
      if (parts.length > 1 && /^\s*\d+\s*$/.test(parts[parts.length - 1])) { add = Number(parts[parts.length - 1]); name = parts.slice(0, -1).join(",").trim(); }
      return { name: name, add: add };
    });
    var repOpt = $("mRepOpt").value.trim();
    var useOpts;
    if (single) useOpts = repOpt ? [{ name: repOpt, add: 0 }] : (opts.length ? [opts[0]] : [{ name: "1", add: 0 }]);
    else useOpts = opts.length ? opts : (repOpt ? [{ name: repOpt, add: 0 }] : [{ name: "1", add: 0 }]);
    var fixedOpts = useOpts.map(function (o) { return { name: HQ.fixUnitValue(o.name, unit), add: o.add }; });
    var val = HQ.validateTagSet($("mName").value.trim(), fixedOpts.map(function (o) { return o.name; }), $("mKw").value, $("mSsTag").value, S.entries);
    var rows = HQ.buildCoupangRows({
      name: $("mName").value.trim(), cpCat: $("mCpCat").value.trim(), price: $("mPrice").value,
      optType: $("mOptType").value.trim() || "수량", unit: unit, single: single, repOpt: repOpt ? HQ.fixUnitValue(repOpt, unit) : "",
      options: fixedOpts, keywords: val.kw, tags: val.tags
    });
    S.marketRows = rows;
    S._ssTagsText = val.tags.join(", ");
    // 검증 결과
    var items = [];
    var kwBad = val.kwCount !== 20;
    items.push(checkItem(!kwBad, "쿠팡 검색어 " + val.kwCount + "/20" + (kwBad ? " — 20개를 꽉 채워주세요" : " ✓") + (val.kwDup ? " · 중복 " + val.kwDup + "개 제거됨" : "")));
    if (val.kwOver.length) items.push(checkItem(false, "20자 초과 검색어: " + val.kwOver.map(function (k) { return k + "(" + k.length + ")"; }).join(", ")));
    var tgBad = val.tagCount !== 10;
    items.push(checkItem(!tgBad, "스마트스토어 태그 " + val.tagCount + "/10" + (tgBad ? " — 10개를 채워주세요" : " ✓") + (val.tagDup ? " · 중복 " + val.tagDup + "개 제거됨" : "")));
    if (val.tagOver.length) items.push(checkItem(false, "10자 초과 태그: " + val.tagOver.map(function (k) { return k + "(" + k.length + ")"; }).join(", ")));
    items.push(checkItem(val.hard.length === 0, val.hard.length ? "금지어 HARD " + val.hard.length + "건: " + val.hard.slice(0, 6).map(function (h) { return h.term + "(" + h.field + ")"; }).join(", ") + " — 수정 필요" : "금지어 HARD 0건 ✓"));
    if (val.ctx.length) items.push(checkItem(false, "금지어 CONTEXT_CHECK " + val.ctx.length + "건(호환·부품 문맥 확인): " + val.ctx.slice(0, 6).map(function (h) { return h.term + "(" + h.field + ")"; }).join(", ")));
    items.push(checkItem(true, "쿠팡 모드: " + (single ? "단일 품목(대표 옵션 1개) ✓" : "옵션 " + rows.length + "개 전개") + " · 구매옵션 값: " + rows.map(function (r) { return r.optVal; }).join(", ")));
    if (S.cpCat && S.cpCat.code === $("mCpCat").value.trim()) {
      var spos = S.cpCat.purchase_options || [];
      if (spos.length) {
        var upo = spos.filter(function (p) { return p.unit; })[0];
        var unitOk = !upo || rows.every(function (r) { return new RegExp("^\\d+(\\.\\d+)?" + upo.unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i").test(r.optVal); });
        items.push(checkItem(unitOk, "카테고리 [" + S.cpCat.code + "] 스펙 적용 — 구매옵션 " + spos.length + "개 (" + spos.map(function (p) { return p.name + "[" + p.required + (p.unit ? "·단위형 " + p.unit : "") + "]"; }).join(", ") + ")" + (unitOk ? "" : " · 단위형 값은 숫자+단위로!") + " — 유형별 값은 위 초안 .xlsx에서 채워주세요"));
      }
    }
    $("marketChecks").innerHTML = items.map(function (h) { return '<div class="check-item ' + (h.ok ? "good" : "bad") + '">' + (h.ok ? "✅ " : "⚠️ ") + HQ.escHtml(h.text) + "</div>"; }).join("");
    // 미리보기
    var thead = $("marketPreview").querySelector("thead"), tbody = $("marketPreview").querySelector("tbody");
    thead.innerHTML = "<tr><th>코드</th><th>카테고리</th><th>상품명</th><th>판매가</th><th>옵션유형</th><th>옵션값</th><th>검색어(20)</th><th>SS 태그(10)</th></tr>";
    tbody.innerHTML = rows.map(function (r) {
      return "<tr><td>" + HQ.escHtml(r.code) + "</td><td>" + HQ.escHtml(r.cpCat) + "</td><td>" + HQ.escHtml(r.name) + "</td><td>" + (r.price !== "" ? HQ.won(r.price) : "-") + "</td><td>" + HQ.escHtml(r.optType) + "</td><td><b>" + HQ.escHtml(r.optVal) + "</b></td><td>" + HQ.escHtml(r.keywords) + "</td><td>" + HQ.escHtml(r.tags) + "</td></tr>";
    }).join("") || '<tr><td colspan="8" class="muted">내용을 입력하세요.</td></tr>';
  }
  function checkItem(ok, text) { return { ok: ok, text: text }; }
  function buildTb() {
    S.tbRows = HQ.parseTaobaoMapping($("tbRows").value, $("tbName").value.trim());
    var thead = $("tbPreview").querySelector("thead"), tbody = $("tbPreview").querySelector("tbody");
    if (!S.tbRows.length) { tbody.innerHTML = '<tr><td colspan="7" class="muted">한 줄에 하나 이상 입력하세요. (타오바오ID | 한글 옵션명 | 중국어 옵션명 | SKU | ¥)</td></tr>'; return; }
    thead.innerHTML = "<tr><th>#</th><th>추적코드</th><th>타오바오 ID</th><th>한글 옵션명</th><th>중문 원본 옵션명</th><th>SKU</th><th>¥</th></tr>";
    tbody.innerHTML = S.tbRows.map(function (r) {
      return "<tr><td>" + r.no + "</td><td>" + HQ.escHtml(r.code) + "</td><td>" + HQ.escHtml(r.tid) + "</td><td>" + HQ.escHtml(r.koOpt) + "</td><td>" + HQ.escHtml(r.cnOpt) + "</td><td>" + HQ.escHtml(r.sku) + "</td><td>" + r.cny + "</td></tr>";
    }).join("");
  }

  /* ============================================================
   * TAB 2: 완성 상품 보관함 (data/completed_products.json)
   * ============================================================ */
  function arDoc() { return (S.archive && S.archive.doc) || { products: [], base_url: "" }; }
  function arProducts() { return arDoc().products || []; }
  function arUrl(rel) { return (arDoc().base_url || "") + rel; }
  function arWon(n) { return Number(n).toLocaleString("ko-KR") + "원"; }
  function arRange(r) {
    if (!r || !r.length) return "-";
    var a = r[0], b = r.length > 1 ? r[1] : r[0];
    return a === b ? arWon(a) : arWon(a) + "~" + arWon(b);
  }
  function arStatusLabel(st) { return ({ on_sale: "판매중", stopped: "판매중지", ready: "제작완료" })[st] || st || ""; }
  function arFind(id) {
    var arr = arProducts();
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }

  function renderArchiveTab() {
    var grid = $("arGrid"); if (!grid) return;
    var doc = arDoc(), products = arProducts();
    $("arUpdated").textContent = products.length ? ("기준일 " + (doc.updated_at || "-") + " · " + products.length + "건") : "";
    if (!products.length) {
      $("arStats").innerHTML = "";
      $("arBatchChips").innerHTML = "";
      $("arStatusChips").innerHTML = "";
      grid.innerHTML = "";
      $("arShown").textContent = "";
      $("arEmpty").classList.remove("hidden");
      $("arEmpty").textContent = "data/completed_products.json을 불러오지 못했습니다. 🔄 최신 규칙 새로고침을 눌러 주세요.";
      return;
    }
    var c = { total: products.length, on_sale: 0, stopped: 0, ready: 0, tags: 0 };
    products.forEach(function (p) {
      if (c[p.status] !== undefined) c[p.status]++;
      if (p.tags_done) c.tags++;
    });
    $("arStats").innerHTML =
      '<div class="stat total"><div class="n">' + c.total + '</div><div class="l">총 제작 건수</div></div>' +
      '<div class="stat c"><div class="n">' + c.on_sale + '</div><div class="l">판매중</div></div>' +
      '<div class="stat dup"><div class="n">' + c.stopped + '</div><div class="l">판매중지 (보류)</div></div>' +
      '<div class="stat ready"><div class="n">' + c.ready + '</div><div class="l">제작완료 (미등록)</div></div>' +
      '<div class="stat blue"><div class="n">' + c.tags + '</div><div class="l">태그 10/10 완료</div></div>';
    renderArchiveChips();
    renderArchiveList();
  }

  function renderArchiveChips() {
    var doc = arDoc(), products = arProducts();
    var batches = [{ key: "all", label: "전체" }].concat((doc.batches || []).filter(function (b) { return b.key !== "all"; }));
    var html = batches.map(function (b) {
      var n = b.key === "all" ? products.length : products.filter(function (p) { return p.batch === b.key; }).length;
      var on = S.archive.batch === b.key;
      return '<button type="button" class="ar-chip' + (on ? " active" : "") + '" data-ar-batch="' + HQ.escHtml(b.key) + '" aria-pressed="' + (on ? "true" : "false") + '">' + HQ.escHtml(b.label) + '<span class="n">' + n + '</span></button>';
    }).join("");
    $("arBatchChips").innerHTML = html;
    var sts = [{ key: "all", label: "상태 전체" }, { key: "on_sale", label: "판매중" }, { key: "stopped", label: "판매중지" }, { key: "ready", label: "제작완료" }];
    $("arStatusChips").innerHTML = sts.map(function (s) {
      var n = s.key === "all" ? products.length : products.filter(function (p) { return p.status === s.key; }).length;
      var on = S.archive.status === s.key;
      return '<button type="button" class="ar-chip' + (on ? " active" : "") + '" data-ar-status="' + s.key + '" aria-pressed="' + (on ? "true" : "false") + '">' + s.label + '<span class="n">' + n + '</span></button>';
    }).join("");
  }

  function arFiltered() {
    var q = (S.archive.q || "").trim().toLowerCase();
    return arProducts().filter(function (p) {
      if (S.archive.batch !== "all" && p.batch !== S.archive.batch) return false;
      if (S.archive.status !== "all" && p.status !== S.archive.status) return false;
      if (q) {
        var hay = [p.name, p.label, p.no, p.id, p.taobao_id, p.smartstore_no, p.code].join(" ").toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function renderArchiveList() {
    var grid = $("arGrid"); if (!grid) return;
    var list = arFiltered();
    $("arShown").textContent = list.length + "건 표시" + (list.length !== arProducts().length ? (" / 전체 " + arProducts().length + "건") : "");
    $("arEmpty").classList.toggle("hidden", list.length > 0);
    $("arEmpty").textContent = "조건에 맞는 완성 상품이 없습니다.";
    grid.innerHTML = list.map(function (p) {
      var id = HQ.escHtml(p.id);
      var thumb = arUrl((p.thumbs && p.thumbs[0]) || "");
      var tagsBadge = "";
      if (p.tags_done) tagsBadge = '<span class="ar-badge tags">태그 10/10</span>';
      else if (p.tags && p.tags.length) tagsBadge = '<span class="ar-badge tags-wait" title="' + HQ.escHtml(p.tags_note || "스마트스토어 입력 확인 안 됨") + '">태그 원안 ' + p.tags.length + '</span>';
      var storeBtn = p.smartstore_url ? '<a class="btn small primary ar-btn" href="' + HQ.escHtml(p.smartstore_url) + '" target="_blank" rel="noopener">스마트스토어 보기</a>' : '';
      var detailBtn = '<button type="button" class="btn small ar-btn" data-ar-detail="' + id + '">상세페이지 ' + ((p.details || []).length) + '장</button>';
      var copyBtn = '<button type="button" class="btn small ghost ar-btn" data-ar-copy="' + id + '">타오바오 ID 복사</button>';
      return '<article class="ar-card" data-ar-id="' + id + '">' +
        '<div class="ar-thumb-wrap">' +
          '<img class="ar-thumb" loading="lazy" decoding="async" src="' + HQ.escHtml(thumb) + '" alt="' + HQ.escHtml(p.name || "상품") + ' 썸네일">' +
          '<div class="ar-badges-top"><span class="ar-badge batch">' + HQ.escHtml(p.label || p.batch || "") + '</span><span class="ar-badge ' + HQ.escHtml(p.status || "") + '">' + HQ.escHtml(arStatusLabel(p.status)) + '</span></div>' +
        '</div>' +
        '<div class="ar-body">' +
          '<h3 class="ar-name">' + HQ.escHtml(p.name || "(상품명 없음)") + '</h3>' +
          (tagsBadge ? '<div class="ar-badge-row">' + tagsBadge + '</div>' : '') +
          '<dl class="ar-meta">' +
            '<div><dt>스마트스토어</dt><dd class="price">' + arRange(p.price_ss) + '</dd></div>' +
            '<div><dt>쿠팡</dt><dd class="price">' + arRange(p.price_coupang) + '</dd></div>' +
            '<div><dt>옵션</dt><dd>' + (p.options != null ? p.options + "개" : "-") + '</dd></div>' +
            '<div><dt>타오바오 ID</dt><dd class="mono">' + HQ.escHtml(p.taobao_id || "-") + '</dd></div>' +
          '</dl>' +
          (p.note ? '<p class="ar-note">' + HQ.escHtml(p.note) + '</p>' : '') +
          '<div class="ar-actions">' + storeBtn + detailBtn + copyBtn + '</div>' +
        '</div>' +
      '</article>';
    }).join("");
  }

  function arModalItems() {
    var m = S.archive.modal; if (!m) return [];
    return (m.kind === "thumbs" ? m.p.thumbs : m.p.details) || [];
  }
  function arModalShow() {
    var m = S.archive.modal; if (!m) return;
    var items = arModalItems();
    if (!items.length) { toast("표시할 이미지가 없습니다.", true); closeArchiveModal(); return; }
    if (m.i < 0) m.i = items.length - 1;
    if (m.i >= items.length) m.i = 0;
    var src = arUrl(items[m.i]);
    var img = $("arMImg");
    img.src = src;
    img.alt = (m.p.name || "상품") + (m.kind === "thumbs" ? " 썸네일 " : " 상세페이지 ") + (m.i + 1);
    $("arMOpen").href = src;
    $("arMCounter").textContent = (m.i + 1) + " / " + items.length;
    $("arMView").scrollTop = 0;
    document.querySelectorAll(".ar-mtab").forEach(function (b) { b.classList.toggle("active", b.dataset.arKind === m.kind); });
  }
  function openArchiveModal(id) {
    var p = arFind(id); if (!p) return;
    S.archive.modal = { p: p, kind: "details", i: 0 };
    var tagsTxt = p.tags_done ? " · 태그 10/10" : "";
    $("arModalSub").textContent = (p.label || p.batch || "") + " · " + arStatusLabel(p.status) + tagsTxt + (p.smartstore_no ? (" · 스마트스토어 " + p.smartstore_no) : "");
    $("arModalTitle").textContent = p.name || "";
    $("arDetailCount").textContent = "(" + ((p.details || []).length) + "장)";
    $("arThumbCount").textContent = "(" + ((p.thumbs || []).length) + "장)";
    $("arModal").classList.remove("hidden");
    $("arModal").setAttribute("aria-hidden", "false");
    document.body.classList.add("ar-open");
    arModalShow();
  }
  function closeArchiveModal() {
    S.archive.modal = null;
    $("arModal").classList.add("hidden");
    $("arModal").setAttribute("aria-hidden", "true");
    document.body.classList.remove("ar-open");
  }
  function arModalStep(d) {
    var m = S.archive.modal; if (!m) return;
    m.i += d; arModalShow();
  }
  function arCopyTaobao(id) {
    var p = arFind(id); if (!p) return;
    copyText(String(p.taobao_id || "")).then(function (ok) {
      toast(ok ? ("📋 타오바오 ID 복사 완료: " + p.taobao_id) : ("복사 실패 — 타오바오 ID: " + p.taobao_id), !ok);
    });
  }
  function bindArchive() {
    if (!$("arGrid")) return;
    $("arBatchChips").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-ar-batch]") : null; if (!b) return;
      S.archive.batch = b.dataset.arBatch; renderArchiveChips(); renderArchiveList();
    });
    $("arStatusChips").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-ar-status]") : null; if (!b) return;
      S.archive.status = b.dataset.arStatus; renderArchiveChips(); renderArchiveList();
    });
    $("arSearch").addEventListener("input", function (e) { S.archive.q = e.target.value || ""; renderArchiveList(); });
    $("arGrid").addEventListener("click", function (e) {
      var d = e.target.closest ? e.target.closest("[data-ar-detail]") : null;
      if (d) { openArchiveModal(d.dataset.arDetail); return; }
      var c = e.target.closest ? e.target.closest("[data-ar-copy]") : null;
      if (c) { arCopyTaobao(c.dataset.arCopy); }
    });
    $("arModalClose").addEventListener("click", closeArchiveModal);
    $("arBackdrop").addEventListener("click", closeArchiveModal);
    $("arMPrev").addEventListener("click", function () { arModalStep(-1); });
    $("arMNext").addEventListener("click", function () { arModalStep(1); });
    document.querySelectorAll(".ar-mtab").forEach(function (b) {
      b.addEventListener("click", function () {
        var m = S.archive.modal; if (!m || m.kind === b.dataset.arKind) return;
        m.kind = b.dataset.arKind; m.i = 0; arModalShow();
      });
    });
    document.addEventListener("keydown", function (e) {
      if (!S.archive.modal) return;
      if (e.key === "Escape") { closeArchiveModal(); }
      else if (e.key === "ArrowLeft") { arModalStep(-1); }
      else if (e.key === "ArrowRight") { arModalStep(1); }
    });
  }

  /* ============================================================
   * TAB 4: 규칙/금지어
   * ============================================================ */
  function renderRulesTab() {
    if (!S.rules) return;
    var m = S.rules.market || {};
    var fcc = S.forbiddenDoc.counts || {};
    $("rulesMeta").innerHTML =
      "<div><b>버전:</b> v" + HQ.escHtml(S.rules.version) + " &nbsp;·&nbsp; <b>기준일:</b> " + HQ.escHtml(S.rules.updated_at) + "</div>" +
      "<div><b>출처:</b> " + HQ.escHtml(S.rules.source) + "</div>" +
      "<div><b>가격 공식:</b> " + HQ.escHtml(S.rules.pricing_formula) + "</div>" +
      "<div><b>수수료:</b> " + HQ.escHtml(S.rules.fee_note) + "</div>" +
      (S.rules.freight_formula ? "<div><b>배대지 공식:</b> " + HQ.escHtml(S.rules.freight_formula) + "</div>" : "") +
      (S.rules.audit_modes ? "<div><b>검수 강도:</b> " + HQ.escHtml(S.rules.audit_modes) + "</div>" : "") +
      "<div><b>하드 컷 규칙 " + (S.rules.hard_cut || []).length + "종 · 보류 규칙 " + (S.rules.hold || []).length + "종 · 금지어 " + (fcc.raw_total || 0) + "개(정규화 " + (fcc.total || 0) + "개)</b></div>" +
      "<div><b>쿠팡:</b> 기본 " + (m.coupang_single_item_default ? "단일 품목(대표 옵션 1개)" : "다중 옵션") + " · " + HQ.escHtml(m.coupang_unit_rule || "") + "</div>" +
      "<div><b>태그:</b> 스마트스토어 " + (m.ss_tag_count || 10) + "개 · 쿠팡 검색어 " + (m.coupang_keyword_count || 20) + "개 · 옵션값 " + (m.ss_option_value_max || 25) + "자 제한</div>" +
      "<div><b>썸네일:</b> " + HQ.escHtml((m.thumbnail_rules || []).join(" / ")) + "</div>" +
      "<div><b>상세:</b> " + HQ.escHtml((m.detail_rules || []).join(" / ")) + "</div>";
    $("fbCounts").textContent = "(원본 " + (fcc.raw_total || 0) + "개 · 정규화 " + (fcc.total || 0) + "개 · HARD " + (fcc.HARD_BLOCK || 0) + " / CONTEXT " + (fcc.CONTEXT_CHECK || 0) + ")";
    $("checklistBody").innerHTML = HQ.mdToHtml(S.rules.checklist_md || "");
    $("customHard").value = (S.custom.hard || []).join(", ");
    $("customAllow").value = (S.custom.allow || []).join(", ");
    renderFbSearch();
  }
  function renderFbSearch() {
    var q = ($("fbSearch").value || "").trim().toLowerCase();
    var tb = $("fbTable").querySelector("tbody");
    if (!q) { tb.innerHTML = '<tr><td colspan="3" class="muted">검색어를 입력하면 금지어 2,746개(정규화 1,945개)에서 바로 찾아줍니다.</td></tr>'; $("fbTable").dataset.n = "0"; return; }
    var qk = HQ.normText(q);
    var out = [];
    (S.forbiddenDoc.entries || []).forEach(function (e) {
      if (out.length >= 120) return;
      if ((e.term || "").toLowerCase().indexOf(q) >= 0 || (e.key || "").indexOf(qk) >= 0 || (e.category || "").toLowerCase().indexOf(q) >= 0) out.push(e);
    });
    (S.custom.hard || []).forEach(function (t) { if (out.length < 140 && t.toLowerCase().indexOf(q) >= 0) out.push({ term: t, tier: "HARD_BLOCK", category: "custom" }); });
    $("fbTable").dataset.n = String(out.length);
    tb.innerHTML = out.map(function (e) {
      var cls = e.tier === "HARD_BLOCK" ? "g-A-1" : (e.tier === "CONTEXT_CHECK" ? "g-B" : "g-C");
      return "<tr><td><b>" + HQ.escHtml(e.term) + "</b></td><td><span class=\"grade-badge " + cls + "\">" + e.tier + "</span></td><td>" + HQ.escHtml(e.category) + "</td></tr>";
    }).join("") || '<tr><td colspan="3" class="muted">검색 결과가 없습니다.</td></tr>';
  }
  function bindRules() {
    $("fbSearch").addEventListener("input", renderFbSearch);
    $("fbClear").addEventListener("click", function () { $("fbSearch").value = ""; renderFbSearch(); });
    $("btnCustomSave").addEventListener("click", function () {
      S.custom.hard = HQ.splitList($("customHard").value, /[,\n]+/);
      S.custom.allow = HQ.splitList($("customAllow").value, /[,\n]+/);
      localStorage.setItem(LS_CUSTOM, JSON.stringify(S.custom));
      rebuildEntries();
      $("customMsg").textContent = "✅ 저장 완료 — 금지어 " + S.custom.hard.length + "개 / 허용어 " + S.custom.allow.length + "개 적용";
      renderFbSearch();
      toast("사용자 규칙 저장 완료");
    });
    $("btnCustomReset").addEventListener("click", function () {
      S.custom = { hard: [], allow: [] };
      localStorage.removeItem(LS_CUSTOM);
      rebuildEntries(); $("customHard").value = ""; $("customAllow").value = "";
      $("customMsg").textContent = "사용자 추가 규칙을 초기화했습니다.";
    });
  }

  /* ============================================================
   * 초기화
   * ============================================================ */
  function init() {
    bindTabs();
    bindAudit(); bindCalc(); bindMarket(); bindRules(); bindArchive();
    loadData().then(function () {
      renderHeader(); renderFreightSummary(); renderMarginGrid(); renderRulesTab(); recalc(); renderCatSelect(); renderArchiveTab();
    }).catch(function (e) {
      $("verChip").textContent = "⚠️ 데이터 로드 실패";
      toast(e.message, true);
    });
    $("btnRefresh").addEventListener("click", function () {
      var oldVer = S.rules ? S.rules.version : "";
      loadData().then(function () {
        renderHeader(); renderFreightSummary(); renderMarginGrid(); renderRulesTab(); recalc(); renderCatSelect(); renderArchiveTab();
        var changed = oldVer && S.rules.version !== oldVer;
        toast(changed ? ("🔄 최신 규칙 적용됨: v" + S.rules.version) : ("최신 상태입니다 (v" + S.rules.version + " · " + S.rules.updated_at + ")"));
      }).catch(function (e) { toast(e.message, true); });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
