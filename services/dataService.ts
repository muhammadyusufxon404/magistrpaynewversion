import { Payment, PaymentType, Role, Subject, Teacher, User, BotAdmin } from '../types';

const INITIAL_TEACHERS: Teacher[] = [];
const INITIAL_SUBJECTS: Subject[] = [];
const INITIAL_ADMINS: User[] = [
  { id: '1', username: 'admin1', role: Role.ADMIN, name: 'Asosiy Admin' }
];
const INITIAL_BOT_ADMINS: BotAdmin[] = [];


interface BotSnapshot {
  admins: User[];
  botAdmins: BotAdmin[];
  teachers: Teacher[];
  subjects: Subject[];
  payments: Payment[];
  telegramToken: string;
  superAdminTelegramId: string;
}

const FALLBACK_SNAPSHOT: BotSnapshot = {
  admins: INITIAL_ADMINS,
  botAdmins: INITIAL_BOT_ADMINS,
  teachers: INITIAL_TEACHERS,
  subjects: INITIAL_SUBJECTS,
  payments: [],
  telegramToken: '',
  superAdminTelegramId: '',
};

const getLocalStorageKey = () => {
  const isBrowser = typeof window !== 'undefined';
  const domain = isBrowser ? window.location.hostname : 'default';
  return `crm_bot_state_backup_${domain}`;
};

const getLocalBackup = (): BotSnapshot => {
  try {
    const raw = localStorage.getItem(getLocalStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (Array.isArray(parsed.admins) || Array.isArray(parsed.teachers))) {
        return normalizeSnapshot(parsed);
      }
    }
  } catch (error) {
    console.error('Local backup read error:', error);
  }
  return cloneSnapshot(FALLBACK_SNAPSHOT);
};

const saveLocalBackup = (snapshot: BotSnapshot) => {
  try {
    localStorage.setItem(getLocalStorageKey(), JSON.stringify(snapshot));
  } catch (error) {
    console.error('Local backup save error:', error);
  }
};

const cloneSnapshot = (snapshot: BotSnapshot): BotSnapshot => JSON.parse(JSON.stringify(snapshot));

const BOT_SYNC_URL = (import.meta.env.VITE_BOT_SYNC_URL || '').trim();
const BOT_SYNC_SECRET = (import.meta.env.VITE_BOT_SYNC_SECRET || '').trim();
const isLocalhostUrl = (url: string): boolean => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(url);
const getBotApiUrl = (path: string) => {
  const isBrowser = typeof window !== 'undefined';

  // Agar sayt brauzerda (Railwayda) ishlayotgan bo'lsa va '.env' da BOT_SYNC_URL yozilmagan bo'lsa
  // u avtomatik tarzda o'zi joylashgan orginal domendan foydalanadi.
  if (isBrowser && window.location.hostname !== 'localhost') {
    // Domen yo'q bo'lsa va bu Vercel/Netlify emas, balki bir xil serverda backend/frontend bersa:
    if (!BOT_SYNC_URL) {
      return path; // Masalan: /state 
    }
  }

  if (!BOT_SYNC_URL) return path;

  // Agar sayt netlify, vercel kabi platformada yotgan bo'lsa-yu, ammo o'ziga /state yolg'on so'rov ketishini xohlasak
  if (isBrowser && window.location.hostname !== 'localhost' && isLocalhostUrl(BOT_SYNC_URL)) {
    return path;
  }
  return `${BOT_SYNC_URL}${path}`;
};
const normalizeTelegramId = (value: string): string => {
  const cleaned = String(value || '').trim().replace(/\s+/g, '');
  if (!cleaned) return '';
  return /^-?\d+$/.test(cleaned) ? cleaned : '';
};
const normalizeTeacherSubjectIds = (value: any): string[] => {
  if (!Array.isArray(value)) return [];
  const normalized = value
    .map((id) => String(id || '').trim())
    .filter(Boolean);
  return Array.from(new Set(normalized)).slice(0, 5);
};
const normalizeTeacher = (raw: any): Teacher => ({
  id: String(raw?.id || ''),
  name: String(raw?.name || '').trim(),
  subjectIds: normalizeTeacherSubjectIds(raw?.subjectIds),
});

const normalizeSnapshot = (raw: any): BotSnapshot => ({
  admins: Array.isArray(raw?.admins) ? raw.admins : [],
  botAdmins: Array.isArray(raw?.botAdmins) ? raw.botAdmins : [],
  teachers: Array.isArray(raw?.teachers) ? raw.teachers.map(normalizeTeacher) : [],
  subjects: Array.isArray(raw?.subjects) ? raw.subjects : [],
  payments: Array.isArray(raw?.payments) ? raw.payments : [],
  telegramToken: typeof raw?.telegramToken === 'string' ? raw.telegramToken : '',
  superAdminTelegramId: typeof raw?.superAdminTelegramId === 'string' ? raw.superAdminTelegramId : '',
});

