import type { PublicSettings } from '../types';

export const BOOTSTRAP_ADMIN_EMAIL = 'solankidhruv7980@gmail.com';

export const DEFAULT_SETTINGS: PublicSettings = {
  appName: 'ME Diploma Notes',
  subtitle: 'Diploma Mechanical Engineering Notes',
  logoId: 'gear',
  themePreset: 'navy-orange',
  headerColor: '#12213a',
  accentColor: '#f26a1b',
  appBg: 'default',
  chatBg: 'default',
  noticeBanner: '',
};

export interface ThemePreset {
  id: string;
  label: string;
  headerColor: string;
  accentColor: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  { id: 'navy-orange', label: 'नेवी ऑरेंज', headerColor: '#12213a', accentColor: '#f26a1b' },
  { id: 'royal-blue', label: 'रॉयल नीला', headerColor: '#1e3a8a', accentColor: '#3b82f6' },
  { id: 'emerald', label: 'एमराल्ड हरा', headerColor: '#064e3b', accentColor: '#10b981' },
  { id: 'purple', label: 'शाही बैंगनी', headerColor: '#4c1d95', accentColor: '#a855f7' },
  { id: 'rose', label: 'रोज़ मैरून', headerColor: '#881337', accentColor: '#e11d48' },
  { id: 'slate', label: 'डार्क स्लेट', headerColor: '#0f172a', accentColor: '#06b6d4' },
];

export const ACCENT_SWATCHES = [
  '#f26a1b',
  '#2563eb',
  '#10b981',
  '#d97706',
  '#dc2626',
  '#0891b2',
  '#9333ea',
];

export interface BgPreset {
  id: string;
  label: string;
  imageUrl?: string;
  cssStyle?: string;
  isDarkSurface?: boolean;
}

export const BG_PRESETS: BgPreset[] = [
  {
    id: 'twilight_mountain',
    label: 'ट्वाइलाइट माउंटेन',
    imageUrl: './src/assets/images/bg_twilight_mountain_1796861270307.jpg',
    isDarkSurface: true,
  },
  {
    id: 'mechanical_blueprint',
    label: 'मैकेनिकल ब्लूप्रिंट',
    imageUrl: './src/assets/images/bg_mechanical_blueprint_1796861270876.jpg',
    isDarkSurface: false,
  },
  {
    id: 'carbon_steel',
    label: 'कार्बन स्टील',
    imageUrl: './src/assets/images/bg_carbon_steel_1796861271089.jpg',
    isDarkSurface: true,
  },
  {
    id: 'pastel_silk',
    label: 'पेस्टल सिल्क वेव्स',
    imageUrl: './src/assets/images/bg_pastel_silk_1796861270360.jpg',
    isDarkSurface: false,
  },
  {
    id: 'sunlight_study',
    label: 'सनलाइट स्टडी',
    cssStyle: 'linear-gradient(135deg, #fdf6e9 0%, #f5e6cc 50%, #edd7b4 100%)',
    isDarkSurface: false,
  },
  {
    id: 'hexa_tech',
    label: 'हेक्सा टेक्निकल',
    cssStyle:
      'radial-gradient(circle at 20% 20%, rgba(242,106,27,0.08) 0%, transparent 45%), linear-gradient(160deg, #0f172a 0%, #1e293b 100%)',
    isDarkSurface: true,
  },
];

export function resolveBgStyle(bgValue: string): {
  backgroundImage?: string;
  backgroundSize?: string;
  backgroundPosition?: string;
} {
  if (!bgValue || bgValue === 'default') return {};
  const preset = BG_PRESETS.find((p) => p.id === bgValue);
  if (preset?.imageUrl) {
    return {
      backgroundImage: `url(${preset.imageUrl})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  if (preset?.cssStyle) {
    return {
      backgroundImage: preset.cssStyle,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  if (
    bgValue.startsWith('https://') ||
    bgValue.startsWith('/') ||
    bgValue.startsWith('./') ||
    bgValue.startsWith('src/')
  ) {
    return {
      backgroundImage: `url(${bgValue})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  return {};
}
