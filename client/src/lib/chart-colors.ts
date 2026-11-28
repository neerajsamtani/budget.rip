const nordicChartColors = {
  primary: '#5B82C4',    // Nordic Blue
  success: '#059669',    // Success Green
  progress: '#7C3AED',   // Progress Purple
  warning: '#D97706',    // Warning Amber
  neutral: '#64748B',    // Neutral Slate
  error: '#DC2626',      // Error Red
};

// Categories take these in alphabetical order, so warm and cool hues alternate and there is only one amber;
// neighbouring categories (Rent, Shopping, Groceries, Travel) stack next to each other in the charts
export const chartColorSequence = [
  nordicChartColors.primary,
  nordicChartColors.success,
  nordicChartColors.progress,
  nordicChartColors.warning,
  '#0891B2',  // Cyan
  nordicChartColors.error,
  nordicChartColors.neutral,
  '#65A30D',  // Lime
  '#DB2777',  // Pink
  '#4338CA',  // Indigo
  '#0D9488',  // Teal
  '#EA580C',  // Orange
  '#0284C7',  // Sky
  '#A16207',  // Ochre
];
