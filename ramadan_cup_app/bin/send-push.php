<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}
require dirname(__DIR__) . '/app/bootstrap.php';
private_runtime();
try {
    echo json_encode(push_process_queue(300, 45), JSON_THROW_ON_ERROR) . PHP_EOL;
} catch (Throwable $e) {
    log_exception($e);
    fwrite(STDERR, "Envoi indisponible : consultez le journal privé.\n");
    exit(1);
}
