import React from 'react';
import { User, Role } from '../types';
import { LogOut } from 'lucide-react';

interface LayoutProps {
  children: React.ReactNode;
  user: User | null;
  onLogout: () => void;
  onNavigate: (view: 'payment' | 'admin') => void;
  currentView: 'payment' | 'admin' | 'login';
}

const Layout: React.FC<LayoutProps> = ({ children, user, onLogout, onNavigate, currentView }) => {
  return (
    <div className="min-h-screen flex flex-col bg-[#F5F3FF]">
      <header className="bg-white border-b border-[#EAE8F2] shadow-sm print:hidden">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => onNavigate('payment')}>
             <div className="bg-[#7563E8] h-8 w-8 rounded-xl flex items-center justify-center font-bold text-white shadow-sm">M</div>
             <h1 className="text-xl font-bold tracking-tight text-[#25263A]">MAGISTR <span className="text-[#8B7CF0] font-normal">CRM</span></h1>
          </div>
          
          <div className="flex items-center gap-4">
             {user?.role === Role.SUPER_ADMIN && (
                <nav className="hidden md:flex gap-1 bg-[#F0EDFF] p-1 rounded-xl border border-[#EAE8F2]">
                   <button 
                    onClick={() => onNavigate('payment')}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition duration-150 ${currentView === 'payment' ? 'bg-[#7563E8] text-white shadow-sm' : 'text-[#9293A8] hover:text-[#25263A]'}`}
                   >
                     To'lovlar
                   </button>
                   <button 
                    onClick={() => onNavigate('admin')}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition duration-150 ${currentView === 'admin' ? 'bg-[#7563E8] text-white shadow-sm' : 'text-[#9293A8] hover:text-[#25263A]'}`}
                   >
                     Boshqaruv
                   </button>
                </nav>
             )}

             {user ? (
                 <div className="flex items-center gap-4">
                    <span className="text-sm text-[#9293A8] hidden sm:block">
                        {user.role === Role.SUPER_ADMIN ? 'Super Admin' : 'Admin'}: <span className="text-[#25263A] font-semibold">{user.username}</span>
                    </span>
                    <button 
                        onClick={onLogout}
                        className="p-2 hover:bg-[#FCE5E8] rounded-xl transition duration-150 text-[#9293A8] hover:text-[#991B1B]"
                        title="Chiqish"
                    >
                        <LogOut size={20} />
                    </button>
                 </div>
             ) : (
                <div className="text-sm text-[#9293A8] italic">
                    Mehmon rejimi
                </div>
             )}
          </div>
        </div>
      </header>

      <main className="flex-1 container mx-auto px-4 py-8">
        {children}
      </main>

      <footer className="bg-white border-t border-[#EAE8F2] py-4 text-center text-sm text-[#9293A8] print:hidden">
        &copy; {new Date().getFullYear()} Magistr O'quv Markazi
      </footer>
    </div>
  );
};

export default Layout;
