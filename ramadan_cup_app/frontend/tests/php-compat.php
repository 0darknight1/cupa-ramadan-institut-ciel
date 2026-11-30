<?php
declare(strict_types=1);
$private=__DIR__.'/../../app';require $private.'/bootstrap.php';
$count=0;function verify(bool $ok,string $message): void {global $count;if(!$ok)throw new RuntimeException($message);$count++;}
if(in_array('--native',$argv,true))verify(extension_loaded('intl')&&extension_loaded('mbstring'),'Native profile requires both extensions');else verify(!extension_loaded('intl')&&!extension_loaded('mbstring'),'Optional extensions must be disabled in this compatibility profile');
verify(cup_runtime_issues()===[],'The compatibility runtime is not ready');
verify(normalized('  ＡＢＣ  ')===normalized('abc'),'NFKC fullwidth equivalence changed');
verify(normalized("E\u{0301}COLE")===normalized('école'),'French canonical equivalence changed');
verify(normalized('ﻣﺤﻤﺪ')===normalized('محمد'),'Arabic presentation forms are no longer normalized');
verify(mb_strlen('محمد','UTF-8')===4,'Arabic length uses bytes');
verify(text_value('محمد',4,4)==='محمد','UTF-8 validation rejects a valid Arabic field');
try{text_value("\xc3",1,10);throw new RuntimeException('Invalid UTF-8 accepted');}catch(CupError $e){verify($e->getMessage()==='INVALID_FIELDS','Invalid UTF-8 did not receive a field error');}
verify(array_is_list([])&&array_is_list(['a','b'])&&!array_is_list([1=>'a'])&&!array_is_list([0=>'a',2=>'b']),'List validation semantics changed');
$d=new DateTimeImmutable('2026-11-28T12:34:56.000Z');$local=$d->setTimezone(new DateTimeZone('Africa/Casablanca'));
foreach(['fr','en','ar'] as $lang){$labels=cup_date_labels($d,$lang);verify($labels['local']===$local->format('Y-m-d\TH:i:s')&&$labels['preciseTime']===$local->format('H:i:s'),'Localized labels changed the actual Casablanca time');verify($labels['full']!=='','A localized label is empty');}
verify(str_contains(cup_date_labels($d,'fr')['full'],'nov.'),'French month missing');verify(str_contains(cup_date_labels($d,'ar')['full'],'نونبر'),'Arabic month missing');
echo $count." compatibility assertions passed on PHP ".PHP_VERSION." in the selected Unicode compatibility profile.\n";
