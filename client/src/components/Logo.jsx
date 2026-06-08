import React from 'react';

const Logo = ({ className, size = 36 }) => {
  return (
    <svg 
      width={size} 
      height={size} 
      viewBox="0 0 512 512" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <defs>
        <linearGradient id="wideGradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--accent-primary)" />
          <stop offset="100%" stopColor="var(--accent-purple)" />
        </linearGradient>
      </defs>

      {/* Background */}
      <rect x="48" y="48" width="416" height="416" rx="96" fill="url(#wideGradient)"/>

      {/* Stylized W */}
      <path
        d="M120 160
           L170 352
           L256 220
           L342 352
           L392 160"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="34"
        strokeLinecap="round"
        strokeLinejoin="round"/>

      {/* Collaboration nodes */}
      <circle cx="170" cy="352" r="16" fill="#FFFFFF"/>
      <circle cx="256" cy="220" r="16" fill="#FFFFFF"/>
      <circle cx="342" cy="352" r="16" fill="#FFFFFF"/>

      {/* Connection lines */}
      <line x1="170" y1="352" x2="256" y2="220"
            stroke="#FFFFFF" strokeWidth="8" strokeOpacity="0.35"/>
      <line x1="256" y1="220" x2="342" y2="352"
            stroke="#FFFFFF" strokeWidth="8" strokeOpacity="0.35"/>
    </svg>
  );
};

export default Logo;
