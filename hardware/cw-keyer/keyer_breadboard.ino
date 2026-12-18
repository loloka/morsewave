/*
 * =====================================================================
 *  MorseWave Pro Keyer v1.9.0 (CW / MCW PTT Sequencer)
 *  v1.9.0:
 *  - CW: KEY OUT D10 синхронно с тоном, PTT OUT D11 всегда LOW.
 *  - MCW: PTT lead 200 мс, tail 700 мс (не менее 7T), KEY OUT LOW.
 *  - Неблокирующие команды MODE / PTT / STATUS / SAVE и EEPROM-конфигурация.
 *  - Сохранены INT0/INT1, Curtis Mode B, декодер и OLED Live Tune v1.8.0.
 *  v1.8.0:
 *  - Понятная шапка OLED: 20WPM 700Hz | READY / текущий знак Морзе.
 *  - Полноэкранные SPEED / TONE overlay с крупным значением, единицами и шкалой.
 *  - Overlay обновляется инкрементально, возвращается к ридеру через 1.8 с.
 *  - Полная отрисовка и возврат выполняются только в STATE_IDLE: тайминги,
 *    звук, Curtis Mode B, INT0/INT1 и Serial-протокол не изменены.
 *  v1.7.4:
 *  - Аппаратные прерывания INT0 (D2) и INT1 (D3):
 *      * Мгновенный (~2 мкс) захват касания весла в STATE_IDLE и во время звучания тона
 *        (во время 1.0T паузы прерывания игнорируются для защиты от отскока весла).
 *      * Даже сверхкороткий клик 1 мс во время обновления OLED гарантированно не теряется.
 *  - Телеграфный ридер на OLED (2 крупные строки текста x2 + Морзе в шапке):
 *      * Строка 0 (Scale 1): WPM, тон и текущий знак Морзе (посимвольно, ~0.15 мс).
 *      * Строки 2–3 и 5–6 (Scale 2): 2 крупные строки принятого текста (2×10 = 20 символов)
 *        с посимвольным diff-обновлением и терминальным переносом строк.
 *      * "READY" выводится в шапке только после межсловной паузы 6.5T или очистки.
 *  - Очистка экрана серией из 6 и более точек подряд (......+):
 *      * Мгновенно очищает накопленную строку текста на OLED и выводит [CLR] в Serial.
 *  - Честный межбуквенный порог 2.5T (1.0T пауза элемента + 1.5T тишины):
 *      * Исключена склейка D (-..) + E (.) в B (-...) на скоростях > 20 WPM.
 *  v1.7.3: поддержка клонов LGT8F328P (ядро LGT8fx, АЦП 8 бит 0..254 / опора VCC)
 *  - Аппаратная защелка памяти (Single-Paddle Independent Latch):
 *      * Контакты весел опрашиваются непрерывно в каждом цикле loop().
 *      * Быстрое одиночное касание точки или тире (даже длительностью 15-30 мс)
 *        гарантированно защелкивается в памяти ditPending / dahPending.
 *      * Память очищается ИСКЛЮЧИТЕЛЬНО при фактическом старте звучания элемента
 *        (в startDit() / startDah()), а НЕ при переходе в IDLE.
 *      * В сложных знаках (Ц / C -.-., Ч ---., Q --.-, Y -.--, L .-..)
 *        второе тире или завершающая точка никогда не теряются на малых скоростях (10-14 WPM).
 *  - Адаптивный межзнаковый порог по стандарту ITU-R (2.5T):
 *      * На малых скоростях исключен преждевременный сброс текущей буквы при медленном переносе весла.
 *  - Честная обработка межсловных пробелов (Smart Word Spacing):
 *      * Ровно ОДИН пробел между словами при паузе > 4.5 точек.
 *  - Полная расширенная таблица Морзе (по стандарту ITU и ARRL):
 *      * Все знаки препинания: = (BT), + (AR), <SK>, <KN>, <AS>, @, -, :, ;, ', ", !, _, $, <HH>
 *      * Русские буквы Морзе (СРТ / ГОСТ): Ч (---.), Ш (----), Э (..-..), Ю (..--), Я (.-.-)
 *  - Регулировка WPM (10..60) и PITCH (400..1200 Гц) НА ЛЕТУ.
 *  - Калибровка АЦП под LGT8F328P (0..254) и ATmega328P (15..850).
 *  - Скоростной Fast I2C (400 кГц) + OLED 0.96" SSD1306.
 *  - Поддержка как однорычажного манипулятора (Single Paddle), так и двухрычажного (Iambic B).
 * =====================================================================
 */

#include <Wire.h>
#include <GyverOLED.h>
#include <EEPROM.h>

GyverOLED<SSD1306_128x64, OLED_NO_BUFFER> oled;
bool hasOled = false;

// --- ПИНЫ УСТРОЙСТВА ---
const int PIN_DIT       = 2;    // Точки (D2)
const int PIN_DAH       = 3;    // Тире (D3)
const int PIN_AUDIO     = 6;    // Динамик PWM
const int PIN_LED_KEY   = 8;    // Светодиод KEY
const int PIN_KEY_OUT   = 10;   // Оптопара U2: KEY OUT (CW)
const int PIN_PTT_OUT   = 11;   // Оптопара U3: PTT OUT (MCW)
const int PIN_POT_WPM   = A0;   // Потенциометр скорости
const int PIN_POT_PITCH = A2;   // Потенциометр тона

// --- ДИАПАЗОНЫ НАСТРОЕК ---
const int MIN_WPM   = 10;
const int MAX_WPM   = 60;
const int MIN_PITCH = 400;
const int MAX_PITCH = 1200;

// Калибровка АЦП: на LGT8F328P в этом режиме шкала 0..254, на классической ATmega328P — 15..850
#if defined(__LGT8F__)
const int ADC_MIN        = 0;
const int ADC_MAX        = 254;
const int WPM_ADC_STEP   = 4;
const int PITCH_ADC_STEP = 4;
#else
const int ADC_MIN        = 15;
const int ADC_MAX        = 850;
const int WPM_ADC_STEP   = 20;
const int PITCH_ADC_STEP = 24;
#endif

int currentWpm = 20;
int currentPitch = 700;
unsigned long ditMs = 1200 / 20;
unsigned long dahMs = ditMs * 3;

