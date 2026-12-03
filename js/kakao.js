/* 카카오톡 연동 + 휴대폰 번호 유틸
 *
 * - 카카오톡: Kakao JavaScript SDK(카카오링크)로 대화방/친구 선택 후 메시지 전송.
 *   사용하려면 developers.kakao.com 에서 앱을 만들고 [JavaScript 키]를 발급받아 입력하고,
 *   [플랫폼 > Web]에 이 앱의 주소(예: http://localhost:8765)를 등록해야 합니다.
 *   키가 없으면 기기 공유창(Web Share)에서 카카오톡을 고르는 방식으로 동작합니다(모바일).
 * - 서버가 없으므로 '부모님 번호로 자동 발송'은 하지 않고, 문자 앱(sms:)을 번호/내용이 채워진 채로 엽니다.
 */
(function (root) {
  'use strict';
  const SDK_URL = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js';
  let loading = null;

  // ───── 휴대폰 번호 ─────
  const digits = (s) => String(s || '').replace(/\D/g, '').replace(/^82/, '0');
  const isMobile = (s) => /^01[016789]\d{7,8}$/.test(digits(s));
  function formatPhone(s) {
    const d = digits(s);
    if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
    return d;
  }
  const maskPhone = (s) => { const f = formatPhone(s).split('-'); return f.length === 3 ? `${f[0]}-****-${f[2]}` : s; };
  const smsHref = (phone, body) => `sms:${digits(phone)}?&body=${encodeURIComponent(body)}`;
  const telHref = (phone) => `tel:${digits(phone)}`;

  // ───── 카카오 SDK ─────
  function loadSDK() {
    if (root.Kakao) return Promise.resolve(root.Kakao);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SDK_URL; s.async = true; s.crossOrigin = 'anonymous';
      s.onload = () => (root.Kakao ? resolve(root.Kakao) : reject(new Error('SDK 로드 실패')));
      s.onerror = () => { loading = null; reject(new Error('카카오 SDK를 불러오지 못했어요(오프라인?)')); };
      document.head.appendChild(s);
    });
    return loading;
  }

  async function init(key) {
    if (!key) throw new Error('JavaScript 키가 없어요');
    const K = await loadSDK();
    if (K.isInitialized && K.isInitialized()) return K;
    K.init(key);
    if (!K.isInitialized()) throw new Error('키가 올바르지 않아요');
    return K;
  }

  // 카카오 텍스트 템플릿은 본문 200자 제한
  const clip = (t, n = 200) => (t.length > n ? t.slice(0, n - 1) + '…' : t);

  async function send(key, text, url) {
    const K = await init(key);
    const link = { mobileWebUrl: url, webUrl: url };
    K.Share.sendDefault({ objectType: 'text', text: clip(text), link, buttonTitle: 'DashMate 열기' });
  }

  root.DashKakao = { digits, isMobile, formatPhone, maskPhone, smsHref, telHref, loadSDK, init, send, clip };
})(window);
