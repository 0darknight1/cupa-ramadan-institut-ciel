<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

// PHP 8.0 does not provide array_is_list. Validation keeps the same semantics.
if (!function_exists('array_is_list')) {
    function array_is_list(array $values): bool
    {
        $i = 0;
        foreach ($values as $key => $value) {
            if ($key !== $i++) {
                return false;
            }
        }
        return true;
    }
}

// Vendored, pinned Symfony implementations retain Unicode normalization/casing.
spl_autoload_register(function (string $class): void {
    if ($class === 'Normalizer') {
        $path = dirname(__DIR__) . '/vendor/polyfill-intl-normalizer/Resources/stubs/Normalizer.php';
    } else {
        $path = null;
        foreach (['Symfony\\Polyfill\\Intl\\Normalizer\\' => 'polyfill-intl-normalizer/', 'Symfony\\Polyfill\\Mbstring\\' => 'polyfill-mbstring/'] as $prefix => $folder) {
            if (strncmp($class, $prefix, strlen($prefix)) === 0) {
                $path = dirname(__DIR__) . '/vendor/' . $folder . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
                break;
            }
        }
    }

    if ($path && is_file($path)) {
        require_once $path;
    }
});
require_once dirname(__DIR__) . '/vendor/polyfill-intl-normalizer/bootstrap.php';
require_once dirname(__DIR__) . '/vendor/polyfill-mbstring/bootstrap.php';
if (function_exists('mb_internal_encoding')) {
    mb_internal_encoding('UTF-8');
}

function cup_runtime_issues(): array
{
    $issues = [];
    if (PHP_VERSION_ID < 80000) {
        $issues[] = 'PHP 8.0 minimum est nécessaire. Version utilisée par Apache : ' . PHP_VERSION . '.';
    }

    if (!class_exists('PDO') || !in_array('mysql', PDO::getAvailableDrivers(), true)) {
        $issues[] = 'Le pilote PDO MySQL est désactivé. Activez extension=pdo_mysql dans le php.ini utilisé par Apache, puis redémarrez Apache.';
    }

    if (!extension_loaded('mbstring') && !function_exists('iconv_strlen')) {
        $issues[] = 'Activez iconv ou mbstring pour le traitement des textes français et arabes.';
    }

    if (!function_exists('json_encode')) {
        $issues[] = 'Le support JSON de PHP est indisponible.';
    }

    if (!class_exists('Normalizer') || !function_exists('mb_strlen') || !function_exists('mb_strtolower')) {
        $issues[] = 'Les fichiers de compatibilité Unicode sont incomplets. Recopiez tout le dossier vendor fourni dans le ZIP.';
    }

    return $issues;
}

function cup_runtime_page(): void
{
    http_response_code(503);
    page_start('Configuration PHP à compléter');
    echo '<p>Version réellement utilisée par Apache : <strong>' . h(PHP_VERSION) . '</strong>.</p><ul>';
    foreach (cup_runtime_issues() as $issue) {
        echo '<li>' . h($issue) . '</li>';
    }

    echo '</ul><p>Les extensions intl et mbstring ne sont pas obligatoires dans cette édition : les fonctions nécessaires sont incluses.</p>';
    $ini = php_ini_loaded_file();
    if ($ini && config()['app_env'] === 'development' && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)) {
        echo '<p>Fichier de configuration chargé : <code>' . h($ini) . '</code></p>';
    }

    echo '<p>Le PHP lancé dans PowerShell peut être différent de celui utilisé par Apache.</p>';
    page_end();
}

function cup_date_labels(DateTimeImmutable $date, string $lang): array
{
    $local = $date->setTimezone(new DateTimeZone('Africa/Casablanca'));
    static $formatters = [];
    if (class_exists('IntlDateFormatter')) {
        $locale = ['fr' => 'fr_MA', 'en' => 'en_GB', 'ar' => 'ar_MA'][$lang];
        $wall = new DateTimeImmutable($local->format('Y-m-d H:i:s'), new DateTimeZone('UTC'));
        $format = function (string $pattern) use (&$formatters, $locale, $wall) {
            $key = $locale . ':' . $pattern;
            $formatters[$key] ??= new IntlDateFormatter($locale, IntlDateFormatter::NONE, IntlDateFormatter::NONE, 'UTC', IntlDateFormatter::GREGORIAN, $pattern);
            return $formatters[$key]->format($wall);
        };
        $short = $format('dd MMM');
        $full = $format('dd MMM y');
    } else {
        $months = [
            'fr' => ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
            'en' => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
            'ar' => ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر'],
        ];
        $short = $local->format('d') . ' ' . $months[$lang][(int)$local->format('n') - 1];
        $full = $short . ' ' . $local->format('Y');
    }

    return ['date' => $short, 'full' => $full, 'time' => $local->format('H:i'), 'preciseTime' => $local->format('H:i:s'), 'local' => $local->format('Y-m-d\TH:i:s'), 'day' => $local->format('Y-m-d')];
}
