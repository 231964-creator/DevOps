import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe, PercentPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FraudApiService, ModelInfo, Prediction, Samples, Transaction } from './fraud-api.service';

@Component({
  imports: [FormsModule, DecimalPipe, PercentPipe],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App implements OnInit {
  private api = inject(FraudApiService);

  protected readonly backendStatus = signal<'checking' | 'online' | 'no-model' | 'offline'>('checking');
  protected readonly modelInfo = signal<ModelInfo | null>(null);
  protected readonly samples = signal<Samples | null>(null);
  protected readonly prediction = signal<Prediction | null>(null);
  protected readonly error = signal('');
  protected readonly loading = signal(false);
  protected transactionJson = '';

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

  loadSample(kind: 'legitimate' | 'fraud', index = 0) {
    const tx = this.samples()?.[kind]?.[index];
    if (tx) {
      this.transactionJson = JSON.stringify(tx, null, 2);
      this.prediction.set(null);
      this.error.set('');
    }
  }

  check() {
    this.error.set('');
    this.prediction.set(null);
    let tx: Transaction;
    try {
      tx = JSON.parse(this.transactionJson);
    } catch {
      this.error.set('The transaction is not valid JSON.');
      return;
    }
    this.loading.set(true);
    this.api.predict(tx).subscribe({
      next: (p) => {
        this.prediction.set(p);
        this.loading.set(false);
      },
      error: (e) => {
        console.error('Prediction failed:', e);
        this.error.set(e?.error?.error ?? 'Unable to connect to the Flask backend!');
        this.loading.set(false);
      },
    });
  }
}
