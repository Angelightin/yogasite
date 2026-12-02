const adminText = new TextEncoder();
const ADMIN_COOKIE = '__Host-yoga-session';
const SESSION_SECONDS = 12 * 60 * 60;

function configuredPassword(env) {
  const {ADMIN_PASSWORD:password}=env;
  return typeof password==='string' && password.length>=16 && password.length<=256 ? password : '';
}

function sessionKey(password) {
  return crypto.subtle.importKey('raw',adminText.encode('yogastudio/admin-session/v1\0'+password),
    {name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}

function base64Url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

async function owner(request,env) {
  const password=configuredPassword(env);
  const token=request.headers.get('cookie')?.split(';').map(value=>value.trim())
    .find(value=>value.startsWith(ADMIN_COOKIE+'='))?.slice(ADMIN_COOKIE.length+1);
  const match=token && /^(\d{10})\.([\w-]{43})$/.exec(token);
  if (!password || !match || Number(match[1])<=Date.now()/1000) return false;
  const signature=Uint8Array.from(atob(match[2].replaceAll('-','+').replaceAll('_','/')+'='),letter=>letter.charCodeAt(0));
  return crypto.subtle.verify('HMAC',await sessionKey(password),signature,adminText.encode(match[1]));
}

async function samePassword(input,password) {
  const [left,right]=await Promise.all([input,password].map(value=>crypto.subtle.digest('SHA-256',adminText.encode(value))));
  const a=new Uint8Array(left), b=new Uint8Array(right);
  let diff=0;
  for (let i=0;i<a.length;i++) diff|=a[i]^b[i];
  return diff===0;
}

function adminRedirect(location,cookie) {
  return new Response(null,{status:303,headers:{location,'cache-control':NO_STORE,...(cookie?{'set-cookie':cookie}:{})}});
}

function adminCookie(value,maxAge) {
  return ADMIN_COOKIE+'='+value+'; Path=/; Max-Age='+maxAge+'; HttpOnly; Secure; SameSite=Strict';
}

function adminSignIn(next,error='',status=200) {
  const code='<body><main class="wrap homeband" style="min-height:75vh;max-width:520px">'
    +'<a href="/"><img src="/assets/logo.svg" width="100" alt="Студия йоги"></a>'
    +'<h1>Вход в редактор</h1>'
    +(error?'<p role="alert">'+escapeHtml(error)+'</p>':'')
    +'<form method="post" action="/admin/login" style="display:grid;gap:14px;max-width:360px">'
    +'<input type="hidden" name="next" value="'+escapeHtml(next)+'"><label for="password">Пароль администратора</label>'
    +'<input id="password" name="password" type="password" autocomplete="current-password" maxlength="256"'
    +' required style="width:100%;padding:12px;border:1px solid var(--line,#cbd9e1);border-radius:8px">'
    +'<button class="btn" type="submit">Войти</button></form><p><a class="textlink" href="/">На сайт</a></p></main></body>';
  return htmlResponse('<!doctype html><html lang="ru">'+defaultHead('Вход в редактор')+code+'</html>',status);
}

function adminNext(path) {
  return ['/admin/advanced','/admin/advanced/'].includes(path) ? '/admin/advanced' : '/admin';
}

async function adminAccess(request,url,env) {
  const login=url.pathname==='/admin/login';
  if (login && ['GET','HEAD'].includes(request.method)) {
    const next=adminNext(url.searchParams.get('next'));
    if (await owner(request,env)) return adminRedirect(next);
    return configuredPassword(env) ? adminSignIn(next)
      : adminSignIn(next,'Пароль администратора ещё не настроен.',503);
  }
  if (request.method!=='POST') return new Response(null,{status:405,headers:{allow:login?'GET, HEAD, POST':'POST'}});
  assertSameOrigin(request,url);
  if (!login) return adminRedirect('/admin/login',adminCookie('',0));
  const password=configuredPassword(env);
  if (!password) return adminSignIn('/admin','Пароль администратора ещё не настроен.',503);
  const {success}=await env.LOGIN_LIMIT.limit({key:request.headers.get('cf-connecting-ip') || 'local'});
  if (!success) return adminSignIn('/admin','Слишком много попыток. Попробуйте через минуту.',429);
  const length=Number(request.headers.get('content-length'));
  if (!length || length>4096 || !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    throw new HttpError(400,'Проверьте форму входа и попробуйте снова.');
  }
  const fields=new URLSearchParams(await request.text());
  const input=fields.get('password') || '';
  const next=adminNext(fields.get('next'));
  if (input.length>256 || !await samePassword(input,password)) return adminSignIn(next,'Проверьте пароль и попробуйте снова.',401);
  const expires=String(Math.floor(Date.now()/1000)+SESSION_SECONDS);
  const signature=await crypto.subtle.sign('HMAC',await sessionKey(password),adminText.encode(expires));
  return adminRedirect(next,adminCookie(expires+'.'+base64Url(signature),SESSION_SECONDS));
}
