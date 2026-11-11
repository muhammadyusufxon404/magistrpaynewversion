import React, { useState, useEffect } from 'react';
import { PaymentType, Role, User, Subject, Teacher, Payment } from '../types';
import * as DataService from '../services/dataService';
import { Send, FileText, Search } from 'lucide-react';
import LoadingSpinner from './LoadingSpinner';
import ReceiptModal from './ReceiptModal';

interface PaymentFormProps {
  user: User;
}

const PaymentForm: React.FC<PaymentFormProps> = ({ user }) => {
  const months = [
    'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
    'Iyul', 'Avgust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'
  ];

  const [loading, setLoading] = useState(false);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [admins, setAdmins] = useState<User[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  
  // Modal State
  const [selectedReceipt, setSelectedReceipt] = useState<Payment | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Form State
  const [formData, setFormData] = useState({
    studentName: '',
    amount: '',
    courseId: '',
    month: months[new Date().getMonth()],
    note: '',
    // If default 'kassir' user, start empty to force selection. Otherwise use logged in user id.
    adminId: user.id === 'default_admin' ? '' : user.id,
    teacherId: '',
    paymentType: '' as PaymentType,
  });

  useEffect(() => {
    loadInitialData();
  }, []);

  const loadInitialData = async () => {
    try {
      const [t, s, a, p] = await Promise.all([
        DataService.getTeachers(),
        DataService.getSubjects(),
        DataService.getAdmins(),
        DataService.getPayments()
      ]);
      setTeachers(t);
      setSubjects(s);
      setAdmins(a);
      setPayments(p);
    } catch (e) {
      console.error(e);
    }
  };

  const normalizeAmountInput = (value: string) => {
    const digits = value.replace(/\D/g, '');
    if (!digits) return '';
    if (digits.endsWith('000')) return digits;
    return `${digits}000`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const normalizedAmount = normalizeAmountInput(formData.amount);
      const selectedCourse = subjects.find(s => s.id === formData.courseId);
      const selectedTeacher = teachers.find(t => t.id === formData.teacherId);
      const selectedAdmin = admins.find(a => a.id === formData.adminId) || (user.id === formData.adminId ? user : undefined);
      const teacherMatchesCourse = Boolean(
        selectedTeacher &&
        selectedCourse &&
        Array.isArray(selectedTeacher.subjectIds) &&
        selectedTeacher.subjectIds.includes(selectedCourse.id)
      );

      if (!selectedCourse || !selectedTeacher || !selectedAdmin || !normalizedAmount || !teacherMatchesCourse || !formData.paymentType) {
        alert("Ma'lumotlar to'liq emas yoki to'lov turi tanlanmagan");
        setLoading(false);
        return;
      }

      const newPayment = await DataService.addPayment({
        studentName: formData.studentName,
        amount: Number(normalizedAmount),
        courseId: formData.courseId,
        courseName: selectedCourse.name,
        month: formData.month,
        note: formData.note,
        adminId: formData.adminId,
        adminName: selectedAdmin.name || selectedAdmin.username,
        teacherId: formData.teacherId,
        teacherName: selectedTeacher.name,
        paymentType: formData.paymentType,
      });

      // Update local list
      setPayments(prev => [newPayment, ...prev]);

      const notifyResult = await DataService.sendPaymentNotifications(newPayment);
      if (notifyResult.sent === 0 && notifyResult.failed === 0) {
        alert(`To'lov saqlandi, lekin Telegramga yuborilmadi. Sabab: ${notifyResult.reason || "noma'lum"}`);
      }
      if (notifyResult.failed > 0) {
        alert(`To'lov saqlandi, lekin Telegramga yuborishda xatolik bor. Yuborildi: ${notifyResult.sent}, Xato: ${notifyResult.failed}`);
      }

      // Reset Form
      setFormData(prev => ({
        ...prev,
        studentName: '',
        amount: '',
        note: '',
        courseId: '',
        teacherId: '',
        month: months[new Date().getMonth()],
        paymentType: '' as PaymentType,
      }));
      
      // Auto open check
      setSelectedReceipt(newPayment);

    } catch (error) {
      alert("Xatolik yuz berdi");
    } finally {
      setLoading(false);
    }
  };

  const handleDeletePayment = async (id: string) => {
     if(user.role !== Role.SUPER_ADMIN) return;
     if(!window.confirm("To'lovni o'chirmoqchimisiz?")) return;
     
     setLoading(true);
     try {
       await DataService.deletePayment(id);
       const updated = await DataService.getPayments();
       setPayments(updated);
     } catch (error) {
       console.error(error);
       alert("To'lovni o'chirishda xatolik yuz berdi");
     } finally {
       setLoading(false);
     }
  }

  const filteredTeachers = teachers.filter((t) =>
    formData.courseId ? Array.isArray(t.subjectIds) && t.subjectIds.includes(formData.courseId) : true
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      {loading && <LoadingSpinner />}
      {selectedReceipt && (
        <ReceiptModal 
          payment={selectedReceipt} 
          onClose={() => setSelectedReceipt(null)} 
        />
      )}

      {/* Payment Entry Form */}
      <div className="lg:col-span-1">
        <div className="bg-white rounded-2xl shadow-sm p-6 sticky top-4 border border-[#EAE8F2]">
          <h2 className="text-xl font-bold text-[#25263A] mb-6 flex items-center gap-2">
            <Send size={20} className="text-[#7563E8]" /> To'lov Qabul Qilish
          </h2>
          
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#9293A8] uppercase mb-1.5 tracking-wider">O'quvchi Ismi</label>
              <input 
                required
                type="text" 
                className="w-full bg-white border border-[#EAE8F2] rounded-xl text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none p-2.5 text-sm transition duration-150 placeholder:text-[#9293A8]/60"
                placeholder="Valiyev Ali"
                value={formData.studentName}
                onChange={e => setFormData({...formData, studentName: e.target.value})}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
               <div>
                  <label className="block text-xs font-semibold text-[#9293A8] uppercase mb-1.5 tracking-wider">Summa</label>
                  <input 
                    required
                    type="text"
                    inputMode="numeric"
                    className="w-full bg-white border border-[#EAE8F2] rounded-xl text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none p-2.5 text-sm transition duration-150 placeholder:text-[#9293A8]/60"
                    placeholder="500000"
                    value={formData.amount}
                    onChange={e => setFormData({...formData, amount: e.target.value.replace(/\D/g, '')})}
                    onBlur={e => setFormData({...formData, amount: normalizeAmountInput(e.target.value)})}
                  />
               </div>
               <div>
                  <label className="block text-xs font-semibold text-[#9293A8] uppercase mb-1.5 tracking-wider">Qaysi Oy Uchun</label>
                  <select 
                    required
                    className="w-full bg-white border border-[#EAE8F2] rounded-xl text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none p-2.5 text-sm transition duration-150"
                    value={formData.month}
                    onChange={e => setFormData({...formData, month: e.target.value})}
                  >
                    <option value="">Tanlang</option>
                    {months.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
               </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
               <div>
                  <label className="block text-xs font-semibold text-[#9293A8] uppercase mb-1.5 tracking-wider">Fan (Kurs)</label>
                  <select 
                    required
                    className="w-full bg-white border border-[#EAE8F2] rounded-xl text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none p-2.5 text-sm transition duration-150"
                    value={formData.courseId}
                    onChange={e => {
                      const nextCourseId = e.target.value;
                      const isTeacherCompatible = teachers.some(
                        (t) => t.id === formData.teacherId && Array.isArray(t.subjectIds) && t.subjectIds.includes(nextCourseId)
                      );
                      setFormData({
                        ...formData,
                        courseId: nextCourseId,
                        teacherId: isTeacherCompatible ? formData.teacherId : '',
                      });
                    }}
                  >
                    <option value="">Tanlang</option>
                    {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
               </div>
               <div>
                  <label className="block text-xs font-semibold text-[#9293A8] uppercase mb-1.5 tracking-wider">O'qituvchi</label>
                  <select 
                    required
                    className="w-full bg-white border border-[#EAE8F2] rounded-xl text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none p-2.5 text-sm transition duration-150"
                    value={formData.teacherId}
                    onChange={e => setFormData({...formData, teacherId: e.target.value})}
                  >
                     <option value="">Tanlang</option>
                    {filteredTeachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  {formData.courseId && filteredTeachers.length === 0 && (
                    <p className="text-xs text-[#991B1B] mt-1">Bu fan uchun biriktirilgan ustoz yo'q.</p>
                  )}
               </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#9293A8] uppercase mb-1.5 tracking-wider">Admin</label>
               <select 
                  required
                  className="w-full bg-white border border-[#EAE8F2] rounded-xl text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none p-2.5 text-sm transition duration-150"
                  value={formData.adminId}
                  onChange={e => setFormData({...formData, adminId: e.target.value})}
                >
                  <option value="">Tanlang</option>
                  {admins.map(a => <option key={a.id} value={a.id}>{a.name} ({a.username})</option>)}
                  {/* Allow selecting self if Super Admin and not in list */}
                   {user.role === Role.SUPER_ADMIN && !admins.find(a => a.id === user.id) && (
                       <option value={user.id}>{user.name} ({user.username})</option>
                   )}
                </select>
            </div>

             <div>
               <label className="block text-xs font-semibold text-[#9293A8] uppercase mb-1.5 tracking-wider">To'lov Turi</label>
               <select 
                  required
                  className="w-full bg-white border border-[#EAE8F2] rounded-xl text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none p-2.5 text-sm transition duration-150"
                  value={formData.paymentType}
                  onChange={e => setFormData({...formData, paymentType: e.target.value as PaymentType})}
                >
                  <option value="">Tanlang</option>
                  {[PaymentType.CASH, PaymentType.CLICK, PaymentType.TERMINAL].map(type => (
                    <option key={type} value={type}>{type}</option>
                  ))}
               </select>
            </div>

            <div>
               <label className="block text-xs font-semibold text-[#9293A8] uppercase mb-1.5 tracking-wider">Izoh (Ixtiyoriy)</label>
               <textarea 
                  className="w-full bg-white border border-[#EAE8F2] rounded-xl text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none p-2.5 text-sm transition duration-150 placeholder:text-[#9293A8]/60"
                  rows={2}
                  value={formData.note}
                  onChange={e => setFormData({...formData, note: e.target.value})}
               ></textarea>
            </div>

            <button 
              type="submit"
              className="w-full bg-[#7563E8] text-white font-semibold py-3 rounded-xl hover:bg-[#6352d4] transition duration-150 shadow-sm mt-2 flex justify-center items-center gap-2"
            >
               <Send size={18} /> TO'LOV QILISH
            </button>
          </form>
        </div>
      </div>

      {/* History Table */}
      <div className="lg:col-span-2">
        <div className="bg-white rounded-2xl shadow-sm border border-[#EAE8F2] overflow-hidden">
           <div className="bg-[#F0EDFF]/50 px-6 py-4 border-b border-[#EAE8F2] flex justify-between items-center">
              <h3 className="font-bold text-[#25263A]">Oxirgi To'lovlar</h3>
              <div className="relative hidden sm:block">
                  <input 
                    type="text" 
                    placeholder="Qidirish..." 
                    className="pl-8 pr-4 py-1.5 text-sm bg-white border border-[#EAE8F2] rounded-xl focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 text-[#25263A] outline-none transition duration-150 placeholder:text-[#9293A8]/60"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                  <Search className="absolute left-2.5 top-2.5 text-[#9293A8]" size={14} />
              </div>
           </div>
           
           <div className="overflow-x-auto">
             <table className="w-full text-sm text-left">
               <thead className="bg-[#F0EDFF]/70 text-[#25263A] font-semibold border-b border-[#EAE8F2] uppercase text-xs tracking-wider">
                 <tr>
                   <th className="px-4 py-3.5 w-12 text-center">№</th>
                   <th className="px-4 py-3.5">Sana</th>
                   <th className="px-4 py-3.5">Ism</th>
                   <th className="px-4 py-3.5">Kurs</th>
                   <th className="px-4 py-3.5">Oy</th>
                   <th className="px-4 py-3.5">Admin</th>
                   <th className="px-4 py-3.5">Summa</th>
                   <th className="px-4 py-3.5">Turi</th>
                   <th className="px-4 py-3.5 text-right">Amal</th>
                 </tr>
               </thead>
               <tbody className="divide-y divide-[#EAE8F2]">
                  {(() => {
                    const filtered = payments.filter(p => 
                      p.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                      p.courseName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                      p.teacherName.toLowerCase().includes(searchTerm.toLowerCase())
                    );
                    
                    if (filtered.length === 0) {
                      return (
                        <tr>
                            <td colSpan={9} className="px-4 py-8 text-center text-[#9293A8]">
                                {searchTerm ? "Qidiruv bo'yicha ma'lumot topilmadi" : "Hozircha to'lovlar yo'q"}
                            </td>
                        </tr>
                      );
                    }

                    return filtered.map((p, index) => (
                        <tr key={p.id} className="hover:bg-[#F0EDFF]/30 transition duration-150">
                             <td className="px-4 py-3.5 text-center text-[#9293A8] font-medium">{index + 1}</td>
                             <td className="px-4 py-3.5 text-[#9293A8] whitespace-nowrap">
                                {new Date(p.date).toLocaleTimeString('uz-UZ', {hour: '2-digit', minute:'2-digit'})}
                                <br />
                                <span className="text-xs text-[#9293A8]/80">{new Date(p.date).toLocaleDateString()}</span>
                            </td>
                            <td className="px-4 py-3.5 font-semibold text-[#25263A]">{p.studentName}</td>
                            <td className="px-4 py-3.5">
                                <span className="text-[#25263A] font-medium">{p.courseName}</span>
                                <div className="text-xs text-[#9293A8]">{p.teacherName}</div>
                            </td>
                            <td className="px-4 py-3.5 text-[#25263A] whitespace-nowrap font-medium">
                                {p.month || '-'}
                            </td>
                            <td className="px-4 py-3.5 text-[#25263A] whitespace-nowrap">
                                {p.adminName || '-'}
                            </td>
                            <td className="px-4 py-3.5 font-bold text-[#25263A] whitespace-nowrap">
                                {new Intl.NumberFormat('uz-UZ').format(p.amount)}
                            </td>
                             <td className="px-4 py-3.5">
                                <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold 
                                    ${p.paymentType === PaymentType.CASH ? 'bg-[#DDF8EA] text-[#166534] border border-[#DDF8EA]' : 
                                      p.paymentType === PaymentType.CLICK ? 'bg-[#F0EDFF] text-[#7563E8] border border-[#EAE8F2]' : 
                                      p.paymentType === PaymentType.TERMINAL ? 'bg-[#FFF0DA] text-[#9A3412] border border-[#FFF0DA]' : 'bg-[#F0EDFF] text-[#7563E8]'}`}>
                                    {p.paymentType}
                                </span>
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                                <button 
                                    onClick={() => setSelectedReceipt(p)}
                                    className="bg-[#F0EDFF] text-[#7563E8] hover:bg-[#EAE8F2] p-2 rounded-xl transition duration-150 mr-2 border border-[#EAE8F2]"
                                    title="Chek chiqarish"
                                >
                                    <FileText size={16} />
                                </button>
                                {user.role === Role.SUPER_ADMIN && (
                                    <button 
                                        onClick={() => handleDeletePayment(p.id)}
                                        className="bg-[#FCE5E8] text-[#991B1B] hover:bg-red-100 p-2 rounded-xl transition duration-150 border border-[#FCE5E8]"
                                        title="O'chirish"
                                    >
                                        <span className="font-bold text-lg leading-none">&times;</span>
                                    </button>
                                )}
                            </td>
                        </tr>
                    ));
                  })()}
               </tbody>
             </table>
           </div>
        </div>
      </div>
    </div>
  );
};

export default PaymentForm;
