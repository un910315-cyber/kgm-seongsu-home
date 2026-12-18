'use strict';
const path=require('path');
const base=path.join(process.env.APPDATA,'npm/node_modules/firebase-tools/lib');
// Firebase CLI 가 없는 PC: KGM_SA_KEY=<서비스 계정 키 .json 경로> 를 주면 그 키로 Realtime DB 만 쓴다(2026-12-18).
async function saClients(file){
 const crypto=require('crypto'),k=JSON.parse(require('fs').readFileSync(file,'utf8'));
 const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),now=Math.floor(Date.now()/1000);
 const body=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:k.client_email,aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+1800,scope:'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email'});
 const jwt=body+'.'+crypto.sign('RSA-SHA256',Buffer.from(body),k.private_key).toString('base64url');
 const tr=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion='+jwt});
 if(!tr.ok)throw Error('서비스 계정 인증 실패 '+tr.status);
 const token=(await tr.json()).access_token;
 const request=async({method='GET',path:p,queryParams,body:b,resolveOnHTTPError})=>{
  const r=await fetch('https://unmotors-default-rtdb.firebaseio.com'+p+(queryParams?'?'+new URLSearchParams(queryParams):''),{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:b});
  const text=await r.text();let parsed;try{parsed=JSON.parse(text);}catch{parsed=text;}
  if(!r.ok&&!resolveOnHTTPError)throw Error('Firebase '+r.status+' '+text.slice(0,200));
  return {status:r.status,body:parsed};
 };
 const none=()=>{throw Error('서비스 계정 모드는 Realtime DB 만 지원합니다.');};
 return {database:{request,get:p=>request({path:p})},firestore:{request:none,get:none},rules:{request:none,get:none}};
}
async function clients(){
 if(process.env.KGM_SA_KEY)return saClients(process.env.KGM_SA_KEY);
 const auth=require(path.join(base,'auth.js'));
 const account=auth.getGlobalDefaultAccount();
 if(!account)throw Error('Firebase CLI에 로그인해주세요.');
 const options={project:'unmotors',nonInteractive:true};
 auth.setActiveAccount(options,account);
 await require(path.join(base,'requireAuth.js')).requireAuth(options);
 const {Client}=require(path.join(base,'apiv2.js'));
 return {
  database:new Client({urlPrefix:'https://unmotors-default-rtdb.firebaseio.com',apiVersion:''}),
  firestore:new Client({urlPrefix:'https://firestore.googleapis.com',apiVersion:'v1'}),
  rules:new Client({urlPrefix:'https://firebaserules.googleapis.com',apiVersion:'v1'})
 };
}
module.exports={clients};
