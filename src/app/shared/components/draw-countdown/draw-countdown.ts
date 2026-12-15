import { Component, DestroyRef, OnInit, PLATFORM_ID, computed, inject, input, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { colombiaToEpochMs } from '../../utils/colombia-time';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Cuenta regresiva hasta el sorteo. Solo corre en el navegador: en el servidor (SSR) no se
 * programa ningún temporizador, para que la página se entregue sin esperar.
 */
@Component({
  selector: 'app-draw-countdown',
  standalone: true,
  templateUrl: './draw-countdown.html',
})
export class DrawCountdownComponent implements OnInit {
  /** draw_at de la API: "YYYY-MM-DD HH:mm:ss" en hora de Colombia. */
  readonly drawAt = input.required<string>();

  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly destroyRef = inject(DestroyRef);
  private readonly now = signal<number | null>(null);

  readonly remaining = computed(() => {
    const target = colombiaToEpochMs(this.drawAt());
    const now = this.now();
    if (target === null || now === null) return null;

    const left = Math.max(0, target - now);
    return {
      finished: left === 0,
      days: Math.floor(left / DAY),
      hours: Math.floor((left % DAY) / HOUR),
      minutes: Math.floor((left % HOUR) / MINUTE),
      seconds: Math.floor((left % MINUTE) / SECOND),
    };
  });

  ngOnInit(): void {
    if (!this.isBrowser) return;

    this.now.set(Date.now());
    const timer = setInterval(() => {
      this.now.set(Date.now());
      if (this.remaining()?.finished) clearInterval(timer);
    }, SECOND);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  twoDigits(value: number): string {
    return String(value).padStart(2, '0');
  }
}
