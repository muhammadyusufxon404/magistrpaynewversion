import 'dotenv/config';
process.env.NTBA_FIX_350 = '1';
import express from 'express';
import cors from 'cors';
import TelegramBot from 'node-telegram-bot-api';
import XLSX from 'xlsx';
import pg from 'pg';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const toValidPort = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= 65535 ? n : null;
};
const PORT = toValidPort(process.env.PORT) ?? toValidPort(process.env.BOT_SERVER_PORT) ?? 3000;
const SYNC_SECRET = (process.env.BOT_SYNC_SECRET || '').trim();
const SUPER_ADMIN_TELEGRAM_ID = (process.env.SUPER_ADMIN_TELEGRAM_ID || '').trim();
const ENV_FALLBACK_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const STORAGE_BACKEND_PREFERENCE = (process.env.BOT_STORAGE_BACKEND || '').trim().toLowerCase();
const DEFAULT_SQLITE_FILE =
  process.platform !== 'win32' && fs.existsSync('/data')
    ? '/data/crm.db'
    : path.join(__dirname, 'crm.db');
const SQLITE_FILE = (process.env.BOT_DB_PATH || '').trim() || DEFAULT_SQLITE_FILE;
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const INDEX_FILE = path.join(DIST_DIR, 'index.html');
const { Pool } = pg;

const defaultStorage = {
  admins: [],
  botAdmins: [],
  teachers: [],
  subjects: [],
  payments: [],
  extras: [],
  telegramToken: '',
  superAdminTelegramId: '',
  notifiedPayments: {},
};

const monthNames = [
  'Yanvar',
  'Fevral',
  'Mart',
  'Aprel',
  'May',
  'Iyun',
  'Iyul',
  'Avgust',
  'Sentyabr',
  'Oktyabr',
  'Noyabr',
  'Dekabr',
];

const monthMap = monthNames.reduce((acc, name, index) => {
  acc[name.toLowerCase()] = index + 1;
  return acc;
}, {});
[
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
].forEach((name, index) => {
  monthMap[name] = index + 1;
});

const userState = new Map();
let bot = null;
let activeToken = '';
let lastAutoDispatchKey = '';
let pollingRetryTimer = null;
const recentNotifiedPayments = new Map();
let superAdminReportTimeout = null;
const REPORT_THROTTLE_MS = 3 * 60 * 1000; // 3 minutes
let dbPool = null;
let sqliteDb = null;
let storageBackend = 'memory';
let storageReady = false;
let persistQueue = Promise.resolve();

const clone = (value) => JSON.parse(JSON.stringify(value));

const normalizeStorageData = (parsed) => ({
  admins: Array.isArray(parsed?.admins) ? parsed.admins : [],
  botAdmins: Array.isArray(parsed?.botAdmins) ? parsed.botAdmins : [],
  teachers: Array.isArray(parsed?.teachers) ? parsed.teachers : [],
  subjects: Array.isArray(parsed?.subjects) ? parsed.subjects : [],
  payments: Array.isArray(parsed?.payments) ? parsed.payments : [],
  extras: Array.isArray(parsed?.extras) ? parsed.extras : [],
  telegramToken: typeof parsed?.telegramToken === 'string' ? parsed.telegramToken : '',
  superAdminTelegramId: typeof parsed?.superAdminTelegramId === 'string' ? parsed.superAdminTelegramId : '',
  notifiedPayments:
    parsed?.notifiedPayments && typeof parsed.notifiedPayments === 'object'
      ? parsed.notifiedPayments
      : {},
});

let storageCache = clone(defaultStorage);

const persistStorage = async () => {
  if (storageBackend === 'postgres' && dbPool) {
    await dbPool.query(
      `INSERT INTO bot_state (id, data, updated_at)
       VALUES (1, $1::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE
       SET data = EXCLUDED.data, updated_at = NOW()`,
      [JSON.stringify(storageCache)]
    );
    return;
  }
  if (storageBackend === 'sqlite' && sqliteDb) {
    sqliteDb
      .prepare(
        `INSERT INTO bot_state (id, data, updated_at)
         VALUES (1, ?, datetime('now'))
         ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = datetime('now')`
      )
      .run(JSON.stringify(storageCache));
    return;
  }
};

const queuePersist = () => {
  persistQueue = persistQueue
    .then(() => persistStorage())
    .catch((error) => console.error('Storage persist error:', error));
};

const logPaymentToFile = (payment) => {
  try {
    const logDir = path.join(__dirname, '..', 'logs');
    if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
    
    const logFile = path.join(logDir, 'payments.log');
    const uzNow = getUzDateParts(new Date());
    const line = `[${uzNow.dayKey} ${String(uzNow.hour).padStart(2, '0')}:${String(uzNow.minute).padStart(2, '0')}] ` + 
                 `ADM: ${payment.adminName} | STU: ${payment.studentName} | AMT: ${payment.amount} | CRS: ${payment.courseName} | TYP: ${payment.paymentType}\n`;
    
    fs.appendFileSync(logFile, line);
  } catch (error) {
    console.error('Payment logging error:', error);
  }
};

const initPostgresBackend = async () => {
  if (!DATABASE_URL) return false;
  try {
    dbPool = new Pool({
      connectionString: DATABASE_URL,
      connectionTimeoutMillis: 3000,
      ssl: DATABASE_URL.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
    });

    await dbPool.query(
      `CREATE TABLE IF NOT EXISTS bot_state (
         id INTEGER PRIMARY KEY,
         data JSONB NOT NULL,
         updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`
    );

    const { rows } = await dbPool.query('SELECT data FROM bot_state WHERE id = 1');
    if (rows.length > 0 && rows[0].data) {
      storageCache = normalizeStorageData(rows[0].data);
    } else {
      await dbPool.query(
        `INSERT INTO bot_state (id, data, updated_at)
         VALUES (1, $1::jsonb, NOW())
         ON CONFLICT (id) DO NOTHING`,
        [JSON.stringify(storageCache)]
      );
    }

    storageBackend = 'postgres';
    console.log('Storage backend: postgres');
    return true;
  } catch (error) {
    console.error('Postgres init error:', error);
    return false;
  }
};

const initSqliteBackend = async () => {
  try {
    const sqlite = await import('node:sqlite');
    const { DatabaseSync } = sqlite;
    const dir = path.dirname(SQLITE_FILE);
    fs.mkdirSync(dir, { recursive: true });

    sqliteDb = new DatabaseSync(SQLITE_FILE);
    sqliteDb.exec(
      `CREATE TABLE IF NOT EXISTS bot_state (
         id INTEGER PRIMARY KEY,
         data TEXT NOT NULL,
         updated_at TEXT NOT NULL DEFAULT (datetime('now'))
       )`
    );

    const row = sqliteDb.prepare('SELECT data FROM bot_state WHERE id = 1').get();
    if (row?.data) {
      try {
        storageCache = normalizeStorageData(JSON.parse(row.data));
      } catch {
        // Keep current in-memory cache if db data is malformed.
      }
    } else {
      sqliteDb
        .prepare(
          `INSERT INTO bot_state (id, data, updated_at)
           VALUES (1, ?, datetime('now'))
           ON CONFLICT(id) DO NOTHING`
        )
        .run(JSON.stringify(storageCache));
    }

    storageBackend = 'sqlite';
    console.log(`Storage backend: sqlite (${SQLITE_FILE})`);
    return true;
  } catch (error) {
    console.error('SQLite init error:', error);
    return false;
  }
};

