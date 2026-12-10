import React from 'react';

interface BrandLogoProps {
  logoId?: string;
  size?: number;
  accentColor?: string;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  logoId = 'gear',
  size = 28,
  accentColor = '#f26a1b',
  className = '',
}) => {
  if (logoId === 'compass') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M16 4v4M16 8l-7 18M16 8l7 18M10.5 20h11"
          stroke={accentColor}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="9" r="2.5" fill={accentColor} />
      </svg>
    );
  }

  if (logoId === 'turbine') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <circle cx="16" cy="16" r="11" stroke={accentColor} strokeWidth="2.2" />
        <path
          d="M16 16c0-5 4-7 4-9s-4-1-4 4m0 5c5 0 7 4 9 4s1-4-4-4m-5 0c0 5-4 7-4 9s4 1 4-4m0-5c-5 0-7-4-9-4s-1 4 4 4"
          stroke={accentColor}
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="16" cy="16" r="2.6" fill={accentColor} />
      </svg>
    );
  }

  if (logoId === 'shield') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M16 4l9 3.5v7.8c0 6.1-3.8 11.2-9 13.2-5.2-2-9-7.1-9-13.2V7.5L16 4z"
          stroke={accentColor}
          strokeWidth="2.2"
          fill={accentColor}
          fillOpacity="0.16"
        />
        <path
          d="M12.5 14.5l3.5-2 3.5 2v3c0 2.1-1.4 3.9-3.5 4.7-2.1-.8-3.5-2.6-3.5-4.7v-3z"
          fill={accentColor}
        />
      </svg>
    );
  }

  // Default mechanical gear
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M14.2 4.5h3.6l.7 2.5a7.5 7.5 0 0 1 2 .8l2.2-1.3 2.5 2.5-1.3 2.2a7.5 7.5 0 0 1 .8 2l2.5.7v3.6l-2.5.7a7.5 7.5 0 0 1-.8 2l1.3 2.2-2.5 2.5-2.2-1.3a7.5 7.5 0 0 1-2 .8l-.7 2.5h-3.6l-.7-2.5a7.5 7.5 0 0 1-2-.8l-2.2 1.3-2.5-2.5 1.3-2.2a7.5 7.5 0 0 1-.8-2l-2.5-.7v-3.6l2.5-.7a7.5 7.5 0 0 1 .8-2L6.8 9l2.5-2.5 2.2 1.3a7.5 7.5 0 0 1 2-.8l.7-2.5Z"
        fill={accentColor}
        fillOpacity="0.18"
        stroke={accentColor}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="16" r="3.8" stroke={accentColor} strokeWidth="2.2" />
    </svg>
  );
};
