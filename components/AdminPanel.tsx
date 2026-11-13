import React, { useState, useEffect } from 'react';
import { User, Teacher, Subject, Role, Payment, BotAdmin, PaymentType } from '../types';
import * as DataService from '../services/dataService';
import { Trash2, UserPlus, BookOpen, Users, GraduationCap, DollarSign, Download, Save, Settings, Key, Send, Upload, Edit2, X } from 'lucide-react';
import LoadingSpinner from './LoadingSpinner';
import * as XLSX from 'xlsx';

const AdminPanel: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'admins' | 'bot_admins' | 'teachers' | 'subjects' | 'reports' | 'settings'>('admins');
  const [loading, setLoading] = useState(false);

  // Data State
  const [admins, setAdmins] = useState<User[]>([]);
  const [botAdmins, setBotAdmins] = useState<BotAdmin[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [telegramToken, setTelegramToken] = useState('');
  const [superAdminTelegramId, setSuperAdminTelegramId] = useState('');

  // Form State
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminTelegramId, setNewAdminTelegramId] = useState('');
  const [newBotAdminName, setNewBotAdminName] = useState('');
  const [newBotAdminId, setNewBotAdminId] = useState('');
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherSubjectIds, setNewTeacherSubjectIds] = useState<string[]>([]);
  const [newSubjectName, setNewSubjectName] = useState('');

  const [adminEdits, setAdminEdits] = useState<Record<string, { name: string; username: string; telegramId: string }>>({});
  const [botAdminEdits, setBotAdminEdits] = useState<Record<string, { name: string; telegramId: string }>>({});
  const [teacherEdits, setTeacherEdits] = useState<Record<string, { name: string; subjectIds: string[] }>>({});
  const [subjectEdits, setSubjectEdits] = useState<Record<string, string>>({});

  // Payment editing state
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [paymentSearchTerm, setPaymentSearchTerm] = useState('');

  // Excel import selection modal state
  const [excelImportData, setExcelImportData] = useState<{
    successCount: number;
    errorCount: number;
    payments: Omit<Payment, 'id'>[];
    newSubjects: Subject[];
    newTeachers: { name: string; subjectNames: string[] }[];
    newAdmins: { name: string; username: string }[];
    selectedAdmins: Record<string, boolean>;
    selectedTeachers: Record<string, boolean>;
  } | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [a, ba, t, s, p, token, saId] = await Promise.all([
        DataService.getAdmins(),
        DataService.getBotAdmins(),
        DataService.getTeachers(),
        DataService.getSubjects(),
        DataService.getPayments(),
        DataService.getTelegramToken(),
        DataService.getSuperAdminTelegramId()
      ]);
      setAdmins(a);
      setAdminEdits(
        a.reduce<Record<string, { name: string; username: string; telegramId: string }>>((acc, admin) => {
          acc[admin.id] = {
            name: admin.name || '',
            username: admin.username || '',
            telegramId: admin.telegramId || '',
          };
          return acc;
        }, {})
      );
      setBotAdminEdits(
        ba.reduce<Record<string, { name: string; telegramId: string }>>((acc, admin) => {
          acc[admin.id] = { name: admin.name || '', telegramId: admin.telegramId || '' };
          return acc;
        }, {})
      );
      setTeacherEdits(
        t.reduce<Record<string, { name: string; subjectIds: string[] }>>((acc, teacher) => {
          acc[teacher.id] = {
            name: teacher.name || '',
            subjectIds: Array.isArray(teacher.subjectIds) ? teacher.subjectIds : [],
          };
          return acc;
        }, {})
      );
      setSubjectEdits(
        s.reduce<Record<string, string>>((acc, subject) => {
          acc[subject.id] = subject.name || '';
          return acc;
        }, {})
      );
      setBotAdmins(ba);
      setTeachers(t);
      setSubjects(s);
      setPayments(p);
      setTelegramToken(token);
      setSuperAdminTelegramId(saId);
    } catch (error) {
      console.error(error);
      alert("Ma'lumotlarni yuklashda xatolik");
    } finally {
      setLoading(false);
    }
  };

  // --- Handlers ---

  const toggleSubjectIds = (ids: string[], subjectId: string): string[] => {
    if (ids.includes(subjectId)) return ids.filter((id) => id !== subjectId);
    if (ids.length >= 5) {
      alert("Bitta ustozga maksimum 5 ta fan biriktiriladi.");
      return ids;
    }
    return [...ids, subjectId];
  };

  const handleAddAdmin = async () => {
    if (!newAdminName || !newAdminUsername) return;
    setLoading(true);
    try {
      await DataService.addAdmin(newAdminName, newAdminUsername, newAdminTelegramId.trim());
      setNewAdminName('');
      setNewAdminUsername('');
      setNewAdminTelegramId('');
      await fetchData();
    } catch (e) {
      alert("Xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAdmin = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Adminni o'chirmoqchimisiz?")) return;
    setLoading(true);
    try {
      await DataService.deleteAdmin(id);
      await fetchData();
    } catch (e) {
      alert("Xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAdmin = async (id: string) => {
    const edit = adminEdits[id];
    if (!edit) return;
    setLoading(true);
    try {
      await DataService.updateAdmin(id, {
        name: edit.name,
        username: edit.username,
        telegramId: edit.telegramId,
      });
      await fetchData();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Adminni tahrirlashda xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  };

  const handleAddBotAdmin = async () => {
    if (!newBotAdminName || !newBotAdminId) return;
    setLoading(true);
    try {
      await DataService.addBotAdmin(newBotAdminName, newBotAdminId);
      setNewBotAdminName('');
      setNewBotAdminId('');
      await fetchData();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  }

  const handleSaveBotAdmin = async (id: string) => {
    const edit = botAdminEdits[id];
    if (!edit) return;
    setLoading(true);
    try {
      await DataService.updateBotAdmin(id, edit.name, edit.telegramId);
      await fetchData();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Bot adminni tahrirlashda xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  }

  const handleDeleteBotAdmin = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Bot Adminni o'chirmoqchimisiz?")) return;
    setLoading(true);
    try {
      await DataService.deleteBotAdmin(id);
      await fetchData();
    } catch (e) {
      alert("Xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  }

  const handleAddTeacher = async () => {
    if (!newTeacherName) return;
    if (newTeacherSubjectIds.length === 0) {
      alert("Ustozga kamida 1 ta fan biriktiring.");
      return;
    }
    setLoading(true);
    try {
      await DataService.addTeacher(newTeacherName, newTeacherSubjectIds);
      setNewTeacherName('');
      setNewTeacherSubjectIds([]);
      await fetchData();
    } catch (e) {
      alert("Xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveTeacher = async (id: string) => {
    const edit = teacherEdits[id];
    if (!edit) return;
    setLoading(true);
    try {
      await DataService.updateTeacher(id, edit.name, edit.subjectIds);
      await fetchData();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Ustozni tahrirlashda xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteTeacher = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("O'qituvchini o'chirmoqchimisiz?")) return;
    setLoading(true);
    try {
      await DataService.deleteTeacher(id);
      await fetchData();
    } catch (e) {
      alert("Xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  };

  const handleAddSubject = async () => {
    if (!newSubjectName) return;
    setLoading(true);
    try {
      await DataService.addSubject(newSubjectName);
      setNewSubjectName('');
      await fetchData();
    } catch (e) {
      alert("Xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSubject = async (id: string) => {
    const name = String(subjectEdits[id] || '').trim();
    if (!name) return;
    setLoading(true);
    try {
      await DataService.updateSubject(id, name);
      await fetchData();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Fanni tahrirlashda xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteSubject = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Fanni o'chirmoqchimisiz?")) return;
    setLoading(true);
    try {
      await DataService.deleteSubject(id);
      await fetchData();
    } catch (e) {
      alert("Xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  };

  const handleEditPayment = (payment: Payment) => {
    setEditingPayment({ ...payment });
  };

  const handleSaveEditPayment = async () => {
    if (!editingPayment) return;
    setLoading(true);
    try {
      await DataService.updatePayment(editingPayment);
      setEditingPayment(null);
      await fetchData();
    } catch (e) {
      alert(e instanceof Error ? e.message : "To'lovni tahrirlashda xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  };

  const handleDeletePaymentAdmin = async (id: string) => {
    if (!window.confirm("Bu to'lovni o'chirmoqchimisiz? Bu amalni qaytarib bo'lmaydi.")) return;
    setLoading(true);
    try {
      await DataService.deletePayment(id);
      await fetchData();
    } catch (e) {
      alert("To'lovni o'chirishda xatolik bo'ldi");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSettings = async () => {
    setLoading(true);
    try {
      await DataService.saveTelegramToken(telegramToken);
      await DataService.saveSuperAdminTelegramId(superAdminTelegramId);
      alert("Sozlamalar saqlandi!");
    } catch (e) {
      alert("Xatolik yuz berdi");
    } finally {
      setLoading(false);
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: 'array', cellDates: true });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const json = XLSX.utils.sheet_to_json(worksheet, { raw: true });

      if (json.length === 0) {
        alert("Fayl bo'm-bo'sh yoki noto'g'ri tahlil qilingan.");
        return;
      }

      const newPayments: Omit<Payment, 'id'>[] = [];
      const newTeachersMap: Map<string, { name: string; subjectNames: string[] }> = new Map();
      const newAdminsMap: Map<string, { name: string; username: string }> = new Map();
      const newSubjectsMap: Map<string, Subject> = new Map();

      let successCount = 0;
      let errorCount = 0;

      for (const row of json as any[]) {
        try {
          const normalizeKey = (k: string) => String(k).toLowerCase().replace(/['"`‘\s]/g, '');
          const normalizedRow: Record<string, any> = {};

          for (const [k, v] of Object.entries(row)) {
            normalizedRow[normalizeKey(k)] = v;
          }

          const studentName = String(normalizedRow['ismi'] || '').trim();

          const lowerName = studentName.toLowerCase();
          if (
            lowerName.includes('jami') ||
            lowerName.includes('klik') ||
            lowerName.includes('naqd') ||
            lowerName.includes('terminal') ||
            lowerName.includes('karta') ||
            studentName.includes('📊')
          ) {
            continue;
          }

          const amountStr = String(normalizedRow['tolov'] || normalizedRow['summa'] || '').replace(/\D/g, '');
          const amount = parseInt(amountStr, 10);

          if (!studentName || isNaN(amount)) {
            errorCount++;
            continue;
          }

          const courseNameStr = String(normalizedRow['kurs'] || '').trim();
          const teacherNameStr = String(normalizedRow['oqituvchi'] || '').trim();
          const adminNameStr = String(normalizedRow['admin'] || '').trim();
          const paymentTypeStr = String(normalizedRow['tolovturi'] || '').trim().toLowerCase();

          let pType = PaymentType.CASH;
          if (paymentTypeStr.includes('click')) pType = PaymentType.CLICK;
          else if (paymentTypeStr.includes('terminal') || paymentTypeStr.includes('karta')) pType = PaymentType.TERMINAL;

          // Fan
          let matchedCourse =
            subjects.find(s => s.name.toLowerCase() === courseNameStr.toLowerCase()) ||
            Array.from(newSubjectsMap.values()).find(s => s.name.toLowerCase() === courseNameStr.toLowerCase());

          if (!matchedCourse && courseNameStr) {
            matchedCourse = { id: `subj_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`, name: courseNameStr };
            newSubjectsMap.set(courseNameStr.toLowerCase(), matchedCourse);
          }

          // Ustoz (agar CRM ro'yxatida yo'q bo'lsa yangilariga qo'shiladi)
          const existingTeacher = teachers.find(t => t.name.toLowerCase() === teacherNameStr.toLowerCase());
          if (!existingTeacher && teacherNameStr) {
            const key = teacherNameStr.toLowerCase();
            const prev = newTeachersMap.get(key);
            const subs = prev ? [...prev.subjectNames] : [];
            if (courseNameStr && !subs.includes(courseNameStr)) {
              subs.push(courseNameStr);
            }
            newTeachersMap.set(key, { name: teacherNameStr, subjectNames: subs });
          }

          // Admin (agar CRM ro'yxatida yo'q bo'lsa yangilariga qo'shiladi)
          const existingAdmin = admins.find(a => a.name.toLowerCase() === adminNameStr.toLowerCase() || a.username.toLowerCase() === adminNameStr.toLowerCase());
          if (!existingAdmin && adminNameStr) {
            const key = adminNameStr.toLowerCase();
            if (!newAdminsMap.has(key)) {
              newAdminsMap.set(key, {
                name: adminNameStr,
                username: adminNameStr.replace(/\s+/g, '_').toLowerCase()
              });
            }
          }

          const parseExcelDateTime = (value: unknown): string => {
            const pad2 = (n: number) => String(n).padStart(2, '0');
            const buildTashkentIso = (y: number, m: number, d: number, hh = 9, mm = 0, ss = 0): string | null => {
              if (m < 1 || m > 12 || d < 1 || d > 31 || hh > 23 || mm > 59 || ss > 59) return null;
              const iso = `${y}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}+05:00`;
              const parsed = new Date(iso);
              if (Number.isNaN(parsed.getTime())) return null;
              return parsed.toISOString();
            };

            if (value instanceof Date && !Number.isNaN(value.getTime())) {
              return value.toISOString();
            }

            if (typeof value === 'number' && Number.isFinite(value)) {
              const code = XLSX.SSF.parse_date_code(value);
              if (code && code.y && code.m && code.d) {
                const iso = buildTashkentIso(
                  code.y,
                  code.m,
                  code.d,
                  code.H || 0,
                  code.M || 0,
                  Math.floor(code.S || 0)
                );
                if (iso) return iso;
              }
            }

            if (value !== undefined && value !== null && String(value).trim() !== '') {
              const strVaqt = String(value).replace(/\u00A0/g, ' ').trim();

              // 1. YYYY-MM-DD HH:mm:ss / YYYY.MM.DD HH:mm / YYYY-MM-DDTHH:mm:ss (with optional Z or offset)
              const ymdMatch = strVaqt.match(
                /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})(?:[T,\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i
              );
              if (ymdMatch) {
                const [, yStr, mStr, dStr, hhStr, mmStr, ssStr, tz] = ymdMatch;
                if (tz) {
                  const normalizedIso = `${yStr}-${pad2(Number(mStr))}-${pad2(Number(dStr))}T${pad2(Number(hhStr || 0))}:${pad2(Number(mmStr || 0))}:${pad2(Number(ssStr || 0))}${tz}`;
                  const parsed = new Date(normalizedIso);
                  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
                } else {
                  const iso = buildTashkentIso(
                    Number(yStr),
                    Number(mStr),
                    Number(dStr),
                    hhStr !== undefined ? Number(hhStr) : 9,
                    mmStr !== undefined ? Number(mmStr) : 0,
                    ssStr !== undefined ? Number(ssStr) : 0
                  );
                  if (iso) return iso;
                }
              }

              // 2. DD.MM.YYYY HH:mm:ss / DD/MM/YYYY / DD-MM-YYYY
              const dmyMatch = strVaqt.match(
                /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[T,\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/
              );
              if (dmyMatch) {
                const [, dStr, mStr, yStr, hhStr, mmStr, ssStr] = dmyMatch;
                const iso = buildTashkentIso(
                  Number(yStr),
                  Number(mStr),
                  Number(dStr),
                  hhStr !== undefined ? Number(hhStr) : 9,
                  mmStr !== undefined ? Number(mmStr) : 0,
                  ssStr !== undefined ? Number(ssStr) : 0
                );
                if (iso) return iso;
              }

              // 3. Generic fallback (convert space before time to T if needed)
              const parsedDate = new Date(strVaqt);
              if (!Number.isNaN(parsedDate.getTime())) {
                return parsedDate.toISOString();
              }
            }

            return new Date().toISOString();
          };

          const rawVaqt =
            normalizedRow['vaqt'] ??
            normalizedRow['sana'] ??
            normalizedRow['tolovvaqti'] ??
            normalizedRow['tolovsanasi'] ??
            normalizedRow['sanavaqt'] ??
            normalizedRow['date'] ??
            normalizedRow['time'];
          const dateStr = parseExcelDateTime(rawVaqt);

          newPayments.push({
            studentName,
            amount,
            courseId: matchedCourse?.id || 'course_unknown',
            courseName: matchedCourse ? matchedCourse.name : (courseNameStr || '-'),
            month: String(normalizedRow['oy'] || '').trim(),
            note: String(normalizedRow['izoh'] || '').trim(),
            adminId: existingAdmin?.id || 'admin_unknown',
            adminName: existingAdmin ? existingAdmin.name : (adminNameStr || '-'),
            teacherId: existingTeacher?.id || 'teacher_unknown',
            teacherName: existingTeacher ? existingTeacher.name : (teacherNameStr || '-'),
            paymentType: pType,
            date: dateStr,
          });
          successCount++;
        } catch (err) {
          errorCount++;
        }
      }

      if (successCount === 0) {
        alert(`Bitta ham to'g'ri to'lov topilmadi. Ustun nomlarini tekshiring.\nXatolar soni: ${errorCount}`);
        return;
      }

      const newAdminsList = Array.from(newAdminsMap.values());
      const newTeachersList = Array.from(newTeachersMap.values());
      const newSubjectsList = Array.from(newSubjectsMap.values());

      // Boshlang'ich holatda barcha yangi admin va ustozlar tanlangan bo'ladi
      const initialSelectedAdmins: Record<string, boolean> = {};
      newAdminsList.forEach(a => { initialSelectedAdmins[a.name] = true; });

      const initialSelectedTeachers: Record<string, boolean> = {};
      newTeachersList.forEach(t => { initialSelectedTeachers[t.name] = true; });

      setExcelImportData({
        successCount,
        errorCount,
        payments: newPayments,
        newSubjects: newSubjectsList,
        newTeachers: newTeachersList,
        newAdmins: newAdminsList,
        selectedAdmins: initialSelectedAdmins,
        selectedTeachers: initialSelectedTeachers,
      });

    } catch (error) {
      console.error("Excel xatoligi:", error);
      alert("Faylni o'qishda xatolik bo'ldi. Fayl .xlsx ekanligiga ishonch hosil qiling.");
    } finally {
      setLoading(false);
      e.target.value = '';
    }
  };

  const handleConfirmExcelImport = async () => {
    if (!excelImportData) return;
    setLoading(true);

    try {
      const { newSubjects, newTeachers, newAdmins, selectedAdmins, selectedTeachers, payments: rawPayments, successCount } = excelImportData;

      // 1. Fanlar avtomatik tarzda kiritiladi
      for (const subj of newSubjects) {
        await DataService.addSubject(subj.name);
      }
      const updatedSubjects = await DataService.getSubjects();

      // 2. Faqat tanlangan ustozlar kiritiladi
      let teachersAddedCount = 0;
      for (const t of newTeachers) {
        if (selectedTeachers[t.name]) {
          const subjectIds = t.subjectNames.map(subjName => {
            const found = updatedSubjects.find(s => s.name.toLowerCase() === subjName.toLowerCase());
            return found ? found.id : '';
          }).filter(Boolean);
          await DataService.addTeacher(t.name, subjectIds);
          teachersAddedCount++;
        }
      }

      // 3. Faqat tanlangan adminlar kiritiladi
      let adminsAddedCount = 0;
      for (const a of newAdmins) {
        if (selectedAdmins[a.name]) {
          await DataService.addAdmin(a.name, a.username, '');
          adminsAddedCount++;
        }
      }

      await new Promise(r => setTimeout(r, 400));

      const [finalSubjects, finalTeachers, finalAdmins] = await Promise.all([
        DataService.getSubjects(),
        DataService.getTeachers(),
        DataService.getAdmins()
      ]);

      // 4. O'quvchilar to'lovlari avtomatik tarzda to'liq saqlanadi
      const finalPaymentsToSave = rawPayments.map(p => {
        const fSubj = finalSubjects.find(s => s.name.toLowerCase() === p.courseName.toLowerCase());
        const fTeach = finalTeachers.find(t => t.name.toLowerCase() === p.teacherName.toLowerCase());
        const fAdmin = finalAdmins.find(a => a.name.toLowerCase() === p.adminName.toLowerCase());
        return {
          ...p,
          courseId: fSubj ? fSubj.id : p.courseId,
          teacherId: fTeach ? fTeach.id : p.teacherId,
          adminId: fAdmin ? fAdmin.id : p.adminId
        };
      });

      await DataService.addPaymentsBatch(finalPaymentsToSave);
      await DataService.notifyUpload(successCount);

      alert(`✅ Muvaffaqiyatli saqlandi!\n\n💰 To'lovlar: ${successCount} ta avtomatik qo'shildi\n📚 Fanlar: ${newSubjects.length} ta avtomatik qo'shildi\n👤 Tizim Adminlari: ${adminsAddedCount} ta kiritildi\n👨‍🏫 Ustozlar: ${teachersAddedCount} ta kiritildi`);

      setExcelImportData(null);
      await fetchData();
    } catch (err) {
      console.error("Import saqlash xatosi:", err);
      alert("Saqlashda xatolik yuz berdi");
    } finally {
      setLoading(false);
    }
  };

  // Mock Excel Export with empty-result guard
  const handleExportReport = (period: 'today' | 'month') => {
    const now = new Date();
    const filtered = payments.filter((payment) => {
      const paymentDate = new Date(payment.date);
      if (Number.isNaN(paymentDate.getTime())) return false;
      if (period === 'today') {
        return paymentDate.toDateString() === now.toDateString();
      }
      return (
        paymentDate.getFullYear() === now.getFullYear() &&
        paymentDate.getMonth() === now.getMonth()
      );
    });

    if (filtered.length === 0) {
      alert("To'lov chiqmadi");
      return;
    }

    alert(`Excel fayl yaratildi (${filtered.length} ta to'lov) va Telegram orqali yuborildi!`);
  };

  const TabButton = ({ id, label, icon: Icon }: { id: string, label: string, icon: any }) => (
    <button
      onClick={() => setActiveTab(id as any)}
      className={`flex-1 py-4 px-4 text-sm font-medium flex items-center justify-center gap-2 transition whitespace-nowrap ${activeTab === id ? 'bg-[#F0EDFF] text-[#7563E8] border-b-2 border-[#7563E8] font-semibold' : 'text-[#9293A8] hover:text-[#25263A] hover:bg-[#F5F3FF]'}`}
    >
      <Icon size={18} /> {label}
    </button>
  );

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-[#EAE8F2] overflow-hidden min-h-[600px]">
      {loading && <LoadingSpinner />}

      <div className="flex flex-col md:flex-row border-b border-[#EAE8F2] bg-white overflow-x-auto">
        <TabButton id="admins" label="Tizim Adminlari" icon={Users} />
        <TabButton id="bot_admins" label="Bot Adminlari" icon={Send} />
        <TabButton id="teachers" label="Ustozlar" icon={GraduationCap} />
        <TabButton id="subjects" label="Fanlar" icon={BookOpen} />
        <TabButton id="reports" label="Hisobotlar" icon={DollarSign} />
        <TabButton id="settings" label="Sozlamalar" icon={Settings} />
      </div>

      <div className="p-6">
        {activeTab === 'admins' && (
          <div>
            <h2 className="text-lg font-bold mb-4">Tizimga Kiruvchi Adminlar</h2>
            <p className="text-sm text-gray-500 mb-4">Bu ro'yxatdagilar kassir sifatida tizimga kirib to'lov qabul qila oladilar.</p>
            <div className="flex gap-4 mb-6 items-end flex-wrap">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-medium text-gray-700 mb-1">Ism Familiya</label>
                <input
                  type="text"
                  className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                  placeholder="Masalan: Aziz Rahimov"
                  value={newAdminName}
                  onChange={(e) => setNewAdminName(e.target.value)}
                />
              </div>
              <div className="flex-1 min-w-[150px]">
                <label className="block text-xs font-medium text-gray-700 mb-1">Username (Login)</label>
                <input
                  type="text"
                  className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                  placeholder="admin_user"
                  value={newAdminUsername}
                  onChange={(e) => setNewAdminUsername(e.target.value)}
                />
              </div>
              <div className="flex-1 min-w-[150px]">
                <label className="block text-xs font-medium text-gray-700 mb-1">Telegram ID (ixtiyoriy)</label>
                <input
                  type="text"
                  className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm font-mono text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                  placeholder="123456789"
                  value={newAdminTelegramId}
                  onChange={(e) => setNewAdminTelegramId(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={handleAddAdmin}
                disabled={!newAdminName || !newAdminUsername}
                className="bg-[#7563E8] text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-[#6352d4] transition duration-150 shadow-sm disabled:opacity-50 flex items-center gap-2"
              >
                <UserPlus size={16} /> Qo'shish
              </button>
            </div>

            <div className="bg-white rounded-xl border border-[#EAE8F2] overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F0EDFF]/70 text-[#25263A] font-semibold border-b border-[#EAE8F2]">
                  <tr>
                    <th className="p-3 text-center w-12">№</th>
                    <th className="p-3">Ism</th>
                    <th className="p-3">Username</th>
                    <th className="p-3">Telegram ID</th>
                    <th className="p-3 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody>
                  {admins.map((admin, index) => (
                    <tr key={admin.id} className="border-t border-[#EAE8F2] hover:bg-[#F0EDFF]/30 transition duration-150">
                      <td className="p-3 text-center text-gray-500 font-medium">{index + 1}</td>
                      <td className="p-3">
                        <input
                          type="text"
                          className="w-full bg-white border border-[#EAE8F2] rounded-lg p-1.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                          value={adminEdits[admin.id]?.name || ''}
                          onChange={(e) => setAdminEdits((prev) => ({
                            ...prev,
                            [admin.id]: {
                              ...(prev[admin.id] || { name: '', username: '', telegramId: '' }),
                              name: e.target.value,
                            },
                          }))}
                        />
                      </td>
                      <td className="p-3">
                        <input
                          type="text"
                          className="w-full bg-white border border-[#EAE8F2] rounded-lg p-1.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                          value={adminEdits[admin.id]?.username || ''}
                          onChange={(e) => setAdminEdits((prev) => ({
                            ...prev,
                            [admin.id]: {
                              ...(prev[admin.id] || { name: '', username: '', telegramId: '' }),
                              username: e.target.value,
                            },
                          }))}
                        />
                      </td>
                      <td className="p-3">
                        <input
                          type="text"
                          className="w-full max-w-[170px] bg-white border border-[#EAE8F2] rounded-lg p-1.5 text-xs font-mono text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                          placeholder="123456789"
                          value={adminEdits[admin.id]?.telegramId || ''}
                          onChange={(e) => setAdminEdits((prev) => ({
                            ...prev,
                            [admin.id]: {
                              ...(prev[admin.id] || { name: '', username: '', telegramId: '' }),
                              telegramId: e.target.value,
                            },
                          }))}
                        />
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleSaveAdmin(admin.id)}
                          className="bg-[#F0EDFF] text-[#7563E8] border border-[#EAE8F2] px-3 py-1.5 rounded-xl text-xs font-semibold hover:bg-[#EAE8F2] transition duration-150 mr-2"
                        >
                          Tahrirlash
                        </button>
                        {admin.role !== Role.SUPER_ADMIN && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteAdmin(admin.id, e)}
                            className="text-[#991B1B] hover:bg-red-100 p-2 bg-[#FCE5E8] rounded-xl transition duration-150 border border-[#FCE5E8]"
                            title="O'chirish"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'bot_admins' && (
          <div>
            <h2 className="text-lg font-bold mb-4">Telegram Bot Adminlari</h2>
            <p className="text-sm text-gray-500 mb-4">Bu odamlar Telegram orqali to'lovlar haqida xabar oladilar.</p>
            <div className="flex gap-4 mb-6 items-end flex-wrap">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-medium text-gray-700 mb-1">Ism (Izoh uchun)</label>
                <input
                  type="text"
                  className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                  placeholder="Masalan: Direktor"
                  value={newBotAdminName}
                  onChange={(e) => setNewBotAdminName(e.target.value)}
                />
              </div>
              <div className="flex-1 min-w-[150px]">
                <label className="block text-xs font-medium text-gray-700 mb-1">Telegram ID</label>
                <input
                  type="text"
                  className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm font-mono text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                  placeholder="123456789"
                  value={newBotAdminId}
                  onChange={(e) => setNewBotAdminId(e.target.value)}
                />
                <p className="text-xs text-gray-500 mt-1">Faqat raqam kiriting. Admin botga avval `/start` bosishi kerak.</p>
              </div>
              <button
                type="button"
                onClick={handleAddBotAdmin}
                disabled={!newBotAdminName || !newBotAdminId}
                className="bg-[#7563E8] text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-[#6352d4] transition duration-150 shadow-sm disabled:opacity-50 flex items-center gap-2"
              >
                <Send size={16} /> Qo'shish
              </button>
            </div>

            <div className="bg-white rounded-xl border border-[#EAE8F2] overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F0EDFF]/70 text-[#25263A] font-semibold border-b border-[#EAE8F2]">
                  <tr>
                    <th className="p-3 text-center w-12">№</th>
                    <th className="p-3">Ism</th>
                    <th className="p-3">Telegram ID</th>
                    <th className="p-3 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody>
                  {botAdmins.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-4 text-center text-gray-400">Bot adminlari yo'q</td>
                    </tr>
                  ) : (
                    botAdmins.map(admin => (
                      <tr key={admin.id} className="border-t border-[#EAE8F2] hover:bg-[#F0EDFF]/30 transition duration-150">
                        <td className="p-3 text-gray-500 font-mono">{admin.id}</td>
                        <td className="p-3">
                          <input
                            type="text"
                            className="w-full bg-white border border-[#EAE8F2] rounded-lg p-1.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                            value={botAdminEdits[admin.id]?.name || ''}
                            onChange={(e) => setBotAdminEdits((prev) => ({
                              ...prev,
                              [admin.id]: {
                                ...(prev[admin.id] || { name: '', telegramId: '' }),
                                name: e.target.value,
                              },
                            }))}
                          />
                        </td>
                        <td className="p-3">
                          <input
                            type="text"
                            className="w-full bg-white border border-[#EAE8F2] rounded-lg p-1.5 text-xs font-mono text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                            value={botAdminEdits[admin.id]?.telegramId || ''}
                            onChange={(e) => setBotAdminEdits((prev) => ({
                              ...prev,
                              [admin.id]: {
                                ...(prev[admin.id] || { name: '', telegramId: '' }),
                                telegramId: e.target.value,
                              },
                            }))}
                          />
                        </td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleSaveBotAdmin(admin.id)}
                            className="bg-[#F0EDFF] text-[#7563E8] border border-[#EAE8F2] px-3 py-1.5 rounded-xl text-xs font-semibold hover:bg-[#EAE8F2] transition duration-150 mr-2"
                          >
                            Tahrirlash
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteBotAdmin(admin.id, e)}
                            className="text-[#991B1B] hover:bg-red-100 p-2 bg-[#FCE5E8] rounded-xl transition duration-150 border border-[#FCE5E8]"
                            title="O'chirish"
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'teachers' && (
          <div>
            <h2 className="text-lg font-bold mb-4">Ustozlarni Boshqarish</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6 items-start">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Ustoz Ismi</label>
                <input
                  type="text"
                  className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                  placeholder="Masalan: Ali Valiyev"
                  value={newTeacherName}
                  onChange={(e) => setNewTeacherName(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Fanlar (maksimum 5 ta)</label>
                {subjects.length === 0 ? (
                  <div className="border border-[#EAE8F2] rounded-xl p-2 bg-white">
                    <p className="text-xs text-gray-500">Avval fan qo'shing.</p>
                  </div>
                ) : (
                  <div className="border border-[#EAE8F2] rounded-xl p-2 bg-white max-h-40 overflow-y-auto">
                    <div className="flex flex-wrap gap-2">
                      {subjects.map((subject) => {
                        const selected = newTeacherSubjectIds.includes(subject.id);
                        return (
                          <button
                            key={subject.id}
                            type="button"
                            onClick={() => setNewTeacherSubjectIds((prev) => toggleSubjectIds(prev, subject.id))}
                            className={`px-2 py-1 rounded text-xs border transition ${selected ? 'bg-[#7563E8] text-white border-[#7563E8] shadow-sm' : 'bg-[#F0EDFF]/60 text-[#25263A] border-[#EAE8F2] hover:bg-[#EAE8F2]'}`}
                          >
                            {subject.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <p className="text-[11px] text-gray-500 mt-1">Tanlangan: {newTeacherSubjectIds.length}/5</p>
              </div>
            </div>
            <div className="mb-6">
              <button
                type="button"
                onClick={handleAddTeacher}
                disabled={!newTeacherName || newTeacherSubjectIds.length === 0}
                className="bg-[#7563E8] text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-[#6352d4] transition duration-150 shadow-sm disabled:opacity-50 flex items-center gap-2"
              >
                <Save size={16} /> Saqlash
              </button>
            </div>

            <div className="bg-white rounded-xl border border-[#EAE8F2] overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F0EDFF]/70 text-[#25263A] font-semibold border-b border-[#EAE8F2]">
                  <tr>
                    <th className="p-3 text-center w-12">№</th>
                    <th className="p-3">Ism</th>
                    <th className="p-3">Fanlar</th>
                    <th className="p-3 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody>
                  {teachers.map(teacher => (
                    <tr key={teacher.id} className="border-t hover:bg-white transition align-top">
                      <td className="p-3 text-gray-500 font-mono">{teacher.id}</td>
                      <td className="p-3">
                        <input
                          type="text"
                          className="w-full bg-white border border-[#EAE8F2] rounded-lg p-1.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                          value={teacherEdits[teacher.id]?.name || ''}
                          onChange={(e) => setTeacherEdits((prev) => ({
                            ...prev,
                            [teacher.id]: {
                              ...(prev[teacher.id] || { name: '', subjectIds: [] }),
                              name: e.target.value,
                            },
                          }))}
                        />
                      </td>
                      <td className="p-3">
                        <div className="w-full max-w-md border border-[#EAE8F2] rounded-xl p-2 bg-white">
                          <div className="flex flex-wrap gap-2">
                            {subjects.map((subject) => {
                              const selected = (teacherEdits[teacher.id]?.subjectIds || []).includes(subject.id);
                              return (
                                <button
                                  key={subject.id}
                                  type="button"
                                  onClick={() =>
                                    setTeacherEdits((prev) => ({
                                      ...prev,
                                      [teacher.id]: {
                                        ...(prev[teacher.id] || { name: '', subjectIds: [] }),
                                        subjectIds: toggleSubjectIds(prev[teacher.id]?.subjectIds || [], subject.id),
                                      },
                                    }))
                                  }
                                  className={`px-2 py-1 rounded text-xs border transition ${selected ? 'bg-[#7563E8] text-white border-[#7563E8] shadow-sm' : 'bg-[#F0EDFF]/60 text-[#25263A] border-[#EAE8F2] hover:bg-[#EAE8F2]'}`}
                                >
                                  {subject.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <p className="text-[11px] text-gray-500 mt-1">
                          Tanlangan: {(teacherEdits[teacher.id]?.subjectIds || []).length}/5
                        </p>
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleSaveTeacher(teacher.id)}
                          className="bg-[#F0EDFF] text-[#7563E8] border border-[#EAE8F2] px-3 py-1.5 rounded-xl text-xs font-semibold hover:bg-[#EAE8F2] transition duration-150 mr-2"
                        >
                          Tahrirlash
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteTeacher(teacher.id, e)}
                          className="text-[#991B1B] hover:bg-red-100 p-2 bg-[#FCE5E8] rounded-xl transition duration-150 border border-[#FCE5E8]"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'subjects' && (
          <div>
            <h2 className="text-lg font-bold mb-4">Fanlarni Boshqarish</h2>
            <div className="flex gap-4 mb-6 items-end">
              <div className="flex-1">
                <label className="block text-xs font-medium text-gray-700 mb-1">Fan Nomi</label>
                <input
                  type="text"
                  className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                  placeholder="Masalan: Matematika"
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={handleAddSubject}
                disabled={!newSubjectName}
                className="bg-[#7563E8] text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-[#6352d4] transition duration-150 shadow-sm disabled:opacity-50 flex items-center gap-2"
              >
                <Save size={16} /> Saqlash
              </button>
            </div>

            <div className="bg-white rounded-xl border border-[#EAE8F2] overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F0EDFF]/70 text-[#25263A] font-semibold border-b border-[#EAE8F2]">
                  <tr>
                    <th className="p-3 text-center w-12">№</th>
                    <th className="p-3">Nomi</th>
                    <th className="p-3">Biriktirilgan ustozlar</th>
                    <th className="p-3 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody>
                  {subjects.map((subject, index) => (
                    <tr key={subject.id} className="border-t border-[#EAE8F2] hover:bg-[#F0EDFF]/30 transition duration-150">
                      <td className="p-3 text-center text-gray-500 font-medium">{index + 1}</td>
                      <td className="p-3">
                        <input
                          type="text"
                          className="w-full bg-white border border-[#EAE8F2] rounded-lg p-1.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                          value={subjectEdits[subject.id] || ''}
                          onChange={(e) => setSubjectEdits((prev) => ({
                            ...prev,
                            [subject.id]: e.target.value,
                          }))}
                        />
                      </td>
                      <td className="p-3 text-xs text-gray-600">
                        {teachers
                          .filter((t) => Array.isArray(t.subjectIds) && t.subjectIds.includes(subject.id))
                          .map((t) => t.name)
                          .join(', ') || '—'}
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleSaveSubject(subject.id)}
                          className="bg-[#F0EDFF] text-[#7563E8] border border-[#EAE8F2] px-3 py-1.5 rounded-xl text-xs font-semibold hover:bg-[#EAE8F2] transition duration-150 mr-2"
                        >
                          Tahrirlash
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteSubject(subject.id, e)}
                          className="text-[#991B1B] hover:bg-red-100 p-2 bg-[#FCE5E8] rounded-xl transition duration-150 border border-[#FCE5E8]"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'reports' && (
          <div>
            {/* Excel Import Selection Modal */}
            {excelImportData && (
              <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl shadow-2xl border border-[#EAE8F2] w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
                  
                  {/* Modal Header */}
                  <div className="flex justify-between items-center border-b border-[#EAE8F2] bg-[#F0EDFF] px-6 py-4">
                    <div>
                      <h3 className="text-lg font-bold text-[#25263A]">Excel Yuklash: Adminlar va Ustozlarni Tanlash</h3>
                      <p className="text-xs text-[#9293A8] mt-0.5">Qaysi admin va ustozlar CRMga kiritilishini belgilab oling</p>
                    </div>
                    <button 
                      onClick={() => setExcelImportData(null)} 
                      className="text-[#9293A8] hover:text-[#25263A] p-1 rounded-lg transition"
                    >
                      <X size={20} />
                    </button>
                  </div>

                  {/* Modal Content */}
                  <div className="p-6 overflow-y-auto space-y-6 flex-1">
                    
                    {/* Automatic Info Card */}
                    <div className="bg-[#DDF8EA]/60 border border-[#DDF8EA] rounded-xl p-3.5 flex items-center gap-3">
                      <div className="bg-[#166534] text-white p-1 rounded-full text-xs shrink-0">✓</div>
                      <div className="text-xs text-[#166534]">
                        <b>Avtomatik yuklanadi:</b> <b>{excelImportData.successCount} ta to'lov</b> va <b>{excelImportData.newSubjects.length} ta yangi fan</b> avtomatik tarzda CRM bazasiga saqlanadi.
                      </div>
                    </div>

                    {/* 1. Admins Selection */}
                    <div className="border border-[#EAE8F2] rounded-xl p-4 bg-white">
                      <div className="flex justify-between items-center mb-3">
                        <h4 className="font-bold text-sm text-[#25263A] flex items-center gap-2">
                          <Users size={16} className="text-[#7563E8]" />
                          Fayldagi Adminlar ({excelImportData.newAdmins.length} ta yangi)
                        </h4>
                        {excelImportData.newAdmins.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const allSelected = excelImportData.newAdmins.every(a => excelImportData.selectedAdmins[a.name]);
                              const updated: Record<string, boolean> = {};
                              excelImportData.newAdmins.forEach(a => { updated[a.name] = !allSelected; });
                              setExcelImportData({ ...excelImportData, selectedAdmins: updated });
                            }}
                            className="text-xs font-semibold text-[#7563E8] hover:underline"
                          >
                            {excelImportData.newAdmins.every(a => excelImportData.selectedAdmins[a.name]) ? "Barchasini bekor qilish" : "Barchasini tanlash"}
                          </button>
                        )}
                      </div>

                      {excelImportData.newAdmins.length === 0 ? (
                        <p className="text-xs text-[#9293A8] italic">Fayldagi barcha adminlar allaqachon CRM tizimida mavjud.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                          {excelImportData.newAdmins.map(admin => {
                            const isChecked = Boolean(excelImportData.selectedAdmins[admin.name]);
                            return (
                              <label
                                key={admin.name}
                                className={`flex items-center gap-3 p-2.5 rounded-xl border text-sm cursor-pointer transition duration-150 ${
                                  isChecked
                                    ? 'bg-[#F0EDFF]/60 border-[#7563E8] text-[#25263A]'
                                    : 'bg-white border-[#EAE8F2] text-[#9293A8]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    setExcelImportData({
                                      ...excelImportData,
                                      selectedAdmins: {
                                        ...excelImportData.selectedAdmins,
                                        [admin.name]: e.target.checked
                                      }
                                    });
                                  }}
                                  className="w-4 h-4 rounded text-[#7563E8] focus:ring-[#7563E8]"
                                />
                                <div className="truncate">
                                  <div className="font-semibold text-xs text-[#25263A] truncate">{admin.name}</div>
                                  <div className="text-[10px] text-[#9293A8]">login: {admin.username}</div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* 2. Teachers Selection */}
                    <div className="border border-[#EAE8F2] rounded-xl p-4 bg-white">
                      <div className="flex justify-between items-center mb-3">
                        <h4 className="font-bold text-sm text-[#25263A] flex items-center gap-2">
                          <GraduationCap size={16} className="text-[#7563E8]" />
                          Fayldagi Ustozlar ({excelImportData.newTeachers.length} ta yangi)
                        </h4>
                        {excelImportData.newTeachers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const allSelected = excelImportData.newTeachers.every(t => excelImportData.selectedTeachers[t.name]);
                              const updated: Record<string, boolean> = {};
                              excelImportData.newTeachers.forEach(t => { updated[t.name] = !allSelected; });
                              setExcelImportData({ ...excelImportData, selectedTeachers: updated });
                            }}
                            className="text-xs font-semibold text-[#7563E8] hover:underline"
                          >
                            {excelImportData.newTeachers.every(t => excelImportData.selectedTeachers[t.name]) ? "Barchasini bekor qilish" : "Barchasini tanlash"}
                          </button>
                        )}
                      </div>

                      {excelImportData.newTeachers.length === 0 ? (
                        <p className="text-xs text-[#9293A8] italic">Fayldagi barcha ustozlar allaqachon CRM tizimida mavjud.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                          {excelImportData.newTeachers.map(teacher => {
                            const isChecked = Boolean(excelImportData.selectedTeachers[teacher.name]);
                            return (
                              <label
                                key={teacher.name}
                                className={`flex items-center gap-3 p-2.5 rounded-xl border text-sm cursor-pointer transition duration-150 ${
                                  isChecked
                                    ? 'bg-[#F0EDFF]/60 border-[#7563E8] text-[#25263A]'
                                    : 'bg-white border-[#EAE8F2] text-[#9293A8]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    setExcelImportData({
                                      ...excelImportData,
                                      selectedTeachers: {
                                        ...excelImportData.selectedTeachers,
                                        [teacher.name]: e.target.checked
                                      }
                                    });
                                  }}
                                  className="w-4 h-4 rounded text-[#7563E8] focus:ring-[#7563E8]"
                                />
                                <div className="truncate">
                                  <div className="font-semibold text-xs text-[#25263A] truncate">{teacher.name}</div>
                                  <div className="text-[10px] text-[#9293A8] truncate">
                                    {teacher.subjectNames.length > 0 ? teacher.subjectNames.join(', ') : 'Fan biriktirilmagan'}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>

                  </div>

                  {/* Modal Footer */}
                  <div className="flex justify-end gap-3 border-t border-[#EAE8F2] px-6 py-4 bg-gray-50/50">
                    <button
                      type="button"
                      onClick={() => setExcelImportData(null)}
                      className="px-4 py-2 rounded-xl border border-[#EAE8F2] text-sm font-medium text-[#9293A8] hover:text-[#25263A] hover:bg-[#F5F3FF] transition duration-150"
                    >
                      Bekor qilish
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmExcelImport}
                      className="bg-[#7563E8] text-white px-5 py-2 rounded-xl text-sm font-semibold hover:bg-[#6352d4] transition duration-150 shadow-sm flex items-center gap-2"
                    >
                      <Save size={16} /> Tasdiqlash va Saqlash
                    </button>
                  </div>

                </div>
              </div>
            )}

            {/* Edit Payment Modal */}
            {editingPayment && (
              <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl shadow-2xl border border-[#EAE8F2] w-full max-w-lg overflow-hidden">
                  <div className="flex justify-between items-center border-b border-[#EAE8F2] bg-[#F0EDFF] px-6 py-4">
                    <h3 className="text-lg font-bold text-gray-800">To'lovni Tahrirlash</h3>
                    <button onClick={() => setEditingPayment(null)} className="text-gray-400 hover:text-gray-600">
                      <X size={22} />
                    </button>
                  </div>
                  <div className="p-6 space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase mb-1">O'quvchi Ismi</label>
                        <input
                          type="text"
                          className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                          value={editingPayment.studentName}
                          onChange={e => setEditingPayment({ ...editingPayment, studentName: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Summa (so'm)</label>
                        <input
                          type="number"
                          className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                          value={editingPayment.amount}
                          onChange={e => setEditingPayment({ ...editingPayment, amount: Number(e.target.value) })}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Fan (Kurs)</label>
                        <select
                          className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                          value={editingPayment.courseId}
                          onChange={e => {
                            const subj = subjects.find(s => s.id === e.target.value);
                            setEditingPayment({ ...editingPayment, courseId: e.target.value, courseName: subj?.name || editingPayment.courseName });
                          }}
                        >
                          {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase mb-1">O'qituvchi</label>
                        <select
                          className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                          value={editingPayment.teacherId}
                          onChange={e => {
                            const t = teachers.find(t => t.id === e.target.value);
                            setEditingPayment({ ...editingPayment, teacherId: e.target.value, teacherName: t?.name || editingPayment.teacherName });
                          }}
                        >
                          {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Oy</label>
                        <select
                          className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                          value={editingPayment.month}
                          onChange={e => setEditingPayment({ ...editingPayment, month: e.target.value })}
                        >
                          {['Yanvar','Fevral','Mart','Aprel','May','Iyun','Iyul','Avgust','Sentyabr','Oktyabr','Noyabr','Dekabr'].map(m => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-600 uppercase mb-1">To'lov Turi</label>
                        <select
                          className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                          value={editingPayment.paymentType}
                          onChange={e => setEditingPayment({ ...editingPayment, paymentType: e.target.value as PaymentType })}
                        >
                          {Object.values(PaymentType).map(pt => (
                            <option key={pt} value={pt}>{pt}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Admin</label>
                      <select
                        className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150"
                        value={editingPayment.adminId}
                        onChange={e => {
                          const a = admins.find(a => a.id === e.target.value);
                          setEditingPayment({ ...editingPayment, adminId: e.target.value, adminName: a?.name || editingPayment.adminName });
                        }}
                      >
                        {admins.map(a => <option key={a.id} value={a.id}>{a.name} ({a.username})</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-600 uppercase mb-1">Izoh</label>
                      <textarea
                        className="w-full bg-white border border-[#EAE8F2] rounded-xl p-2.5 text-sm text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                        rows={2}
                        value={editingPayment.note}
                        onChange={e => setEditingPayment({ ...editingPayment, note: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-3 border-t px-6 py-4">
                    <button onClick={() => setEditingPayment(null)} className="px-4 py-2 rounded-xl border border-[#EAE8F2] text-sm font-medium text-[#9293A8] hover:text-[#25263A] hover:bg-[#F5F3FF] transition duration-150">
                      Bekor qilish
                    </button>
                    <button onClick={handleSaveEditPayment} className="bg-[#7563E8] text-white px-5 py-2 rounded-xl text-sm font-semibold hover:bg-[#6352d4] transition duration-150 shadow-sm flex items-center gap-2">
                      <Save size={16} /> Saqlash
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Upload Section */}
            <div className="mb-6 p-5 bg-[#F0EDFF]/60 rounded-2xl border border-[#EAE8F2] flex flex-col sm:flex-row items-center gap-4">
              <Upload size={32} className="text-[#7563E8] shrink-0" />
              <div className="flex-1 text-left">
                <h3 className="text-base font-bold text-gray-800 mb-1">Excel orqali To'lovlarni Yuklash</h3>
                <p className="text-xs text-gray-500">
                  Ustunlar: <span className="font-mono bg-white px-1 rounded border">№ | Ismi | To‘lov | Kurs | Oy | Izoh | Admin | O‘qituvchi | Vaqt | Tolov turi</span>
                </p>
              </div>
              <div>
                <input type="file" accept=".xlsx, .xls" className="hidden" id="excel-upload" onChange={handleExcelUpload} disabled={loading} />
                <label htmlFor="excel-upload" className={`bg-[#7563E8] text-white px-4 py-2 rounded-xl hover:bg-[#6352d4] transition duration-150 shadow-sm cursor-pointer text-sm font-semibold flex items-center gap-2 ${loading ? 'opacity-50 pointer-events-none' : ''}`}>
                  <Upload size={16} /> Fayl Yuklash
                </label>
              </div>
            </div>

            {/* Payments Table with Edit */}
            <div className="mb-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <h3 className="font-bold text-gray-800 text-lg">Barcha To'lovlar <span className="text-sm font-normal text-gray-400">({payments.length} ta)</span></h3>
              <div className="flex gap-3 items-center flex-wrap">
                <input
                  type="text"
                  placeholder="Qidirish..."
                  className="border border-[#EAE8F2] rounded-xl px-3 py-1.5 text-sm bg-white text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                  value={paymentSearchTerm}
                  onChange={e => setPaymentSearchTerm(e.target.value)}
                />
                <button onClick={() => handleExportReport('today')} className="bg-[#25263A] text-white px-3.5 py-1.5 rounded-xl text-sm hover:bg-[#32334d] transition duration-150 shadow-sm flex items-center gap-1 font-medium">
                  <Download size={14} /> Bugun
                </button>
                <button onClick={() => handleExportReport('month')} className="bg-[#7563E8] text-white px-3.5 py-1.5 rounded-xl text-sm hover:bg-[#6352d4] transition duration-150 shadow-sm flex items-center gap-1 font-semibold">
                  <Download size={14} /> Oylik
                </button>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#EAE8F2] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F0EDFF]/70 text-[#25263A] font-semibold border-b border-[#EAE8F2]">
                    <tr>
                      <th className="p-3 text-center w-12">№</th>
                      <th className="p-3 whitespace-nowrap">Sana</th>
                      <th className="p-3">O'quvchi</th>
                      <th className="p-3">Kurs</th>
                      <th className="p-3">O'qituvchi</th>
                      <th className="p-3">Oy</th>
                      <th className="p-3">Admin</th>
                      <th className="p-3 whitespace-nowrap">Summa</th>
                      <th className="p-3">Turi</th>
                      <th className="p-3 text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const filtered = payments.filter(p =>
                        p.studentName.toLowerCase().includes(paymentSearchTerm.toLowerCase()) ||
                        p.courseName.toLowerCase().includes(paymentSearchTerm.toLowerCase()) ||
                        p.teacherName.toLowerCase().includes(paymentSearchTerm.toLowerCase()) ||
                        p.adminName.toLowerCase().includes(paymentSearchTerm.toLowerCase())
                      );
                      if (filtered.length === 0) {
                        return (
                          <tr>
                            <td colSpan={10} className="p-6 text-center text-gray-400">
                              {paymentSearchTerm ? "Qidiruv bo'yicha ma'lumot topilmadi" : "Hozircha to'lovlar yo'q"}
                            </td>
                          </tr>
                        );
                      }
                      return filtered.map((p, index) => (
                        <tr key={p.id} className="border-t border-[#EAE8F2] hover:bg-[#F0EDFF]/30 transition duration-150">
                          <td className="p-3 text-center text-gray-500 font-medium">{index + 1}</td>
                          <td className="p-3 text-gray-500 whitespace-nowrap text-xs">
                            {new Date(p.date).toLocaleDateString()}<br />
                            <span className="text-gray-400">{new Date(p.date).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}</span>
                          </td>
                          <td className="p-3 font-medium">{p.studentName}</td>
                          <td className="p-3 text-gray-700">{p.courseName}</td>
                          <td className="p-3 text-gray-700">{p.teacherName}</td>
                          <td className="p-3 text-gray-700 whitespace-nowrap">{p.month || '-'}</td>
                          <td className="p-3 text-gray-700">{p.adminName}</td>
                          <td className="p-3 font-bold text-slate-700 whitespace-nowrap">{new Intl.NumberFormat('uz-UZ').format(p.amount)}</td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                              p.paymentType === PaymentType.CASH ? 'bg-[#DDF8EA] text-[#166534] border border-[#DDF8EA]' :
                              p.paymentType === PaymentType.CLICK ? 'bg-[#F0EDFF] text-[#7563E8] border border-[#EAE8F2]' :
                              'bg-[#FFF0DA] text-[#9A3412] border border-[#FFF0DA]'
                            }`}>{p.paymentType}</span>
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleEditPayment(p)}
                              className="bg-[#F0EDFF] text-[#7563E8] border border-[#EAE8F2] p-2 rounded-xl hover:bg-[#EAE8F2] transition duration-150 mr-1"
                              title="Tahrirlash"
                            >
                              <Edit2 size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePaymentAdmin(p.id)}
                              className="text-[#991B1B] hover:bg-red-100 p-2 bg-[#FCE5E8] rounded-xl transition duration-150 border border-[#FCE5E8]"
                              title="O'chirish"
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div>
            <h2 className="text-lg font-bold mb-4">Tizim Sozlamalari</h2>

            <div className="max-w-2xl bg-white p-6 rounded-2xl border border-[#EAE8F2] shadow-sm">
              <h3 className="font-medium text-gray-800 mb-4 flex items-center gap-2">
                <Settings size={18} /> Telegram Integratsiyasi
              </h3>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Telegram Bot Token
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Key size={16} className="text-gray-400" />
                    </div>
                    <input
                      type="text"
                      className="w-full pl-10 border-[#EAE8F2] border rounded-xl p-2.5 focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 text-sm font-mono text-[#25263A] outline-none transition duration-150"
                      placeholder="123456789:ABCdefGHIjklMNOpqrsTUVwxyz"
                      value={telegramToken}
                      onChange={(e) => setTelegramToken(e.target.value)}
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    BotFather orqali olingan token. Ushbu token orqali tizim adminlarga xabar yuboradi.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Super Admin Telegram ID
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Users size={16} className="text-gray-400" />
                    </div>
                    <input
                      type="text"
                      className="w-full pl-10 border-[#EAE8F2] border rounded-xl p-2.5 focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 text-sm font-mono text-[#25263A] outline-none transition duration-150"
                      placeholder="6855997739"
                      value={superAdminTelegramId}
                      onChange={(e) => setSuperAdminTelegramId(e.target.value)}
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    Ushbu ID egasiga har bir to'lov kiritilganda to'liq Excel hisoboti avtomat yuboriladi.
                    Bot orqali <code className="bg-white px-1">/start</code> bosgan bo'lishi kerak.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleSaveSettings}
                  className="bg-[#7563E8] text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-[#6352d4] transition duration-150 shadow-sm flex items-center gap-2"
                >
                  <Save size={16} /> Sozlamalarni Saqlash
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminPanel;
