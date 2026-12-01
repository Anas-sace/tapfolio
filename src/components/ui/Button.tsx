import React from 'react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'mint';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-medium rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6558D9]/40 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]',
          variant === 'primary' &&
            'bg-[#6558D9] text-white hover:bg-[#574BC5] shadow-sm shadow-[#6558D9]/15',
          variant === 'secondary' &&
            'bg-[#3285E8] text-white hover:bg-[#2774D1] shadow-sm shadow-[#3285E8]/15',
          variant === 'mint' &&
            'bg-[#35B99B] text-white hover:bg-[#2CA388] shadow-sm shadow-[#35B99B]/15',
          variant === 'outline' &&
            'bg-white text-[#202234] border border-[#E2E5F0] hover:bg-[#F8F9FC] hover:border-[#CFD4E6]',
          variant === 'ghost' &&
            'bg-transparent text-[#5B607A] hover:text-[#202234] hover:bg-[#F0F2F8]',
          variant === 'danger' &&
            'bg-red-600 text-white hover:bg-red-700 shadow-sm',
          size === 'sm' && 'min-h-[36px] px-3.5 py-1.5 text-xs',
          size === 'md' && 'min-h-[42px] px-5 py-2.5 text-sm',
          size === 'lg' && 'min-h-[48px] px-6 py-3 text-sm',
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
