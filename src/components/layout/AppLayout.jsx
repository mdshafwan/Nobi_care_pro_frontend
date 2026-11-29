import React from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopHeader from './TopHeader';

export default function AppLayout() {
  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#FAFAF8] font-['Plus_Jakarta_Sans',sans-serif] antialiased text-slate-900 selection:bg-red-600 selection:text-white">
      {/* 1. Left Pinned Floating Sidebar */}
      <Sidebar />

      {/* 2. Main Content Canvas */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Pinned Top Navigation Header */}
        <TopHeader />

        {/* Dedicated Smooth Scrollable Container */}
        <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden p-4 md:p-6 lg:p-8">
          <div className="max-w-[1600px] w-full mx-auto pb-12">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}