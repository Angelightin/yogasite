<?php
declare(strict_types=1);
umask(0077);
$root = defined('TEST_ROOT') ? TEST_ROOT : dirname(__DIR__,2).'/yoga-release';
$data = $root.'/data';
header_remove('X-Powered-By');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('X-Frame-Options: SAMEORIGIN');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https:; font-src 'self'; frame-src 'self' https://yandex.ru https://maps.yandex.ru; frame-ancestors 'self'; connect-src 'self'; form-action 'self' mailto:; object-src 'none'; base-uri 'none'");
header('Cache-Control: private, no-store');
function reply(string $body,int $code=200,string $type='text/html'):never {
    http_response_code($code);
    header("Content-Type: $type; charset=utf-8");
    if($_SERVER['REQUEST_METHOD']!=='HEAD') echo $body;
    exit;
}
function sendJson(mixed $value,int $code=200):never {
    reply(json_encode($value,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),$code,'application/json');
}
function fail(int $code,string $msg):never {
    global $api;
    if($api) sendJson(['error'=>$msg],$code);
    reply('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><main class="wrap homeband"><h1>'.htmlspecialchars($msg).'</h1><a href="/">На главную</a></main></html>',$code);
}
function go(string $target,int $code=303):never {
    header('Location: '.$target,true,$code);
    exit;
}
function sql(string $q,array $params=[]):PDOStatement {
    global $db;
    $s=$db->prepare($q);
    $s->execute($params);
    return $s;
}
function serveFile(string $key):never {
    global $data;
    $meta=sql('SELECT metadata FROM media WHERE key=?',[$key])->fetchColumn();
    $file=$data.'/media/'.$key;
    if(!$meta||!is_file($file)) fail(404,'Файл не найден.');
    $mime=json_decode($meta,true)['type'];
    header('Content-Type: '.$mime);
    header('Cache-Control: public, max-age=86400');
    if($mime==='application/pdf') header('Content-Disposition: attachment');
    $size=filesize($file);
    $start=0;$end=$size-1;
    header('Accept-Ranges: bytes');
    if(preg_match('/^bytes=(\d*)-(\d*)$/D',$_SERVER['HTTP_RANGE']??'',$m)){
        $start=$m[1]!==''?(int)$m[1]:max(0,$size-(int)$m[2]);
        if($m[1]!==''&&$m[2]!=='') $end=min($end,(int)$m[2]);
        if($start>$end){header("Content-Range: bytes */$size");http_response_code(416);exit;}
        http_response_code(206);
        header("Content-Range: bytes $start-$end/$size");
    }
    header('Content-Length: '.($end-$start+1));
    if($_SERVER['REQUEST_METHOD']!=='HEAD'){
        $fp=fopen($file,'rb');
        fseek($fp,$start);
        stream_copy_to_stream($fp,fopen('php://output','wb'),$end-$start+1);
    }
    exit;
}
$api=false;
try{
    $method=$_SERVER['REQUEST_METHOD'];
    $post=$method==='POST';
    $path=rawurldecode(explode('?',$_SERVER['REQUEST_URI'],2)[0]);
    $path=rtrim($path,'/')?:'/';
    if(strlen($path)>600||!preg_match('//u',$path)||str_contains($path,"\0")) fail(400,'Проверьте ссылку.');
    $api=str_starts_with($path,'/api/cms/');
    $admin=$path==='/admin'||str_starts_with($path,'/admin/');
    if(!in_array($method,['GET','HEAD'],true)&&!($post&&($api||$admin))) fail(405,'Метод недоступен.');
    if($post&&($_SERVER['HTTP_ORIGIN']??'')!=='https://yogastudio96.ru') fail(403,'Откройте редактор на основном сайте.');
    if(!is_file($data.'/yoga.sqlite')) throw new RuntimeException('No database');
    $db=new PDO('sqlite:'.$data.'/yoga.sqlite',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_TIMEOUT=>8]);
    if($admin||$api){
        require $root.'/engine/admin.php';
        accessPanel();
    }
    if(preg_match('~^/media/([a-f0-9-]{36}\.(?:png|webp|gif|jpg|mp4|pdf))$~D',$path,$m)) serveFile($m[1]);
    if(!$api){
        $routes=json_decode(file_get_contents($root.'/redirects.json'),true);
        $id=$_GET['p']??$_GET['page_id']??null;
        if(is_string($id)&&isset($routes['id:'.$id])) go($routes['id:'.$id],301);
        if(isset($routes[$path])) go($routes[$path],301);
        if(in_array($path,['/index','/index.html','/index.php'],true)) go('/',301);
        $path=preg_replace('/\.html$/i','',$path);
        if(!preg_match('#^/(?:teachers|sitemap\.xml|pages/[a-z0-9/-]+)?$#D',$path)) fail(404,'Страница не найдена.');
        $html=sql('SELECT html FROM cache WHERE path=? AND date>?',[$path,time()-900])->fetchColumn();
        if($html!==false) reply($html,200,$path==='/sitemap.xml'?'application/xml':'text/html');
    }
    $params=array_filter($_GET,'is_string');
    $request=json_encode(['method'=>$post?'POST':'GET','path'=>$path,'params'=>(object)$params,'data'=>$api?inputData():null],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
    $proc=proc_open(['/opt/python/python-3.12/bin/python3','-I',$root.'/engine/dispatch.py'],[['pipe','r'],['pipe','w'],['file',$data.'/errors.log','a']],$pipes,$root);
    if(!$proc) throw new RuntimeException('Renderer offline');
    fwrite($pipes[0],$request);
    fclose($pipes[0]);
    $raw=stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    if(proc_close($proc)!==0) throw new RuntimeException('Renderer failed');
    $result=json_decode($raw,true,512,JSON_THROW_ON_ERROR);
    if(!$api&&$result['status']!==200) fail($result['status'],'Страница не найдена.');
    reply($result['body'],$result['status'],$result['type']);
} catch(Throwable $e){
    error_log($e->getMessage());
    fail(500,'Не удалось открыть страницу. Повторите попытку.');
}
