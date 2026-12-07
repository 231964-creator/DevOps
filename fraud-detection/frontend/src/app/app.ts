import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe, PercentPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FraudApiService, ModelInfo, Prediction, Samples, Transaction } from './fraud-api.service';

// Columns of creditcard.csv, in dataset order (without the 'Class' label).
export const PCA_FIELDS = Array.from({ length: 28 }, (_, i) => `V${i + 1}`);
export const ALL_FIELDS = ['Time', ...PCA_FIELDS, 'Amount'];

type FieldValues = Record<string, number | null>;

interface HistoryRow {
  amount: number;
  time: number;
  label: string;
  probability: number;
  actual?: string;
}

function emptyValues(): FieldValues {
  return Object.fromEntries(ALL_FIELDS.map((f) => [f, null]));
}

@Component({
  imports: [FormsModule, DecimalPipe, PercentPipe],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App implements OnInit {
  private api = inject(FraudApiService);

  protected readonly pcaFields = PCA_FIELDS;
  protected readonly backendStatus = signal<'checking' | 'online' | 'no-model' | 'offline'>('checking');
  protected readonly modelInfo = signal<ModelInfo | null>(null);
  protected readonly samples = signal<Samples | null>(null);
  protected readonly prediction = signal<Prediction | null>(null);
  protected readonly actualClass = signal<string | null>(null);
  protected readonly error = signal('');
  protected readonly loading = signal(false);
  protected readonly history = signal<HistoryRow[]>([]);

  protected values: FieldValues = emptyValues();
  protected csvRow = '';
  private sampleIndex = { legitimate: 0, fraud: 0 };

  ngOnInit() {
    this.refresh();
  }

  refresh() {
    this.backendStatus.set('checking');
    this.api.health().subscribe({
      next: (h) => {
        this.backendStatus.set(h.model_loaded ? 'online' : 'no-model');
        if (h.model_loaded) {
          this.api.modelInfo().subscribe((info) => this.modelInfo.set(info));
          this.api.samples().subscribe((s) => this.samples.set(s));
        }
      },
      error: () => this.backendStatus.set('offline'),
    });
  }

  /** Fill the form with a real transaction from the dataset's test split. */
  fillSample(kind: 'legitimate' | 'fraud') {
    const list = this.samples()?.[kind] ?? [];
    if (!list.length) return;
    const tx = list[this.sampleIndex[kind] % list.length];
    this.sampleIndex[kind]++;
    this.setValues(tx);
    this.actualClass.set(kind === 'fraud' ? 'Fraud' : 'Legitimate');
  }

  /** Accept a line copied from creditcard.csv: 30 values, or 31 with the Class label. */
  importCsvRow() {
    const parts = this.csvRow.trim().replace(/"/g, '').split(/[,;\t]/).map((p) => p.trim()).filter((p) => p !== '');
    if (parts.length !== 30 && parts.length !== 31) {
      this.error.set(`Expected 30 values (Time, V1–V28, Amount) or 31 with Class. Got ${parts.length}.`);
      return;
    }
    const nums = parts.map(Number);
    if (nums.some((n) => Number.isNaN(n))) {
      this.error.set('The row contains a value that is not a number.');
      return;
    }
    const tx: Transaction = {};
    ALL_FIELDS.forEach((f, i) => (tx[f] = nums[i]));
    this.setValues(tx);
    this.actualClass.set(parts.length === 31 ? (nums[30] === 1 ? 'Fraud' : 'Legitimate') : null);
  }

  clear() {
    this.values = emptyValues();
    this.csvRow = '';
    this.actualClass.set(null);
    this.prediction.set(null);
    this.error.set('');
  }

  missingFields(): string[] {
    return ALL_FIELDS.filter((f) => this.values[f] === null || this.values[f] === undefined || Number.isNaN(this.values[f]));
  }

  check() {
    this.error.set('');
    this.prediction.set(null);
    const missing = this.missingFields();
    if (missing.length) {
      this.error.set(`Please fill in: ${missing.join(', ')}`);
      return;
    }
    const tx: Transaction = {};
    ALL_FIELDS.forEach((f) => (tx[f] = Number(this.values[f])));

    this.loading.set(true);
    this.api.predict(tx).subscribe({
      next: (p) => {
        this.prediction.set(p);
        this.loading.set(false);
        const row: HistoryRow = {
          amount: tx['Amount'],
          time: tx['Time'],
          label: p.label,
          probability: p.fraud_probability,
          actual: this.actualClass() ?? undefined,
        };
        this.history.update((h) => [row, ...h].slice(0, 10));
      },
      error: (e) => {
        console.error('Prediction failed:', e);
        this.error.set(e?.error?.error ?? 'Unable to connect to the Flask backend at localhost:5000.');
        this.loading.set(false);
      },
    });
  }

  /** Editing a field by hand means the known label no longer applies. */
  edited() {
    this.actualClass.set(null);
    this.prediction.set(null);
  }

  private setValues(tx: Transaction) {
    this.values = Object.fromEntries(ALL_FIELDS.map((f) => [f, tx[f] ?? null]));
    this.prediction.set(null);
    this.error.set('');
  }
}