// --- ВЫХОДЫ CW / MCW, PTT-СЕКВЕНСОР И КОНФИГУРАЦИЯ ---
enum OutputMode : uint8_t {
  OUTPUT_CW,
  OUTPUT_MCW
};
OutputMode outputMode = OUTPUT_CW;
uint16_t pttLeadMs = 200;
uint16_t pttTailMs = 700;
bool pttActive = false;
bool mcwLeadIsDit = false;
unsigned long pttLastElementEnd = 0;

const uint16_t PTT_MAX_LEAD_MS = 500;
const uint16_t PTT_MAX_TAIL_MS = 2000;
const uint8_t EEPROM_MAGIC = 0x4D; // 'M'
const uint8_t EEPROM_CONFIG_VERSION = 1;
bool eepromSavePending = false;

// Команды разбираются посимвольно, без String и ожидания Serial.available().
char serialCommandBuffer[48];
uint8_t serialCommandLength = 0;
bool serialCommandOverflow = false;

// --- АВТОМАТ СОСТОЯНИЙ КЛЮЧА CURTIS 8044 ---
enum KeyerState : uint8_t {
  STATE_IDLE,
  STATE_PLAY_DIT,
  STATE_PAUSE_DIT,
  STATE_PLAY_DAH,
  STATE_PAUSE_DAH,
  STATE_MCW_LEAD
};

volatile KeyerState state = STATE_IDLE;
volatile bool isrDitLatch = false;
volatile bool isrDahLatch = false;

unsigned long stateStartTime = 0;
bool ditMemory = false;
bool dahMemory = false;
unsigned long lastSymbolEndTime = 0;
bool wordSpaceNeeded = false;

// Декодер текста Морзе и кэш быстрого обновления OLED (2 крупные строки x 10 символов)
String currentMorseChar = "";
String decodedLine = "";
String lastDisplayedText = "";
int displayedMorseLen = 0;
bool readyShown = false;
const int MORSE_X           = 80;  // Правая зона шапки: ровно 8 символов Scale 1 (80..127 px)
const int MAX_MORSE_DISPLAY = 8;   // Хватает даже для знака ошибки <HH> (8 точек)
const int TEXT_COLS         = 10;  // 10 крупных символов Scale 2 в одной строке (x=4..123 px)
const int TEXT_ROWS         = 2;   // 2 крупные строки текста (страницы y=2..3 и y=5..6)
const int TEXT_MAX_CHARS    = TEXT_COLS * TEXT_ROWS; // 20 крупных символов на экране

// Полноэкранная настройка ручками. Желаемый и фактически нарисованный режимы
// разделены: во время передачи overlay ожидает STATE_IDLE и не блокирует тон.
enum OledOverlayMode : uint8_t {
  OLED_OVERLAY_NONE,
  OLED_OVERLAY_SPEED,
  OLED_OVERLAY_TONE
};
OledOverlayMode oledOverlayMode = OLED_OVERLAY_NONE;
OledOverlayMode oledOverlayDrawn = OLED_OVERLAY_NONE;
unsigned long oledOverlayLastActivity = 0;
int oledOverlayShownValue = -1;
bool oledOverlayUpdatePending = false;
const unsigned long OLED_OVERLAY_HOLD_MS = 1800;

// --- АППАРАТНЫЕ ПРЕРЫВАНИЯ INT0 (D2) И INT1 (D3) ---
// Мгновенный (~2 мкс) захват касания в покое и во время звучания противоположного элемента.
// Во время 1.0T межэлементной паузы (STATE_PAUSE_*) прерывание игнорируется, чтобы не ловить отскок весла.
void onDitFall() {
  KeyerState s = state;
  if (s == STATE_IDLE || s == STATE_PLAY_DAH || s == STATE_MCW_LEAD) {
    isrDitLatch = true;
  }
}

void onDahFall() {
  KeyerState s = state;
  if (s == STATE_IDLE || s == STATE_PLAY_DIT || s == STATE_MCW_LEAD) {
    isrDahLatch = true;
  }
}

// --- ПОЛНАЯ ТАБЛИЦА МОРЗЕ (ITU + ARRL + СРТ ГОСТ) ---
struct MorseEntry {
  const char* code;
  const char* text;
};

const MorseEntry morseTable[] = {
  // Латинские буквы (A-Z)
  {".-", "A"}, {"-...", "B"}, {"-.-.", "C"}, {"-..", "D"}, {".", "E"},
  {"..-.", "F"}, {"--.", "G"}, {"....", "H"}, {"..", "I"}, {".---", "J"},
  {"-.-", "K"}, {".-..", "L"}, {"--", "M"}, {"-.", "N"}, {"---", "O"},
  {".--.", "P"}, {"--.-", "Q"}, {".-.", "R"}, {"...", "S"}, {"-", "T"},
  {"..-", "U"}, {"...-", "V"}, {".--", "W"}, {"-..-", "X"}, {"-.--", "Y"},
  {"--..", "Z"},

  // Цифры (0-9)
  {"-----", "0"}, {".----", "1"}, {"..---", "2"}, {"...--", "3"},
  {"....-", "4"}, {".....", "5"}, {"-....", "6"}, {"--...", "7"},
  {"---..", "8"}, {"----.", "9"},

  // Радиолюбительские знаки и знаки препинания (ITU / ARRL)
  {".-.-.-", "."},       // Точка
  {"--..--", ","},       // Запятая
  {"..--..", "?"},       // Вопросительный знак
  {"-..-.", "/"},        // Дробь (DN)
  {"-...-", "="},        // Раздел / Знак равенства (BT) - ключевой знак в эфире!
  {".-.-.", "+"},        // Конец передачи (AR)
  {"...-.-", "<SK>"},    // Конец связи (SK)
  {"-.--.", "("},        // Скобка / KN (только вызываемая станция)
  {"-.--.-", ")"},       // Закрывающая скобка
  {".-...", "<AS>"},     // Ждите (AS)
  {".--.-.", "@"},       // Собака (AC)
  {"-....-", "-"},       // Дефис / Минус (DU)
  {"---...", ":"},       // Двоеточие (OS)
  {"-.-.-.", ";"},       // Точка с запятой (KR)
  {".----.", "'"},       // Апостроф (WG)
  {".-..-.", "\""},      // Кавычки (AF)
  {"-.-.--", "!"},       // Восклицательный знак
  {"..--.-", "_"},       // Подчеркивание
  {"...-..-", "$"},      // Доллар
  {"........", "<HH>"},  // Ошибка / Исправление (8 точек)

  // Русские буквы Морзе (СРТ / ГОСТ), не совпадающие с латиницей
  {"---.", "CH"},        // Ч
  {"----", "SH"},        // Ш
  {"..-..", "E'"},       // Э
  {"..--", "YU"},        // Ю
  {".-.-", "YA"}         // Я
};
const int MORSE_TABLE_SIZE = sizeof(morseTable) / sizeof(MorseEntry);

