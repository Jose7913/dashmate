/* 체험용 데모: Jane(중2, 강남구 도곡동) + 친구 민준·서윤
 * 좌표는 실제 지명 기준이지만 학원·집 위치는 '예시'입니다(실제 주소가 아님). */
(function (root) {
  'use strict';
  const St = root.DashStore;
  const L = (label, lat, lon) => ({ label, lat, lon });

  function load() {
    const S = St.state;
    // Jane: 도곡동 집, 대치중학교 (Nominatim 확인 좌표)
    const janeSchool = L('대치중학교', 37.48417, 127.04771);
    // 민준·서윤: 기존 데모 위치(서초·반포) 유지
    const friendSchool = L('서초 ○○중학교(예시)', 37.5005, 127.0000);

    const blk = (days, start, end, kind, title, loc) => days.map((d) => ({ id: St.uid(), day: d, start, end, kind, title, loc }));
    const schoolBlocks = (loc) => blk([0, 1, 2, 3, 4], '08:40', '15:30', 'school', '학교', loc);

    // 대치동 학원가 예시 좌표
    const MATH = L('대치동 수학학원(예시)', 37.4952, 127.0635);
    const ENG = L('대치동 영어학원(예시)', 37.4968, 127.0622);

    const jane = St.newPerson({
      id: 'me', name: 'Jane', avatar: '🧒', color: St.COLORS[0],
      home: L('도곡동 집', 37.48784, 127.04386), school: janeSchool,
      prefs: { 축구: 3, 풋살: 3, 농구: 2, 배드민턴: 1, 탁구: 1, 줄넘기: 1 },
      paps: { 심폐지구력: 3, '근력·근지구력': 4, 유연성: 5, 순발력: 3, '체지방(비만)': 3 },
      blocks: [
        ...schoolBlocks(janeSchool),
        ...blk([0, 2, 4], '16:30', '18:40', 'academy', '수학학원', MATH),
        ...blk([1, 3], '17:00', '19:30', 'academy', '영어학원', ENG),
        ...blk([5], '14:00', '16:00', 'academy', '영어 보충', ENG),
      ],
    });
    const minjun = St.newPerson({
      name: '민준', avatar: '👦', color: St.COLORS[1],
      home: L('서초동 집', 37.4935, 126.9985), school: friendSchool,
      prefs: { 농구: 3, 축구: 2, 풋살: 2, 배드민턴: 1, 탁구: 2 },
      paps: { 심폐지구력: 4, '근력·근지구력': 3, 유연성: 4, 순발력: 3, '체지방(비만)': 3 },
      blocks: [
        ...schoolBlocks(friendSchool),
        ...blk([0, 2], '16:00', '18:00', 'academy', '영어학원', L('서초 영어학원', 37.4975, 127.0000)),
        ...blk([2], '19:30', '21:00', 'academy', '코딩학원', L('서초 코딩학원', 37.4950, 126.9960)),
        ...blk([1, 3], '17:30', '19:30', 'academy', '수학학원', L('서초 수학학원', 37.4950, 126.9960)),
        ...blk([4], '16:00', '18:00', 'academy', '과학학원', L('서초 과학학원', 37.4975, 127.0000)),
        ...blk([5], '10:00', '13:00', 'academy', '주말 학원', L('서초 수학학원', 37.4950, 126.9960)),
      ],
    });
    const seoyun = St.newPerson({
      name: '서윤', avatar: '👧', color: St.COLORS[2],
      home: L('반포동 집', 37.5002, 126.9915), school: friendSchool,
      prefs: { 배드민턴: 3, 탁구: 2, 줄넘기: 2, 농구: 1, 축구: 0, 풋살: 1 },
      paps: { 심폐지구력: 3, '근력·근지구력': 4, 유연성: 3, 순발력: 4, '체지방(비만)': 3 },
      blocks: [
        ...schoolBlocks(friendSchool),
        ...blk([0], '16:00', '17:30', 'academy', '피아노', L('반포 음악학원', 37.4995, 126.9950)),
        ...blk([0], '18:30', '20:00', 'academy', '수학학원', L('반포 수학학원', 37.4989, 127.0024)),
        ...blk([1, 3], '16:30', '18:30', 'academy', '영어학원', L('반포 영어학원', 37.4968, 126.9985)),
        ...blk([2], '16:00', '18:30', 'academy', '피아노', L('반포 음악학원', 37.4995, 126.9950)),
        ...blk([2], '19:30', '21:00', 'academy', '수학학원', L('반포 수학학원', 37.4989, 127.0024)),
        ...blk([5], '11:00', '12:30', 'academy', '피아노', L('반포 음악학원', 37.4995, 126.9950)),
      ],
    });

    Object.assign(S, { me: jane, friends: [minjun, seoyun], selected: [minjun.id, seoyun.id], plans: [], checkins: [], onboarded: true, geoFix: {} });
    S.settings = St.defaultSettings();
    S.settings.parent.name = '아빠';
    St.save();
  }
  root.DashDemo = { load };
})(window);
