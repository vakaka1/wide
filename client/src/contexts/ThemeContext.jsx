import React, { createContext, useContext, useState, useEffect } from 'react';

const ThemeContext = createContext();

export const themes = [
  { id: 'lavender', name: 'Lavender Mist', primary: '#9181E2', purple: '#B5A8F2' },
  { id: 'mint', name: 'Mint Fresh', primary: '#6BD0B3', purple: '#8ADBC5' },
  { id: 'peach', name: 'Soft Peach', primary: '#FFB399', purple: '#FFD1C2' },
  { id: 'ocean', name: 'Ocean Breeze', primary: '#79B8D1', purple: '#9DCDE0' },
  { id: 'dark', name: 'Deep Night', primary: '#A799FF', purple: '#C8BFFF' },
];

const updateFavicon = (primary, purple) => {
  const svg = `
    <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="wideGradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${primary}"/>
          <stop offset="100%" stop-color="${purple}"/>
        </linearGradient>
      </defs>
      <rect x="48" y="48" width="416" height="416" rx="96" fill="url(#wideGradient)"/>
      <path d="M120 160 L170 352 L256 220 L342 352 L392 160" fill="none" stroke="#FFFFFF" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="170" cy="352" r="16" fill="#FFFFFF"/>
      <circle cx="256" cy="220" r="16" fill="#FFFFFF"/>
      <circle cx="342" cy="352" r="16" fill="#FFFFFF"/>
      <line x1="170" y1="352" x2="256" y2="220" stroke="#FFFFFF" stroke-width="8" opacity="0.35"/>
      <line x1="256" y1="220" x2="342" y2="352" stroke="#FFFFFF" stroke-width="8" opacity="0.35"/>
    </svg>
  `.trim();

  const encodedSvg = encodeURIComponent(svg);
  const dataUri = `data:image/svg+xml,${encodedSvg}`;
  
  let link = document.querySelector("link[rel~='icon']");
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.getElementsByTagName('head')[0].appendChild(link);
  }
  link.href = dataUri;
  link.type = 'image/svg+xml';
};

export const ThemeProvider = ({ children }) => {
  const [currentTheme, setCurrentTheme] = useState(() => {
    return localStorage.getItem('theme') || 'lavender';
  });

  useEffect(() => {
    // Remove previous theme classes
    themes.forEach(theme => {
      document.body.classList.remove(`theme-${theme.id}`);
    });
    
    // Add current theme class
    const themeObj = themes.find(t => t.id === currentTheme);
    if (themeObj) {
      document.body.classList.add(`theme-${currentTheme}`);
      updateFavicon(themeObj.primary, themeObj.purple);
    }
    
    localStorage.setItem('theme', currentTheme);
  }, [currentTheme]);

  const setTheme = (themeId) => {
    if (themes.find(t => t.id === themeId)) {
      setCurrentTheme(themeId);
    }
  };

  return (
    <ThemeContext.Provider value={{ currentTheme, setTheme, themes }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
