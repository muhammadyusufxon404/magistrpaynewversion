import React, { useState } from 'react';
import { User, Role } from '../types';
import { Lock, ArrowLeft } from 'lucide-react';

interface LoginProps {
  onLogin: (user: User) => void;
  onCancel: () => void;
}

const Login: React.FC<LoginProps> = ({ onLogin, onCancel }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Hardcoded credentials per requirements
    if (username === 'yusupov' && password === '0047') {
      const superAdmin: User = {
        id: 'super_admin_1',
        username: 'yusupov',
        name: 'Super Admin',
        role: Role.SUPER_ADMIN
      };
      onLogin(superAdmin);
    } else {
      setError("Login yoki parol noto'g'ri!");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F5F3FF] p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-[#EAE8F2] w-full max-w-md p-8 relative">
        <button 
            onClick={onCancel}
            className="absolute top-4 left-4 text-[#9293A8] hover:text-[#7563E8] flex items-center gap-1 text-sm font-medium transition duration-150"
        >
            <ArrowLeft size={16} /> Ortga
        </button>

        <div className="flex flex-col items-center mb-8 mt-4">
            <div className="bg-[#F0EDFF] p-4 rounded-2xl mb-4 text-[#7563E8]">
                <Lock size={32} />
            </div>
            <h2 className="text-2xl font-bold text-[#25263A]">Super Admin Kirish</h2>
            <p className="text-[#9293A8] text-sm mt-1">Tizimni to'liq boshqarish uchun kiring</p>
        </div>

        {error && (
            <div className="bg-[#FCE5E8] text-[#991B1B] p-3 rounded-xl mb-4 text-sm text-center font-medium border border-[#FCE5E8]">
                {error}
            </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[#25263A] mb-1.5">Login</label>
            <input
              type="text"
              className="w-full bg-white border border-[#EAE8F2] rounded-xl p-3 text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
              placeholder="Foydalanuvchi nomi"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-[#25263A] mb-1.5">Parol</label>
            <input
              type="password"
              className="w-full bg-white border border-[#EAE8F2] rounded-xl p-3 text-[#25263A] focus:border-[#7563E8] focus:ring-2 focus:ring-[#7563E8]/20 outline-none transition duration-150 placeholder:text-[#9293A8]/60"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="w-full bg-[#7563E8] text-white font-semibold py-3 rounded-xl hover:bg-[#6352d4] transition duration-200 mt-2 shadow-sm"
          >
            KIRISH
          </button>
        </form>
      </div>
    </div>
  );
};

export default Login;
