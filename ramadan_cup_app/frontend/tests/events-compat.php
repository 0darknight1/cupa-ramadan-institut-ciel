<?php
declare(strict_types=1);
$private=__DIR__.'/../../app';
require $private.'/bootstrap.php';
function verify(bool $condition,string $message): void {if(!$condition)throw new RuntimeException($message);}
$cup=json_decode(file_get_contents(__DIR__.'/../../database/seed.json'),true,64,JSON_THROW_ON_ERROR);$originalGoals=count($cup['matches'][0]['events']);
normalize_loaded_events($cup);$first=$cup['matches'][0];$ids=array_column($first['events'],'id');
foreach($first['events'] as $event){verify($event['occurredAt']===null&&$event['recordedAt']===null,'A timestamp was invented for an older event');verify(is_int($event['minute']),'An older minute was changed');}
normalize_loaded_events($cup);verify(array_column($cup['matches'][0]['events'],'id')===$ids,'Older event identifiers are unstable');
$edited=$first;$edited['events']=array_map('event_value',$edited['events']);prepare_match_events($cup,$edited,$first);
verify(count($edited['events'])===$originalGoals,'Older events were dropped');foreach($edited['events'] as $event)verify($event['recordedAt']===null&&$event['occurredAt']===null,'Saving an old event backfilled a false time');
$converted=casablanca_event_time('2026-11-28T12:34:56');date_value($converted);
verify((new DateTimeImmutable($converted))->setTimezone(new DateTimeZone('Africa/Casablanca'))->format('Y-m-d\TH:i:s')==='2026-11-28T12:34:56','Casablanca conversion failed');
echo "Legacy event times remain unknown; stable identities and manual Casablanca time verified.\n";
