import React from 'react';

const LoadingSpinner: React.FC = () => {
  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center">
      <div className="bg-white p-6 rounded-2xl shadow-xl border border-[#EAE8F2] flex flex-col items-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#7563E8] mb-4"></div>
        <p className="text-[#25263A] font-medium text-sm">Iltimos kuting...</p>
      </div>
    </div>
  );
};

export default LoadingSpinner;
