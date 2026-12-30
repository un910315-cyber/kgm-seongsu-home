'use strict';
// 고객 요청사항은 이 계정 한 명만 본다. 공개 저장소라 이메일 대신 해시만 둔다.
const crypto=require('node:crypto');
const OWNER='6cab25b60ecfd095b1cc31f68ce1b146f2aed8c4041b6a67bd1449bb79e915e5';
module.exports={isOwner:email=>crypto.createHash('sha256').update(String(email||'').trim().toLowerCase()).digest('hex')===OWNER};