String decodeMorse(const String& code) {
  // 1. Прямой поиск точного совпадения в таблице
  for (int i = 0; i < MORSE_TABLE_SIZE; i++) {
    if (code == morseTable[i].code) {
      return String(morseTable[i].text);
    }
  }

  // 2. Если знак слитный (оператор передал буквы слитно, например R9 или CQ):
  // Приоритетный парсер: сначала ищем совпадения среди латинских букв (A-Z) и цифр (0-9)
  // чтобы позывные вроде R9 (.-.----.) не превращались ошибочно в YACH (.-.- ---.)
  String result = "";
  String remaining = code;

  while (remaining.length() > 0) {
    bool matched = false;
    int maxLen = min((int)remaining.length(), 5);

    // Сначала пробуем сопоставить со стандартными латинскими буквами и цифрами (индексы 0..35)
    for (int len = maxLen; len >= 1; len--) {
      String prefix = remaining.substring(0, len);
      for (int i = 0; i <= 35; i++) { // 0..25: A-Z, 26..35: 0-9
        if (prefix == morseTable[i].code) {
          result += morseTable[i].text;
          remaining = remaining.substring(len);
          matched = true;
          break;
        }
      }
      if (matched) break;
    }

    // Если стандартная латиница/цифра не подошла — ищем по всей расширенной таблице (знаки, спецсимволы)
    if (!matched) {
      for (int len = maxLen; len >= 1; len--) {
        String prefix = remaining.substring(0, len);
        for (int i = 36; i < MORSE_TABLE_SIZE; i++) {
          if (prefix == morseTable[i].code) {
            result += morseTable[i].text;
            remaining = remaining.substring(len);
            matched = true;
            break;
          }
        }
        if (matched) break;
      }
    }

    if (!matched) {
      result += "?";
      remaining = remaining.substring(1);
    }
  }

  return (result.length() > 0) ? result : "?";
}

// Вывод визуальной шкалы прогресс-бара в Serial
void printBar(int val, int minVal, int maxVal, int width) {
  int filled = map(val, minVal, maxVal, 0, width);
  if (filled < 0) filled = 0;
  if (filled > width) filled = width;

  Serial.print(F(" ["));
  for (int i = 0; i < width; i++) {
    if (i < filled) Serial.print(F("="));
    else if (i == filled) Serial.print(F(">"));
    else Serial.print(F(" "));
  }
  Serial.print(F("]"));
}

// --- PTT, EEPROM И ВХОДЯЩИЕ SERIAL-КОМАНДЫ ---
uint8_t pttConfigChecksum(const uint8_t* data) {
  uint8_t checksum = 0;
  for (uint8_t i = 0; i < 7; i++) checksum ^= data[i];
  return checksum;
}

void savePttConfig() {
  uint8_t data[8];
  data[0] = EEPROM_MAGIC;
  data[1] = EEPROM_CONFIG_VERSION;
  data[2] = (uint8_t)outputMode;
  data[3] = lowByte(pttLeadMs);
  data[4] = highByte(pttLeadMs);
  data[5] = lowByte(pttTailMs);
  data[6] = highByte(pttTailMs);
  data[7] = pttConfigChecksum(data);
  for (uint8_t i = 0; i < 8; i++) EEPROM.update(i, data[i]);
}

void loadPttConfig() {
  uint8_t data[8];
  for (uint8_t i = 0; i < 8; i++) data[i] = EEPROM.read(i);

  uint16_t savedLead = (uint16_t)data[3] | ((uint16_t)data[4] << 8);
  uint16_t savedTail = (uint16_t)data[5] | ((uint16_t)data[6] << 8);
  bool valid = data[0] == EEPROM_MAGIC &&
               data[1] == EEPROM_CONFIG_VERSION &&
               data[2] <= (uint8_t)OUTPUT_MCW &&
               savedLead <= PTT_MAX_LEAD_MS &&
               savedTail <= PTT_MAX_TAIL_MS &&
               data[7] == pttConfigChecksum(data);

  if (valid) {
    outputMode = (OutputMode)data[2];
    pttLeadMs = savedLead;
    pttTailMs = savedTail;
  } else {
    outputMode = OUTPUT_CW;
    pttLeadMs = 200;
    pttTailMs = 700;
    savePttConfig(); // Однократная инициализация пустой/повреждённой EEPROM в setup().
  }
}

void printPttConfig() {
  Serial.print(F("[CFG] MODE="));
  Serial.print(outputMode == OUTPUT_MCW ? F("MCW") : F("CW"));
  Serial.print(F(" LEAD="));
  Serial.print(pttLeadMs);
  Serial.print(F(" TAIL="));
  Serial.println(pttTailMs);
}

void requestPttConfigSave() {
  eepromSavePending = true;
}

void servicePttConfigSave() {
  // EEPROM.update() занимает миллисекунды на байт, поэтому не выполняется в
  // тоне или в lead. После декодера защёлкнутое ISR-касание не разорвёт знак.
  if (!eepromSavePending || state != STATE_IDLE) return;
  savePttConfig();
  eepromSavePending = false;
  Serial.println(F("[CFG] SAVED=1"));
}

bool beginMcwElementIfNeeded(bool isDit) {
  if (outputMode != OUTPUT_MCW || pttActive) return false;

  pttActive = true;
  digitalWrite(PIN_KEY_OUT, LOW);
  digitalWrite(PIN_PTT_OUT, HIGH);
  if (pttLeadMs == 0) return false;

  mcwLeadIsDit = isDit;
  state = STATE_MCW_LEAD;
  stateStartTime = millis();
  noTone(PIN_AUDIO); // В lead радиостанция получает несущую без обрезанного тона.
  digitalWrite(PIN_LED_KEY, LOW);
  digitalWrite(PIN_KEY_OUT, LOW);
  return true;
}

