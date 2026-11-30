export interface ChartThemePalette {
  gridStroke: string;
  axisStroke: string;
  tickText: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  primaryTeal: string;
  criticalRed: string;
  warningAmber: string;
  successGreen: string;
  infoBlue: string;
  mutedSlate: string;
}

export function getChartTheme(theme: 'dark' | 'light'): ChartThemePalette {
  if (theme === 'dark') {
    return {
      gridStroke: '#1e2e4a',
      axisStroke: '#2c4166',
      tickText: '#94a3b8',
      tooltipBg: '#111d31',
      tooltipBorder: '#2c4166',
      tooltipText: '#f1f5f9',
      primaryTeal: '#2dd4bf',
      criticalRed: '#f87171',
      warningAmber: '#fbbf24',
      successGreen: '#4ade80',
      infoBlue: '#38bdf8',
      mutedSlate: '#94a3b8',
    };
  }

  return {
    gridStroke: '#e2e8f0',
    axisStroke: '#cbd5e1',
    tickText: '#475569',
    tooltipBg: '#ffffff',
    tooltipBorder: '#cbd5e1',
    tooltipText: '#0f172a',
    primaryTeal: '#0d9488',
    criticalRed: '#b91c1c',
    warningAmber: '#b45309',
    successGreen: '#15803d',
    infoBlue: '#0369a1',
    mutedSlate: '#64748b',
  };
}
