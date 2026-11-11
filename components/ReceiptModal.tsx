import React from 'react';
import { Payment } from '../types';
import { X, Printer } from 'lucide-react';

interface ReceiptModalProps {
  payment: Payment | null;
  onClose: () => void;
}

const ReceiptModal: React.FC<ReceiptModalProps> = ({ payment, onClose }) => {
  if (!payment) return null;

  const handlePrint = () => {
    const esc = (value: string) =>
      String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    const printWindow = window.open('', '_blank', 'width=420,height=720');
    if (!printWindow) return;

    const amount = new Intl.NumberFormat('uz-UZ').format(payment.amount);
    const noteRow = payment.note
      ? `<div class="row note"><span>Izoh:</span><span>${esc(payment.note)}</span></div>`
      : '';

    printWindow.document.write(`
      <!doctype html>
      <html lang="uz">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>To'lov Cheki</title>
          <style>
            body { font-family: "Tahoma", "Arial", sans-serif; margin: 0; padding: 20px; color: #111827; -webkit-font-smoothing: antialiased; }
            .card { max-width: 360px; margin: 0 auto; border: 1px dashed #9ca3af; padding: 16px; }
            h2 { margin: 0; text-align: center; }
            .sub { text-align: center; margin: 4px 0 16px; color: #6b7280; font-size: 12px; }
            .row { display: flex; flex-direction: column; margin: 12px 0; }
            .row span:first-child { color: #6b7280; font-size: 11px; text-transform: uppercase; font-weight: 400; }
            .row span:last-child { text-align: left; font-weight: 700; font-size: 14px; margin-top: 2px; }
            .row.note { display: block; }
            .row.note span:last-child { font-weight: 400; }
            .divider { border-top: 1px dashed #374151; margin: 12px 0; }
            .total { display: flex; justify-content: space-between; font-size: 18px; font-weight: 700; }
            .foot { margin-top: 20px; text-align: center; color: #9ca3af; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="card">
            <h2>MAGISTR</h2>
            <p class="sub">O'quv Markazi</p>
            <div class="row"><span>Talaba:</span><span>${esc(payment.studentName)}</span></div>
            <div class="row"><span>Kurs:</span><span>${esc(payment.courseName)}</span></div>
            <div class="row"><span>O'qituvchi:</span><span>${esc(payment.teacherName)}</span></div>
            <div class="row"><span>Davr:</span><span>${esc(payment.month)}</span></div>
            <div class="row"><span>To'lov turi:</span><span>${esc(payment.paymentType)}</span></div>
            <div class="row"><span>Sana:</span><span>${esc(formattedDate)}</span></div>
            <div class="row"><span>Admin:</span><span>${esc(payment.adminName)}</span></div>
            ${noteRow}
            <div class="divider"></div>
            <div class="total"><span>JAMI:</span><span>${amount} so'm</span></div>
            <div class="foot">
              <div>Bizni tanlaganingiz uchun rahmat!</div>
            </div>
          </div>
          <script>
            window.onload = () => {
              window.print();
              window.onafterprint = () => window.close();
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const formattedDate = new Date(payment.date).toLocaleString('uz-UZ', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 print:p-0 print:bg-white print:block print:inset-auto print:static">
      
      {/* Modal Container */}
      <div className="relative bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#EAE8F2] overflow-hidden print:shadow-none print:w-full print:max-w-none">
        
        {/* Header - Hidden on Print */}
        <div className="bg-[#F0EDFF] px-5 py-4 border-b border-[#EAE8F2] flex justify-between items-center print:hidden">
          <h3 className="font-bold text-[#25263A]">To'lov Cheki</h3>
          <div className="flex gap-2">
            <button 
              onClick={handlePrint}
              className="p-2 bg-[#7563E8] text-white rounded-xl hover:bg-[#6352d4] transition duration-150 shadow-sm"
              title="Chop etish"
            >
              <Printer size={18} />
            </button>
            <button 
              onClick={onClose}
              className="p-2 bg-[#EAE8F2] text-[#25263A] rounded-xl hover:bg-[#9293A8]/20 transition duration-150"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Printable Area */}
        <div id="printable-area" className="p-8 bg-white text-[#25263A] font-sans text-sm leading-relaxed border-2 border-dashed border-[#EAE8F2] m-4 rounded-xl print:border-none print:m-0">
          <div className="text-center mb-6">
            <h2 className="text-xl font-black uppercase mb-1 tracking-tight text-[#25263A]">MAGISTR</h2>
            <p className="text-xs text-[#9293A8] uppercase tracking-widest font-semibold">O'quv Markazi</p>
            <div className="w-full h-px bg-[#EAE8F2] my-4"></div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-col">
              <span className="text-[#9293A8] text-[10px] uppercase font-bold">Talaba:</span>
              <span className="font-bold text-base text-[#25263A]">{payment.studentName}</span>
            </div>
            <div className="flex flex-col">
              <span className="text-[#9293A8] text-[10px] uppercase font-bold">Kurs:</span>
              <span className="font-bold text-base text-[#25263A]">{payment.courseName}</span>
            </div>
             <div className="flex flex-col">
              <span className="text-[#9293A8] text-[10px] uppercase font-bold">O'qituvchi:</span>
              <span className="font-bold text-base text-[#25263A]">{payment.teacherName}</span>
            </div>
            <div className="flex flex-col">
              <span className="text-[#9293A8] text-[10px] uppercase font-bold">Davr:</span>
              <span className="font-bold text-base text-[#25263A]">{payment.month}</span>
            </div>
             <div className="flex flex-col">
              <span className="text-[#9293A8] text-[10px] uppercase font-bold">To'lov turi:</span>
              <span className="font-bold text-base text-[#25263A]">{payment.paymentType}</span>
            </div>
             <div className="flex flex-col">
              <span className="text-[#9293A8] text-[10px] uppercase font-bold">Sana:</span>
              <span className="font-bold text-base text-[#25263A]">{formattedDate}</span>
            </div>
            <div className="flex flex-col">
              <span className="text-[#9293A8] text-[10px] uppercase font-bold">Admin:</span>
              <span className="font-bold text-base text-[#25263A]">{payment.adminName}</span>
            </div>
            {payment.note && (
               <div className="flex flex-col mt-2">
                <span className="text-[#9293A8] text-xs font-semibold">Izoh:</span>
                <span className="italic text-[#25263A]">{payment.note}</span>
              </div>
            )}
          </div>

          <div className="w-full h-px bg-[#EAE8F2] my-4 border-t-2 border-dashed"></div>

          <div className="flex justify-between items-center text-lg font-bold text-[#25263A]">
            <span>JAMI:</span>
            <span className="text-[#7563E8]">{new Intl.NumberFormat('uz-UZ').format(payment.amount)} so'm</span>
          </div>

          <div className="mt-8 text-center text-xs text-[#9293A8]">
            <p>Bizni tanlaganingiz uchun rahmat!</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReceiptModal;