void servicePttSequencer() {
  if (outputMode != OUTPUT_MCW || !pttActive || state != STATE_IDLE) return;

  unsigned long effectiveTail = pttTailMs;
  if (pttTailMs > 0) {
    unsigned long ituTail = ditMs * 7;
    if (effectiveTail < ituTail) effectiveTail = ituTail;
  }

  if (millis() - pttLastElementEnd >= effectiveTail) {
    // Касание на самой границе tail не должно выключать PTT перед новым элементом.
    if (isrDitLatch || isrDahLatch || digitalRead(PIN_DIT) == LOW || digitalRead(PIN_DAH) == LOW) return;
    pttActive = false;
    digitalWrite(PIN_PTT_OUT, LOW);
  }
}

void setOutputMode(OutputMode newMode) {
  if (newMode == outputMode) return;
  outputMode = newMode;

  if (outputMode == OUTPUT_CW) {
    pttActive = false;
    digitalWrite(PIN_PTT_OUT, LOW);
    if (state == STATE_MCW_LEAD) {
      // Команда MODE CW во время lead не выбрасывает уже захваченный элемент.
      if (mcwLeadIsDit) startDit();
      else startDah();
    } else {
      bool toneActive = state == STATE_PLAY_DIT || state == STATE_PLAY_DAH;
      digitalWrite(PIN_KEY_OUT, toneActive ? HIGH : LOW);
    }
  } else {
    digitalWrite(PIN_KEY_OUT, LOW);
    bool elementActive = state == STATE_PLAY_DIT || state == STATE_PLAY_DAH ||
                         state == STATE_PAUSE_DIT || state == STATE_PAUSE_DAH;
    pttActive = elementActive;
    digitalWrite(PIN_PTT_OUT, elementActive ? HIGH : LOW);
  }
}

bool parseUnsignedArg(char** cursor, uint16_t& value) {
  char* p = *cursor;
  while (*p == ' ' || *p == '\t') p++;
  if (*p < '0' || *p > '9') return false;

  unsigned long parsed = 0;
  while (*p >= '0' && *p <= '9') {
    parsed = parsed * 10 + (*p - '0');
    if (parsed > 65535UL) return false;
    p++;
  }
  value = (uint16_t)parsed;
  *cursor = p;
  return true;
}

void handleSerialCommand(char* command) {
  while (*command == ' ' || *command == '\t') command++;
  char* end = command;
  while (*end) end++;
  while (end > command && (end[-1] == ' ' || end[-1] == '\t')) end--;
  *end = '\0';
  if (*command == '\0') return;

  for (char* p = command; *p; p++) {
    if (*p >= 'a' && *p <= 'z') *p = *p - 'a' + 'A';
  }

  if (strcmp(command, "STATUS") == 0) {
    printPttConfig();
    return;
  }
  if (strcmp(command, "SAVE") == 0) {
    requestPttConfigSave();
    return;
  }
  if (strcmp(command, "MODE CW") == 0) {
    setOutputMode(OUTPUT_CW);
    requestPttConfigSave();
    printPttConfig();
    return;
  }
  if (strcmp(command, "MODE MCW") == 0) {
    setOutputMode(OUTPUT_MCW);
    requestPttConfigSave();
    printPttConfig();
    return;
  }
  if (strncmp(command, "PTT ", 4) == 0) {
    char* cursor = command + 4;
    uint16_t newLead = 0;
    uint16_t newTail = 0;
    bool valid = parseUnsignedArg(&cursor, newLead) && parseUnsignedArg(&cursor, newTail);
    while (*cursor == ' ' || *cursor == '\t') cursor++;
    if (!valid || *cursor != '\0') {
      Serial.println(F("[ERR] PTT_SYNTAX"));
      return;
    }
    if (newLead > PTT_MAX_LEAD_MS || newTail > PTT_MAX_TAIL_MS) {
      Serial.println(F("[ERR] PTT_RANGE"));
      return;
    }
    pttLeadMs = newLead;
    pttTailMs = newTail;
    requestPttConfigSave();
    printPttConfig();
    return;
  }

  Serial.println(F("[ERR] UNKNOWN_COMMAND"));
}

void readSerialCommands() {
  // Ограниченный бюджет на цикл: даже непрерывный поток команд не блокирует ключ.
  uint8_t budget = 32;
  while (Serial.available() > 0 && budget-- > 0) {
    char c = Serial.read();
    if (c == '\r' || c == '\n') {
      if (serialCommandOverflow) {
        Serial.println(F("[ERR] COMMAND_TOO_LONG"));
      } else if (serialCommandLength > 0) {
        serialCommandBuffer[serialCommandLength] = '\0';
        handleSerialCommand(serialCommandBuffer);
      }
      serialCommandLength = 0;
      serialCommandOverflow = false;
    } else if (!serialCommandOverflow) {
      if (serialCommandLength < sizeof(serialCommandBuffer) - 1) {
        serialCommandBuffer[serialCommandLength++] = c;
      } else {
        serialCommandOverflow = true;
        serialCommandLength = 0;
      }
    }
  }
}

// --- ПРИВЕТСТВИЕ ПРИ ВКЛЮЧЕНИИ: VVV = (КАК ПЕРЕД РАДИОГРАММАМИ) ---
void playIntroTone(bool isDah) {
  unsigned long duration = isDah ? dahMs : ditMs;
  tone(PIN_AUDIO, currentPitch);
  digitalWrite(PIN_LED_KEY, HIGH);
  unsigned long start = millis();
  while (millis() - start < duration) {
    // Если коснулись весла — мгновенно прерываем звук
    if (digitalRead(PIN_DIT) == LOW || digitalRead(PIN_DAH) == LOW) {
      noTone(PIN_AUDIO);
      digitalWrite(PIN_LED_KEY, LOW);
      return;
    }
  }
  noTone(PIN_AUDIO);
  digitalWrite(PIN_LED_KEY, LOW);

  start = millis();
  while (millis() - start < ditMs) {
    if (digitalRead(PIN_DIT) == LOW || digitalRead(PIN_DAH) == LOW) return;
  }
}

void playIntroChar(const char* morse) {
  for (int i = 0; morse[i] != '\0'; i++) {
    if (digitalRead(PIN_DIT) == LOW || digitalRead(PIN_DAH) == LOW) return;
    playIntroTone(morse[i] == '-');
  }
  unsigned long start = millis();
  while (millis() - start < ditMs * 2) {
    if (digitalRead(PIN_DIT) == LOW || digitalRead(PIN_DAH) == LOW) return;
  }
}