const getSyncHeaders = (): Record<string, string> => ({
  'Content-Type': 'application/json',
  ...(BOT_SYNC_SECRET ? { 'x-sync-secret': BOT_SYNC_SECRET } : {}),
});

const fetchSnapshot = async (): Promise<BotSnapshot> => {
  try {
    const response = await fetch(getBotApiUrl('/state'), {
      method: 'GET',
      headers: getSyncHeaders(),
    });

    if (!response.ok) {
      throw new Error(`/state ${response.status}`);
    }

    const data = await response.json();
    const normalized = normalizeSnapshot(data);
    saveLocalBackup(normalized);
    return normalized;
  } catch (error) {
    console.error('State fetch error, falling back to local backup:', error);
    return getLocalBackup();
  }
};

const saveSnapshot = async (snapshot: BotSnapshot): Promise<void> => {
  // Har doim keshni ham yangilaymiz ki, keyingi safar zudlik bilan chiqsin
  saveLocalBackup(snapshot);

  try {
    const response = await fetch(getBotApiUrl('/sync'), {
      method: 'POST',
      headers: getSyncHeaders(),
      body: JSON.stringify(snapshot),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Sync error: ${response.status} ${text}`);
    }
  } catch (error) {
    console.error('Failed to sync with backend, but data is saved locally:', error);
    throw error;
  }
};

const mutateSnapshot = async <T>(mutator: (snapshot: BotSnapshot) => T): Promise<T> => {
  const snapshot = await fetchSnapshot();
  const result = mutator(snapshot);
  await saveSnapshot(snapshot);
  return result;
};

const getServerNowIso = async (): Promise<string> => {
  try {
    const response = await fetch(getBotApiUrl('/server-time'), {
      method: 'GET',
      headers: getSyncHeaders(),
    });
    if (!response.ok) {
      throw new Error(`/server-time ${response.status}`);
    }
    const payload = await response.json();
    const iso = String(payload?.iso || '').trim();
    if (iso) return iso;
  } catch (error) {
    console.error('server-time fetch error:', error);
  }
  return new Date().toISOString();
};

// --- Telegram Config ---
export const notifyUpload = async (count: number): Promise<void> => {
  try {
    await fetch(getBotApiUrl('/notify-upload'), {
      method: 'POST',
      headers: getSyncHeaders(),
      body: JSON.stringify({ count }),
    });
  } catch (error) {
    console.error('Notify upload error:', error);
  }
};

export const getTelegramToken = async (): Promise<string> => {
  const state = await fetchSnapshot();
  return state.telegramToken || '';
};

export const saveTelegramToken = async (token: string): Promise<void> => {
  await mutateSnapshot((state) => {
    state.telegramToken = String(token || '').trim();
  });
};

export const getSuperAdminTelegramId = async (): Promise<string> => {
  const state = await fetchSnapshot();
  return state.superAdminTelegramId || '';
};

export const saveSuperAdminTelegramId = async (id: string): Promise<void> => {
  await mutateSnapshot((state) => {
    state.superAdminTelegramId = String(id || '').trim();
  });
};

// --- Bot Admins ---
export const getBotAdmins = async (): Promise<BotAdmin[]> => {
  const state = await fetchSnapshot();
  return state.botAdmins;
};

export const addBotAdmin = async (name: string, telegramId: string): Promise<BotAdmin> => {
  const normalizedTelegramId = normalizeTelegramId(telegramId);
  if (!normalizedTelegramId) {
    throw new Error("Telegram ID noto'g'ri. Faqat raqam kiriting (masalan: 6855997739).");
  }

  return mutateSnapshot((state) => {
    const newAdmin = { id: Date.now().toString(), name, telegramId: normalizedTelegramId };
    state.botAdmins = [...state.botAdmins, newAdmin];
    return newAdmin;
  });
};

export const deleteBotAdmin = async (id: string): Promise<void> => {
  await mutateSnapshot((state) => {
    state.botAdmins = state.botAdmins.filter((a) => a.id !== id);
  });
};

// --- Teachers ---
export const getTeachers = async (): Promise<Teacher[]> => {
  const state = await fetchSnapshot();
  return state.teachers;
};

export const addTeacher = async (name: string, subjectIds: string[] = []): Promise<Teacher> => {
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    throw new Error("Ustoz ismi bo'sh bo'lmasligi kerak.");
  }
  const cleanSubjectIds = normalizeTeacherSubjectIds(subjectIds);
  if (cleanSubjectIds.length === 0) {
    throw new Error("Ustozga kamida 1 ta fan biriktiring.");
  }

  return mutateSnapshot((state) => {
    const newTeacher: Teacher = { id: Date.now().toString(), name: cleanName, subjectIds: cleanSubjectIds };
    state.teachers = [...state.teachers, newTeacher];
    return newTeacher;
  });
};

export const updateTeacher = async (id: string, name: string, subjectIds: string[]): Promise<void> => {
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    throw new Error("Ustoz ismi bo'sh bo'lmasligi kerak.");
  }
  const cleanSubjectIds = normalizeTeacherSubjectIds(subjectIds);
  if (cleanSubjectIds.length === 0) {
    throw new Error("Ustozga kamida 1 ta fan biriktiring.");
  }

  await mutateSnapshot((state) => {
    state.teachers = state.teachers.map((t) =>
      t.id === id ? { ...t, name: cleanName, subjectIds: cleanSubjectIds } : t
    );
  });
};

export const deleteTeacher = async (id: string): Promise<void> => {
  await mutateSnapshot((state) => {
    state.teachers = state.teachers.filter((t) => t.id !== id);
  });
};

// --- Subjects ---
export const getSubjects = async (): Promise<Subject[]> => {
  const state = await fetchSnapshot();
  return state.subjects;
};

export const addSubject = async (name: string): Promise<Subject> => {
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    throw new Error("Fan nomi bo'sh bo'lmasligi kerak.");
  }
  return mutateSnapshot((state) => {
    const newSubject = { id: Date.now().toString(), name: cleanName };
    state.subjects = [...state.subjects, newSubject];
    return newSubject;
  });
};

export const updateSubject = async (id: string, name: string): Promise<void> => {
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    throw new Error("Fan nomi bo'sh bo'lmasligi kerak.");
  }
  await mutateSnapshot((state) => {
    state.subjects = state.subjects.map((s) => (s.id === id ? { ...s, name: cleanName } : s));
  });
};

export const deleteSubject = async (id: string): Promise<void> => {
  await mutateSnapshot((state) => {
    state.subjects = state.subjects.filter((s) => s.id !== id);
    state.teachers = state.teachers.map((t) => ({
      ...t,
      subjectIds: normalizeTeacherSubjectIds(t.subjectIds).filter((sid) => sid !== id),
    }));
  });
};

// --- Admins (System Users) ---
export const getAdmins = async (): Promise<User[]> => {
  const state = await fetchSnapshot();
  return state.admins;
};

export const addAdmin = async (name: string, username: string, telegramId?: string): Promise<User> => {
  const cleanName = String(name || '').trim();
  const cleanUsername = String(username || '').trim();
  if (!cleanName || !cleanUsername) {
    throw new Error("Admin ism va username bo'sh bo'lmasligi kerak.");
  }
  return mutateSnapshot((state) => {
    const newAdmin: User = {
      id: Date.now().toString(),
      username: cleanUsername,
      name: cleanName,
      role: Role.ADMIN,
      telegramId: telegramId?.trim() || undefined,
    };
    state.admins = [...state.admins, newAdmin];
    return newAdmin;
  });
};

export const deleteAdmin = async (id: string): Promise<void> => {
  await mutateSnapshot((state) => {
    state.admins = state.admins.filter((a) => a.id !== id);
  });
};

export const updateAdminTelegramId = async (id: string, telegramId: string): Promise<void> => {
  await mutateSnapshot((state) => {
    state.admins = state.admins.map((admin) =>
      admin.id === id
        ? { ...admin, telegramId: telegramId.trim() || undefined }
        : admin
    );
  });
};

export const updateAdmin = async (id: string, payload: { name: string; username: string; telegramId?: string }): Promise<void> => {
  const cleanName = String(payload.name || '').trim();
  const cleanUsername = String(payload.username || '').trim();
  if (!cleanName || !cleanUsername) {
    throw new Error("Admin ism va username bo'sh bo'lmasligi kerak.");
  }

  await mutateSnapshot((state) => {
    state.admins = state.admins.map((admin) =>
      admin.id === id
        ? {
          ...admin,
          name: cleanName,
          username: cleanUsername,
          telegramId: String(payload.telegramId || '').trim() || undefined,
        }
        : admin
    );
  });
};

export const updateBotAdmin = async (id: string, name: string, telegramId: string): Promise<void> => {
  const cleanName = String(name || '').trim();
  const normalizedTelegramId = normalizeTelegramId(telegramId);
  if (!cleanName) {
    throw new Error("Bot admin ismi bo'sh bo'lmasligi kerak.");
  }
  if (!normalizedTelegramId) {
    throw new Error("Telegram ID noto'g'ri. Faqat raqam kiriting.");
  }

  await mutateSnapshot((state) => {
    state.botAdmins = state.botAdmins.map((a) =>
      a.id === id ? { ...a, name: cleanName, telegramId: normalizedTelegramId } : a
    );
  });
};

// --- Payments ---
export const getPayments = async (): Promise<Payment[]> => {
  const state = await fetchSnapshot();
  return state.payments;
};

export const sendPaymentNotifications = async (payment: Payment): Promise<{ sent: number; failed: number; reason?: string }> => {
  const [token, botAdmins] = await Promise.all([getTelegramToken(), getBotAdmins()]);
  const escapeHtml = (value: unknown): string =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const formatNotificationDateTime = (value: string): string => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value || '');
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
      }).format(date);
    } catch {
      return date.toISOString().replace('T', ' ').slice(0, 19);
    }
  };

  const sendDirect = async (): Promise<{ sent: number; failed: number; reason?: string }> => {
    if (!token.trim() || botAdmins.length === 0) {
      return { sent: 0, failed: 0, reason: "Token yoki Bot Adminlar yo'q" };
    }

    const recipients = botAdmins
      .map((admin) => normalizeTelegramId(admin.telegramId))
      .filter(Boolean);
    if (recipients.length === 0) {
      return { sent: 0, failed: 0, reason: "Bot admin Telegram ID'lari noto'g'ri" };
    }

    const text = [
      `<b>💳 Yangi to‘lov kiritildi!</b>`,
      '',
      `👤 <b>Ismi:</b> ${escapeHtml(payment.studentName)}`,
      `💰 <b>To‘lov:</b> ${escapeHtml(`${new Intl.NumberFormat('uz-UZ').format(payment.amount)} so‘m`)}`,
      `📚 <b>Kurs:</b> ${escapeHtml(payment.courseName)} (${escapeHtml(payment.month)} oyi)`,
      `💳 <b>To‘lov turi:</b> ${escapeHtml(payment.paymentType)}`,
      `👨‍🏫 <b>O‘qituvchi:</b> ${escapeHtml(payment.teacherName)}`,
      `🛠 <b>Admin:</b> ${escapeHtml(payment.adminName)}`,
      `💬 <b>Izoh:</b> ${escapeHtml(payment.note || '-')}`,
      `🕒 <b>Sana:</b> ${escapeHtml(formatNotificationDateTime(payment.date))}`,
    ].join('\n');

    const results = await Promise.allSettled(
      recipients.map((chatId) =>
        fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: 'HTML',
          }),
        }).then((response) => {
          if (!response.ok) {
            throw new Error(`Telegram API xato: ${response.status}`);
          }
          return response;
        })
      )
    );

    const sent = results.filter((r) => r.status === 'fulfilled').length;
    const failed = results.length - sent;

    return { sent, failed };
  };

  try {
    const response = await fetch(getBotApiUrl('/notify-payment'), {
      method: 'POST',
      headers: getSyncHeaders(),
      body: JSON.stringify({ payment, telegramToken: token, botAdmins }),
    });
    if (response.ok) {
      return await response.json();
    }

    const reason = await response.text().catch(() => '');
    console.error('notify-payment non-200:', response.status, reason);
    const fallback = await sendDirect();
    return fallback.sent > 0 || fallback.failed > 0
      ? fallback
      : { ...fallback, reason: fallback.reason || `notify-payment ${response.status}` };
  } catch (error) {
    console.error('notify-payment endpoint error:', error);
    const fallback = await sendDirect();
    return fallback.sent > 0 || fallback.failed > 0
      ? fallback
      : { ...fallback, reason: fallback.reason || 'notify-payment endpoint xatosi' };
  }
};

export const addPayment = async (paymentData: Omit<Payment, 'id' | 'date'>): Promise<Payment> => {
  const serverNowIso = await getServerNowIso();
  return mutateSnapshot((state) => {
    const newPayment: Payment = {
      ...paymentData,
      id: Date.now().toString(),
      date: serverNowIso,
    };
    state.payments = [newPayment, ...state.payments];
    return newPayment;
  });
};

export const updatePayment = async (updatedPayment: Payment): Promise<void> => {
  await mutateSnapshot((state) => {
    const index = state.payments.findIndex((p) => p.id === updatedPayment.id);
    if (index !== -1) {
      state.payments[index] = updatedPayment;
    }
  });
};

export const deletePayment = async (id: string): Promise<void> => {
  await mutateSnapshot((state) => {
    state.payments = state.payments.filter((p) => p.id !== id);
  });
};

export const addPaymentsBatch = async (payments: Omit<Payment, 'id'>[]): Promise<void> => {
  await mutateSnapshot((state) => {
    const newPayments = payments.map((p) => ({
      ...p,
      id: `batch_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    }));
    state.payments = [...newPayments, ...state.payments];
  });
};
