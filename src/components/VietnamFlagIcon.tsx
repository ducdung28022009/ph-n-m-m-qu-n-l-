import React from 'react';

interface VietnamFlagIconProps {
  className?: string;
}

export const VietnamFlagIcon: React.FC<VietnamFlagIconProps> = ({
  className = 'w-5 h-3.5',
}) => {
  return (
    <svg
      viewBox="0 0 30 20"
      aria-hidden="true"
      className={`inline-block shrink-0 rounded-[2px] border ${className}`}
      style={{ backgroundColor: '#da251d', borderColor: '#cbd5e1' }}
    >
      <rect width="30" height="20" fill="#da251d" />
      <polygon
        fill="#ffff00"
        points="15,3.2 16.55,8.05 21.65,8.05 17.52,11.05 19.1,15.9 15,12.9 10.9,15.9 12.48,11.05 8.35,8.05 13.45,8.05"
      />
    </svg>
  );
};
