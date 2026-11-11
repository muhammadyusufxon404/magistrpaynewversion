import React, { useState } from 'react';
import Layout from './components/Layout';
import PaymentForm from './components/PaymentForm';
import AdminPanel from './components/AdminPanel';
import Login from './components/Login';
import { User, Role } from './types';

const DEFAULT_ADMIN: User = {
  id: 'default_admin',
  username: 'kassir',
  name: 'Kassir',
  role: Role.ADMIN
};

function App() {
  // Initialize directly with DEFAULT_ADMIN to prevent null during first render
  const [user, setUser] = useState<User | null>(DEFAULT_ADMIN);
  const [currentView, setCurrentView] = useState<'payment' | 'admin' | 'login'>('payment');

  const handleSuperAdminLogin = (u: User) => {
    setUser(u);
    setCurrentView('admin');
  };

  const handleLogout = () => {
    // Reset to default ordinary admin
    setUser(DEFAULT_ADMIN);
    setCurrentView('payment');
  };

  const navigateTo = (view: 'payment' | 'admin') => {
      // Security check
      if (view === 'admin' && user?.role !== Role.SUPER_ADMIN) {
          setCurrentView('login');
      } else {
          setCurrentView(view);
      }
  };

  if (currentView === 'login') {
      return (
          <Login 
            onLogin={handleSuperAdminLogin} 
            onCancel={() => setCurrentView('payment')} 
          />
      );
  }

  // Safety check, though user should be initialized
  if (!user) {
      return (
          <div className="min-h-screen flex items-center justify-center bg-[#F5F3FF]">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#7563E8]"></div>
          </div>
      );
  }

  return (
    <Layout 
        user={user} 
        onLogout={user.role === Role.SUPER_ADMIN ? handleLogout : () => setCurrentView('login')} 
        onNavigate={navigateTo}
        currentView={currentView}
    >
        {currentView === 'admin' && user.role === Role.SUPER_ADMIN ? (
            <AdminPanel />
        ) : (
            <PaymentForm user={user} />
        )}
    </Layout>
  );
}

export default App;
