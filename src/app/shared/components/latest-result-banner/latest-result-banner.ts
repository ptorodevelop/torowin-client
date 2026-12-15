import { Component, DestroyRef, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { LatestResult, RaffleService } from '../../../core/services/raffle.service';
import { MONTHS, WEEKDAYS, clockTime, parseColombiaDateTime } from '../../utils/colombia-time';

/** Mientras no haya resultado, se vuelve a preguntar cada minuto: aparece solo, sin recargar la página. */
const REFRESH_EVERY_MS = 60_000;

/** Último resultado del sorteo. Qué se muestra (y por cuántos días) lo decide cada campaña en el panel. */
@Component({
  selector: 'app-latest-result-banner',
  standalone: true,
  templateUrl: './latest-result-banner.html',
})
export class LatestResultBannerComponent implements OnInit {
  private readonly raffleService = inject(RaffleService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly result = signal<LatestResult | null>(null);

  ngOnInit(): void {
    this.loadLatestResult();

    if (!this.isBrowser) return;
    const timer = setInterval(() => (this.result() ? clearInterval(timer) : this.loadLatestResult()), REFRESH_EVERY_MS);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  /** "Jugó el jueves 31 de diciembre de 2026, 8:00 p. m." */
  playedOnLabel(playedAt: string): string {
    const d = parseColombiaDateTime(playedAt);
    return d
      ? `Jugó el ${WEEKDAYS[d.weekday]} ${d.day} de ${MONTHS[d.month - 1]} de ${d.year}, ${clockTime(d.hour, d.minute)}`
      : '';
  }

  private loadLatestResult(): void {
    this.raffleService.getLatestResult().subscribe({
      next: result => this.result.set(result),
      error: () => this.result.set(null),
    });
  }
}
