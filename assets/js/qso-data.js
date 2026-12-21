/**
 * QSO-тренажёр «Эфир» — справочник корреспондентов (ботов).
 *
 * Каждый оператор — синтетический позывной и набор данных для обмена.
 * Жёсткие требования к значениям (проверяются тестом и движком):
 *  - только A-Z, 0-9 — всё это есть в MORSE_CODE и реально передаётся ключом;
 *  - без дефисов и пробелов: одно поле = один токен CW;
 *  - позывные уникальны; в них нет подстрок DE/CQ/TU/SK, чтобы наивный
 *    разбор реплики по компактной записи не путал их с ключевыми словами;
 *  - freq — тон корреспондента, Гц (у каждого свой «голос» в эфире).
 *
 * Формат: [call, name, qth, rig, ant, wx, freq]
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.QSO_PERSONAS = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const ROWS = [
        ['RA3ABC', 'IVAN',  'TULA',    'IC7300', 'DIPOLE',  'SUNNY',  610],
        ['UA9XYZ', 'SERGEY','OMSK',    'FT817',  'WINDOM',  'COLD',   560],
        ['RZ6DX',  'DMITRY','ROSTOV',  'UA1FA',  'DELTA',   'WINDY',  690],
        ['RV3LM',  'OLEG',  'KAZAN',   'FT991',  'VERTICAL','CLOUDY', 640],
        ['RW4HN',  'BORIS', 'SAMARA',  'TS590',  'GP',      'RAIN',   580],
        ['RK3QW',  'PAVEL', 'TULA',    'IC705',  'INVEE',   'HOT',    720],
        ['RN6AB',  'ANDREY','KRASNODAR','FT450', 'YAGI',    'CLEAR',  600],
        ['RU9CD',  'MAXIM', 'PERM',    'QCX',    'WIRE',    'SNOW',   530],
        ['RX3EF',  'VIKTOR','VORONEZH','IC7300', 'DIPOLE',  'WARM',   660],
        ['UA4FG',  'YURI',  'SARATOV', 'TS140',  'G5RV',    'FOG',    620],
        ['UB3HI',  'NIKITA','TVER',    'FT817',  'ENDZ',    'SUNNY',  550],
        ['UI8JK',  'ARTEM', 'MURMANSK','IC705',  'VERTICAL','COLD',   590],
        ['R1AO',   'DENIS', 'PSKOV',   'FT991',  'DIPOLE',  'RAIN',   630],
        ['RA9UV',  'TIMUR', 'UFA',     'UA1FA',  'WINDOM',  'WINDY',  670],
        ['RZ4WX',  'GLEB',  'VOLGOGRAD','IC7300','GP',      'CLEAR',  600],
        ['UA0LC',  'IGOR',  'IRKUTSK', 'FT450',  'YAGI',    'SNOW',   540],
        ['DL1ABC', 'HANS',  'BERLIN',  'FT991',  'DIPOLE',  'CLOUDY', 650],
        ['G3XYZ',  'JOHN',  'LONDON',  'IC7300', 'WIRE',    'RAIN',   570],
        ['K1ABC',  'MIKE',  'BOSTON',  'TS590',  'YAGI',    'CLEAR',  700],
        ['JA1XYZ', 'KENJI', 'TOKYO',   'IC705',  'GP',      'SUNNY',  610],
        ['F5ABC',  'PIERRE','LYON',    'FT817',  'DIPOLE',  'WARM',   580],
        ['EA1XYZ', 'CARLOS','MADRID',  'IC7300', 'VERTICAL','HOT',    680],
        ['SP5ABC', 'JAN',   'WARSAW',  'FT450',  'WINDOM',  'CLOUDY', 620],
        ['OK1ABC', 'PETR',  'PRAGUE',  'TS140',  'DIPOLE',  'FOG',    560],
        ['SM0XYZ', 'ERIK',  'OSLO',    'IC705',  'GP',      'COLD',   640],
        ['VE3ABC', 'TOM',   'TORONTO', 'FT991',  'YAGI',    'SNOW',   590],
        ['VK2ABC', 'JACK',  'SYDNEY',  'IC7300', 'DIPOLE',  'SUNNY',  730],
        ['PY2ABC', 'LUIZ',  'SAOPAULO','FT817',  'WINDOM',  'HOT',    550],
        ['I2ABC',  'MARCO', 'ROME',    'TS590',  'VERTICAL','CLEAR',  660],
        ['HB9ABC', 'URS',   'ZURICH',  'FT450',  'DIPOLE',  'FOG',    600],
        ['LA5ABC', 'LARS',  'BERGEN',  'IC705',  'GP',      'RAIN',   570],
        ['PA3ABC', 'PIET',  'AMSTERDAM','IC7300','WINDOM',  'WINDY',  630],
        ['ON4ABC', 'LUC',   'GHENT',   'FT991',  'DIPOLE',  'CLOUDY', 650],
        ['LZ1ABC', 'IVO',   'SOFIA',   'TS140',  'VERTICAL','WARM',   580],
        ['YO3ABC', 'RADU',  'BUCHAREST','IC7300','GP',      'CLEAR',  610],
        ['UA3DKL', 'KIRILL','TULA',    'FT817',  'ENDZ',    'SUNNY',  540]
    ];

    const personas = ROWS.map(function (r) {
        return {
            call: r[0], name: r[1], qth: r[2],
            rig: r[3], ant: r[4], wx: r[5],
            freq: r[6]
        };
    });

    // Пул данных для позывных, подтянутых из общей базы MorseWave
    // (api/callsigns.php): позывной реальный из БД, а имя/QTH/аппарат/
    // антенна/погода детерминированно выводятся из него хешем — один и тот
    // же позывной всегда звучит одинаково. Все значения — один токен A-Z0-9.
    const meta = {
        names: [
            'IVAN', 'SERGEY', 'ALEX', 'BORIS', 'OLEG', 'PAVEL', 'NIKITA', 'ANDREY',
            'MAXIM', 'VIKTOR', 'YURI', 'ARTEM', 'DENIS', 'TIMUR', 'GLEB', 'IGOR',
            'HANS', 'JOHN', 'MIKE', 'KENJI', 'PIERRE', 'CARLOS', 'JAN', 'ERIK',
            'TOM', 'LARS', 'PIET', 'LUC', 'IVO', 'RADU', 'MARCO', 'URS'
        ],
        qthByCode: {
            RU: ['MOSCOW', 'TULA', 'OMSK', 'ROSTOV', 'KAZAN', 'SAMARA', 'PERM', 'VORONEZH', 'MURMANSK', 'PSKOV', 'UFA', 'VOLGOGRAD', 'IRKUTSK', 'TVER', 'SARATOV', 'KRASNODAR', 'SOCHI', 'TOMSK'],
            US: ['BOSTON', 'AUSTIN', 'DENVER', 'SEATTLE', 'MIAMI', 'CHICAGO', 'DALLAS', 'PORTLAND'],
            JP: ['TOKYO', 'OSAKA', 'KYOTO', 'SAPPORO', 'NAGOYA'],
            DE: ['BERLIN', 'MUNICH', 'HAMBURG', 'COLOGNE'],
            GB: ['LONDON', 'MANCHESTER', 'BRISTOL', 'LEEDS'],
            FR: ['LYON', 'PARIS', 'TOULOUSE', 'NANTES'],
            ES: ['MADRID', 'VALENCIA', 'SEVILLA'],
            PL: ['WARSAW', 'KRAKOW', 'GDANSK'],
            CZ: ['PRAGUE', 'BRNO'],
            SE: ['STOCKHOLM', 'GOTHENBURG'],
            NO: ['OSLO', 'BERGEN'],
            CA: ['TORONTO', 'VANCOUVER', 'MONTREAL'],
            AU: ['SYDNEY', 'MELBOURNE', 'PERTH'],
            BR: ['SAOPAULO', 'RIO'],
            IT: ['ROME', 'MILAN'],
            CH: ['ZURICH', 'GENEVA'],
            NL: ['AMSTERDAM', 'ROTTERDAM'],
            BE: ['GHENT', 'BRUGES'],
            BG: ['SOFIA', 'VARNA'],
            RO: ['BUCHAREST', 'CLUJ'],
            KZ: ['ALMATY', 'ASTANA']
        },
        qthByRegion: {
            russia: ['MOSCOW', 'TULA', 'OMSK', 'ROSTOV', 'KAZAN', 'SAMARA', 'PERM', 'VORONEZH', 'MURMANSK', 'PSKOV', 'UFA', 'VOLGOGRAD', 'IRKUTSK', 'TVER', 'SARATOV', 'KRASNODAR'],
            central_asia: ['ALMATY', 'ASTANA', 'TASHKENT', 'BISHKEK'],
            japan: ['TOKYO', 'OSAKA', 'KYOTO', 'SAPPORO', 'NAGOYA'],
            north_america: ['BOSTON', 'AUSTIN', 'DENVER', 'SEATTLE', 'MIAMI', 'CHICAGO', 'TORONTO', 'VANCOUVER'],
            europe: ['BERLIN', 'LONDON', 'LYON', 'MADRID', 'WARSAW', 'PRAGUE', 'OSLO', 'ROME', 'ZURICH', 'AMSTERDAM'],
            other: ['SYDNEY', 'SAOPAULO', 'TOKYO', 'BERLIN', 'LONDON', 'BOSTON']
        },
        rigs: ['IC7300', 'FT817', 'FT991', 'TS590', 'UA1FA', 'IC705', 'FT450', 'TS140', 'QCX'],
        ants: ['DIPOLE', 'WINDOM', 'VERTICAL', 'GP', 'INVEE', 'YAGI', 'WIRE', 'G5RV', 'ENDZ', 'DELTA'],
        wxs: ['SUNNY', 'CLOUDY', 'RAIN', 'COLD', 'WARM', 'WINDY', 'SNOW', 'FOG', 'HOT', 'CLEAR'],
        freqs: [520, 530, 540, 550, 560, 570, 580, 590, 600, 610, 620, 630, 640, 650, 660, 670, 680, 690, 700, 720, 730]
    };
    personas.meta = meta;
    return personas;
});