const initStorageBackend = async () => {
  const preferSqlite = STORAGE_BACKEND_PREFERENCE !== 'postgres';
  const preferPostgres = STORAGE_BACKEND_PREFERENCE === 'postgres';

  if (preferSqlite) {
    if (await initSqliteBackend()) {
      storageReady = true;
      return;
    }
    if (await initPostgresBackend()) {
      storageReady = true;
      return;
    }
  } else if (preferPostgres) {
    if (await initPostgresBackend()) {
      storageReady = true;
      return;
    }
    if (await initSqliteBackend()) {
      storageReady = true;
      return;
    }
  } else {
    if (await initPostgresBackend()) {
      storageReady = true;
      return;
    }
    if (await initSqliteBackend()) {
      storageReady = true;
      return;
    }
  }

  storageBackend = 'memory';
  storageReady = true;
  console.warn('Storage backend: memory (sqlite/postgres ulanmagan)');
};

const resetStorage = async () => {
  storageCache = clone(defaultStorage);

  if (storageBackend === 'postgres' && dbPool) {
    await dbPool.query('DELETE FROM bot_state WHERE id = 1');
    await persistStorage();
    return;
  }

  if (storageBackend === 'sqlite' && sqliteDb) {
    sqliteDb.prepare('DELETE FROM bot_state WHERE id = 1').run();
    await persistStorage();
  }
};

const readStorage = () => {
  if (!storageReady) return clone(storageCache);
  return clone(normalizeStorageData(storageCache));
};

const writeStorage = (data) => {
  storageCache = normalizeStorageData(data);
  queuePersist();
};

const mergeBotAdminsPreserveTelegram = (oldBotAdmins, newBotAdmins) => {
  const oldById = new Map(oldBotAdmins.map((a) => [a.id, a]));
  return newBotAdmins.map((a) => {
    const existing = oldById.get(a.id);
    const incomingId = normalizeTelegramId(a.telegramId);
    const existingId = normalizeTelegramId(existing?.telegramId);
    return {
      ...a,
      telegramId: incomingId || existingId || '',
    };
  });
};

