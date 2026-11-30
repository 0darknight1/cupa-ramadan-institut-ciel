<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

/**
 * Single backend source of truth for the official Ramadan Cup regulations (v1).
 * Used to hydrate existing production rc_state records that predate v2.0.0
 * without requiring any destructive database migration.
 */
function default_rules(): array
{
    return [
        'version' => 1,
        'updatedAt' => '',
        'incompleteNotice' => [
            'fr' => 'Version partielle publiée : les articles 1 à 8 du règlement officiel seront ajoutés dès réception des pages officielles restantes par le comité d’organisation.',
            'ar' => 'نسخة جزئية منشورة: سيتم إضافة المواد من 1 إلى 8 من القانون الداخلي الرسمي فور توفر الصفحات الرسمية المتبقية لدى اللجنة المنظمة.',
            'en' => 'Partial official edition published: Articles 1 to 8 of the official tournament rules will be added once the remaining official pages are provided by the organising committee.',
        ],
        'preamble' => [
            'fr' => "Aucun changement de joueur n’est autorisé après le début du tournoi, sauf en cas de blessure et avec l’accord du comité d’organisation.\n\nUn tirage au sort public est effectué pour répartir les équipes en phase de groupes, afin de garantir une répartition équilibrée et équitable.\n\nEn cas de nombre impair d’équipes, le format peut être adapté au nombre d’équipes engagées, selon la décision du comité d’organisation.",
            'ar' => "لا يسمح بتغيير أي لاعب بعد انطلاق البطولة، إلا في حالة الإصابة، وبموافقة اللجنة المنظمة.\n\nيتم إجراء قرعة علنية لتوزيع الفرق في مرحلة المجموعات، لضمان توزيع متوازن وعادل.\n\nفي حال وجود عدد فردي من الفرق، قد يتم تعديل النظام ليتناسب مع العدد المسجل، وذلك وفقاً لقرار اللجنة المنظمة.",
            'en' => "No player may be replaced after the tournament begins, except in the case of injury and with the approval of the organising committee.\n\nA public draw is held to allocate teams into the group stage, ensuring a balanced and fair distribution.\n\nIf there is an odd number of teams, the format may be adjusted to suit the number of participating teams, as decided by the organising committee.",
        ],
        'articles' => [
            [
                'id' => 'art-9',
                'number' => '9',
                'title' => [
                    'fr' => 'Procédures de réclamation contre les décisions arbitrales',
                    'ar' => 'إجراءات الطعون ضد قرارات التحكيم',
                    'en' => 'Appeal Procedures Against Refereeing Decisions',
                ],
                'body' => [
                    'fr' => "Les décisions de l’arbitre sont définitives et ne peuvent faire l’objet d’aucune contestation pendant le match.\n\nLes équipes peuvent soumettre une demande officielle de révision au comité d’organisation dans les 10 minutes suivant la fin du match, uniquement dans les cas suivants :\n\n- Une erreur d’arbitrage grave ayant une incidence sur le résultat du match, à condition de fournir des preuves claires (telles qu’un enregistrement vidéo, le cas échéant).\n- Une infraction au règlement commise par une équipe (par exemple, la participation d’un joueur non inscrit).\n\nLe comité d’organisation examine les demandes et rend sa décision dans un délai maximal de 30 minutes après la fin du match.\n\nToute contestation collective ou tout comportement antisportif envers les arbitres est strictement interdit et peut entraîner l’exclusion de l’équipe fautive.",
                    'ar' => "قرارات الحكم نهائية ولا يجوز الاعتراض عليها أثناء المباراة.\n\nيمكن للفرق تقديم طلب مراجعة رسمي إلى اللجنة المنظمة خلال 10 دقائق بعد انتهاء المباراة في الحالات التالية فقط:\n\n- خطأ تحكيمي جسيم ومؤثر على نتيجة المباراة، بشرط تقديم إثباتات واضحة (مثل تسجيل فيديو إن وجد).\n- مخالفة أحد الفرق للقوانين (مثل إشراك لاعب غير مسجل).\n\nتدرس اللجنة المنظمة الطلبات وتصدر قرارها خلال 30 دقيقة كحد أقصى بعد نهاية المباراة.\n\nلا يسمح بأي اعتراض جماعي أو تصرف غير رياضي تجاه الحكام – قد يؤدي ذلك إلى استبعاد الفريق المخالف.",
                    'en' => "The referee’s decisions are final and may not be contested during the match.\n\nTeams may submit an official review request to the organising committee within 10 minutes after the end of the match, strictly in the following cases:\n\n- A serious refereeing error affecting the outcome of the match, provided clear evidence is presented (such as video footage, if available).\n- A violation of the rules by a team (such as fielding an unregistered player).\n\nThe organising committee reviews the requests and issues its decision within a maximum of 30 minutes after the end of the match.\n\nNo collective protest or unsporting behaviour towards referees is permitted — such conduct may result in the disqualification of the offending team.",
                ],
            ],
            [
                'id' => 'art-10',
                'number' => '10',
                'title' => [
                    'fr' => 'Dispositions spéciales relatives aux matchs finaux',
                    'ar' => 'شروط خاصة بالمباريات النهائية',
                    'en' => 'Special Conditions for Final Matches',
                ],
                'body' => [
                    'fr' => "Lors de la finale, en cas d’égalité à l’issue du temps réglementaire, il est procédé à :\n\n1. Une prolongation de 10 minutes divisée en deux mi-temps (5 minutes par mi-temps).\n2. Si l’égalité persiste, une séance de tirs au but (5 tirs par équipe).\n3. Si l’égalité persiste après les cinq tirs, une mort subite aux tirs au but jusqu’à désignation du vainqueur.",
                    'ar' => "في المباراة النهائية، في حال انتهاء الوقت الأصلي بالتعادل، يتم اللجوء إلى:\n\n1. وقت إضافي مدته 10 دقائق مقسمة على شوطين (5 دقائق لكل شوط).\n2. إذا استمر التعادل، يتم الاحتكام إلى ركلات الترجيح (5 لكل فريق).\n3. في حال استمرار التعادل بعد تنفيذ الركلات الخمس، يتم تطبيق ركلات ترجيح الحسم حتى يتحدد الفائز.",
                    'en' => "In the final match, if scores are level at the end of regular time, the following procedure applies:\n\n1. Extra time of 10 minutes split into two halves (5 minutes each half).\n2. If still tied, a penalty shootout (5 kicks per team).\n3. If still tied after the five kicks, sudden-death penalties continue until a winner is decided.",
                ],
            ],
            [
                'id' => 'art-11',
                'number' => '11',
                'title' => [
                    'fr' => 'Obligations organisationnelles des équipes',
                    'ar' => 'الالتزامات التنظيمية للفرق',
                    'en' => 'Organisational Obligations of Teams',
                ],
                'body' => [
                    'fr' => "- Les équipes doivent se présenter sur le terrain 15 minutes avant l’horaire du match afin de garantir un coup d’envoi à l’heure prévue.\n- Chaque équipe s’engage à porter des maillots uniformes ou des chasubles distinctives de couleur identique pour faciliter son identification sur le terrain.\n- Chaque équipe est responsable du comportement sportif de ses supporters ; tout comportement inapproprié peut entraîner un avertissement, voire l’exclusion de l’équipe du tournoi.\n- Toute manipulation de résultat ou entente préalable pour un match nul intentionnel est strictement interdite — toute infraction expose les deux équipes à une exclusion immédiate du tournoi.",
                    'ar' => "- يجب على الفرق الحضور إلى أرضية الملعب قبل 15 دقيقة من موعد المباراة لضمان انطلاقها في الوقت المحدد.\n- يلتزم كل فريق بإحضار قمصان موحدة أو شارات مميزة بلون موحد لتسهيل التعرف عليهم في الملعب.\n- يتحمل الفريق المسؤولية عن السلوك الرياضي لجماهيره أو مناصريه، وأي تصرف غير لائق قد يؤدي إلى إنذار الفريق أو حتى استبعاده من البطولة.\n- يمنع نهائياً التلاعب بنتائج المباريات أو الاتفاق على التعادل المتعمد – أي مخالفة تعرض الفريقين للاستبعاد المباشر من البطولة.",
                    'en' => "- Teams must arrive at the pitch 15 minutes before kick-off to ensure matches start on schedule.\n- Each team must bring matching jerseys or distinctive bibs of a uniform colour to allow easy identification on the pitch.\n- Each team is responsible for the sporting conduct of its supporters; any inappropriate behaviour may lead to a warning or even disqualification from the tournament.\n- Match-fixing or agreeing to an intentional draw is strictly prohibited — any violation will result in the immediate disqualification of both teams from the tournament.",
                ],
            ],
        ],
        'closing' => [
            'fr' => 'Préparez-vous à la compétition, jouez avec fair-play et faites de ce tournoi un moment plein d’enthousiasme et de défi !',
            'ar' => 'استعدوا للمنافسة، العبوا بروح رياضية، واجعلوا البطولة مليئة بالحماس والتحدي!',
            'en' => 'Get ready to compete, play with true sportsmanship, and make this tournament full of excitement and challenge!',
        ],
    ];
}
