import type {
  BatchState,
  CorrelationResponse,
  DistributionResponse,
  OperationStep,
  OutlierPreviewResponse,
  PreviewResponse,
  SessionState,
} from '../types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let detail = `İstek başarısız (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  uploadFile(file: File): Promise<SessionState> {
    const form = new FormData();
    form.append('file', file);
    return request<SessionState>('/api/sessions/upload', {
      method: 'POST',
      body: form,
    });
  },

  loadSample(): Promise<SessionState> {
    return request<SessionState>('/api/sessions/sample', { method: 'POST' });
  },

  applyOperation(sid: string, step: OperationStep): Promise<SessionState> {
    return request<SessionState>(`/api/sessions/${sid}/operations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(step),
    });
  },

  undo(sid: string): Promise<SessionState> {
    return request<SessionState>(`/api/sessions/${sid}/undo`, { method: 'POST' });
  },

  reset(sid: string): Promise<SessionState> {
    return request<SessionState>(`/api/sessions/${sid}/reset`, { method: 'POST' });
  },

  getPreview(sid: string, page = 1, pageSize = 50): Promise<PreviewResponse> {
    return request<PreviewResponse>(
      `/api/sessions/${sid}/preview?page=${page}&page_size=${pageSize}`
    );
  },

  getCorrelation(sid: string, method: 'pearson' | 'spearman'): Promise<CorrelationResponse> {
    return request<CorrelationResponse>(
      `/api/sessions/${sid}/correlation?method=${method}`
    );
  },

  getDistribution(sid: string, column: string): Promise<DistributionResponse> {
    return request<DistributionResponse>(
      `/api/sessions/${sid}/distribution?column=${encodeURIComponent(column)}`
    );
  },

  getOutliers(
    sid: string,
    column: string,
    method: 'iqr' | 'zscore',
    threshold: number
  ): Promise<OutlierPreviewResponse> {
    return request<OutlierPreviewResponse>(
      `/api/sessions/${sid}/outliers?column=${encodeURIComponent(column)}&method=${method}&threshold=${threshold}`
    );
  },

  csvDownloadUrl(sid: string): string {
    return `/api/sessions/${sid}/export/csv`;
  },

  codeDownloadUrl(sid: string): string {
    return `/api/sessions/${sid}/export/code`;
  },

  uploadBatch(files: File[]): Promise<BatchState> {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    return request<BatchState>('/api/batches/upload', {
      method: 'POST',
      body: form,
    });
  },

  loadSampleBatch(): Promise<BatchState> {
    return request<BatchState>('/api/batches/sample', { method: 'POST' });
  },

  deleteDuplicateFiles(bid: string): Promise<BatchState> {
    return request<BatchState>(`/api/batches/${bid}/delete-duplicates`, { method: 'POST' });
  },

  deleteBatchFile(bid: string, fileId: string): Promise<BatchState> {
    return request<BatchState>(`/api/batches/${bid}/files/${fileId}`, { method: 'DELETE' });
  },

  resetBatch(bid: string): Promise<BatchState> {
    return request<BatchState>(`/api/batches/${bid}/reset`, { method: 'POST' });
  },

  selectBatchFile(bid: string, fileId: string): Promise<BatchState> {
    return request<BatchState>(`/api/batches/${bid}/select/${fileId}`, { method: 'POST' });
  },

  mergeBatchFiles(bid: string): Promise<BatchState> {
    return request<BatchState>(`/api/batches/${bid}/merge`, { method: 'POST' });
  },
};
