import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { App, ALL_FIELDS } from './app';
import { API_BASE } from './fraud-api.service';

const tx = Object.fromEntries(ALL_FIELDS.map((f, i) => [f, i / 10]));

describe('App', () => {
  let http: HttpTestingController;

  function create(modelLoaded = true) {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne(`${API_BASE}/api/health`).flush({ status: 'ok', model_loaded: modelLoaded });
    if (modelLoaded) {
      http.expectOne(`${API_BASE}/api/model-info`).flush({ model: 'RF', features: ALL_FIELDS, threshold: 0.5,
        metrics: { precision: 0.8, recall: 0.8, f1: 0.8, roc_auc: 0.9, pr_auc: 0.8, test_rows: 10, test_fraud_cases: 1,
          dataset: 'creditcard.csv', trained_at: '', accuracy: 0.99, confusion_matrix: { tn: 1, fp: 0, fn: 0, tp: 1 } } });
      http.expectOne(`${API_BASE}/api/samples`).flush({ legitimate: [tx], fraud: [{ ...tx, Amount: 1 }] });
    }
    return { fixture, app: fixture.componentInstance as any };
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  it('renders a form with an input for every dataset feature', async () => {
    const { fixture } = create();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Credit Card Fraud Detection');
    for (const f of ALL_FIELDS) {
      expect(el.querySelector(`input[name="${f}"]`)).toBeTruthy();
    }
  });

  it('shows offline when the backend is unreachable', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne(`${API_BASE}/api/health`).error(new ProgressEvent('error'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('not reachable');
  });

  it('fills a fraud example, posts it, and shows the verdict', async () => {
    const { fixture, app } = create();
    app.fillSample('fraud');
    expect(app.values['Amount']).toBe(1);
    app.check();
    const req = http.expectOne(`${API_BASE}/api/predict`);
    expect(req.request.body.transaction).toEqual({ ...tx, Amount: 1 });
    req.flush({ fraud_probability: 0.97, prediction: 1, label: 'Fraud' });
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.verdict')?.textContent).toContain('Fraud');
    expect(el.textContent).toContain('model is correct');
    expect(app.history().length).toBe(1);
  });

  it('refuses to check while fields are empty', () => {
    const { app } = create();
    app.values['Amount'] = 10;
    app.check();
    http.expectNone(`${API_BASE}/api/predict`);
    expect(app.error()).toContain('Please fill in');
  });

  it('imports a CSV row with the Class label', () => {
    const { app } = create();
    app.csvRow = ALL_FIELDS.map((_, i) => i).join(',') + ',1';
    app.importCsvRow();
    expect(app.values['Time']).toBe(0);
    expect(app.values['Amount']).toBe(29);
    expect(app.actualClass()).toBe('Fraud');
  });

  it('rejects a CSV row with the wrong number of values', () => {
    const { app } = create();
    app.csvRow = '1,2,3';
    app.importCsvRow();
    expect(app.error()).toContain('Expected 30 values');
  });
});
