import React, { useRef, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ScatterChart,
  Scatter,
  ZAxis,
  ComposedChart,
  RadialBarChart,
  RadialBar,
  FunnelChart,
  Funnel,
  Treemap,
  LabelList,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  TrendingUp,
  BarChart3,
  PieChart as PieIcon,
  Activity,
  Table as TableIcon,
  Download,
  Maximize2,
  X,
  Copy,
  Check,
  Sparkles,
  Layers,
  Radar as RadarIcon,
  ScatterChart as ScatterIcon,
  Filter,
  LayoutGrid,
  Gauge,
  Grid3X3,
  ImageDown,
  AlignLeft,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';

export type SupportedChartType =
  | 'line'
  | 'bar'
  | 'horizontalBar'
  | 'stackedBar'
  | 'area'
  | 'stackedArea'
  | 'pie'
  | 'donut'
  | 'radar'
  | 'scatter'
  | 'bubble'
  | 'composed'
  | 'radial'
  | 'gauge'
  | 'funnel'
  | 'treemap'
  | 'waterfall'
  | 'heatmap'
  | 'kpi'
  | 'table';

export interface ChartMetric {
  key: string;
  name: string;
  color?: string;
  chartAs?: 'bar' | 'line' | 'area';
}

export interface KpiCardItem {
  label: string;
  value: string | number;
  delta?: string;
  positive?: boolean;
  subtitle?: string;
}

export interface ChartDataPayload {
  type?: SupportedChartType;
  title?: string;
  description?: string;
  xAxisKey?: string;
  yAxisKey?: string;
  zAxisKey?: string;
  unit?: string;
  centerLabel?: string;
  centerValue?: string;
  metrics?: ChartMetric[];
  kpis?: KpiCardItem[];
  data: Record<string, any>[];
  summary?: {
    total?: string | number;
    moyenne?: string | number;
    mediane?: string | number;
    min?: string | number;
    max?: string | number;
    croissance?: string;
    pointFort?: string;
    [key: string]: any;
  };
}

export interface ChartGridPayload {
  title?: string;
  subtitle?: string;
  charts: ChartDataPayload[];
}

const DEFAULT_COLORS = [
  '#6366f1', // Indigo
  '#10b981', // Emerald
  '#38bdf8', // Sky
  '#f59e0b', // Amber
  '#ec4899', // Pink
  '#8b5cf6', // Violet
  '#14b8a6', // Teal
  '#f43f5e', // Rose
];

const formatCompactNumber = (v: unknown): string => {
  if (typeof v !== 'number' || Number.isNaN(v)) return String(v ?? '');
  const abs = Math.abs(v);
  if (abs >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}G`;
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[#0b0d14]/95 backdrop-blur-md p-3 rounded-xl border border-white/15 shadow-2xl text-xs z-50 min-w-[150px]">
        {(label !== undefined && label !== '') && (
          <p className="font-semibold text-white mb-1.5 pb-1 border-b border-white/10">{label}</p>
        )}
        <div className="space-y-1">
          {payload.map((entry: any, index: number) => {
            const rawVal = entry.value;
            const val =
              typeof rawVal === 'number'
                ? rawVal.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
                : rawVal;
            const entryColor = entry.color || entry.fill || DEFAULT_COLORS[index % DEFAULT_COLORS.length];
            return (
              <div key={`item-${index}`} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-gray-300">
                  <svg width="10" height="10" className="shrink-0">
                    <circle cx="5" cy="5" r="4" fill={entryColor} />
                  </svg>
                  {entry.name || entry.dataKey}:
                </span>
                <span className="font-mono font-bold text-white">{val}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  return null;
};

const TreemapCustomCell = (props: any) => {
  const { x, y, width, height, index, name, value } = props;
  if (!width || !height || width < 4 || height < 4) return null;
  const fill = DEFAULT_COLORS[(index || 0) % DEFAULT_COLORS.length];
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={8}
        ry={8}
        fill={fill}
        fillOpacity={0.85}
        stroke="#09090d"
        strokeWidth={2}
      />
      {width > 56 && height > 34 && (
        <text
          x={x + 10}
          y={y + 20}
          fill="#ffffff"
          fontSize={11}
          fontWeight={600}
        >
          {String(name || '').slice(0, Math.max(4, Math.floor(width / 8)))}
        </text>
      )}
      {width > 56 && height > 50 && value !== undefined && (
        <text
          x={x + 10}
          y={y + 36}
          fill="#e2e8f0"
          fontSize={10}
          fontFamily="monospace"
        >
          {formatCompactNumber(Number(value))}
        </text>
      )}
    </g>
  );
};

export const DataChartRenderer: React.FC<{
  payload: ChartDataPayload;
  compact?: boolean;
}> = ({ payload, compact = false }) => {
  const initialType: SupportedChartType = payload.type || 'line';
  const [chartType, setChartType] = useState<SupportedChartType>(initialType);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const chartContainerRef = useRef<HTMLDivElement>(null);

  const rawData = Array.isArray(payload.data) ? payload.data : [];
  const kpiItems = Array.isArray(payload.kpis) ? payload.kpis : [];
  if (!rawData.length && !kpiItems.length) return null;

  const keys = rawData.length ? Object.keys(rawData[0] || {}) : [];
  const xAxisKey = payload.xAxisKey || keys[0] || 'name';

  const metrics: ChartMetric[] =
    payload.metrics && payload.metrics.length > 0
      ? payload.metrics
      : keys
          .filter((k) => k !== xAxisKey && typeof rawData[0]?.[k] === 'number')
          .map((k, idx) => ({
            key: k,
            name: k.charAt(0).toUpperCase() + k.slice(1),
            color: DEFAULT_COLORS[idx % DEFAULT_COLORS.length],
          }));

  const activeMetrics: ChartMetric[] =
    metrics.length > 0
      ? metrics
      : [
          {
            key: keys[1] || keys[0] || 'value',
            name: keys[1] || 'Valeur',
            color: DEFAULT_COLORS[0],
          },
        ];

  const primaryMetric = activeMetrics[0]?.key;
  const numericValues = rawData
    .map((d) => Number(d[primaryMetric]))
    .filter((n) => !Number.isNaN(n));

  const computedTotal = numericValues.length ? numericValues.reduce((a, b) => a + b, 0) : null;
  const computedAvg = numericValues.length ? computedTotal! / numericValues.length : null;
  const computedMax = numericValues.length ? Math.max(...numericValues) : null;

  const handleExportCSV = () => {
    if (!rawData.length) return;
    const headers = [xAxisKey, ...activeMetrics.map((m) => m.key)].join(',');
    const rows = rawData.map((row) =>
      [`"${row[xAxisKey] ?? ''}"`, ...activeMetrics.map((m) => `"${row[m.key] ?? ''}"`)].join(',')
    );
    const csvContent = [headers, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tchoumi_graphique_${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyJSON = () => {
    navigator.clipboard.writeText(JSON.stringify(rawData.length ? rawData : kpiItems, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportPNG = () => {
    const container = chartContainerRef.current;
    if (!container) return;
    const svgEl = container.querySelector('svg.recharts-surface') || container.querySelector('svg');
    if (!svgEl) return;

    const rect = svgEl.getBoundingClientRect();
    const width = Math.max(800, Math.round((rect.width || 680) * 2));
    const height = Math.max(460, Math.round((rect.height || 300) * 2));

    const cloned = svgEl.cloneNode(true) as SVGSVGElement;
    cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cloned.setAttribute('width', String(width));
    cloned.setAttribute('height', String(height));

    const svgData = new XMLSerializer().serializeToString(cloned);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const padTop = 70;
      const canvas = document.createElement('canvas');
      canvas.width = width + 48;
      canvas.height = height + padTop + 36;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#09090d';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 24px Inter, system-ui, sans-serif';
        ctx.fillText(payload.title || 'Tchoumi IA · Graphique Statistique', 24, 38);

        if (payload.description) {
          ctx.fillStyle = '#9ca3af';
          ctx.font = '14px Inter, system-ui, sans-serif';
          ctx.fillText(payload.description.slice(0, 90), 24, 60);
        }

        ctx.drawImage(img, 24, padTop, width, height);

        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = `tchoumi_chart_${Date.now()}.png`;
        link.click();
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const renderChartGraphic = (sizeMode: 'compact' | 'normal' | 'fullscreen' = 'normal') => {
    const heightClass =
      sizeMode === 'fullscreen'
        ? 'h-[450px]'
        : sizeMode === 'compact'
          ? 'h-[225px]'
          : 'h-[275px]';

    if (chartType === 'kpi') {
      const cards: KpiCardItem[] =
        kpiItems.length > 0
          ? kpiItems
          : activeMetrics.map((m) => {
              const vals = rawData.map((r) => Number(r[m.key])).filter((n) => !Number.isNaN(n));
              const total = vals.reduce((a, b) => a + b, 0);
              return {
                label: m.name,
                value: `${total.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}${payload.unit ? ` ${payload.unit}` : ''}`,
                subtitle: `${vals.length} périodes`,
              };
            });

      return (
        <div className="space-y-4">
          <div className={cn('grid gap-2.5', cards.length <= 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3')}>
            {cards.map((card, i) => (
              <div
                key={i}
                className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-1.5"
              >
                <span className="text-[11px] font-medium text-gray-400 truncate">{card.label}</span>
                <div className="text-lg sm:text-xl font-bold text-white font-mono tracking-tight">
                  {card.value}
                </div>
                {(card.delta || card.subtitle) && (
                  <div className="flex items-center gap-1.5 text-[11px]">
                    {card.delta && (
                      <span
                        className={cn(
                          'px-1.5 py-0.5 rounded font-semibold',
                          card.positive === false
                            ? 'bg-red-500/15 text-red-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        )}
                      >
                        {card.delta}
                      </span>
                    )}
                    {card.subtitle && <span className="text-gray-500 truncate">{card.subtitle}</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
          {rawData.length > 0 && (
            <div className="w-full h-[175px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={rawData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="kpi-spark-grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                  <XAxis dataKey={xAxisKey} stroke="#6b7280" fontSize={10} tickLine={false} />
                  <YAxis stroke="#6b7280" fontSize={10} tickLine={false} tickFormatter={formatCompactNumber} />
                  <Tooltip content={<CustomTooltip />} />
                  <Area
                    type="monotone"
                    dataKey={primaryMetric}
                    name={activeMetrics[0]?.name || primaryMetric}
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fill="url(#kpi-spark-grad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      );
    }

    if (chartType === 'table') {
      return (
        <div className="overflow-x-auto max-h-[340px] scrollbar-thin">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-white/5 text-indigo-300 font-semibold sticky top-0 backdrop-blur-md">
              <tr>
                <th className="py-2.5 px-3 border-b border-white/10 capitalize">{xAxisKey}</th>
                {activeMetrics.map((m) => (
                  <th key={m.key} className="py-2.5 px-3 border-b border-white/10 text-right">
                    {m.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {rawData.map((row, idx) => (
                <tr key={idx} className="hover:bg-white/[0.03] transition-colors">
                  <td className="py-2 px-3 text-white font-medium">{row[xAxisKey]}</td>
                  {activeMetrics.map((m) => (
                    <td key={m.key} className="py-2 px-3 text-right font-mono text-gray-200">
                      {typeof row[m.key] === 'number'
                        ? row[m.key].toLocaleString('fr-FR', { maximumFractionDigits: 2 })
                        : row[m.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (chartType === 'heatmap') {
      const allNums: number[] = [];
      rawData.forEach((row) => {
        activeMetrics.forEach((m) => {
          const val = Number(row[m.key]);
          if (!Number.isNaN(val)) allNums.push(val);
        });
      });
      const minVal = allNums.length ? Math.min(...allNums) : 0;
      const maxVal = allNums.length ? Math.max(...allNums) : 1;
      const span = maxVal - minVal || 1;

      const cellColorClass = (ratio: number) => {
        if (ratio >= 0.8) return 'bg-indigo-500 text-white';
        if (ratio >= 0.6) return 'bg-indigo-500/75 text-white';
        if (ratio >= 0.4) return 'bg-indigo-500/45 text-indigo-100';
        if (ratio >= 0.2) return 'bg-indigo-500/25 text-indigo-200';
        return 'bg-white/[0.05] text-gray-300';
      };

      return (
        <div className="overflow-x-auto py-1">
          <table className="w-full border-separate border-spacing-1.5 text-xs">
            <thead>
              <tr>
                <th className="text-left text-gray-400 font-medium px-2 py-1">{xAxisKey}</th>
                {activeMetrics.map((m) => (
                  <th key={m.key} className="text-center text-gray-300 font-semibold px-2 py-1">
                    {m.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rawData.map((row, rIdx) => (
                <tr key={rIdx}>
                  <td className="text-white font-medium px-2 py-1.5 whitespace-nowrap">
                    {row[xAxisKey]}
                  </td>
                  {activeMetrics.map((m) => {
                    const num = Number(row[m.key]);
                    const ratio = Number.isNaN(num) ? 0 : (num - minVal) / span;
                    return (
                      <td
                        key={m.key}
                        className={cn(
                          'rounded-lg px-2.5 py-2 text-center font-mono font-semibold transition-transform hover:scale-[1.03]',
                          cellColorClass(ratio)
                        )}
                      >
                        {Number.isNaN(num)
                          ? row[m.key]
                          : num.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (chartType === 'pie' || chartType === 'donut') {
      const pieDataKey = activeMetrics[0]?.key || keys[1];
      const isDonut = chartType === 'donut' || Boolean(payload.centerValue || payload.centerLabel);
      const outerR = sizeMode === 'fullscreen' ? 140 : sizeMode === 'compact' ? 68 : 88;
      const innerR = isDonut ? Math.round(outerR * 0.56) : 0;
      const centerVal =
        payload.centerValue ||
        (computedTotal !== null
          ? `${formatCompactNumber(computedTotal)}${payload.unit ? ` ${payload.unit}` : ''}`
          : undefined);

      return (
        <div className={cn('w-full relative', heightClass)}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Tooltip content={<CustomTooltip />} />
              <Legend
                verticalAlign="bottom"
                height={34}
                wrapperStyle={{ fontSize: '11px', color: '#9ca3af', paddingTop: '6px' }}
              />
              <Pie
                data={rawData}
                dataKey={pieDataKey}
                nameKey={xAxisKey}
                cx="50%"
                cy="48%"
                outerRadius={outerR}
                innerRadius={innerR}
                paddingAngle={isDonut ? 3 : 2}
                label={({ name, percent }) =>
                  sizeMode === 'compact'
                    ? `${((percent || 0) * 100).toFixed(0)}%`
                    : `${name} (${((percent || 0) * 100).toFixed(0)}%)`
                }
                labelLine={false}
              >
                {rawData.map((_, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={DEFAULT_COLORS[index % DEFAULT_COLORS.length]}
                    stroke="#09090d"
                    strokeWidth={2}
                  />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          {isDonut && centerVal && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-7">
              <span className="text-sm sm:text-base font-bold text-white font-mono">
                {centerVal}
              </span>
              {payload.centerLabel && (
                <span className="text-[10px] text-gray-400 max-w-[90px] truncate text-center">
                  {payload.centerLabel}
                </span>
              )}
            </div>
          )}
        </div>
      );
    }

    if (chartType === 'radar') {
      return (
        <div className={cn('w-full', heightClass)}>
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart cx="50%" cy="50%" outerRadius={sizeMode === 'fullscreen' ? '76%' : '68%'} data={rawData}>
              <PolarGrid stroke="#ffffff20" />
              <PolarAngleAxis dataKey={xAxisKey} tick={{ fill: '#cbd5e1', fontSize: 11 }} />
              <PolarRadiusAxis tick={{ fill: '#6b7280', fontSize: 10 }} />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#9ca3af' }} />
              {activeMetrics.map((m, idx) => {
                const color = m.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length];
                return (
                  <Radar
                    key={m.key}
                    name={m.name}
                    dataKey={m.key}
                    stroke={color}
                    fill={color}
                    fillOpacity={0.28}
                    strokeWidth={2}
                  />
                );
              })}
            </RadarChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (chartType === 'scatter' || chartType === 'bubble') {
      const xKey = payload.xAxisKey || keys[0] || 'x';
      const yKey = payload.yAxisKey || activeMetrics[0]?.key || keys[1] || 'y';
      const zKey = payload.zAxisKey || activeMetrics[1]?.key;
      const numericData = rawData.map((row, idx) => ({
        ...row,
        __x: typeof row[xKey] === 'number' ? row[xKey] : idx + 1,
        __y: Number(row[yKey]) || 0,
        __z: zKey ? Number(row[zKey]) || 100 : 120,
      }));

      return (
        <div className={cn('w-full', heightClass)}>
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 12, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" />
              <XAxis type="number" dataKey="__x" name={xKey} stroke="#6b7280" fontSize={11} />
              <YAxis
                type="number"
                dataKey="__y"
                name={yKey}
                stroke="#6b7280"
                fontSize={11}
                tickFormatter={formatCompactNumber}
              />
              {chartType === 'bubble' && <ZAxis type="number" dataKey="__z" range={[60, 480]} name={zKey || 'Taille'} />}
              <Tooltip content={<CustomTooltip />} cursor={{ strokeDasharray: '3 3', stroke: '#ffffff30' }} />
              <Scatter name={payload.title || yKey} data={numericData} fill="#6366f1">
                {numericData.map((_, idx) => (
                  <Cell key={`sc-${idx}`} fill={DEFAULT_COLORS[idx % DEFAULT_COLORS.length]} />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (chartType === 'radial' || chartType === 'gauge') {
      const valKey = activeMetrics[0]?.key || keys[1];
      const radialData = rawData.map((item, idx) => ({
        ...item,
        fill: item.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length],
      }));
      return (
        <div className={cn('w-full', heightClass)}>
          <ResponsiveContainer width="100%" height="100%">
            <RadialBarChart
              cx="50%"
              cy="52%"
              innerRadius="28%"
              outerRadius="92%"
              barSize={sizeMode === 'compact' ? 12 : 16}
              data={radialData}
              startAngle={210}
              endAngle={-30}
            >
              <RadialBar background={{ fill: '#ffffff0d' }} dataKey={valKey} cornerRadius={8} />
              <Legend
                iconSize={9}
                layout="horizontal"
                verticalAlign="bottom"
                wrapperStyle={{ fontSize: '11px', color: '#cbd5e1' }}
              />
              <Tooltip content={<CustomTooltip />} />
            </RadialBarChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (chartType === 'funnel') {
      const valKey = activeMetrics[0]?.key || keys[1];
      const funnelData = rawData.map((item, idx) => ({
        ...item,
        fill: item.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length],
      }));
      return (
        <div className={cn('w-full', heightClass)}>
          <ResponsiveContainer width="100%" height="100%">
            <FunnelChart>
              <Tooltip content={<CustomTooltip />} />
              <Funnel dataKey={valKey} nameKey={xAxisKey} data={funnelData} isAnimationActive>
                <LabelList position="right" fill="#e5e7eb" stroke="none" dataKey={xAxisKey} fontSize={11} />
              </Funnel>
            </FunnelChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (chartType === 'treemap') {
      const valKey = activeMetrics[0]?.key || keys[1];
      const treemapData = rawData.map((row) => ({
        name: String(row[xAxisKey] ?? ''),
        size: Math.max(1, Math.abs(Number(row[valKey]) || 0)),
        value: Number(row[valKey]) || 0,
      }));
      return (
        <div className={cn('w-full', heightClass)}>
          <ResponsiveContainer width="100%" height="100%">
            <Treemap data={treemapData} dataKey="size" aspectRatio={4 / 3} content={<TreemapCustomCell />}>
              <Tooltip content={<CustomTooltip />} />
            </Treemap>
          </ResponsiveContainer>
        </div>
      );
    }

    if (chartType === 'waterfall') {
      const valKey = activeMetrics[0]?.key || keys[1];
      let running = 0;
      const waterfallData = rawData.map((row) => {
        const val = Number(row[valKey]) || 0;
        const isTotal = Boolean(row.isTotal);
        if (isTotal) {
          return {
            [xAxisKey]: row[xAxisKey],
            __offset: 0,
            __delta: running,
            __raw: running,
            __fill: '#6366f1',
          };
        }
        const start = val >= 0 ? running : running + val;
        running += val;
        return {
          [xAxisKey]: row[xAxisKey],
          __offset: Math.max(0, start),
          __delta: Math.abs(val),
          __raw: val,
          __fill: val >= 0 ? '#10b981' : '#f43f5e',
        };
      });

      return (
        <div className={cn('w-full', heightClass)}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={waterfallData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
              <XAxis dataKey={xAxisKey} stroke="#6b7280" fontSize={11} tickLine={false} />
              <YAxis stroke="#6b7280" fontSize={11} tickLine={false} tickFormatter={formatCompactNumber} />
              <Tooltip
                content={({ active, payload: tp, label }: any) => {
                  if (!active || !tp?.length) return null;
                  const row = tp[0]?.payload;
                  return (
                    <div className="bg-[#0b0d14]/95 p-2.5 rounded-xl border border-white/15 text-xs">
                      <p className="font-semibold text-white mb-1">{label}</p>
                      <p className="font-mono text-emerald-300">
                        {Number(row?.__raw ?? 0) >= 0 ? '+' : ''}
                        {Number(row?.__raw ?? 0).toLocaleString('fr-FR')}
                      </p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="__offset" stackId="wf" fill="transparent" />
              <Bar dataKey="__delta" stackId="wf" radius={[6, 6, 0, 0]} maxBarSize={44}>
                {waterfallData.map((entry, idx) => (
                  <Cell key={`wf-${idx}`} fill={entry.__fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (chartType === 'composed') {
      return (
        <div className={cn('w-full', heightClass)}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rawData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
              <XAxis dataKey={xAxisKey} stroke="#6b7280" fontSize={11} tickLine={false} />
              <YAxis stroke="#6b7280" fontSize={11} tickLine={false} tickFormatter={formatCompactNumber} />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#9ca3af', paddingTop: '8px' }} />
              {activeMetrics.map((m, idx) => {
                const color = m.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length];
                const renderMode = m.chartAs || (idx === 0 ? 'bar' : 'line');
                if (renderMode === 'area') {
                  return (
                    <Area
                      key={m.key}
                      type="monotone"
                      dataKey={m.key}
                      name={m.name}
                      stroke={color}
                      fill={color}
                      fillOpacity={0.22}
                    />
                  );
                }
                if (renderMode === 'line') {
                  return (
                    <Line
                      key={m.key}
                      type="monotone"
                      dataKey={m.key}
                      name={m.name}
                      stroke={color}
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: '#09090d', strokeWidth: 2 }}
                    />
                  );
                }
                return (
                  <Bar
                    key={m.key}
                    dataKey={m.key}
                    name={m.name}
                    fill={color}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={38}
                  />
                );
              })}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (chartType === 'horizontalBar') {
      return (
        <div className={cn('w-full', heightClass)}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rawData} layout="vertical" margin={{ top: 8, right: 16, left: 10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" horizontal={false} />
              <XAxis type="number" stroke="#6b7280" fontSize={11} tickLine={false} tickFormatter={formatCompactNumber} />
              <YAxis type="category" dataKey={xAxisKey} stroke="#cbd5e1" fontSize={11} width={90} tickLine={false} />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#9ca3af', paddingTop: '8px' }} />
              {activeMetrics.map((m, idx) => (
                <Bar
                  key={m.key}
                  dataKey={m.key}
                  name={m.name}
                  fill={m.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length]}
                  radius={[0, 6, 6, 0]}
                  maxBarSize={26}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (chartType === 'bar' || chartType === 'stackedBar') {
      const isStacked = chartType === 'stackedBar';
      return (
        <div className={cn('w-full', heightClass)}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rawData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
              <XAxis
                dataKey={xAxisKey}
                stroke="#6b7280"
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: '#ffffff15' }}
              />
              <YAxis
                stroke="#6b7280"
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: '#ffffff15' }}
                tickFormatter={formatCompactNumber}
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#9ca3af', paddingTop: '8px' }} />
              {activeMetrics.map((m, idx) => (
                <Bar
                  key={m.key}
                  dataKey={m.key}
                  name={m.name}
                  stackId={isStacked ? 'stack' : undefined}
                  fill={m.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length]}
                  radius={isStacked ? [0, 0, 0, 0] : [6, 6, 0, 0]}
                  maxBarSize={44}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (chartType === 'area' || chartType === 'stackedArea') {
      const isStacked = chartType === 'stackedArea';
      return (
        <div className={cn('w-full', heightClass)}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={rawData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
              <defs>
                {activeMetrics.map((m, idx) => {
                  const color = m.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length];
                  return (
                    <linearGradient key={`grad-${m.key}-${idx}`} id={`grad-${m.key}-${idx}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={color} stopOpacity={0.42} />
                      <stop offset="95%" stopColor={color} stopOpacity={0.0} />
                    </linearGradient>
                  );
                })}
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
              <XAxis
                dataKey={xAxisKey}
                stroke="#6b7280"
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: '#ffffff15' }}
              />
              <YAxis
                stroke="#6b7280"
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: '#ffffff15' }}
                tickFormatter={formatCompactNumber}
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#9ca3af', paddingTop: '8px' }} />
              {activeMetrics.map((m, idx) => (
                <Area
                  key={m.key}
                  type="monotone"
                  dataKey={m.key}
                  name={m.name}
                  stackId={isStacked ? 'area-stack' : undefined}
                  stroke={m.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length]}
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill={`url(#grad-${m.key}-${idx})`}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      );
    }

    // Default: Line Chart
    return (
      <div className={cn('w-full', heightClass)}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rawData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
            <XAxis
              dataKey={xAxisKey}
              stroke="#6b7280"
              fontSize={11}
              tickLine={false}
              axisLine={{ stroke: '#ffffff15' }}
            />
            <YAxis
              stroke="#6b7280"
              fontSize={11}
              tickLine={false}
              axisLine={{ stroke: '#ffffff15' }}
              tickFormatter={formatCompactNumber}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ fontSize: '11px', color: '#9ca3af', paddingTop: '8px' }} />
            {activeMetrics.map((m, idx) => (
              <Line
                key={m.key}
                type="monotone"
                dataKey={m.key}
                name={m.name}
                stroke={m.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length]}
                strokeWidth={2.75}
                dot={{ r: 3.5, strokeWidth: 2, fill: '#09090d' }}
                activeDot={{ r: 5.5, stroke: '#fff', strokeWidth: 2 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  };

  const quickSwitcherTypes: Array<{
    type: SupportedChartType;
    label: string;
    icon: React.ReactNode;
  }> = [
    { type: 'line', label: 'Courbe', icon: <TrendingUp size={12} /> },
    { type: 'bar', label: 'Barres', icon: <BarChart3 size={12} /> },
    { type: 'horizontalBar', label: 'Horiz.', icon: <AlignLeft size={12} /> },
    { type: 'stackedBar', label: 'Empilé', icon: <Layers size={12} /> },
    { type: 'area', label: 'Aire', icon: <Activity size={12} /> },
    { type: 'donut', label: 'Donut', icon: <PieIcon size={12} /> },
    { type: 'radar', label: 'Radar', icon: <RadarIcon size={12} /> },
    { type: 'composed', label: 'Combiné', icon: <LayoutGrid size={12} /> },
    { type: 'scatter', label: 'Nuage', icon: <ScatterIcon size={12} /> },
    { type: 'radial', label: 'Jauge', icon: <Gauge size={12} /> },
    { type: 'funnel', label: 'Entonnoir', icon: <Filter size={12} /> },
    { type: 'treemap', label: 'Treemap', icon: <Grid3X3 size={12} /> },
    { type: 'heatmap', label: 'Heatmap', icon: <Grid3X3 size={12} /> },
    { type: 'table', label: 'Tableau', icon: <TableIcon size={12} /> },
  ];

  const isSelectedTypeInQuickList = quickSwitcherTypes.some((q) => q.type === chartType);

  return (
    <div
      className={cn(
        'rounded-2xl border border-white/10 overflow-hidden bg-[#09090d] shadow-2xl not-prose',
        compact ? 'my-0' : 'my-5'
      )}
    >
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-3 sm:px-4 bg-white/[0.03] border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shrink-0">
            <Activity size={15} />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-semibold text-xs sm:text-sm text-white truncate">
              {payload.title || 'Analyse Graphique & Métriques'}
            </span>
            {payload.description && (
              <span className="text-[10px] sm:text-[11px] text-gray-400 truncate">
                {payload.description}
              </span>
            )}
          </div>
        </div>

        {/* Chart type switchers & exports */}
        <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10 overflow-x-auto max-w-full scrollbar-hide">
          {(compact ? quickSwitcherTypes.slice(0, 6) : quickSwitcherTypes).map((item) => (
            <button
              key={item.type}
              type="button"
              onClick={() => setChartType(item.type)}
              className={cn(
                'px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-medium transition-all flex items-center gap-1 shrink-0 cursor-pointer',
                chartType === item.type
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              )}
              title={item.label}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}

          {!isSelectedTypeInQuickList && (
            <span className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-indigo-600 text-white shrink-0 uppercase">
              {chartType}
            </span>
          )}

          <div className="w-px h-3.5 bg-white/10 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={handleExportPNG}
            className="p-1.5 text-gray-400 hover:text-emerald-300 hover:bg-white/5 rounded-lg transition-all shrink-0 cursor-pointer"
            title="Télécharger en image PNG"
          >
            <ImageDown size={13} />
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="p-1.5 text-gray-400 hover:text-indigo-300 hover:bg-white/5 rounded-lg transition-all shrink-0 cursor-pointer"
            title="Télécharger en CSV"
          >
            <Download size={13} />
          </button>
          <button
            type="button"
            onClick={handleCopyJSON}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-all shrink-0 cursor-pointer"
            title="Copier les données JSON"
          >
            {copied ? <Check size={13} className="text-green-400" /> : <Copy size={13} />}
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen(true)}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-all shrink-0 cursor-pointer"
            title="Agrandir en plein écran"
          >
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      {/* KPI Cards / Statistical Summary (skip on compact grid or pure KPI card to keep cards sleek) */}
      {!compact && chartType !== 'kpi' && rawData.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-white/[0.015] border-b border-white/5 text-xs">
          <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/5 flex flex-col">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-medium">
              Total / Cumul
            </span>
            <span className="font-mono font-bold text-indigo-200 text-sm mt-0.5">
              {payload.summary?.total ??
                (computedTotal !== null
                  ? computedTotal.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
                  : '—')}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/5 flex flex-col">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-medium">
              Moyenne
            </span>
            <span className="font-mono font-bold text-emerald-300 text-sm mt-0.5">
              {payload.summary?.moyenne ??
                (computedAvg !== null
                  ? computedAvg.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
                  : '—')}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/5 flex flex-col">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-medium">
              Valeur Max
            </span>
            <span className="font-mono font-bold text-amber-300 text-sm mt-0.5">
              {payload.summary?.max ??
                (computedMax !== null
                  ? computedMax.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
                  : '—')}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/5 flex flex-col">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-medium">
              Points mesurés
            </span>
            <span className="font-mono font-bold text-purple-300 text-sm mt-0.5">
              {rawData.length} entrées
            </span>
          </div>
        </div>
      )}

      {/* Main Chart Canvas */}
      <div
        ref={chartContainerRef}
        className={cn(
          'bg-gradient-to-b from-transparent to-black/20',
          compact ? 'p-3 pt-3.5' : 'p-4 pt-5'
        )}
      >
        {renderChartGraphic(compact ? 'compact' : 'normal')}
      </div>

      {/* Key Insight footer */}
      {(payload.summary?.pointFort || payload.summary?.croissance) && (
        <div className="px-4 py-2.5 bg-indigo-950/20 border-t border-indigo-500/10 flex items-center gap-2 text-xs text-indigo-300">
          <Sparkles size={13} className="text-indigo-400 shrink-0" />
          <span className="font-medium">
            {payload.summary.pointFort || `Croissance globale observée : ${payload.summary.croissance}`}
          </span>
        </div>
      )}

      {/* Fullscreen Modal */}
      <AnimatePresence>
        {isFullscreen && (
          <div className="fixed inset-0 z-[150] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-8">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-[#09090d] border border-white/20 rounded-3xl w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="p-4 sm:p-6 border-b border-white/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Activity size={20} className="text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-white truncate">
                      {payload.title || 'Analyse Détaillée'}
                    </h2>
                    <p className="text-xs text-gray-400 truncate">
                      {payload.description || 'Visualisation interactive haute précision'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsFullscreen(false)}
                  className="p-2 bg-white/10 hover:bg-white/20 rounded-xl text-white transition-all cursor-pointer shrink-0"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="flex-1 p-4 sm:p-6 overflow-y-auto flex flex-col justify-center">
                {renderChartGraphic('fullscreen')}
              </div>

              <div className="p-4 bg-white/[0.02] border-t border-white/10 flex flex-wrap justify-between items-center gap-2 text-xs text-gray-400">
                <span>{rawData.length} données analysées</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportPNG}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/15 text-white rounded-xl font-medium transition-all cursor-pointer"
                  >
                    <ImageDown size={14} /> Exporter PNG
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCSV}
                    className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-medium transition-all cursor-pointer"
                  >
                    <Download size={14} /> Exporter CSV
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const ChartGridRenderer: React.FC<{ payload: ChartGridPayload }> = ({ payload }) => {
  const charts = Array.isArray(payload.charts) ? payload.charts : [];
  if (!charts.length) return null;

  return (
    <div className="my-5 not-prose space-y-3">
      {(payload.title || payload.subtitle) && (
        <div className="px-1">
          {payload.title && (
            <h4 className="text-sm sm:text-base font-semibold text-white">{payload.title}</h4>
          )}
          {payload.subtitle && (
            <p className="text-xs text-gray-400 mt-0.5">{payload.subtitle}</p>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {charts.map((chart, idx) => (
          <DataChartRenderer key={`${chart.title || 'chart'}-${idx}`} payload={chart} compact />
        ))}
      </div>
    </div>
  );
};