void playStartupGreeting() {
  if (hasOled) {
    oled.clear();
    oled.setScale(1);
    oled.setCursor(19, 1);
    oled.print(F("MORSEWAVE KEYER"));
    oled.setScale(2);
    oled.setCursor(34, 3);
    oled.print(F("VVV ="));
    oled.setScale(1);
    oled.setCursor(25, 6);
    oled.print(F("R9OGL EDITION"));
  }

  Serial.println(F(">> Startup Intro: VVV = (R9OGL Edition) <<"));

  // Проигрываем V V V = (три буквы V и знак раздела =)
  playIntroChar("...-");  // V
  playIntroChar("...-");  // V
  playIntroChar("...-");  // V
  playIntroChar("-...-"); // = (BT)

  delay(150);

  if (hasOled) {
    drawScreenLayout();
    updateScreenHeader();
    updateScreenText();
    showScreenReady();
  }
}

void setup() {
  Serial.begin(115200);

  pinMode(PIN_DIT, INPUT_PULLUP);
  pinMode(PIN_DAH, INPUT_PULLUP);
  pinMode(PIN_AUDIO, OUTPUT);
  pinMode(PIN_LED_KEY, OUTPUT);
  pinMode(PIN_KEY_OUT, OUTPUT);
  pinMode(PIN_PTT_OUT, OUTPUT);

  noTone(PIN_AUDIO);
  digitalWrite(PIN_LED_KEY, LOW);
  digitalWrite(PIN_KEY_OUT, LOW);
  digitalWrite(PIN_PTT_OUT, LOW);
  loadPttConfig();

#if defined(__LGT8F__)
  // Клон LGT8F328P (ядро LGT8fx): приводим АЦП к поведению ATmega328P —
  // опора = питание 5 В и шкала 0..1023, иначе ручки WPM/Tone упираются в ~23 WPM.
  analogReference(DEFAULT);
  analogReadResolution(10);
  analogRead(PIN_POT_WPM);   // холостые чтения после смены опоры
  analogRead(PIN_POT_PITCH);
#endif

  // Проверка наличия OLED-дисплея по I2C (адрес 0x3C)
  Wire.begin();
  Wire.setClock(400000); // 400 кГц Fast I2C для мгновенной отрисовки без задержек

  Wire.beginTransmission(0x3C);
  if (Wire.endTransmission() == 0) {
    hasOled = true;
    oled.init();
    oled.clear();
    drawScreenLayout();
  }

  // Первоначальное чтение крутилок
  int rawWpm = analogRead(PIN_POT_WPM);
  currentWpm = map(constrain(rawWpm, ADC_MIN, ADC_MAX), ADC_MIN, ADC_MAX, MIN_WPM, MAX_WPM);
  ditMs = 1200 / currentWpm;
  dahMs = ditMs * 3;

  int rawPitch = analogRead(PIN_POT_PITCH);
  currentPitch = map(constrain(rawPitch, ADC_MIN, ADC_MAX), ADC_MIN, ADC_MAX, MIN_PITCH, MAX_PITCH);
  currentPitch = (currentPitch / 25) * 25;

  // Воспроизводим фирменное приветствие радиограмм "VVV ="
  playStartupGreeting();

  // Подключаем аппаратные прерывания INT0 (D2) и INT1 (D3) по спаду (касание весла к GND)
#if defined(EIFR) && defined(INTF0) && defined(INTF1)
  EIFR = (1 << INTF0) | (1 << INTF1);
#endif
  attachInterrupt(digitalPinToInterrupt(PIN_DIT), onDitFall, FALLING);
  attachInterrupt(digitalPinToInterrupt(PIN_DAH), onDahFall, FALLING);
  isrDitLatch = false;
  isrDahLatch = false;

  Serial.println();
  Serial.println(F("=================================================="));
  Serial.println(F("  MorseWave Pro Keyer v1.9.0 (R9OGL Edition)      "));
  Serial.println(F("=================================================="));
  Serial.print(F("Speed : "));
  Serial.print(currentWpm);
  Serial.print(F(" WPM (dit: "));
  Serial.print(ditMs);
  Serial.print(F(" ms)"));
  printBar(currentWpm, MIN_WPM, MAX_WPM, 16);
  Serial.println();

  Serial.print(F("Tone  : "));
  Serial.print(currentPitch);
  Serial.print(F(" Hz"));
  printBar(currentPitch, MIN_PITCH, MAX_PITCH, 16);
  Serial.println();
  printPttConfig();

  Serial.print(F("OLED  : "));
  Serial.println(hasOled ? F("ONLINE (SSD1306 Fast I2C OK)") : F("OFFLINE (подключи GND, 5V, A4, A5)"));
  Serial.println(F("--------------------------------------------------"));
  Serial.println(F("Декодер: Полная таблица ITU, спецзнаки BT, AR, SK,"));
  Serial.println(F("русские буквы Ч, Ш, Э, Ю, Я и честные пробелы!"));
  Serial.println(F("=================================================="));
  Serial.println();
}

void loop() {
  handleKeyer();
  servicePttSequencer();
  readSerialCommands();
  readPots();
  handleDecodedPauses();
  servicePttConfigSave();
  // OLED и EEPROM — ПОСЛЕ декодера. Если INT0/INT1 защёлкнет касание во время
  // записи/отрисовки, следующий loop сначала добавит элемент, затем проверит паузу.
  serviceOledOverlay();
}

