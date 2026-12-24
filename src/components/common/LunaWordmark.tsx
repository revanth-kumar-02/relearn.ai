import React from 'react';

interface LunaWordmarkProps {
  className?: string;
  height?: number;
}

/**
 * Connected handwritten script wordmark for Luna.
 * Uses `currentColor` for automatic light/dark contrast and crisp vector scaling.
 */
export const LunaWordmark: React.FC<LunaWordmarkProps> = ({
  className = '',
  height = 28,
}) => {
  const width = Math.round((224 / 88) * height);

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 224 88"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Luna"
      className={`inline-block shrink-0 select-none ${className}`}
    >
      {/* Capital L with entry crossbar, upper loop, lower-left loop, and connector to u */}
      <path
        d="M 27 37 C 37 40, 48 36, 56 27 C 64 18, 64 9, 57 8 C 49 7, 43 19, 38 38 L 28 65 C 24 75, 13 77, 12 69 C 11 61, 20 57, 30 62 C 42 68, 55 67, 65 55"
        stroke="currentColor"
        strokeWidth="10.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Connected u */}
      <path
        d="M 65 55 L 72 39 C 68 54, 68 65, 76 66 C 84 67, 92 56, 98 39 C 95 54, 95 65, 103 65 C 109 65, 114 59, 119 50"
        stroke="currentColor"
        strokeWidth="10.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Connected n */}
      <path
        d="M 119 50 L 124 39 L 116 64 M 120 52 C 127 39, 138 35, 144 40 C 149 44, 145 55, 143 61 C 142 65, 146 67, 152 63 C 156 60, 160 55, 163 49"
        stroke="currentColor"
        strokeWidth="10.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Connected a with upward exit flick */}
      <path
        d="M 190 43 C 185 37, 174 36, 167 44 C 160 52, 160 64, 168 66 C 176 68, 185 58, 191 42 C 187 55, 187 65, 195 66 C 201 66, 207 60, 211 52"
        stroke="currentColor"
        strokeWidth="10.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export default LunaWordmark;
