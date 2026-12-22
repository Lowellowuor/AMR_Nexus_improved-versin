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
      gridStroke: '#352e29',
      axisStroke: '#4a3f38',
      tickText: '#b5a79b',
      tooltipBg: '#241f1c',
      tooltipBorder: '#4a3f38',
      tooltipText: '#f6efe8',
      primaryTeal: '#96ba82',
      criticalRed: '#e88b76',
      warningAmber: '#e6b873',
      successGreen: '#96ba82',
      infoBlue: '#a89bd9',
      mutedSlate: '#a89a8e',
    };
  }

  return {
    gridStroke: '#eae1d8',
    axisStroke: '#d5c9bd',
    tickText: '#6b6159',
    tooltipBg: '#ffffff',
    tooltipBorder: '#dfd5cb',
    tooltipText: '#241e1c',
    primaryTeal: '#4e693f',
    criticalRed: '#b83e26',
    warningAmber: '#b36b22',
    successGreen: '#3d6330',
    infoBlue: '#6c5fa3',
    mutedSlate: '#7a6e66',
  };
}
