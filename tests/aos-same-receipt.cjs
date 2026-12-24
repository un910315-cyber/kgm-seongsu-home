'use strict';
// 접수번호가 같아도 차가 다르면 따로, 같은 차는 하나만. 옛 키 자료와 비교해도 입금이 새로 잡히지 않는다.
const fs=require('fs'),assert=require('assert/strict');
const src=fs.readFileSync(__dirname+'/../un/app-module.js','utf8');
const a=src.indexOf('  function _aosClaimKey('),b=src.indexOf('  let aosClaimsData = {};');
assert(a>0&&b>a);
const {key,newly}=new Function(src.slice(a,b)+';return {key:_aosClaimKey,newly:_aosNewlyPaid};')();
const A={insurer:'한화(구 캐롯)',receiptNo:'2026-1',carNum:'11가1111',payAmount:0},B={...A,carNum:'22나2222'};
assert.notEqual(key(A),key(B),'차가 다르면 따로');
assert.equal(key(A),key({...A,claimAmount:5}),'같은 차는 하나');
assert.notEqual(key({...A,receiptNo:''},'row1'),key({...A,receiptNo:''},'row2'),'접수번호 없으면 줄마다 따로');
assert(!/[.#$/\[\]]/.test(key({insurer:'a.b#c$d/[e]',receiptNo:'1.2',carNum:'3/4'})),'Firebase 금지 글자');
const paid={...A,payAmount:100},paidB={...B,payAmount:200};
assert.deepEqual(newly({[key(A)]:paid},{'옛키|2026-1':paid}),[],'옛 키 자료와 비교해도 이미 받은 건은 새 입금 아님');
assert.deepEqual(newly({x:paid,y:paidB},{'옛키':paid}),[paidB],'다른 차 입금은 새 입금');
assert.deepEqual(newly({x:paid},{x:A}),[paid],'미지급이던 건이 지급되면 새 입금');
console.log('PASS: AOS 같은 접수번호 구분');
