<?php
function accessPanel():void {
    global $data,$path,$api,$post,$root;
    header('X-Robots-Tag: noindex, nofollow');
    $hash=trim(file_get_contents($data.'/admin.hash'));
    if(!$hash) fail(503,'Вход временно недоступен.');
    session_name(defined('TEST_ROOT')?'__Host-YogaTest':'__Host-Yoga');
    session_save_path($data.'/sessions');
    session_set_cookie_params(['path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Strict']);
    ini_set('session.use_strict_mode','1');
    ini_set('session.gc_maxlifetime','43200');
    session_start();
    $auth=($_SESSION['until']??0)>time() && hash_equals($hash,$_SESSION['version']??'');
    if($path==='/admin/logout' && $post){
        session_destroy();
        go('/admin/login');
    }
    if($path==='/admin/login'){
        $next=($_POST['next']??$_GET['next']??'')==='/admin/advanced'?'/admin/advanced':'/admin';
        if($auth) go($next);
        $error=''; $status=200;
        if($post){
            $ip=$_SERVER['REMOTE_ADDR'];
            $now=time();
            sql('DELETE FROM attempts WHERE since<?',[$now-60]);
            sql('INSERT INTO attempts(ip,since,tries) VALUES(?,?,1) ON CONFLICT(ip) DO UPDATE SET tries=tries+1',[$ip,$now]);
            $pw=$_POST['password']??null;
            if(sql('SELECT tries FROM attempts WHERE ip=?',[$ip])->fetchColumn()>6){
                $error='Слишком много попыток. Попробуйте через минуту.'; $status=429;
            } elseif(!is_string($pw)||strlen($pw)>256||!password_verify($pw,$hash)){
                $error='Проверьте пароль и попробуйте снова.'; $status=401;
            } else {
                session_regenerate_id(true);
                $_SESSION=['until'=>$now+43200,'version'=>$hash];
                sql('DELETE FROM attempts WHERE ip=?',[$ip]);
                go($next);
            }
        }
        reply(str_replace(['%NEXT%','%ERROR%'],[$next,$error],file_get_contents($root.'/engine/login.html')),$status);
    }
    session_write_close();
    if(!$auth){
        if($api) fail(403,'Войдите в панель управления сайтом.');
        go('/admin/login?next='.rawurlencode($path));
    }
    if($api) return;
    $asset=['/admin'=>'index.html','/admin/advanced'=>'advanced.html','/admin/studio.css'=>'studio.css','/admin/editor.css'=>'editor.css','/admin/editor.js'=>'editor.js','/admin/studio-ui.js'=>'studio-ui.js'][$path]??null;
    if(!$asset||$post) fail(404,'Страница не найдена.');
    reply(file_get_contents($root.'/admin/'.$asset),200,['html'=>'text/html','css'=>'text/css','js'=>'application/javascript'][pathinfo($asset,PATHINFO_EXTENSION)]);
}
function upload(bool $video):never {
    global $data;
    $f=$_FILES['file']??null;
    if(!$f || $f['error']!==UPLOAD_ERR_OK || !$f['size'] || $f['size']>($video?20:5)*1048576) fail(413,'Выберите файл допустимого размера.');
    $tmp=$f['tmp_name'];
    $type=(new finfo(FILEINFO_MIME_TYPE))->file($tmp);
    $ext=['image/jpeg'=>'jpg','image/png'=>'png','image/gif'=>'gif','image/webp'=>'webp','video/mp4'=>'mp4','application/pdf'=>'pdf'][$type]??null;
    if(!$ext || ($ext==='mp4'&&!$video)||($ext==='pdf'&&$video)) fail(415,'Недопустимый формат файла.');
    if($ext==='mp4'){
        $head=file_get_contents($tmp,false,null,0,40);
        if(!preg_match('/^....ftyp(?:isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV)/s',$head)) fail(415,'Неверный формат MP4.');
        $fp=fopen($tmp,'rb');
        $tags=[];
        for($pos=0;$pos+8<=$f['size']&&count($tags)<4096;$pos+=$len){
            fseek($fp,$pos);
            ['len'=>$len,'tag'=>$tag]=unpack('Nlen/a4tag',fread($fp,8));
            if($len===0)$len=$f['size']-$pos;
            if($len<8||$pos+$len>$f['size']) fail(415,'Повреждённое видео.');
            $tags[]=$tag;
        }
        if(!in_array('moov',$tags,true)||!in_array('mdat',$tags,true)) fail(415,'Неверное видео.');
    } elseif($ext==='pdf'){
        if(file_get_contents($tmp,false,null,0,5)!=='%PDF-') fail(415,'Некорректный PDF.');
    } else {
        $size=@getimagesize($tmp);
        if(!$size||$size['mime']!==$type||$size[0]*$size[1]>50000000) fail(415,'Проверьте изображение.');
    }
    $key=substr_replace(bin2hex(random_bytes(18)),'-',8,1).'.'.$ext;
    $meta=['url'=>'/media/'.$key,'name'=>mb_substr(preg_replace('/[\x00-\x1f]/','',$f['name']),0,140),'type'=>$type,'size'=>$f['size'],'updatedAt'=>gmdate('c')];
    if(!move_uploaded_file($tmp,$data.'/media/'.$key)) fail(500,'Не удалось сохранить файл.');
    sql('INSERT INTO media VALUES(?,?)',[$key,json_encode($meta,JSON_THROW_ON_ERROR)]);
    sendJson($meta,201);
}
function inputData():?object {
    global $path,$post;
    if(!$post){
        if($path==='/api/cms/media') sendJson(array_map(fn($m)=>json_decode($m),sql('SELECT metadata FROM media ORDER BY rowid DESC')->fetchAll(PDO::FETCH_COLUMN)));
        return null;
    }
    if(in_array($path,['/api/cms/media','/api/cms/banner-upload','/api/cms/review-upload'],true)) upload($path!=='/api/cms/media');
    if((int)($_SERVER['CONTENT_LENGTH']??0)>280000) fail(413,'Слишком много изменений.');
    if(!str_starts_with($_SERVER['CONTENT_TYPE']??'','application/json')) fail(415,'Нужен JSON.');
    $body=json_decode(file_get_contents('php://input'));
    if(!is_object($body)) fail(400,'Не удалось прочитать данные.');
    if($path==='/api/cms/banner'&&is_array($body->urls??null)){
        foreach($body->urls as $url) if(!is_string($url)||!sql('SELECT 1 FROM media WHERE key=?',[basename($url)])->fetchColumn()) fail(400,'Файл не найден.');
    }
    return $body;
}