// --- АВТОМАТ СОСТОЯНИЙ КЛАССИЧЕСКОГО КЕЙЕРА (CURTIS 8044 / K3NG ARCHITECTURE) ---
void handleKeyer() {
  unsigned long now = millis();

  // 1. Аппаратно-программный опрос весел с надежным антидребезгом (8 мс)
  static unsigned long lastDitLowTime = 0;
  static unsigned long lastDahLowTime = 0;
  if (digitalRead(PIN_DIT) == LOW) lastDitLowTime = now;
  if (digitalRead(PIN_DAH) == LOW) lastDahLowTime = now;

  bool ditRaw = (digitalRead(PIN_DIT) == LOW);
  bool dahRaw = (digitalRead(PIN_DAH) == LOW);
  bool ditPin = ditRaw || (now - lastDitLowTime < 8);
  bool dahPin = dahRaw || (now - lastDahLowTime < 8);

  // 2. Память элементов (Канонический Curtis 8044 / K3NG + аппаратные прерывания INT0/INT1):
  // Защёлка противоположного элемента взводится ИСКЛЮЧИТЕЛЬНО во время звучания текущего тона.
  // Во время пауз память НЕ опрашивается, чтобы исключить паразитный отскок (bounce) весла об упор!
  if (state == STATE_PLAY_DIT) {
    if (dahPin || isrDahLatch) {
      dahMemory = true;
      isrDahLatch = false;
    }
  } else if (state == STATE_PLAY_DAH) {
    if (ditPin || isrDitLatch) {
      ditMemory = true;
      isrDitLatch = false;
    }
  }

  switch (state) {
    case STATE_IDLE:
      // В покое реагируем на живое касание весла ИЛИ на аппаратно защёлкнутый короткий клик (INT0/INT1)
      if (dahPin || isrDahLatch) {
        startDah();
      } else if (ditPin || isrDitLatch) {
        startDit();
      }
      break;

    case STATE_MCW_LEAD:
      if (now - stateStartTime >= pttLeadMs) {
        // PTT уже HIGH. Обычный start*() запускает элемент без нового lead.
        if (mcwLeadIsDit) startDit();
        else startDah();
      }
      break;

    case STATE_PLAY_DIT:
      if (now - stateStartTime >= ditMs) {
        stopToneOutput();
        state = STATE_PAUSE_DIT;
        stateStartTime = now;
      }
      break;

    case STATE_PAUSE_DIT:
      // Межэлементная пауза после точки равна ровно 1 ditMs
      if (now - stateStartTime >= ditMs) {
        // Приоритет противоположного элемента: если в памяти есть тире
        if (dahMemory || dahPin) {
          dahMemory = false;
          startDah();
        } else if (ditPin) {
          // Повтор точки ТОЛЬКО если весло реально зажато
          startDit();
        } else {
          ditMemory = false;
          dahMemory = false;
          isrDitLatch = false;
          isrDahLatch = false;
          lastSymbolEndTime = now;
          state = STATE_IDLE;
        }
      }
      break;

    case STATE_PLAY_DAH:
      if (now - stateStartTime >= dahMs) {
        stopToneOutput();
        state = STATE_PAUSE_DAH;
        stateStartTime = now;
      }
      break;

    case STATE_PAUSE_DAH:
      // Межэлементная пауза после тире равна ровно 1 ditMs
      if (now - stateStartTime >= ditMs) {
        // Приоритет противоположного элемента: если в памяти есть точка
        if (ditMemory || ditPin) {
          ditMemory = false;
          startDit();
        } else if (dahPin) {
          // Повтор тире ТОЛЬКО если весло реально зажато
          startDah();
        } else {
          ditMemory = false;
          dahMemory = false;
          isrDitLatch = false;
          isrDahLatch = false;
          lastSymbolEndTime = now;
          state = STATE_IDLE;
        }
      }
      break;
  }
}

void startDit() {
  if (beginMcwElementIfNeeded(true)) return;

  ditMemory = false;
  state = STATE_PLAY_DIT;
  isrDitLatch = false;
  stateStartTime = millis();

  tone(PIN_AUDIO, currentPitch);
  digitalWrite(PIN_LED_KEY, HIGH);
  digitalWrite(PIN_KEY_OUT, outputMode == OUTPUT_CW ? HIGH : LOW);

  currentMorseChar += ".";
  Serial.print(".");
  if (hasOled) appendScreenMorse('.');
}

void startDah() {
  if (beginMcwElementIfNeeded(false)) return;

  dahMemory = false;
  state = STATE_PLAY_DAH;
  isrDahLatch = false;
  stateStartTime = millis();

  tone(PIN_AUDIO, currentPitch);
  digitalWrite(PIN_LED_KEY, HIGH);
  digitalWrite(PIN_KEY_OUT, outputMode == OUTPUT_CW ? HIGH : LOW);

  currentMorseChar += "-";
  Serial.print("-");
  if (hasOled) appendScreenMorse('-');
}

void stopToneOutput() {
  noTone(PIN_AUDIO);
  digitalWrite(PIN_LED_KEY, LOW);
  digitalWrite(PIN_KEY_OUT, LOW);
  // Таймстемп нужен и при CW→MCW во время паузы: режим может смениться уже
  // после окончания тона, поэтому его нельзя привязывать к pttActive.
  pttLastElementEnd = millis();
}

// --- ЧТЕНИЕ ПОТЕНЦИОМЕТРОВ НА ЛЕТУ С ФИЛЬТРАЦИЕЙ ПОМЕХ ---
void readPots() {
  static unsigned long lastPotRead = 0;
  if (millis() - lastPotRead > 40) {
    lastPotRead = millis();

    // 1. ЧТЕНИЕ WPM НА ЛЕТУ
    static int filteredWpmAdc = -1;
    static int lastReportedWpmAdc = -1;
    int rawWpm = analogRead(PIN_POT_WPM);
    if (filteredWpmAdc == -1) {
      filteredWpmAdc = rawWpm;
      lastReportedWpmAdc = rawWpm;
    }
    filteredWpmAdc = (filteredWpmAdc * 3 + rawWpm) / 4;

    if (abs(filteredWpmAdc - lastReportedWpmAdc) > WPM_ADC_STEP) {
      lastReportedWpmAdc = filteredWpmAdc;
      int clampedAdc = constrain(filteredWpmAdc, ADC_MIN, ADC_MAX);
      int newWpm = map(clampedAdc, ADC_MIN, ADC_MAX, MIN_WPM, MAX_WPM);
      if (newWpm != currentWpm) {
        currentWpm = newWpm;
        ditMs = 1200 / currentWpm;
        dahMs = ditMs * 3;

        requestOledOverlay(OLED_OVERLAY_SPEED);

        Serial.print(F("\n[SPEED] "));
        if (currentWpm < 10) Serial.print(F(" "));
        Serial.print(currentWpm);
        Serial.print(F(" WPM (dit: "));
        if (ditMs < 100) Serial.print(F(" "));
        Serial.print(ditMs);
        Serial.print(F(" ms)"));
        printBar(currentWpm, MIN_WPM, MAX_WPM, 18);
        Serial.println();
      }
    }

    // 2. ЧТЕНИЕ PITCH НА ЛЕТУ
    static int filteredPitchAdc = -1;
    static int lastReportedPitchAdc = -1;
    int rawPitch = analogRead(PIN_POT_PITCH);
    if (filteredPitchAdc == -1) {
      filteredPitchAdc = rawPitch;
      lastReportedPitchAdc = rawPitch;
    }
    filteredPitchAdc = (filteredPitchAdc * 3 + rawPitch) / 4;

    if (abs(filteredPitchAdc - lastReportedPitchAdc) > PITCH_ADC_STEP) {
      lastReportedPitchAdc = filteredPitchAdc;
      int clampedAdc = constrain(filteredPitchAdc, ADC_MIN, ADC_MAX);
      int newPitch = map(clampedAdc, ADC_MIN, ADC_MAX, MIN_PITCH, MAX_PITCH);
      newPitch = (newPitch / 25) * 25;
      if (abs(newPitch - currentPitch) >= 25) {
        currentPitch = newPitch;

        // Если динамик звучит — мгновенно обновляем тон на лету!
        if (state == STATE_PLAY_DIT || state == STATE_PLAY_DAH) {
          tone(PIN_AUDIO, currentPitch);
        }

        requestOledOverlay(OLED_OVERLAY_TONE);

        Serial.print(F("\n[TONE]  "));
        if (currentPitch < 1000) Serial.print(F(" "));
        Serial.print(currentPitch);
        Serial.print(F(" Hz"));
        printBar(currentPitch, MIN_PITCH, MAX_PITCH, 18);
        Serial.println();
      }
    }
  }
}