const toCurrency = (value) => `${new Intl.NumberFormat('uz-UZ').format(value)} so'm`;
const getMonthFileKey = (monthNumber) => {
  const raw = String(monthNames[(Number(monthNumber) || 1) - 1] || '').trim().toLowerCase();
  return raw
    .replace(/['`‘’ʼ]/g, '')
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '') || 'oy';
};
const getNameFileKey = (name) => {
  const raw = String(name || '').trim().toLowerCase();
  return raw
    .replace(/['`‘’ʼ]/g, '')
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '') || 'ustoz';
};
const formatSummaryCaption = (title, cash = 0, card = 0, terminal = 0, additional = 0, count = null) => {
  const safeCash = Number(cash || 0);
  const safeCard = Number(card || 0);
  const safeTerminal = Number(terminal || 0);
  const safeAdditional = Number(additional || 0);
  const total = safeCash + safeCard + safeTerminal + safeAdditional;
  const lines = [`<b>📊 ${title}</b>`];
  if (count !== null && count !== undefined) {
    lines.push(`<b>🔢 To‘lovlar soni:</b> ${count} ta`);
  }
  lines.push(
    `<b>Naqd:</b> ${toCurrency(safeCash)}`,
    `<b>Klik:</b> ${toCurrency(safeCard)}`,
    `<b>Terminal:</b> ${toCurrency(safeTerminal)}`,
    `<b>Qo'shimcha:</b> ${toCurrency(safeAdditional)}`,
    `<b>Jami:</b> ${toCurrency(total)}`
  );
  return lines.join('\n');
};

const parseDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d;
};

const isSameLocalDay = (date, now) =>
  date.getFullYear() === now.getFullYear() &&
  date.getMonth() === now.getMonth() &&
  date.getDate() === now.getDate();

const paymentMonthNumber = (payment) => {
  const key = String(payment.month || '').trim().toLowerCase();
  const byMonthField = monthMap[key] || null;
  if (byMonthField) return byMonthField;
  const byDate = parseDate(payment.date);
  if (byDate) return byDate.getMonth() + 1;
  return null;
};

const createWorkbook = (sheets) => {
  const borderStyle = {
    top: { style: 'thin', color: { rgb: '000000' } },
    bottom: { style: 'thin', color: { rgb: '000000' } },
    left: { style: 'thin', color: { rgb: '000000' } },
    right: { style: 'thin', color: { rgb: '000000' } },
  };
  const applyAllBorders = (ws) => {
    const ref = ws?.['!ref'];
    if (!ref) return;
    const range = XLSX.utils.decode_range(ref);
    for (let row = range.s.r; row <= range.e.r; row += 1) {
      for (let col = range.s.c; col <= range.e.c; col += 1) {
        const cellAddress = XLSX.utils.encode_cell({ r: row, c: col });
        const cell = ws[cellAddress];
        if (!cell || cell.v === undefined || cell.v === null || cell.v === '') continue;
        cell.s = {
          ...(cell.s || {}),
          border: borderStyle,
        };
      }
    }
  };

  const wb = XLSX.utils.book_new();
  sheets.forEach((sheet) => {
    const ws = XLSX.utils.json_to_sheet(sheet.rows);
    applyAllBorders(ws);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  });
  return wb;
};

const writeWorkbookTemp = (workbookName, workbook) => {
  const filePath = path.join(os.tmpdir(), `${workbookName}.xlsx`);
  XLSX.writeFile(workbook, filePath, { cellStyles: true });
  return filePath;
};

const normalizeTelegramId = (value) => {
  const cleaned = String(value || '').trim().replace(/\s+/g, '');
  if (!cleaned) return '';
  return /^-?\d+$/.test(cleaned) ? cleaned : '';
};

const getBotAdminIds = (data) =>
  Array.from(
    new Set(data.botAdmins.map((a) => normalizeTelegramId(a.telegramId)).filter(Boolean))
  );

const getUzDateParts = (date = new Date()) => {
  const resolveParts = (timeZone) => {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const parts = formatter.formatToParts(date);
    const get = (type) => parts.find((p) => p.type === type)?.value || '';
    const year = Number(get('year'));
    const month = Number(get('month'));
    const day = Number(get('day'));
    const hour = Number(get('hour'));
    const minute = Number(get('minute'));

    return {
      year,
      month,
      day,
      hour,
      minute,
      dayKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  };

  try {
    return resolveParts('Asia/Tashkent');
  } catch (error) {
    console.warn('Timezone Asia/Tashkent not available, using UTC fallback.', error);
    try {
      return resolveParts('UTC');
    } catch (fallbackError) {
      console.error('UTC timezone fallback failed, using local time.', fallbackError);
      return resolveParts(undefined);
    }
  }
};

const isSameUzDay = (date, uzParts) => {
  const p = getUzDateParts(date);
  return p.year === uzParts.year && p.month === uzParts.month && p.day === uzParts.day;
};

const getPaymentYear = (payment) => {
  const d = parseDate(payment?.date);
  if (d) return getUzDateParts(d).year;
  return null;
};

const parseInputDayKey = (value) => {
  const text = String(value || '').trim();
  if (!text) return null;

  let year;
  let month;
  let day;

  const isoMatch = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else {
    const localMatch = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (!localMatch) return null;
    day = Number(localMatch[1]);
    month = Number(localMatch[2]);
    year = Number(localMatch[3]);
  }

  if (!year || !month || !day) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() + 1 !== month ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

const filterPaymentsByDayKey = (payments, targetDayKey) =>
  payments.filter((p) => {
    const d = parseDate(p.date);
    return d ? getUzDateParts(d).dayKey === targetDayKey : false;
  });

const filterPaymentsByDayRange = (payments, fromDayKey, toDayKey) =>
  payments.filter((p) => {
    const d = parseDate(p.date);
    if (!d) return false;
    const dayKey = getUzDateParts(d).dayKey;
    return dayKey >= fromDayKey && dayKey <= toDayKey;
  });

const getPaymentSummary = (payments) => {
  const cash = payments
    .filter((p) => p.paymentType === 'Naqd')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const card = payments
    .filter((p) => p.paymentType === 'Click')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const terminal = payments
    .filter((p) => p.paymentType === 'Terminal')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const total = cash + card + terminal;
  return { cash, card, terminal, total };
};

const getPaymentMonthKey = (payment) => {
  const byMonth = paymentMonthNumber(payment);
  if (byMonth) {
    const year = getPaymentYear(payment) || getUzDateParts(new Date()).year;
    return { year, month: byMonth };
  }

  const d = parseDate(payment.date);
  if (d) {
    const uz = getUzDateParts(d);
    if (uz.year && uz.month) {
      return { year: uz.year, month: uz.month };
    }
  }
  return null;
};

const groupPaymentsByMonth = (payments) => {
  const groups = new Map();
  payments.forEach((p) => {
    const key = getPaymentMonthKey(p);
    if (!key) return;
    const id = `${key.year}-${String(key.month).padStart(2, '0')}`;
    if (!groups.has(id)) {
      groups.set(id, { year: key.year, month: key.month, payments: [] });
    }
    groups.get(id).payments.push(p);
  });
  return Array.from(groups.values()).sort((a, b) =>
    a.year === b.year ? a.month - b.month : a.year - b.year
  );
};

const isSuperAdmin = (telegramId) => String(telegramId) === SUPER_ADMIN_TELEGRAM_ID;
const isAuthorized = (telegramId, data) => getBotAdminIds(data).includes(normalizeTelegramId(telegramId));
const getMainInlineKeyboard = (telegramId) => {
  const rows = [
    [{ text: "📅 Bugungi to'lovlar", callback_data: 'main_today' }],
    [{ text: "📊 Oylik to'lovlar", callback_data: 'main_monthly' }],
    [{ text: "➕ Qo'shimcha summa", callback_data: 'main_extra' }],
    [{ text: "👨‍🏫 Ustozlar bo'yicha hisobot", callback_data: 'main_teacher' }],
    [{ text: "🗓 Sana bo'yicha to'lovlar", callback_data: 'main_date_single' }],
    [{ text: "📆 Sana oralig'i hisobot", callback_data: 'main_date_range' }],
  ];
  if (isSuperAdmin(telegramId)) {
    rows.push([{ text: "👤 Adminlarni boshqarish", callback_data: 'main_admin' }]);
  }
  return { inline_keyboard: rows };
};

const showMainInlineMenu = async (botInstance, chatId, telegramId, title = "Kerakli bo'limni tanlang:") => {
  await botInstance.sendMessage(chatId, 'Inline menyu yoqildi.', {
    reply_markup: { remove_keyboard: true },
  });
  await botInstance.sendMessage(chatId, title, {
    reply_markup: getMainInlineKeyboard(telegramId),
  });
};

const sendWorkbook = async (chatId, workbook, baseName, caption) => {
  if (!bot || !chatId) return;
  const filePath = writeWorkbookTemp(baseName, workbook);
  try {
    await bot.sendDocument(chatId, filePath, { caption, parse_mode: 'HTML' });
  } catch (error) {
    console.error(`Error sending workbook to ${chatId}:`, error);
  } finally {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
};

const getMonthlyStats = (payments, extras, month, year) => {
  const getExtraMonthKey = (extra) => {
    const byFieldMonth = Number(extra?.month);
    const byFieldYear = Number(extra?.year);
    if (byFieldMonth >= 1 && byFieldMonth <= 12 && byFieldYear > 0) {
      return { year: byFieldYear, month: byFieldMonth };
    }

    const d = parseDate(extra?.date);
    if (!d) return null;
    const uz = getUzDateParts(d);
    if (!uz.year || !uz.month) return null;
    return { year: uz.year, month: uz.month };
  };

  const monthPayments = payments.filter((p) => {
    const paymentYear = getPaymentYear(p);
    if (paymentYear !== year) return false;
    return paymentMonthNumber(p) === month;
  });

  const monthExtras = extras.filter((e) => {
    const key = getExtraMonthKey(e);
    return key ? key.year === year && key.month === month : false;
  });

  const cash = monthPayments.filter((p) => p.paymentType === 'Naqd').reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const card = monthPayments.filter((p) => p.paymentType === 'Click').reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const terminal = monthPayments.filter((p) => p.paymentType === 'Terminal').reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const additional = monthExtras.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const total = cash + card + terminal + additional;
  return { monthPayments, monthExtras, cash, card, terminal, additional, total };
};

const ensureAuth = async (msg) => {
  const data = readStorage();
  const telegramId = String(msg.from?.id || '');
  if (!isAuthorized(telegramId, data)) {
    await bot?.sendMessage(
      msg.chat.id,
      "Sizga ruxsat yo'q. Telegram ID'ingiz Bot Adminlar ro'yxatida bo'lishi kerak."
    );
    return null;
  }
  return data;
};

const buildPaymentsRows = (payments, mode = 'date', options = {}) => {
  const formatReportDateTime = (value) => {
    const d = parseDate(value);
    if (!d) return value || '';
    try {
      return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Tashkent',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(d);
    } catch {
      return d.toISOString().replace('T', ' ').slice(0, 19);
    }
  };

const rows = payments.map((p, i) => ({
    '№': i + 1,
    Ismi: p.studentName || '',
    'To‘lov': Number(p.amount || 0),
    Kurs: p.courseName || '',
    Oy: p.month || monthNames[(paymentMonthNumber(p) ?? 1) - 1] || '',
    Izoh: p.note || '',
    Admin: p.adminName || '',
    "O‘qituvchi": p.teacherName || '',
    Vaqt: formatReportDateTime(p.date),
    'Tolov turi': p.paymentType || '',
  }));

  if (options.includeSummary === false || payments.length === 0) return rows;

  const clickTotal = payments
    .filter((p) => p.paymentType === 'Click')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const cashTotal = payments
    .filter((p) => p.paymentType === 'Naqd')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const terminalTotal = payments
    .filter((p) => p.paymentType === 'Terminal')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const total = clickTotal + cashTotal + terminalTotal;
  const formatExcelMoney = (value) => `${new Intl.NumberFormat('en-US').format(Number(value || 0))} so‘m`;

  return [
    ...rows,
    {},
    { Ismi: '📊 Jami', 'To‘lov': formatExcelMoney(total) },
    { Ismi: '💳 Klik', 'To‘lov': formatExcelMoney(clickTotal) },
    { Ismi: '💵 Naqd', 'To‘lov': formatExcelMoney(cashTotal) },
    { Ismi: '📠 Terminal', 'To‘lov': formatExcelMoney(terminalTotal) },
  ];
};

const buildExtrasRows = (extras, options = {}) => {
  const rows = extras.map((e, i) => {
    const monthByField = Number(e.month);
    const date = parseDate(e.date);
    const monthByDate = date ? getUzDateParts(date).month : null;
    const monthNumber = monthByField >= 1 && monthByField <= 12 ? monthByField : monthByDate;
    return {
      '№': i + 1,
      Sana: date?.toLocaleDateString('uz-UZ') || e.date || '',
      Oy: monthNumber ? monthNames[monthNumber - 1] : '',
      Summa: Number(e.amount || 0),
      Admin: e.adminName || '',
      Izoh: e.note || '',
    };
  });

  if (options.includeSummary === false || extras.length === 0) return rows;
  const total = extras.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  return [...rows, {}, { Oy: "Jami qo'shimcha:", Summa: total }];
};

const scheduleSuperAdminExcelReport = async (reason = "Yangi to'lovlar hisoboti") => {
  if (superAdminReportTimeout) return; // Allready scheduled

  superAdminReportTimeout = setTimeout(async () => {
    try {
      const data = readStorage();
      const effectiveSuperAdminId = String(data.superAdminTelegramId || SUPER_ADMIN_TELEGRAM_ID || '').trim();
      const token = String(data.telegramToken || activeToken || ENV_FALLBACK_TOKEN || '').trim();

      if (effectiveSuperAdminId && bot && token) {
        const ps = getPaymentSummary(data.payments);
        const workbook = createWorkbook([
          { name: 'Barcha tolovlar', rows: buildPaymentsRows(data.payments) },
          {
            name: 'Statistika',
            rows: [
              { Korsatkich: 'Jami tolovlar soni', Qiymat: data.payments.length },
              { Korsatkich: 'Jami Naqd', Qiymat: ps.cash },
              { Korsatkich: 'Jami Klik', Qiymat: ps.card },
              { Korsatkich: 'Jami Terminal', Qiymat: ps.terminal },
              { Korsatkich: 'Jami Summa', Qiymat: ps.total },
            ],
          },
        ]);
        const caption = [
          `<b>📊 Umumiy Xulosa Hisoboti</b>`,
          `Sabab: ${reason}`,
          `<b>🔢 Jami to‘lovlar soni:</b> ${data.payments.length} ta`,
          `Oxirgi 10 minutlik to'lovlar jamlandi.`,
        ].join('\n');

        await sendWorkbook(effectiveSuperAdminId, workbook, 'magistr_umumiy_hisobot', caption);
      }
    } catch (e) {
      console.error('Throttled report error:', e);
    } finally {
      superAdminReportTimeout = null;
    }
  }, REPORT_THROTTLE_MS);
};

const sendPaymentNotificationToBotAdmins = async (payment, targetChatIds = null) => {
  const paymentId = String(payment?.id || '');
  if (paymentId) {
    const seenAt = recentNotifiedPayments.get(paymentId);
    if (seenAt && Date.now() - seenAt < 120000) {
      return { sent: 0, failed: 0, reason: 'duplicate skipped' };
    }
  }

  // Log to file as persistent backup
  logPaymentToFile(payment);

  const data = readStorage();
  const token = String(data.telegramToken || activeToken || ENV_FALLBACK_TOKEN || '').trim();
  const effectiveSuperAdminId = String(data.superAdminTelegramId || SUPER_ADMIN_TELEGRAM_ID || '').trim();

  if (!token) {
    return { sent: 0, failed: 0, reason: 'Telegram token topilmadi' };
  }

  // 1. Schedule Excel for Super Admin if configured (Throttled)
  if (effectiveSuperAdminId) {
    scheduleSuperAdminExcelReport(`Yangi to'lov: ${payment.studentName}`);
  }

  // 2. Send regular SMS to other Bot Admins
  const recipients = Array.isArray(targetChatIds) && targetChatIds.length > 0
    ? Array.from(new Set(targetChatIds.map((id) => normalizeTelegramId(id)).filter(Boolean)))
    : getBotAdminIds(data);

  // Filter out super admin from SMS list to avoid double notification if they prefer Excel
  const smsRecipients = recipients.filter(id => id !== effectiveSuperAdminId);

  if (smsRecipients.length === 0) {
    return { sent: 0, failed: 0, reason: "Xabar yuborish uchun adminlar topilmadi (Super admin Excel oldi)" };
  }

  const escapeHtml = (value) =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const formatNotificationDateTime = (value) => {
    const d = parseDate(value);
    if (!d) return String(value || '');
    try {
      return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Tashkent',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(d);
    } catch {
      return d.toISOString().replace('T', ' ').slice(0, 19);
    }
  };

  const uzNow = getUzDateParts(new Date());
  const todayPayments = filterPaymentsByDayKey(data.payments, uzNow.dayKey);
  const todayCount = todayPayments.length;
  const totalCount = data.payments.length;

  const text = [
    `<b>💳 Yangi to‘lov kiritildi!</b>`,
    `🔢 <b>To‘lov soni:</b> Bugun ${todayCount}-to‘lov (Jami: ${totalCount} ta)`,
    '',
    `👤 <b>Ismi:</b> ${escapeHtml(payment.studentName)}`,
    `💰 <b>To‘lov:</b> ${escapeHtml(toCurrency(Number(payment.amount || 0)).replace("so'm", "so‘m"))}`,
    `📚 <b>Kurs:</b> ${escapeHtml(payment.courseName)} (${escapeHtml(payment.month)} oyi)`,
    `💳 <b>To‘lov turi:</b> ${escapeHtml(payment.paymentType)}`,
    `👨‍🏫 <b>O‘qituvchi:</b> ${escapeHtml(payment.teacherName)}`,
    `🛠 <b>Admin:</b> ${escapeHtml(payment.adminName)}`,
    `💬 <b>Izoh:</b> ${escapeHtml(payment.note || '-')}`,
    `🕒 <b>Sana:</b> ${escapeHtml(formatNotificationDateTime(payment.date))}`,
  ].join('\n');

  const results = await Promise.allSettled(
    smsRecipients.map(async (chatId) => {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body?.ok === false) {
        const description = String(body?.description || `Telegram API ${res.status}`);
        throw new Error(`${chatId}: ${description}`);
      }
      return { chatId };
    })
  );

  const sent = results.filter((r) => r.status === 'fulfilled').length;
  const failed = results.length - sent;
  const errorReasons = results
    .filter((r) => r.status === 'rejected')
    .map((r) => String(r.reason?.message || r.reason || 'xato'));
  
  if (paymentId) recentNotifiedPayments.set(paymentId, Date.now());
  
  return { sent, failed, ...(failed > 0 ? { reason: errorReasons[0] } : {}) };
};

const registerBotHandlers = (botInstance) => {
  botInstance.onText(/^\/start$/, async (msg) => {
    const data = await ensureAuth(msg);
    if (!data) return;
    const id = String(msg.from.id);
    userState.delete(id);
    await showMainInlineMenu(botInstance, msg.chat.id, id);
  });

  botInstance.onText(/^\/menu$/, async (msg) => {
    const data = await ensureAuth(msg);
    if (!data) return;
    const id = String(msg.from.id);
    userState.delete(id);
    await showMainInlineMenu(botInstance, msg.chat.id, id, 'Asosiy inline menyu:');
  });

  botInstance.on('callback_query', async (query) => {
    const chatId = query.message?.chat.id;
    const messageId = query.message?.message_id;
    const telegramId = String(query.from.id);
    const data = readStorage();
    if (!chatId) return;
    if (!isAuthorized(telegramId, data)) {
      await botInstance.answerCallbackQuery(query.id, { text: "Ruxsat yo'q" });
      return;
    }

    if (messageId) {
      try {
        await botInstance.editMessageReplyMarkup(
          { inline_keyboard: [] },
          { chat_id: chatId, message_id: messageId }
        );
      } catch (error) {
        const err = String(error?.message || '');
        const ignorable =
          err.includes('message is not modified') ||
          err.includes('message to edit not found') ||
          err.includes('there is no reply markup');
        if (!ignorable) console.error('Inline keyboard clear error:', error);
      }
    }

    const callbackData = String(query.data || '');
    if (callbackData === 'main_today') {
      const now = new Date();
      const todayPayments = data.payments.filter((p) => {
        const d = parseDate(p.date);
        return d ? isSameLocalDay(d, now) : false;
      });
      const uzParts = getUzDateParts(now);
      const grouped = groupPaymentsByMonth(todayPayments);

      await Promise.all(
        grouped.map(({ year, month, payments }) => {
          const workbook = createWorkbook([
            { name: 'Bugungi tolovlar', rows: buildPaymentsRows(payments) },
          ]);
          const monthLabel = `${monthNames[month - 1]} ${year}`;
          const paymentSummary = getPaymentSummary(payments);
          return sendWorkbook(
            chatId,
            workbook,
            `${getMonthFileKey(month)}-${uzParts.dayKey}`,
            formatSummaryCaption(`${monthLabel}`, paymentSummary.cash, paymentSummary.card, paymentSummary.terminal, 0, payments.length)
          ).catch(() => null);
        })
      );
      await botInstance.sendMessage(
        chatId,
        "✅ Bugungi hisobot sizga yuborildi. Fayllar oylar bo'yicha alohida."
      );
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    if (callbackData === 'main_monthly') {
      const year = new Date().getFullYear();
      const inlineKeyboard = monthNames.map((name, i) => [{ text: name, callback_data: `month_${year}_${i + 1}` }]);
      await botInstance.sendMessage(chatId, 'Oyni tanlang:', { reply_markup: { inline_keyboard: inlineKeyboard } });
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    if (callbackData === 'main_extra') {
      userState.set(telegramId, { type: 'extra_amount' });
      await botInstance.sendMessage(chatId, "Qo'shimcha summa miqdorini kiriting (faqat raqam):");
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    if (callbackData === 'main_date_single') {
      userState.set(telegramId, { type: 'single_day_input' });
      await botInstance.sendMessage(
        chatId,
        "Sanani kiriting (masalan: 2026-02-21 yoki 21.02.2026):"
      );
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    if (callbackData === 'main_date_range') {
      userState.set(telegramId, { type: 'range_from_input' });
      await botInstance.sendMessage(
        chatId,
        "Boshlang'ich sanani kiriting (masalan: 2026-02-01 yoki 01.02.2026):"
      );
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    if (callbackData === 'main_teacher') {
      if (!data.teachers.length) {
        await botInstance.sendMessage(chatId, "Ustozlar ro'yxati bo'sh.");
      } else {
        const inlineKeyboard = data.teachers.map((t) => [{ text: t.name, callback_data: `teacher_${t.id}` }]);
        await botInstance.sendMessage(chatId, 'Ustozni tanlang:', { reply_markup: { inline_keyboard: inlineKeyboard } });
      }
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    if (callbackData === 'main_admin') {
      if (!isSuperAdmin(telegramId)) {
        await botInstance.sendMessage(chatId, "Bu bo'lim faqat super admin uchun.");
      } else {
        const lines = data.botAdmins.map((a) => `- ${a.name} => ${a.telegramId || 'biriktirilmagan'}`);
        await botInstance.sendMessage(
          chatId,
          `Bot adminlar:\n${lines.join('\n') || '(bo`sh)'}\n\nTahrirlash sayt orqali: Boshqaruv -> Bot Adminlari.`
        );
      }
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    if (callbackData.startsWith('month_')) {
      const [, yearStr, monthStr] = callbackData.split('_');
      const year = Number(yearStr);
      const month = Number(monthStr);
      const stats = getMonthlyStats(data.payments, data.extras, month, year);
      const title = `${monthNames[month - 1]} ${year}`;

      const workbook = createWorkbook([
        { name: 'Tolovlar', rows: buildPaymentsRows(stats.monthPayments, 'month') },
        { name: 'Qoshimcha', rows: buildExtrasRows(stats.monthExtras) },
        {
          name: 'Statistika',
          rows: [
            { Korsatkich: 'Naqd', Summa: stats.cash },
            { Korsatkich: 'Klik', Summa: stats.card },
            { Korsatkich: 'Terminal', Summa: stats.terminal },
            { Korsatkich: "Qoshimcha", Summa: stats.additional },
            { Korsatkich: 'Jami', Summa: stats.total },
          ],
        },
      ]);

      await botInstance.sendMessage(
        chatId,
        `📊 ${title}\nNaqd: ${toCurrency(stats.cash)}\nKarta: ${toCurrency(stats.card)}\nTerminal: ${toCurrency(stats.terminal)}\nQo'shimcha: ${toCurrency(stats.additional)}\nJami: ${toCurrency(stats.total)}`
      );
      await sendWorkbook(
        chatId,
        workbook,
        `${getMonthFileKey(month)}_tolovlar`,
        formatSummaryCaption(title, stats.cash, stats.card, stats.terminal, stats.additional, stats.monthPayments.length)
      );
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    if (callbackData.startsWith('teacher_today_')) {
      const teacherId = callbackData.replace('teacher_today_', '');
      const teacher = data.teachers.find((t) => String(t.id) === teacherId);
      const teacherKey = getNameFileKey(teacher?.name || '');
      const uzNow = getUzDateParts(new Date());
      const teacherPayments = data.payments
        .filter((p) => String(p.teacherId) === teacherId)
        .filter((p) => {
          const d = parseDate(p.date);
          return d ? isSameUzDay(d, uzNow) : false;
        });

      if (teacherPayments.length === 0) {
        await botInstance.sendMessage(
          chatId,
          `📭 ${teacher?.name || 'Ustoz'} bo'yicha ${uzNow.dayKey} sanada to'lov topilmadi.`
        );
        await botInstance.answerCallbackQuery(query.id);
        return;
      }

      const grouped = groupPaymentsByMonth(teacherPayments);
      await Promise.all(
        grouped.map(async ({ year, month, payments }) => {
          const workbook = createWorkbook([
            { name: 'Bugungi tolovlar', rows: buildPaymentsRows(payments) },
            {
              name: 'Statistika',
              rows: [
                { Korsatkich: 'Tolovlar soni', Qiymat: payments.length },
                { Korsatkich: 'Jami summa', Qiymat: payments.reduce((s, p) => s + Number(p.amount || 0), 0) },
              ],
            },
          ]);
          const monthLabel = `${monthNames[month - 1]} ${year}`;
          const paymentSummary = getPaymentSummary(payments);
          await sendWorkbook(
            chatId,
            workbook,
            `${teacherKey}-${uzNow.dayKey}`,
            formatSummaryCaption(monthLabel, paymentSummary.cash, paymentSummary.card, paymentSummary.terminal, 0, payments.length)
          );
        })
      );
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    if (callbackData.startsWith('extra_month_')) {
      const match = callbackData.match(/^extra_month_(\d{4})_(\d{1,2})$/);
      if (!match) {
        await botInstance.answerCallbackQuery(query.id, { text: "Noto'g'ri format" });
        return;
      }
      const currentState = userState.get(telegramId);
      if (!currentState || currentState.type !== 'extra_month') {
        await botInstance.answerCallbackQuery(query.id, { text: "Avval qo'shimcha summa kiriting" });
        return;
      }

      const year = Number(match[1]);
      const month = Number(match[2]);
      userState.set(telegramId, { type: 'extra_note', amount: currentState.amount, year, month });
      await botInstance.sendMessage(
        chatId,
        `Tanlangan oy: ${monthNames[month - 1]} ${year}\nEndi izoh yuboring:`
      );
      await botInstance.answerCallbackQuery(query.id, { text: 'Oy tanlandi' });
      return;
    }

    if (callbackData.startsWith('teacher_month_menu_')) {
      const teacherId = callbackData.replace('teacher_month_menu_', '');
      const year = getUzDateParts(new Date()).year;
      const inlineKeyboard = monthNames.map((name, i) => [
        { text: name, callback_data: `teacher_month_${teacherId}_${year}_${i + 1}` },
      ]);
      await botInstance.sendMessage(chatId, "Oyni tanlang:", { reply_markup: { inline_keyboard: inlineKeyboard } });
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    if (callbackData.startsWith('teacher_month_')) {
      const match = callbackData.match(/^teacher_month_(.+)_(\d{4})_(\d{1,2})$/);
      if (!match) {
        await botInstance.answerCallbackQuery(query.id, { text: "Noto'g'ri format" });
        return;
      }

      const [, teacherId, yearStr, monthStr] = match;
      const year = Number(yearStr);
      const month = Number(monthStr);
      const teacher = data.teachers.find((t) => String(t.id) === teacherId);
      const teacherKey = getNameFileKey(teacher?.name || '');
      const teacherPayments = data.payments
        .filter((p) => String(p.teacherId) === teacherId)
        .filter((p) => {
          const paymentYear = getPaymentYear(p);
          if (paymentYear !== year) return false;
          return paymentMonthNumber(p) === month;
        });

      const cash = teacherPayments
        .filter((p) => p.paymentType === 'Naqd')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const card = teacherPayments
        .filter((p) => p.paymentType === 'Click')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const terminal = teacherPayments
        .filter((p) => p.paymentType === 'Terminal')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const total = cash + card + terminal;

      const workbook = createWorkbook([
        { name: 'Ustoz oylik', rows: buildPaymentsRows(teacherPayments, 'month') },
        {
          name: 'Statistika',
          rows: [
            { Korsatkich: 'Naqd', Summa: cash },
            { Korsatkich: 'Klik', Summa: card },
            { Korsatkich: 'Terminal', Summa: terminal },
            { Korsatkich: 'Jami', Summa: total },
            { Korsatkich: 'Tolovlar soni', Summa: teacherPayments.length },
          ],
        },
      ]);

      await sendWorkbook(
        chatId,
        workbook,
        `${teacherKey}-${getMonthFileKey(month)}`,
        formatSummaryCaption(`${monthNames[month - 1]} ${year}`, cash, card, terminal, 0, teacherPayments.length)
      );
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    if (callbackData.startsWith('teacher_')) {
      const teacherId = callbackData.replace('teacher_', '');
      const teacher = data.teachers.find((t) => String(t.id) === teacherId);
      await botInstance.sendMessage(
        chatId,
        `👨‍🏫 ${teacher?.name || 'Ustoz'} uchun hisobot turini tanlang:`,
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: "📅 Bugungi to'lovlar", callback_data: `teacher_today_${teacherId}` }],
              [{ text: "📊 Oylik to'lovlar", callback_data: `teacher_month_menu_${teacherId}` }],
            ],
          },
        }
      );
      await botInstance.answerCallbackQuery(query.id);
      return;
    }

    await botInstance.answerCallbackQuery(query.id);
  });

  botInstance.on('message', async (msg) => {
    if (!msg.text || msg.text.startsWith('/start')) return;
    const data = await ensureAuth(msg);
    if (!data) return;

    const telegramId = String(msg.from.id);
    const chatId = msg.chat.id;
    const state = userState.get(telegramId);
    const text = msg.text.trim();

    if (state?.type === 'single_day_input') {
      const dayKey = parseInputDayKey(text);
      if (!dayKey) {
        await botInstance.sendMessage(chatId, "Sana noto'g'ri. Format: YYYY-MM-DD yoki DD.MM.YYYY");
        return;
      }

      const filtered = filterPaymentsByDayKey(data.payments, dayKey);
      if (filtered.length === 0) {
        userState.delete(telegramId);
        await botInstance.sendMessage(chatId, `📭 ${dayKey} sanasida to'lov topilmadi.`);
        return;
      }

      const grouped = groupPaymentsByMonth(filtered);
      const overallSummary = getPaymentSummary(filtered);

      await Promise.all(
        grouped.map(async ({ year, month, payments: monthPayments }) => {
          const monthLabel = `${monthNames[month - 1]} ${year}`;
          const monthSummary = getPaymentSummary(monthPayments);
          const workbook = createWorkbook([
            { name: `${monthNames[month - 1]} tolovlar`, rows: buildPaymentsRows(monthPayments) },
            {
              name: 'Statistika',
              rows: [
                { Korsatkich: 'Sana', Qiymat: dayKey },
                { Korsatkich: 'Oy', Qiymat: monthLabel },
                { Korsatkich: 'Tolovlar soni', Qiymat: monthPayments.length },
                { Korsatkich: 'Naqd', Qiymat: monthSummary.cash },
                { Korsatkich: 'Karta', Qiymat: monthSummary.card },
                { Korsatkich: 'Terminal', Qiymat: monthSummary.terminal },
                { Korsatkich: 'Jami', Qiymat: monthSummary.total },
              ],
            },
          ]);

          return sendWorkbook(
            chatId,
            workbook,
            `${getMonthFileKey(month)}-${dayKey}`,
            formatSummaryCaption(`${dayKey} (${monthLabel})`, monthSummary.cash, monthSummary.card, monthSummary.terminal, 0, monthPayments.length)
          ).catch((e) => console.error('Error sending single day month file:', e));
        })
      );

      await botInstance.sendMessage(
        chatId,
        `✅ ${dayKey} sanasidagi to'lovlar oylar bo'yicha alohida fayllarda yuborildi!\n\n📊 <b>Umumiy jamlama:</b>\n🔢 To'lovlar soni: ${filtered.length} ta\n💵 Naqd: ${toCurrency(overallSummary.cash)}\n💳 Klik: ${toCurrency(overallSummary.card)}\n📠 Terminal: ${toCurrency(overallSummary.terminal)}\n💰 Jami: ${toCurrency(overallSummary.total)}`,
        { parse_mode: 'HTML' }
      );
      userState.delete(telegramId);
      return;
    }

    if (state?.type === 'range_from_input') {
      const fromDayKey = parseInputDayKey(text);
      if (!fromDayKey) {
        await botInstance.sendMessage(chatId, "Sana noto'g'ri. Format: YYYY-MM-DD yoki DD.MM.YYYY");
        return;
      }
      userState.set(telegramId, { type: 'range_to_input', fromDayKey });
      await botInstance.sendMessage(
        chatId,
        `Boshlanish sanasi: ${fromDayKey}\nEndi tugash sanasini kiriting (YYYY-MM-DD yoki DD.MM.YYYY):`
      );
      return;
    }

    if (state?.type === 'range_to_input') {
      const toDayKey = parseInputDayKey(text);
      if (!toDayKey) {
        await botInstance.sendMessage(chatId, "Sana noto'g'ri. Format: YYYY-MM-DD yoki DD.MM.YYYY");
        return;
      }

      const fromDayKey = String(state.fromDayKey || '');
      if (!fromDayKey) {
        userState.delete(telegramId);
        await botInstance.sendMessage(chatId, "Xatolik yuz berdi. Qaytadan menyudan kiriting.");
        return;
      }
      if (fromDayKey > toDayKey) {
        await botInstance.sendMessage(chatId, "Tugash sanasi boshlanish sanasidan kichik bo'lmasligi kerak.");
        return;
      }

      const filtered = filterPaymentsByDayRange(data.payments, fromDayKey, toDayKey);
      if (filtered.length === 0) {
        userState.delete(telegramId);
        await botInstance.sendMessage(chatId, `📭 ${fromDayKey} - ${toDayKey} oralig'ida to'lov topilmadi.`);
        return;
      }

      const grouped = groupPaymentsByMonth(filtered);
      const overallSummary = getPaymentSummary(filtered);

      await Promise.all(
        grouped.map(async ({ year, month, payments: monthPayments }) => {
          const monthLabel = `${monthNames[month - 1]} ${year}`;
          const monthSummary = getPaymentSummary(monthPayments);
          const workbook = createWorkbook([
            { name: `${monthNames[month - 1]} tolovlar`, rows: buildPaymentsRows(monthPayments) },
            {
              name: 'Statistika',
              rows: [
                { Korsatkich: 'Oraliq', Qiymat: `${fromDayKey} - ${toDayKey}` },
                { Korsatkich: 'Oy', Qiymat: monthLabel },
                { Korsatkich: 'Tolovlar soni', Qiymat: monthPayments.length },
                { Korsatkich: 'Naqd', Qiymat: monthSummary.cash },
                { Korsatkich: 'Karta', Qiymat: monthSummary.card },
                { Korsatkich: 'Terminal', Qiymat: monthSummary.terminal },
                { Korsatkich: 'Jami', Qiymat: monthSummary.total },
              ],
            },
          ]);

          return sendWorkbook(
            chatId,
            workbook,
            `${getMonthFileKey(month)}-${fromDayKey}-${toDayKey}`,
            formatSummaryCaption(`${fromDayKey} - ${toDayKey} (${monthLabel})`, monthSummary.cash, monthSummary.card, monthSummary.terminal, 0, monthPayments.length)
          ).catch((e) => console.error('Error sending range month file:', e));
        })
      );

      await botInstance.sendMessage(
        chatId,
        `✅ ${fromDayKey} - ${toDayKey} oralig'idagi to'lovlar oylar bo'yicha alohida fayllarda yuborildi!\n\n📊 <b>Umumiy jamlama:</b>\n🔢 To'lovlar soni: ${filtered.length} ta\n💵 Naqd: ${toCurrency(overallSummary.cash)}\n💳 Klik: ${toCurrency(overallSummary.card)}\n📠 Terminal: ${toCurrency(overallSummary.terminal)}\n💰 Jami: ${toCurrency(overallSummary.total)}`,
        { parse_mode: 'HTML' }
      );
      userState.delete(telegramId);
      return;
    }

    if (state?.type === 'extra_amount') {
      const amount = Number(text.replace(/[^\d]/g, ''));
      if (!amount || amount <= 0) {
        await botInstance.sendMessage(chatId, "Summa noto'g'ri. Iltimos, faqat raqam kiriting.");
        return;
      }
      const year = getUzDateParts(new Date()).year;
      const inlineKeyboard = monthNames.map((name, i) => [
        { text: name, callback_data: `extra_month_${year}_${i + 1}` },
      ]);
      userState.set(telegramId, { type: 'extra_month', amount });
      await botInstance.sendMessage(chatId, "Qaysi oyga yozilsin? Oyni tanlang:", {
        reply_markup: { inline_keyboard: inlineKeyboard },
      });
      return;
    }

    if (state?.type === 'extra_month') {
      await botInstance.sendMessage(chatId, "Iltimos, oy nomini pastdagi inline tugmalar orqali tanlang.");
      return;
    }

    if (state?.type === 'extra_note') {
      const next = readStorage();
      const admin = next.botAdmins.find((a) => String(a.telegramId || '') === telegramId);
      const extraYear = Number(state.year || getUzDateParts(new Date()).year);
      const extraMonth = Number(state.month || getUzDateParts(new Date()).month);
      next.extras.push({
        id: String(Date.now()),
        amount: state.amount,
        note: text,
        date: new Date(Date.UTC(extraYear, extraMonth - 1, 1, 12, 0, 0)).toISOString(),
        year: extraYear,
        month: extraMonth,
        createdAt: new Date().toISOString(),
        adminTelegramId: telegramId,
        adminName: admin?.name || msg.from.first_name || '',
      });
      writeStorage(next);
      userState.delete(telegramId);
      await botInstance.sendMessage(
        chatId,
        `✅ Qo'shimcha summa saqlandi: ${toCurrency(state.amount)}\nOy: ${monthNames[extraMonth - 1]} ${extraYear}`
      );
      return;
    }
    await showMainInlineMenu(botInstance, chatId, telegramId, "Faqat inline menyudan foydalaning:");
  });
};

const restartBotIfNeeded = async (token) => {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return;
  if (cleanToken === activeToken && bot) return;

  if (bot) {
    try {
      await bot.stopPolling();
    } catch {}
    bot.removeAllListeners();
  }

  bot = new TelegramBot(cleanToken, { polling: false });
  registerBotHandlers(bot);
  bot.on('polling_error', async (error) => {
    const message = String(error?.message || '');
    const code = String(error?.code || '');

    if (message.includes('409 Conflict')) {
      console.warn('Polling 409: boshqa instance ishlayapti. 20s dan keyin qayta uriniladi.');
      try {
        await bot?.stopPolling();
      } catch {}
      if (pollingRetryTimer) clearTimeout(pollingRetryTimer);
      pollingRetryTimer = setTimeout(async () => {
        try {
          await bot?.startPolling({ restart: false });
        } catch (e) {
          console.error('Polling restart error:', e);
        }
      }, 20000);
      return;
    }

    if (code === 'EFATAL' || message.includes('ECONNRESET') || message.includes('ETIMEDOUT') || message.includes('AggregateError')) {
      console.warn(`Tarmoq xatoligi (${code || 'NETWORK'}): Telegramga ulanib bo'lmadi. Avtomatik qayta ulanadi...`);
      return; // node-telegram-bot-api handles retries for these automatically
    }

    console.error('Polling error:', error);
  });
  try {
    await bot.startPolling({ restart: false });
  } catch (e) {
    console.error('Initial polling start error:', e);
  }
  activeToken = cleanToken;
  console.log('Telegram bot ishga tushdi/yangilandi');
};

const runScheduledDailyReports = async () => {
  if (!bot) return;

  const data = readStorage();
  const recipients = getBotAdminIds(data);
  if (recipients.length === 0) return;

  const uzNow = getUzDateParts(new Date());
  const todayPayments = data.payments.filter((p) => {
    const d = parseDate(p.date);
    return d ? isSameUzDay(d, uzNow) : false;
  });
  const grouped = groupPaymentsByMonth(todayPayments);
  await Promise.all(
    recipients.map(async (id) => {
      await Promise.all(
        grouped.map(async ({ year, month, payments }) => {
          const ps = getPaymentSummary(payments);
          const dailyWorkbook = createWorkbook([
            { name: 'Bugungi tolovlar', rows: buildPaymentsRows(payments) },
            {
              name: 'Statistika',
              rows: [
                { Korsatkich: 'Tolovlar soni', Qiymat: payments.length },
                { Korsatkich: 'Naqd', Qiymat: ps.cash },
                { Korsatkich: 'Klik', Qiymat: ps.card },
                { Korsatkich: 'Terminal', Qiymat: ps.terminal },
                { Korsatkich: 'Jami summa', Qiymat: ps.total },
              ],
            },
          ]);
          const monthLabel = `${monthNames[month - 1]} ${year}`;
          return sendWorkbook(
            id,
            dailyWorkbook,
            `${getMonthFileKey(month)}-${uzNow.dayKey}`,
            formatSummaryCaption(`${uzNow.dayKey} hisoboti`, ps.cash, ps.card, ps.terminal, 0, payments.length)
          ).catch(() => null);
        })
      );
    })
  );
};

const startAutoScheduler = () => {
  setInterval(() => {
    try {
      if (!bot) return;
      const uzNow = getUzDateParts(new Date());
      if (uzNow.hour === 23 && uzNow.minute === 59 && lastAutoDispatchKey !== uzNow.dayKey) {
        lastAutoDispatchKey = uzNow.dayKey;
        runScheduledDailyReports().catch((error) => {
          console.error('Auto report error:', error);
        });
      }
    } catch (error) {
      console.error('Auto scheduler error:', error);
    }
  }, 15000);
};

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.get('/health', (_, res) => {
  const s = readStorage();
  const effectiveToken = String(s.telegramToken || activeToken || ENV_FALLBACK_TOKEN || '').trim();
  res.json({
    ok: true,
    storageBackend,
    storageReady,
    botReady: Boolean(bot),
    tokenSource: activeToken ? 'site_or_env' : 'none',
    tokenPresent: Boolean(effectiveToken),
    botAdminCount: getBotAdminIds(s).length,
    paymentsCount: Array.isArray(s.payments) ? s.payments.length : 0,
    sqlitePath: SQLITE_FILE,
  });
});

app.get('/server-time', (_, res) => {
  const now = new Date();
  res.json({
    ok: true,
    iso: now.toISOString(),
    timezone: 'Asia/Tashkent',
    uz: getUzDateParts(now),
  });
});

app.get('/debug-storage', (_, res) => {
  const s = readStorage();
  const lastPayment = Array.isArray(s.payments) && s.payments.length > 0 ? s.payments[0] : null;
  res.json({
    ok: true,
    storageBackend,
    storageReady,
    paymentsCount: Array.isArray(s.payments) ? s.payments.length : 0,
    botAdminCount: getBotAdminIds(s).length,
    tokenPresent: Boolean(String(s.telegramToken || '').trim() || activeToken || ENV_FALLBACK_TOKEN),
    lastPayment,
    sqlitePath: SQLITE_FILE,
  });
});

app.get('/state', (req, res) => {
  if (SYNC_SECRET && req.headers['x-sync-secret'] !== SYNC_SECRET) {
    console.warn('STATE secret mismatch, request accepted in soft mode');
  }
  const s = readStorage();
  return res.json({
    admins: s.admins,
    botAdmins: s.botAdmins,
    teachers: s.teachers,
    subjects: s.subjects,
    payments: s.payments,
    telegramToken: s.telegramToken,
    superAdminTelegramId: s.superAdminTelegramId,
  });
});

app.post('/sync', async (req, res) => {
  if (SYNC_SECRET && req.headers['x-sync-secret'] !== SYNC_SECRET) {
    console.warn('SYNC secret mismatch, request accepted in soft mode');
  }

  const { admins, botAdmins, teachers, subjects, payments, telegramToken, superAdminTelegramId } = req.body || {};
  if (!Array.isArray(admins) || !Array.isArray(botAdmins) || !Array.isArray(teachers) || !Array.isArray(subjects) || !Array.isArray(payments)) {
    return res.status(400).json({ ok: false, error: 'Invalid payload' });
  }

  const current = readStorage();
  const mergedBotAdmins = mergeBotAdminsPreserveTelegram(current.botAdmins, botAdmins);
  const next = {
    ...current,
    admins,
    botAdmins: mergedBotAdmins,
    teachers,
    subjects,
    payments,
    telegramToken: String(telegramToken || '').trim() || current.telegramToken || '',
    superAdminTelegramId: String(superAdminTelegramId || '').trim() || current.superAdminTelegramId || '',
  };
  writeStorage(next);
  await restartBotIfNeeded(next.telegramToken || ENV_FALLBACK_TOKEN);
  return res.json({ ok: true });
});

app.post('/notify-payment', async (req, res) => {
  if (SYNC_SECRET && req.headers['x-sync-secret'] !== SYNC_SECRET) {
    console.warn('NOTIFY secret mismatch, request accepted in soft mode');
  }
  const payment = req.body?.payment;
  const telegramToken = String(req.body?.telegramToken || '').trim();
  const botAdminsPayload = Array.isArray(req.body?.botAdmins) ? req.body.botAdmins : null;
  const targetChatIds = Array.isArray(req.body?.targetChatIds) ? req.body.targetChatIds : null;
  if (!payment || typeof payment !== 'object') {
    return res.status(400).json({ ok: false, error: 'Invalid payment payload' });
  }
  try {
    // Keep bot storage up to date even when full /sync is unavailable.
    const current = readStorage();
    const paymentId = String(payment?.id || '');
    if (paymentId && current.notifiedPayments?.[paymentId]) {
      return res.json({ sent: 0, failed: 0, reason: 'duplicate skipped' });
    }
    if (telegramToken) {
      current.telegramToken = telegramToken;
    }
    if (botAdminsPayload && botAdminsPayload.length > 0) {
      current.botAdmins = mergeBotAdminsPreserveTelegram(current.botAdmins, botAdminsPayload);
    }
    const filtered = current.payments.filter((p) => String(p.id) !== String(payment.id));
    current.payments = [payment, ...filtered];
    if (paymentId) {
      current.notifiedPayments[paymentId] = Date.now();
    }
    writeStorage(current);

    const result = await sendPaymentNotificationToBotAdmins(payment, targetChatIds);
    return res.json(result);
  } catch (error) {
    console.error('notify-payment error:', error);
    return res.status(500).json({ sent: 0, failed: 0 });
  }
});

app.post('/notify-upload', async (req, res) => {
  if (SYNC_SECRET && req.headers['x-sync-secret'] !== SYNC_SECRET) {
    console.warn('NOTIFY secret mismatch, request accepted in soft mode');
  }
  
  const data = readStorage();
  const effectiveSuperAdminId = String(data.superAdminTelegramId || SUPER_ADMIN_TELEGRAM_ID || '').trim();

  if (!effectiveSuperAdminId) {
    return res.json({ ok: false, reason: 'Super Admin ID sozlanmagan' });
  }

  // Schedule throttled report
  scheduleSuperAdminExcelReport("Excel orqali ommaviy yuklash");

  return res.json({ ok: true, message: 'Hisobot 10 minut ichida yuboriladi' });
});


if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/sync') ||
      req.path.startsWith('/state') ||
      req.path.startsWith('/notify-payment') ||
      req.path.startsWith('/notify-upload') ||
      req.path.startsWith('/server-time') ||
      req.path.startsWith('/health') ||
      req.path.startsWith('/debug-storage')
    ) {
      return next();
    }
    return res.sendFile(INDEX_FILE);
  });
}

const boot = async () => {
  await initStorageBackend();
  const resetOnBoot = String(process.env.BOT_RESET_STORAGE || '').trim().toLowerCase() === 'true';
  if (resetOnBoot) {
    console.warn('BOT_RESET_STORAGE=true, clearing bot storage.');
    await resetStorage();
  }
  const storage = readStorage();
  await restartBotIfNeeded(storage.telegramToken || ENV_FALLBACK_TOKEN);
  if (!storage.telegramToken && !ENV_FALLBACK_TOKEN) {
    console.log("Bot token hali yo'q. Saytda Sozlamalar -> Telegram Token saqlang, bot avtomatik ishga tushadi.");
  }
};

app.listen(PORT, '0.0.0.0', async () => {
  console.log(`Bot server ishga tushdi: http://localhost:${PORT}`);
  await boot();
  startAutoScheduler();
});


