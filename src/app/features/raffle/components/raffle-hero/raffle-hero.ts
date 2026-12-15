import { Component, OnInit, inject, signal, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RaffleService } from '../../../../core/services/raffle.service';
import { DrawCountdownComponent } from '../../../../shared/components/draw-countdown/draw-countdown';
import { MONTHS, WEEKDAYS, clockTime, parseColombiaDateTime as parseDrawAt } from '../../../../shared/utils/colombia-time';

@Component({
  selector: 'app-raffle-hero',
  standalone: true,
  imports: [CommonModule, DrawCountdownComponent],
  templateUrl: './raffle-hero.html',
  styleUrls: ['./raffle-hero.css']
})
export class RaffleHeroComponent implements OnInit {

  private raffleService = inject(RaffleService);

  raffle = signal<any | null>(null);

  /** "jueves 31 de diciembre, 8:00 p. m." a partir de "2026-12-31 20:00:00". */
  drawLabel(value?: string | null): string {
    const d = parseDrawAt(value);
    if (!d) return value ?? '';
    const label = `${WEEKDAYS[d.weekday]} ${d.day} de ${MONTHS[d.month - 1]}, ${clockTime(d.hour, d.minute)}`;
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  /** "31 dic 2026" para la tarjeta de la promoción. */
  drawShort(value?: string | null): string {
    const d = parseDrawAt(value);
    return d ? `${d.day} ${MONTHS[d.month - 1].slice(0, 3)} ${d.year}` : (value ?? '');
  }

  ngOnInit(): void {
    this.loadActiveRaffle();
  }

  private loadActiveRaffle() {
     this.raffleService.getActiveRaffle().subscribe({
      next: (res: any) => this.raffle.set(res.data),
      error: (err) => console.error('Error cargando sobre activo', err)
    });
  }

  @Output() search = new EventEmitter<string>();

onSearch(event: Event) {
  const value = (event.target as HTMLInputElement).value;
  this.search.emit(value);
}
}

