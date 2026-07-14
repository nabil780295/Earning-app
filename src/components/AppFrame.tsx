import React from 'react';
import { Smartphone, Battery, Wifi, Signal } from 'lucide-react';

interface AppFrameProps {
  children: React.ReactNode;
}

export default function AppFrame({ children }: AppFrameProps) {
  // We can show a beautiful simulated mobile frame on large screens, and take full screen on mobile.
  // This provides an incredible app preview inside AI Studio.
  return (
    <div className="min-h-screen bg-[#f5f5f5] flex items-center justify-center p-0 md:p-6 font-sans">
      <div className="w-full max-w-md h-screen md:h-[850px] bg-slate-950 md:rounded-[40px] md:shadow-[0_25px_60px_-15px_rgba(0,0,0,0.15)] overflow-hidden relative border-0 md:border-[12px] border-slate-900 flex flex-col">
        {/* Simulated Mobile Status Bar (Desktop/Frame mode only) */}
        <div className="bg-[#004d39] text-emerald-100 px-6 pt-3 pb-2 flex justify-between items-center text-xs font-mono select-none z-50">
          <span>{new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}</span>
          <div className="flex items-center gap-1.5">
            <Signal size={12} className="text-emerald-300" />
            <Wifi size={12} className="text-emerald-300" />
            <Battery size={14} className="text-emerald-300 rotate-90" />
          </div>
        </div>

        {/* Dynamic Notch (For elegant aesthetic appeal) */}
        <div className="hidden md:block absolute top-3 left-1/2 -translate-x-1/2 w-32 h-4.5 bg-slate-900 rounded-b-xl z-50 pointer-events-none" />

        {/* Main Viewport Container */}
        <div className="flex-1 overflow-y-auto bg-slate-50 flex flex-col relative text-slate-800">
          {children}
        </div>

        {/* Simulated Bottom Indicator Bar */}
        <div className="bg-slate-900 py-2 flex justify-center items-center z-50 select-none">
          <div className="w-28 h-1 bg-slate-700 rounded-full" />
        </div>
      </div>
    </div>
  );
}
