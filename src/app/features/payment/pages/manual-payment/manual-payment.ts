import { Component, OnDestroy, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { RaffleService } from '../../../../core/services/raffle.service';

interface PaymentMethod {
  type: string;
  name: string;
  account_type: string;
  account_number: string;
  holder: string;
}

interface ManualPayment {
  code: string;
  reference: string;
  status: 'pending' | 'in_review' | 'paid' | 'rejected' | 'expired' | 'failed' | 'cancelled';
  amount: number;
  discount_percent: number;
  raffle_name: string | null;
  envelope_name: string | null;
  tickets: string[];
  expires_at: string | null;
  review_hours: number;
  review_due_at: string | null;
  proof_uploaded_at: string | null;
  rejection_reason: string | null;
  can_upload: boolean;
  methods: PaymentMethod[];
}

const MAX_BYTES = 5 * 1024 * 1024;

@Component({
  selector: 'app-manual-payment',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './manual-payment.html',
})
export class ManualPaymentComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly raffleService = inject(RaffleService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  reference = '';
  payment = signal<ManualPayment | null>(null);
  loading = signal(true);
  notFound = signal(false);

  selectedMethod = signal<string | null>(null);
  file = signal<Blob | null>(null);
  fileName = signal('comprobante.jpg');
  preview = signal<string | null>(null);
  uploading = signal(false);
  uploadError = signal<string | null>(null);
  copied = signal<string | null>(null);

  now = signal(Date.now());
  private timer?: ReturnType<typeof setInterval>;
  private poller?: ReturnType<typeof setInterval>;

  /** Segundos que le quedan a la reserva para subir el comprobante. */
  secondsLeft = computed(() => {
    const p = this.payment();
    if (!p?.expires_at || p.status !== 'pending') return 0;
    return Math.max(0, Math.floor((new Date(p.expires_at).getTime() - this.now()) / 1000));
  });

  countdown = computed(() => {
    const s = this.secondsLeft();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  expired = computed(() => this.payment()?.status === 'pending' && this.secondsLeft() === 0);

  /** Pesos colombianos: $ 4.500 (punto de miles). */
  money(value: number) {
    return Math.round(Number(value) || 0).toLocaleString('es-CO');
  }

  ngOnInit() {
    this.reference = this.route.snapshot.paramMap.get('reference') ?? '';
    if (!this.isBrowser) return; // el estado es personal: se carga solo en el navegador

    this.load();
    this.timer = setInterval(() => this.now.set(Date.now()), 1000);
    // Mientras se verifica, se consulta cada 30 s para mostrar la decisión sin recargar.
    this.poller = setInterval(() => this.payment()?.status === 'in_review' && this.load(true), 30000);
  }

  ngOnDestroy() {
    clearInterval(this.timer);
    clearInterval(this.poller);
    const url = this.preview();
    if (url) URL.revokeObjectURL(url);
  }

  load(silent = false) {
    if (!silent) this.loading.set(true);
    this.raffleService.getManualPayment(this.reference).subscribe({
      next: res => {
        this.payment.set(res.data);
        if (!this.selectedMethod() && res.data.methods?.length === 1) this.selectedMethod.set(res.data.methods[0].name);
        this.loading.set(false);
      },
      error: () => {
        this.notFound.set(true);
        this.loading.set(false);
      },
    });
  }

  copy(text: string, key: string) {
    navigator.clipboard?.writeText(text).then(() => {
      this.copied.set(key);
      setTimeout(() => this.copied() === key && this.copied.set(null), 2000);
    });
  }

  async onFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const original = input.files?.[0];
    input.value = '';
    this.uploadError.set(null);
    if (!original) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(original.type)) {
      this.uploadError.set('Sube una foto o captura de pantalla (JPG, PNG o WEBP).');
      return;
    }

    let blob: Blob = original;
    let name = original.name;
    if (original.size > 1.5 * 1024 * 1024) {
      // Las fotos del celular pesan mucho: se reducen a 1600 px antes de enviarlas.
      blob = await this.shrink(original).catch(() => original);
      if (blob !== original) name = name.replace(/\.\w+$/, '') + '.jpg';
    }
    if (blob.size > MAX_BYTES) {
      this.uploadError.set('La imagen pesa más de 5 MB. Toma una captura de pantalla del comprobante.');
      return;
    }

    const old = this.preview();
    if (old) URL.revokeObjectURL(old);
    this.file.set(blob);
    this.fileName.set(name);
    this.preview.set(URL.createObjectURL(blob));
  }

  private shrink(file: File): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(b => (b ? resolve(b) : reject()), 'image/jpeg', 0.85);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject();
      };
      img.src = url;
    });
  }

  submit() {
    const file = this.file();
    if (!file || this.uploading()) return;
    this.uploading.set(true);
    this.uploadError.set(null);

    this.raffleService.uploadPaymentProof(this.reference, file, this.fileName(), this.selectedMethod()).subscribe({
      next: res => {
        this.uploading.set(false);
        this.payment.set(res.data);
      },
      error: err => {
        this.uploading.set(false);
        const errors = err?.error?.data;
        this.uploadError.set(errors?.proof?.[0] || err?.error?.message || 'No pudimos recibir el comprobante. Intenta de nuevo.');
        this.load(true);
      },
    });
  }
}
