import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { App } from './app';
import { API_BASE } from './fraud-api.service';

describe('App', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  it('renders the title', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne(`${API_BASE}/api/health`).flush({ status: 'ok', model_loaded: false });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Credit Card Fraud Detection');
    expect(el.textContent).toContain('no model is loaded');
  });

  it('shows offline when the backend is unreachable', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http.expectOne(`${API_BASE}/api/health`).error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Unable to connect');
  });

  it('posts the transaction to /api/predict and shows the result', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance as any;
    fixture.detectChanges();
    http.expectOne(`${API_BASE}/api/health`).flush({ status: 'ok', model_loaded: false });

    app.transactionJson = JSON.stringify({ Time: 0, Amount: 10 });
    app.check();
    const req = http.expectOne(`${API_BASE}/api/predict`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ transaction: { Time: 0, Amount: 10 } });
    req.flush({ fraud_probability: 0.97, prediction: 1, label: 'Fraud' });
    fixture.detectChanges();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.result h3')?.textContent).toContain('Fraud');
  });

  it('rejects invalid JSON without calling the API', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance as any;
    fixture.detectChanges();
    http.expectOne(`${API_BASE}/api/health`).flush({ status: 'ok', model_loaded: false });
    app.transactionJson = '{not json';
    app.check();
    http.expectNone(`${API_BASE}/api/predict`);
    expect(app.error()).toContain('not valid JSON');
  });
});