// Проверка команды очистки экрана: серия из 6 и более точек подряд (......+)
bool isClearCommand(const String& code) {
  if (code.length() < 6) return false;
  for (unsigned int i = 0; i < code.length(); i++) {
    if (code[i] != '.') return false;
  }
  return true;
}

// --- УМНЫЙ ДЕКОДЕР ЗНАКОВ И МЕЖСЛОВНЫХ ПРОБЕЛОВ ---
void handleDecodedPauses() {
  if (state != STATE_IDLE) return;

  unsigned long pause = millis() - lastSymbolEndTime;

  // 1. Межзнаковая пауза: честный порог 2.5T (1.0T межэлементная + 1.5T тишины в STATE_IDLE)
  // Чётко разделяет D (-..) и E (.) при спортивной передаче, не склеивая их в B (-...).
  unsigned long charSpaceThreshold = (ditMs * 15) / 10;
  if (currentMorseChar.length() > 0 && pause >= charSpaceThreshold) {
    if (isClearCommand(currentMorseChar)) {
      // Команда очистки: 6+ точек подряд стирают текст на экране
      decodedLine = "";
      currentMorseChar = "";
      wordSpaceNeeded = false;

      Serial.println(F(" [CLR]"));

      if (hasOled) {
        updateScreenText();
        showScreenReady();
      }
    } else {
      String decoded = decodeMorse(currentMorseChar);
      decodedLine += decoded;
      // Терминальный скролл вверх на 1 строку (10 символов) при переполнении 20 символов
      while ((int)decodedLine.length() > TEXT_MAX_CHARS) {
        decodedLine = decodedLine.substring(TEXT_COLS);
      }

      Serial.print(" [");
      Serial.print(decoded);
      Serial.print("] ");

      currentMorseChar = "";
      wordSpaceNeeded = true; // Символ принят: теперь разрешен межсловный пробел

      // Не перерисовываем "READY" между буквами — обновляем только изменившиеся клетки текста
      if (hasOled) {
        updateScreenText();
      }
    }
  }

  // 2. Межсловная пауза (по стандарту ITU: 7.0T тишины между словами/позывными)
  // Порог 6.5T в STATE_IDLE: ставим пробел и возвращаем "READY" в шапку
  unsigned long wordSpaceThreshold = (ditMs * 65) / 10;
  if (wordSpaceNeeded && pause >= wordSpaceThreshold) {
    wordSpaceNeeded = false; // Однократное срабатывание: не будет спама пробелами!

    if (decodedLine.length() > 0 && !decodedLine.endsWith(" ")) {
      // Не добавляем ведущий пробел на границе строки (10 / 20 символов)
      if ((int)decodedLine.length() % TEXT_COLS != 0) {
        decodedLine += " ";
        while ((int)decodedLine.length() > TEXT_MAX_CHARS) {
          decodedLine = decodedLine.substring(TEXT_COLS);
        }
        if (hasOled) {
          updateScreenText();
        }
      }

      Serial.print(" ");
      Serial.println(); // Перевод строки в Serial для красивого чтения слов
    }

    if (hasOled) {
      showScreenReady();
    }
  }
}

// --- ОТРИСОВКА ИНТЕРФЕЙСА OLED (РИДЕР + LIVE TUNE OVERLAY) ---
bool isOledOverlayActive() {
  return oledOverlayMode != OLED_OVERLAY_NONE || oledOverlayDrawn != OLED_OVERLAY_NONE;
}

void requestOledOverlay(OledOverlayMode mode) {
  if (!hasOled) return;
  oledOverlayMode = mode;
  oledOverlayUpdatePending = true;
  oledOverlayLastActivity = millis();
  // Здесь намеренно нет обращения к I2C: функция зовётся из readPots()
  // и во время активного тона. Отрисовку выполнит serviceOledOverlay().
}

void drawScreenLayout() {
  if (!hasOled) return;

  oled.clear();
  oled.setScale(1);

  // 12 символов слева (0..71), разделитель (74), 8 символов Морзе (80..127).
  oled.setCursor(74, 0);
  oled.print(F("|"));
  oled.fastLineH(11, 0, 127);

  lastDisplayedText = "";
  displayedMorseLen = 0;
  readyShown = false;
}

void updateScreenHeader() {
  if (!hasOled || isOledOverlayActive()) return;

  // Фиксированная ширина 12: "20WPM  700Hz" / "60WPM 1200Hz".
  // WPM больше не визуально превращается в ватты, диапазон 10..60 не сдвигает Морзе.
  oled.setScale(1);
  oled.setCursor(0, 0);
  oled.print(currentWpm);
  oled.print(F("WPM "));
  if (currentPitch < 1000) oled.print(F(" "));
  oled.print(currentPitch);
  oled.print(F("Hz"));
}

void showScreenReady() {
  if (!hasOled || isOledOverlayActive() || readyShown) return;

  oled.setScale(1);
  oled.setCursor(MORSE_X, 0);
  oled.print(F("READY   ")); // 8 символов — полностью затирает прошлый знак Морзе
  readyShown = true;
  displayedMorseLen = 0;
}

