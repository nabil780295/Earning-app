import React from 'react';
import { Task } from '../types';
import { Calendar, Tag, ShieldCheck, Clock, ArrowRight } from 'lucide-react';

interface TaskCardProps {
  key?: string;
  task: Task;
  onSelect: (task: Task) => void;
}

export default function TaskCard({ task, onSelect }: TaskCardProps) {
  // Category colors map with elegant editorial palette
  const getCategoryColor = (category: string) => {
    switch (category?.toLowerCase()) {
      case 'social':
        return 'bg-blue-50/50 text-blue-800 border-blue-100';
      case 'review':
        return 'bg-amber-50/50 text-amber-800 border-amber-100';
      case 'survey':
        return 'bg-purple-50/50 text-purple-800 border-purple-100';
      case 'youtube':
        return 'bg-red-50/50 text-red-800 border-red-100';
      default:
        return 'bg-[#006a4e]/5 text-[#006a4e] border-[#006a4e]/10';
    }
  };

  return (
    <div 
      onClick={() => onSelect(task)}
      className="bg-white rounded-2xl border border-gray-100 shadow-xs hover:shadow-md transition-all duration-300 p-5 flex flex-col justify-between cursor-pointer group hover:border-[#006a4e]"
    >
      <div>
        {/* Card Header: Category & Payout */}
        <div className="flex items-center justify-between mb-3">
          <span className={`text-[10px] uppercase tracking-wider font-extrabold px-2.5 py-1 rounded-lg border ${getCategoryColor(task.category)}`}>
            {task.category}
          </span>
          <div className="flex items-center bg-[#006a4e]/5 text-[#006a4e] px-3 py-1 rounded-xl border border-[#006a4e]/10">
            <span className="text-xs font-bold text-[#f42a41] mr-0.5">৳</span>
            <span className="text-base font-black tracking-tight">{task.amount}</span>
          </div>
        </div>

        {/* Card Title */}
        <h3 className="font-serif italic font-bold text-gray-900 text-lg leading-snug group-hover:text-[#006a4e] transition-colors line-clamp-2 mb-2">
          {task.title}
        </h3>

        {/* Card Description */}
        <p className="text-xs text-gray-500 line-clamp-2 mb-4 leading-relaxed font-sans font-normal">
          {task.description}
        </p>
      </div>

      {/* Card Footer: Metadata */}
      <div className="pt-4 border-t border-gray-50 flex items-center justify-between mt-auto">
        <div className="flex items-center text-gray-400 gap-1.5 text-xs">
          <Calendar size={13} className="text-gray-400" />
          <span className="truncate max-w-[120px] font-medium text-[11px]">Until {task.deadline}</span>
        </div>
        
        <div className="flex items-center text-[#006a4e] font-bold text-xs gap-1 opacity-0 group-hover:opacity-100 transition-all transform translate-x-2 group-hover:translate-x-0">
          <span>Apply</span>
          <ArrowRight size={13} />
        </div>
      </div>
    </div>
  );
}
