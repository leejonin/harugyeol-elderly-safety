/**
 * 기능 10.1.1: 비공개 QR 진입에만 자동 인증을 적용합니다.
 * 원래 채팅 화면 스크립트는 변경하지 않고 인증 이후 그대로 로드합니다.
 */
(function (global) {
  "use strict";
  var Common = global.Harugyeol.Common;
  var Data = global.Harugyeol.Data;
  var LLM = global.Harugyeol.LLM;
  var match = /^#demo-qr=([A-Za-z0-9_-]{32,128})$/.exec(global.location.hash || "");

  /** 기존 채팅 화면을 고정 경로에서 로드합니다. URL 입력으로 스크립트를 선택하지 않습니다. */
  function loadChat() {
    var script = global.document.createElement("script");
    script.src = "js/pages/chat.js?v=20261203c";
    script.onerror = function () {
      var root = global.document.getElementById("chat-root");
      if (root) root.textContent = "채팅 화면을 불러오지 못했습니다. 새로고침해 주세요.";
    };
    global.document.body.appendChild(script);
  }

  if (!match) { loadChat(); return; }

  // Fragment는 정적 서버에 전송되지 않습니다. 읽은 즉시 주소창·현재 방문 기록에서 제거합니다.
  global.history.replaceState(null, "", global.location.pathname + global.location.search);
  var pending = LLM.connectQrToken(match[1]);
  match = null;
  pending.then(function () {
    if (!Common.getSession()) {
      var store = Data.getStore();
      var user = Data.findUserByLoginKey(store, "guardian");
      if (!user) throw new Error("시연 계정을 확인할 수 없습니다.");
      Common.setSession({ userId: user.id, name: user.name, role: user.role });
    }
    LLM.saveConfig({ forceMock: false });
    loadChat();
  }).catch(function (err) {
    loadChat();
    global.alert(err.message || "QR 인증에 실패했습니다. 운영자에게 새 QR을 요청하세요.");
  });
})(window);
