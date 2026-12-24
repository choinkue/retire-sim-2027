/* 재방문 편의의 순수 로직: 입력값 저장·복원, 이전 계산 비교, .ics, 요약 문장. DOM을 쓰지 않습니다. */
(function (root) {
  var INPUT_KEY = 'retire-sim:v1:inputs';
  var SNAP_KEY = 'retire-sim:v1:snapshot';

  function readJson(store, key) {
    try {
      var v = JSON.parse(store.getItem(key));
      return v && v.v === 1 ? v : null;
    } catch (e) { return null; }
  }
  function writeJson(store, key, obj) {
    try { store.setItem(key, JSON.stringify(obj)); return true; } catch (e) { return false; }
  }

  /* values: { 이름: 문자열 | 체크 여부 } */
  function saveInputs(store, values, now) { return writeJson(store, INPUT_KEY, { v: 1, savedAt: now, values: values }); }
  /* defaults에 있는 이름이고 형식이 같은 값만 복원합니다. */
  function loadInputs(store, defaults) {
    var data = readJson(store, INPUT_KEY);
    if (!data || !data.values) return null;
    var values = {};
    Object.keys(defaults).forEach(function (k) {
      var v = data.values[k];
      if (typeof v === typeof defaults[k] && (typeof v !== 'string' || v.length <= 40)) values[k] = v;
    });
    return Object.keys(values).length ? { savedAt: data.savedAt, values: values } : null;
  }

  function saveSnapshot(store, snap) { return writeJson(store, SNAP_KEY, Object.assign({ v: 1 }, snap)); }
  function loadSnapshot(store) {
    var s = readJson(store, SNAP_KEY);
    return s && typeof s.combo === 'string' && typeof s.first === 'number' ? s : null;
  }
  function clearAll(store) {
    try { store.removeItem(INPUT_KEY); store.removeItem(SNAP_KEY); } catch (e) { /* 저장 불가 환경 */ }
  }

  var FIELDS = [['first', '퇴직 후 첫 달'], ['y1', '1년 합계'], ['y5', '5년 합계'], ['vol', '임의계속 월 보험료'], ['reg', '지역 월 보험료']];
  function compare(prev, cur) {
    if (!prev || !cur) return null;
    var rows = FIELDS.filter(function (f) { return typeof prev[f[0]] === 'number' && typeof cur[f[0]] === 'number'; })
      .map(function (f) { return { key: f[0], label: f[1], before: prev[f[0]], after: cur[f[0]], diff: cur[f[0]] - prev[f[0]] }; });
    var comboChanged = prev.combo !== cur.combo;
    return { rows: rows, comboChanged: comboChanged, before: prev.combo, after: cur.combo, savedAt: prev.savedAt,
      same: !comboChanged && rows.every(function (r) { return r.diff === 0; }) };
  }

  /* ---------- iCalendar (RFC 5545) ---------- */
  function icsText(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  /* 한 줄은 UTF-8 75바이트를 넘지 않게 접습니다(글자 중간에서 자르지 않음). */
  function fold(line) {
    var out = [], cur = '', size = 0;
    Array.from(line).forEach(function (ch) {
      var c = ch.codePointAt(0), n = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
      if (size + n > 75) { out.push(cur); cur = ' '; size = 1; }
      cur += ch; size += n;
    });
    out.push(cur);
    return out.join('\r\n');
  }
  /* list: [{key,title,date:'YYYY-MM-DD',note}], now: Date */
  function buildIcs(list, now) {
    var stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//retire-sim-2027//deadlines//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    list.forEach(function (d) {
      var next = new Date(Date.parse(d.date + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
      var summary = d.title + ' 마감';
      lines.push('BEGIN:VEVENT', 'UID:' + d.key + '-' + d.date + '@retire-sim-2027', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + d.date.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + next.replace(/-/g, ''),
        'SUMMARY:' + icsText(summary), 'DESCRIPTION:' + icsText(d.note + '\n참고용 날짜입니다. 공단에서 확인하세요.'),
        'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(summary),
        'TRIGGER:-P7D', 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  /* o: {combo, first, y1, y3, y5, vol, reg, dependent, deadlines, url} */
  function summaryText(o) {
    var won = function (v) { return Math.round(v).toLocaleString('ko-KR') + '원'; };
    var lines = ['[2027 퇴직 후 건강보험·국민연금 계산 결과]', '가장 적게 드는 조합: ' + o.combo,
      '퇴직 후 첫 달: ' + won(o.first), '1년 ' + won(o.y1) + ' / 3년 ' + won(o.y3) + ' / 5년 ' + won(o.y5), '',
      '건강보험 월 보험료(2027)',
      '- 피부양자: ' + (o.dependent ? '0원' : '어려움'),
      '- 임의계속가입: ' + (o.vol === null ? '대상 아님' : won(o.vol)),
      '- 지역가입자: ' + won(o.reg)];
    if (o.deadlines.length) {
      lines.push('', '신청 기한');
      o.deadlines.forEach(function (d) { lines.push('- ' + d.title + ': ' + d.date + ' 까지'); });
    }
    if (o.note) lines.push('', o.note);
    lines.push('', '참고값이며 실제 고지액과 다를 수 있습니다. 정부·공단 자료가 아닙니다.');
    if (o.url) lines.push(o.url);
    return lines.join('\n');
  }

  /* 가족·지인에게 보내기(Web Share API·클립보드 복사)에 쓰는 값. text 에는 주소 줄을 넣지 않고 url 을 따로 둡니다. */
  var SHARE_TITLE = '2027 퇴직 후 건강보험·국민연금 계산 결과';
  function shareData(o) {
    return { title: SHARE_TITLE, text: summaryText(Object.assign({}, o, { url: '' })), url: o.url || '' };
  }
  /* 공유를 지원하지 않는 브라우저에서 복사할 문장: 요약 + 빈 줄 + 주소 */
  function shareMessage(o) {
    var d = shareData(o);
    return d.text + (d.url ? '\n\n' + d.url : '');
  }

  var api = { INPUT_KEY: INPUT_KEY, SNAP_KEY: SNAP_KEY, saveInputs: saveInputs, loadInputs: loadInputs,
    saveSnapshot: saveSnapshot, loadSnapshot: loadSnapshot, clearAll: clearAll, compare: compare,
    buildIcs: buildIcs, summaryText: summaryText, shareData: shareData, shareMessage: shareMessage };
  root.SIM_RETENTION = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