void appendScreenMorse(char symbol) {
  if (!hasOled || isOledOverlayActive()) return;

  int newLen = currentMorseChar.length();
  if (newLen > MAX_MORSE_DISPLAY) return;

  oled.setScale(1);

  if (readyShown) {
    oled.setCursor(MORSE_X, 0);
    oled.print(symbol);
    oled.print(F("    "));
    readyShown = false;
    displayedMorseLen = 1;
  } else if (newLen == 1) {
    // Начало новой буквы: стираем только хвост предыдущего знака.
    oled.setCursor(MORSE_X, 0);
    oled.print(symbol);
    for (int i = 1; i < displayedMorseLen; i++) {
      oled.print(' ');
    }
    displayedMorseLen = 1;
  } else {
    // Во время тона дорисовываем ровно один символ Scale 1 (~0.15 мс).
    oled.setCursor(MORSE_X + (newLen - 1) * 6, 0);
    oled.print(symbol);
    displayedMorseLen = newLen;
  }
}

void updateScreenText() {
  if (!hasOled || isOledOverlayActive()) return;

  // Посимвольный diff: новая буква перерисовывает ровно одну клетку (~0.5 мс).
  String displayStr = decodedLine;
  if ((int)displayStr.length() > TEXT_MAX_CHARS) {
    displayStr = displayStr.substring(displayStr.length() - TEXT_MAX_CHARS);
  }

  oled.setScale(2);
  for (int i = 0; i < TEXT_MAX_CHARS; i++) {
    char newCh = (i < (int)displayStr.length()) ? displayStr[i] : ' ';
    char oldCh = (i < (int)lastDisplayedText.length()) ? lastDisplayedText[i] : ' ';
    if (newCh != oldCh) {
      int col = i % TEXT_COLS;
      int page = (i < TEXT_COLS) ? 2 : 5;
      oled.setCursor(4 + col * 12, page);
      oled.print(newCh);
    }
  }
  lastDisplayedText = displayStr;
}

void drawOverlayValue(OledOverlayMode mode) {
  int value = (mode == OLED_OVERLAY_SPEED) ? currentWpm : currentPitch;
  if (value == oledOverlayShownValue) {
    oledOverlayUpdatePending = false;
    return;
  }

  // Очищаем только старое число, не подпись и не весь дисплей — без мерцания.
  if (oledOverlayShownValue >= 0) {
    if (mode == OLED_OVERLAY_SPEED) oled.clear(24, 16, 69, 39);
    else oled.clear(8, 16, 85, 39);
  }

  oled.setScale(3);
  oled.setCursorXY(mode == OLED_OVERLAY_SPEED ? 28 : 10, 16);
  oled.print(value);

  // 16 сегментов по 6 px с шагом 8: активные рисуются после очистки полосы.
  // Без общей рамки: в OLED_NO_BUFFER линия перезаписывает всю 8px-страницу.
  int minValue = (mode == OLED_OVERLAY_SPEED) ? MIN_WPM : MIN_PITCH;
  int maxValue = (mode == OLED_OVERLAY_SPEED) ? MAX_WPM : MAX_PITCH;
  int filledSegments = map(value, minValue, maxValue, 0, 16);
  filledSegments = constrain(filledSegments, 0, 16);
  oled.clear(0, 48, 126, 51);
  for (int i = 0; i < filledSegments; i++) {
    oled.rect(i * 8, 48, i * 8 + 5, 51, OLED_FILL);
  }

  oledOverlayShownValue = value;
  oledOverlayUpdatePending = false;
}

void drawOledOverlay(OledOverlayMode mode) {
  // Вызывается ТОЛЬКО в STATE_IDLE. Полная очистка происходит один раз при
  // появлении/смене overlay; поворот ручки дальше обновляет число и шкалу.
  oled.clear();
  oled.setScale(1);
  oled.setCursorXY(mode == OLED_OVERLAY_SPEED ? 49 : 52, 0);
  oled.print(mode == OLED_OVERLAY_SPEED ? F("SPEED") : F("TONE"));

  oled.setScale(2);
  oled.setCursorXY(mode == OLED_OVERLAY_SPEED ? 76 : 94, 24);
  oled.print(mode == OLED_OVERLAY_SPEED ? F("WPM") : F("Hz"));

  oled.setScale(1);
  oled.setCursorXY(4, 56);
  oled.print(mode == OLED_OVERLAY_SPEED ? MIN_WPM : MIN_PITCH);
  oled.setCursorXY(mode == OLED_OVERLAY_SPEED ? 116 : 104, 56);
  oled.print(mode == OLED_OVERLAY_SPEED ? MAX_WPM : MAX_PITCH);

  oledOverlayShownValue = -1;
  oledOverlayDrawn = mode;
  drawOverlayValue(mode);
}

void restoreMainScreen() {
  // Восстанавливаем актуальное состояние декодера, а не снимок до overlay.
  oledOverlayDrawn = OLED_OVERLAY_NONE;
  oledOverlayShownValue = -1;
  drawScreenLayout();
  updateScreenHeader();
  updateScreenText();

  if (currentMorseChar.length() > 0) {
    oled.setScale(1);
    oled.setCursor(MORSE_X, 0);
    int len = min((int)currentMorseChar.length(), MAX_MORSE_DISPLAY);
    for (int i = 0; i < len; i++) oled.print(currentMorseChar[i]);
    displayedMorseLen = len;
    readyShown = false;
  } else if (!wordSpaceNeeded) {
    showScreenReady();
  }
}

void serviceOledOverlay() {
  if (!hasOled) return;
  unsigned long now = millis();

  // Таймаут истёк во время передачи — только отмечаем возврат. Сам возврат
  // и полная перерисовка ждут STATE_IDLE, поэтому длительность dit/dah не плывёт.
  if (oledOverlayMode != OLED_OVERLAY_NONE &&
      oledOverlayDrawn == oledOverlayMode &&
      !oledOverlayUpdatePending &&
      now - oledOverlayLastActivity >= OLED_OVERLAY_HOLD_MS) {
    oledOverlayMode = OLED_OVERLAY_NONE;
  }

  if (state != STATE_IDLE) return;

  if (oledOverlayMode != OLED_OVERLAY_NONE) {
    if (oledOverlayDrawn != oledOverlayMode) {
      drawOledOverlay(oledOverlayMode);
      // Если ручку крутили во время длинной серии, после паузы overlay всё равно
      // получит полные 1.8 с на чтение, а не исчезнет сразу из-за старого таймера.
      oledOverlayLastActivity = now;
    } else {
      bool deferredUpdate = oledOverlayUpdatePending;
      drawOverlayValue(oledOverlayMode);
      if (deferredUpdate) oledOverlayLastActivity = now;
    }
  } else if (oledOverlayDrawn != OLED_OVERLAY_NONE) {
    restoreMainScreen();
  }
}
