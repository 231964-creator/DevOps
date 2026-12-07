import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

// The browser runs on the host, so it calls Flask through the published host port.
export const API_BASE = 'http://localhost:5000';

export type Transaction = Record<string, number>;

export interface ModelInfo {
  model: string;
  features: string[];
  threshold: number;
  metrics: {
    accuracy: number;
    precision: number;
    recall: number;
    f1: number;
    roc_auc: number;
    pr_auc: number;
    test_rows: number;
    test_fraud_cases: number;
    dataset: string;
    trained_at: string;
    confusion_matrix: { tn: number; fp: number; fn: number; tp: number };
  };
}

export interface Samples {
  legitimate: Transaction[];
  fraud: Transaction[];
}

export interface Prediction {
  fraud_probability: number;
  prediction: number;
  label: 'Fraud' | 'Legitimate';
}

@Injectable({ providedIn: 'root' })
export class FraudApiService {
  private http = inject(HttpClient);

  health(): Observable<{ status: string; model_loaded: boolean }> {
    return this.http.get<{ status: string; model_loaded: boolean }>(`${API_BASE}/api/health`);
  }

  modelInfo(): Observable<ModelInfo> {
    return this.http.get<ModelInfo>(`${API_BASE}/api/model-info`);
  }

  samples(): Observable<Samples> {
    return this.http.get<Samples>(`${API_BASE}/api/samples`);
  }

  predict(transaction: Transaction): Observable<Prediction> {
    return this.http.post<Prediction>(`${API_BASE}/api/predict`, { transaction });
  }
}
