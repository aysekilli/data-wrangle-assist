export type ColumnKind = 'numeric' | 'categorical' | 'datetime' | 'boolean';

export interface OperationStep {
  op:
    | 'drop_duplicates'
    | 'drop_missing_rows'
    | 'fill_missing'
    | 'drop_columns'
    | 'drop_constant_columns'
    | 'handle_outliers'
    | 'clean_text'
    | 'cast_type';
  subset?: string[] | null;
  keep?: 'first' | 'last' | 'none';
  columns?: string[] | null;
  column?: string | null;
  strategy?: 'mean' | 'median' | 'mode' | 'constant' | null;
  value?: string | number | null;
  method?: 'iqr' | 'zscore';
  threshold?: number;
  action?: 'clip' | 'drop';
  strip?: boolean;
  case?: 'none' | 'lower' | 'upper' | 'title';
  target_type?: 'numeric' | 'string' | 'datetime' | null;
}

export interface StepRecord {
  index: number;
  step: OperationStep;
  summary: string;
  code: string;
}

export interface HealthSummary {
  rows: number;
  cols: number;
  missing_cells: number;
  missing_pct: number;
  duplicate_rows: number;
  memory_mb: number;
  constant_columns: string[];
  delta_rows: number;
  delta_missing_pct: number;
  delta_duplicates: number;
}

export interface ColumnInfo {
  name: string;
  dtype: string;
  kind: ColumnKind;
  missing_count: number;
  missing_pct: number;
  unique_count: number;
  is_constant: boolean;
}

export interface SessionState {
  session_id: string;
  filename: string;
  health: HealthSummary;
  initial_health: HealthSummary;
  columns: ColumnInfo[];
  history: StepRecord[];
  full_code: string;
}

export interface PreviewResponse {
  columns: string[];
  rows: Record<string, unknown>[];
  total_rows: number;
  page: number;
  page_size: number;
}

export interface CorrelationPair {
  col_a: string;
  col_b: string;
  value: number;
}

export interface CorrelationResponse {
  columns: string[];
  matrix: (number | null)[][];
  top_pairs: CorrelationPair[];
  sampled: boolean;
  sample_size: number;
}

export interface NumericDistribution {
  column: string;
  kind: 'numeric';
  sampled: boolean;
  sample_size: number;
  histogram: {
    counts: number[];
    edges: number[];
  };
  boxplot_values: number[];
  stats: {
    mean: number | null;
    median: number | null;
    std: number | null;
    min: number | null;
    max: number | null;
    q1: number | null;
    q3: number | null;
  } | null;
  iqr_outliers: number;
  zscore_outliers: number;
}

export interface CategoricalDistribution {
  column: string;
  kind: 'categorical' | 'boolean' | 'datetime';
  sampled: boolean;
  sample_size: number;
  categories: {
    label: string;
    count: number;
    pct: number;
  }[];
  other_count: number;
  unique_count: number;
}

export type DistributionResponse = NumericDistribution | CategoricalDistribution;

export interface OutlierPreviewResponse {
  column: string;
  method: 'iqr' | 'zscore';
  threshold: number;
  outlier_count: number;
  outlier_pct: number;
  lower_bound: number | null;
  upper_bound: number | null;
  boxplot_values: number[];
}

export interface BatchFileInfo {
  file_id: string;
  filename: string;
  size_bytes: number;
  sha256: string;
  rows: number;
  cols: number;
  missing_pct: number;
  duplicate_rows: number;
  is_duplicate_file: boolean;
  duplicate_of: string | null;
  columns: string[];
}

export interface BatchHealth {
  total_files: number;
  duplicate_files: number;
  unique_files: number;
  total_rows: number;
  total_size_kb: number;
  schemas_match: boolean;
  delta_files: number;
  delta_duplicate_files: number;
}

export interface BatchState {
  batch_id: string;
  files: BatchFileInfo[];
  health: BatchHealth;
  initial_health: BatchHealth;
  active_file_id: string | null;
  active_mode: 'single_file' | 'merged';
  active_session: SessionState | null;
}
