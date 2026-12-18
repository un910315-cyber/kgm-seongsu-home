// 자비스 메시지 알림 받기 전용 서비스워커(범위 /master/talk/fcm/ — 페이지 캐시는 건드리지 않는다).
// 알림 문구는 서버가 고정 문구로 보낸다. 누르면 자비스 앱(/master/talk/)이 열린다.
importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js");
firebase.initializeApp({
  apiKey: "AIzaSyDkXYh2P-EJPf2A_jwq2Kk2gDs0ZFdMP2M", authDomain: "unmotors.firebaseapp.com",
  databaseURL: "https://unmotors-default-rtdb.firebaseio.com", projectId: "unmotors",
  storageBucket: "unmotors.firebasestorage.app", messagingSenderId: "1065890938470",
  appId: "1:1065890938470:web:d6d1c3503322fd1d9eb7a7"
});
firebase.messaging();
